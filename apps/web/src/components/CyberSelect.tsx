import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

export interface CyberSelectOption {
  value: string;
  label: string;
}

interface CyberSelectProps {
  value: string;
  options: CyberSelectOption[];
  onChange: (value: string) => void;
  /** Icon shown before the selected value */
  icon?: React.ReactNode;
  /** Label read by screen readers */
  ariaLabel?: string;
}

const MENU_MAX_HEIGHT = 224; // max-h-56

/**
 * Dropdown in the KZZT style (same look as a poll's duration), replacing the native <select>.
 * The menu renders in a portal so a scrolling window does not clip it, and opens
 * upward if there is not enough room below. Keyboard: arrows, Enter, Escape, Tab.
 */
export function CyberSelect({ value, options, onChange, icon, ariaLabel }: CyberSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [coords, setCoords] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    width: number;
  } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  const selected = options.find((o) => o.value === value) ?? options[0];

  const updateCoords = () => {
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < MENU_MAX_HEIGHT + 12 && rect.top > spaceBelow;
    setCoords(
      openUp
        ? { bottom: window.innerHeight - rect.top + 4, left: rect.left, width: rect.width }
        : { top: rect.bottom + 4, left: rect.left, width: rect.width },
    );
  };

  const open = () => {
    updateCoords();
    setActiveIndex(
      Math.max(
        0,
        options.findIndex((o) => o.value === value),
      ),
    );
    setIsOpen(true);
  };

  const close = (focusButton = true) => {
    setIsOpen(false);
    if (focusButton) buttonRef.current?.focus();
  };

  const choose = (index: number) => {
    const option = options[index];
    if (option) onChange(option.value);
    close();
  };

  // Position followed on scroll and resize, close on outside click
  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!menuRef.current?.contains(target) && !buttonRef.current?.contains(target))
        setIsOpen(false);
    };
    window.addEventListener('resize', updateCoords);
    window.addEventListener('scroll', updateCoords, true);
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      window.removeEventListener('resize', updateCoords);
      window.removeEventListener('scroll', updateCoords, true);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  // The active option stays visible when changed with the keyboard
  useEffect(() => {
    if (!isOpen) return;
    menuRef.current
      ?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [isOpen, activeIndex]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!isOpen) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
        e.preventDefault();
        open();
      }
      return;
    }
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setActiveIndex((i) => Math.min(options.length - 1, i + 1));
        break;
      case 'ArrowUp':
        e.preventDefault();
        setActiveIndex((i) => Math.max(0, i - 1));
        break;
      case 'Home':
        e.preventDefault();
        setActiveIndex(0);
        break;
      case 'End':
        e.preventDefault();
        setActiveIndex(options.length - 1);
        break;
      case 'Enter':
      case ' ':
        e.preventDefault();
        choose(activeIndex);
        break;
      case 'Escape':
        e.preventDefault();
        e.stopPropagation();
        close();
        break;
      case 'Tab':
        close(false);
        break;
    }
  };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => (isOpen ? close() : open())}
        onKeyDown={handleKeyDown}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={isOpen ? listId : undefined}
        aria-label={ariaLabel}
        title={selected?.label}
        className={`w-full bg-[#1f2331] border px-3 py-2 text-xs text-white flex items-center justify-between gap-2 transition cursor-pointer font-mono outline-none focus-visible:border-[#00f59b] ${
          isOpen
            ? 'border-[#00f59b] shadow-[0_0_12px_rgba(var(--theme-color-rgb,0,245,155),0.2)]'
            : 'border-[#2c3144] hover:border-[#00f59b]/60'
        }`}
      >
        <span className="flex items-center gap-2 min-w-0">
          {icon}
          <span className="truncate">{selected?.label}</span>
        </span>
        <ChevronDown
          className={`w-4 h-4 shrink-0 transition-transform duration-200 ${isOpen ? 'rotate-180 text-[#00f59b]' : 'text-[#737686]'}`}
        />
      </button>

      {isOpen &&
        coords &&
        createPortal(
          <div
            ref={menuRef}
            id={listId}
            role="listbox"
            aria-label={ariaLabel}
            style={{
              position: 'fixed',
              top: coords.top,
              bottom: coords.bottom,
              left: coords.left,
              width: coords.width,
              zIndex: 9999,
            }}
            className="bg-[#141724] border border-[#2c3144] shadow-[0_20px_50px_rgba(0,0,0,0.95),0_0_20px_rgba(var(--theme-color-rgb,0,245,155),0.15)] max-h-56 overflow-y-auto chat-scrollbar py-1 divide-y divide-[#2c3144]/30 animate-tooltip"
          >
            {/* Small neon accent, like the app's other menus */}
            <div className="sticky top-0 inset-x-0 h-[2px] bg-gradient-to-r from-transparent via-[#00f59b] to-transparent z-10" />
            {options.map((option, index) => {
              const isSelected = option.value === value;
              const isActive = index === activeIndex;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  data-index={index}
                  tabIndex={-1}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => choose(index)}
                  title={option.label}
                  className={`w-full px-3 py-2.5 text-left text-xs font-mono flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                    isSelected ? 'text-[#00f59b] font-bold' : 'text-[#848796]'
                  } ${isActive ? 'bg-[#00f59b]/15 text-[#00f59b]' : isSelected ? 'bg-[#00f59b]/10' : ''}`}
                >
                  <span className="truncate">{option.label}</span>
                  {isSelected && <Check className="w-4 h-4 shrink-0 text-[#00f59b]" />}
                </button>
              );
            })}
          </div>,
          document.body,
        )}
    </>
  );
}
