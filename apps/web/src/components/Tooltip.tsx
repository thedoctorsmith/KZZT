import React, {
  Children,
  useState,
  useRef,
  useEffect,
  useLayoutEffect,
  cloneElement,
  isValidElement,
} from 'react';
import { createPortal } from 'react-dom';

export interface TooltipProps {
  content: React.ReactNode;
  children: React.ReactElement;
  position?: 'top' | 'bottom' | 'left' | 'right';
  delay?: number;
  className?: string;
  disabled?: boolean;
  shortcut?: string;
  closeOnClick?: boolean;
}

export function Tooltip({
  content,
  children,
  position = 'top',
  delay = 80,
  className = '',
  disabled = false,
  shortcut,
  closeOnClick = true,
}: TooltipProps) {
  const [isVisible, setIsVisible] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const [arrowOffset, setArrowOffset] = useState<number>(0);
  const triggerRef = useRef<HTMLElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const calculatePosition = () => {
    if (!triggerRef.current) return;
    const triggerRect = triggerRef.current.getBoundingClientRect();
    const tooltip = tooltipRef.current;
    const tooltipWidth = tooltip ? tooltip.offsetWidth : 120;
    const tooltipHeight = tooltip ? tooltip.offsetHeight : 32;

    const gap = 8;
    let top = 0;
    let left = 0;

    switch (position) {
      case 'top':
        top = triggerRect.top - tooltipHeight - gap;
        left = triggerRect.left + (triggerRect.width - tooltipWidth) / 2;
        break;
      case 'bottom':
        top = triggerRect.bottom + gap;
        left = triggerRect.left + (triggerRect.width - tooltipWidth) / 2;
        break;
      case 'left':
        top = triggerRect.top + (triggerRect.height - tooltipHeight) / 2;
        left = triggerRect.left - tooltipWidth - gap;
        break;
      case 'right':
        top = triggerRect.top + (triggerRect.height - tooltipHeight) / 2;
        left = triggerRect.right + gap;
        break;
    }

    // Guards so it never overflows the viewport
    const padding = 8;
    const clampedLeft = Math.max(
      padding,
      Math.min(left, window.innerWidth - tooltipWidth - padding),
    );
    const clampedTop = Math.max(
      padding,
      Math.min(top, window.innerHeight - tooltipHeight - padding),
    );

    // Compute the arrow so it points exactly at the trigger's center
    if (position === 'top' || position === 'bottom') {
      const triggerCenterX = triggerRect.left + triggerRect.width / 2;
      const arrowX = Math.max(10, Math.min(triggerCenterX - clampedLeft, tooltipWidth - 10));
      setArrowOffset(arrowX);
    } else {
      const triggerCenterY = triggerRect.top + triggerRect.height / 2;
      const arrowY = Math.max(8, Math.min(triggerCenterY - clampedTop, tooltipHeight - 8));
      setArrowOffset(arrowY);
    }

    setCoords({ top: clampedTop, left: clampedLeft });
  };

  const handleMouseEnter = () => {
    if (disabled || !content) return;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      calculatePosition();
      setIsVisible(true);
    }, delay);
  };

  const handleMouseLeave = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setIsVisible(false);
  };

  const handleClick = () => {
    if (closeOnClick) {
      if (timerRef.current) clearTimeout(timerRef.current);
      setIsVisible(false);
    }
  };

  // Recompute the position right after the tooltip mounts, for pixel accuracy
  useLayoutEffect(() => {
    if (isVisible) {
      calculatePosition();
    }
  }, [isVisible, position, content]);

  useEffect(() => {
    if (!isVisible) return;

    const handleScrollOrResize = () => {
      calculatePosition();
    };

    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);

    return () => {
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, [isVisible, position]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  if (!isValidElement(children)) {
    return <>{children}</>;
  }

  const childProps = children.props as Record<string, any>;
  // Icon-only trigger: the tooltip text becomes its accessible name (screen readers)
  const ariaLabel =
    childProps['aria-label'] ??
    (typeof content === 'string' && !hasText(childProps.children) ? content : undefined);
  const triggerElement = cloneElement(children as React.ReactElement<any>, {
    'aria-label': ariaLabel,
    ref: (node: HTMLElement | null) => {
      triggerRef.current = node;
      const existingRef = (children as any).ref || childProps.ref;
      if (typeof existingRef === 'function') existingRef(node);
      else if (existingRef && typeof existingRef === 'object' && 'current' in existingRef) {
        existingRef.current = node;
      }
    },
    onMouseEnter: (e: React.MouseEvent) => {
      handleMouseEnter();
      childProps.onMouseEnter?.(e);
    },
    onMouseLeave: (e: React.MouseEvent) => {
      handleMouseLeave();
      childProps.onMouseLeave?.(e);
    },
    onClick: (e: React.MouseEvent) => {
      handleClick();
      childProps.onClick?.(e);
    },
    onFocus: (e: React.FocusEvent) => {
      handleMouseEnter();
      childProps.onFocus?.(e);
    },
    onBlur: (e: React.FocusEvent) => {
      handleMouseLeave();
      childProps.onBlur?.(e);
    },
  });

  return (
    <>
      {triggerElement}
      {isVisible &&
        content &&
        createPortal(
          <TooltipBubble
            ref={tooltipRef}
            top={coords.top}
            left={coords.left}
            position={position}
            arrowOffset={arrowOffset}
            className={className}
            shortcut={shortcut}
          >
            {content}
          </TooltipBubble>,
          document.body,
        )}
    </>
  );
}

/** True when the node renders some text of its own (not only icons). */
function hasText(node: React.ReactNode): boolean {
  return Children.toArray(node).some((child) =>
    typeof child === 'string' || typeof child === 'number'
      ? String(child).trim() !== ''
      : isValidElement(child) && hasText((child.props as { children?: React.ReactNode }).children),
  );
}

interface TooltipBubbleProps {
  ref?: React.Ref<HTMLDivElement>;
  top: number;
  left: number;
  position: 'top' | 'bottom' | 'left' | 'right';
  arrowOffset: number;
  className?: string;
  shortcut?: string;
  wrap?: boolean;
  children: React.ReactNode;
}

/** Shared look of the tooltips (Tooltip component and title attribute tooltips). */
export function TooltipBubble({
  ref,
  top,
  left,
  position,
  arrowOffset,
  className = '',
  shortcut,
  wrap = false,
  children,
}: TooltipBubbleProps) {
  return (
    <div
      ref={ref}
      style={{
        top: `${top}px`,
        left: `${left}px`,
      }}
      className={`fixed z-[99999] pointer-events-none select-none px-2.5 py-1.5 rounded bg-[#1a1d29]/95 backdrop-blur-md border border-[#2e3449] text-white shadow-[0_8px_24px_rgba(0,0,0,0.85),0_0_12px_rgba(var(--theme-color-rgb,0,245,155),0.12)] text-xs animate-tooltip ${className}`}
    >
      {/* Anchor arrow, aligned dynamically */}
      {position === 'top' && (
        <span
          style={{ left: `${arrowOffset}px` }}
          className="absolute -bottom-1 -translate-x-1/2 w-2 h-2 rotate-45 bg-[#1a1d29] border-r border-b border-[#2e3449]"
        />
      )}
      {position === 'bottom' && (
        <span
          style={{ left: `${arrowOffset}px` }}
          className="absolute -top-1 -translate-x-1/2 w-2 h-2 rotate-45 bg-[#1a1d29] border-l border-t border-[#2e3449]"
        />
      )}
      {position === 'left' && (
        <span
          style={{ top: `${arrowOffset}px` }}
          className="absolute -right-1 -translate-y-1/2 w-2 h-2 rotate-45 bg-[#1a1d29] border-t border-r border-[#2e3449]"
        />
      )}
      {position === 'right' && (
        <span
          style={{ top: `${arrowOffset}px` }}
          className="absolute -left-1 -translate-y-1/2 w-2 h-2 rotate-45 bg-[#1a1d29] border-b border-l border-[#2e3449]"
        />
      )}

      <div
        className={`relative flex items-center gap-1.5 ${wrap ? 'max-w-[320px] whitespace-normal break-words' : 'whitespace-nowrap'}`}
      >
        {children}
        {shortcut && (
          <kbd className="ml-1 px-1.5 py-0.2 text-[9px] font-mono tracking-wider bg-[#222738] border border-[#343b52] text-[#00f59b] rounded">
            {shortcut}
          </kbd>
        )}
      </div>
    </div>
  );
}
