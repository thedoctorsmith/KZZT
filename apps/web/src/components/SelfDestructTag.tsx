import React, { useState, useRef, useEffect } from 'react';
import { Flame, ChevronDown, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import i18n from '../i18n';

export interface DurationOption {
  value: number; // in seconds
  label: string;
  badge: string;
}

export const SELF_DESTRUCT_DURATIONS: DurationOption[] = [
  {
    value: 5,
    get label() {
      return i18n.t('selfDestructTag.n5Seconds');
    },
    badge: '5s',
  },
  {
    value: 10,
    get label() {
      return i18n.t('selfDestructTag.n10Seconds');
    },
    badge: '10s',
  },
  {
    value: 30,
    get label() {
      return i18n.t('selfDestructTag.n30Seconds');
    },
    badge: '30s',
  },
  {
    value: 60,
    get label() {
      return i18n.t('selfDestructTag.n1Minute');
    },
    badge: '1m',
  },
  {
    value: 300,
    get label() {
      return i18n.t('selfDestructTag.n5Minutes');
    },
    badge: '5m',
  },
];

interface SelfDestructTagProps {
  duration: number;
  onChangeDuration: (newDuration: number) => void;
  onRemove: () => void;
}

export const SelfDestructTag: React.FC<SelfDestructTagProps> = ({
  duration,
  onChangeDuration,
  onRemove,
}) => {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const currentOption =
    SELF_DESTRUCT_DURATIONS.find((d) => d.value === duration) || SELF_DESTRUCT_DURATIONS[1]!;

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  return (
    <div
      ref={dropdownRef}
      className="relative flex items-center gap-1.5 px-2 py-1 bg-amber-500/15 border border-amber-500/40 text-amber-400 font-mono text-xs rounded-xs shadow-[0_0_12px_rgba(245,158,11,0.2)] select-none animate-in fade-in zoom-in-95 duration-150 shrink-0"
    >
      <Flame className="w-3.5 h-3.5 text-amber-400 animate-pulse shrink-0" />
      <span className="font-bold tracking-wider text-[11px] uppercase">
        {t('selfDestructTag.selfDestruct')}
      </span>

      {/* Duration picker button */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-1 px-1.5 py-0.5 rounded-xs bg-amber-500/25 hover:bg-amber-500/35 text-white font-bold text-[11px] transition-colors cursor-pointer border border-amber-500/40"
        title={t('selfDestructTag.changeTheSelfDestructDelay')}
      >
        <span>{currentOption.badge}</span>
        <ChevronDown className="w-3 h-3 text-amber-300" />
      </button>

      {/* Duration dropdown */}
      {isOpen && (
        <div className="absolute bottom-full mb-1.5 left-0 w-44 bg-[#141622] border border-[#2e3449] shadow-2xl py-1 z-50 rounded-xs animate-in fade-in zoom-in-95 duration-100">
          {SELF_DESTRUCT_DURATIONS.map((opt) => {
            const isSelected = opt.value === duration;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => {
                  onChangeDuration(opt.value);
                  setIsOpen(false);
                }}
                className={`w-full flex items-center justify-between px-2.5 py-1.5 text-xs font-mono text-left transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-amber-500/20 text-amber-400 font-bold'
                    : 'text-[#9ea1b2] hover:bg-[#1f2230] hover:text-white'
                }`}
              >
                <span>{opt.label}</span>
                <span className="text-[10px] font-bold px-1 py-0.2 bg-[#222533] rounded-xs text-[#717588]">
                  {opt.badge}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Button to close / remove the command */}
      <button
        type="button"
        onClick={onRemove}
        className="p-0.5 hover:text-rose-400 hover:bg-rose-500/20 rounded-xs transition-colors cursor-pointer"
        title={t('selfDestructTag.removeTheCommandOrBackspace')}
        aria-label={t('selfDestructTag.removeTheSelfDestructTag')}
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
