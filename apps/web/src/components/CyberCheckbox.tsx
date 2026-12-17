import React from 'react';
import { Check } from 'lucide-react';

interface CyberCheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  children: React.ReactNode;
  /** Aligns the box with the first line of a multi-line text */
  align?: 'center' | 'start';
  required?: boolean;
  className?: string;
}

/**
 * KZZT checkbox (neon square, black tick). A real native checkbox, invisible,
 * stays underneath: keyboard (Space), screen readers and `required` work normally.
 */
export function CyberCheckbox({
  checked,
  onChange,
  children,
  align = 'center',
  required,
  className = '',
}: CyberCheckboxProps) {
  return (
    <label
      className={`group flex ${align === 'start' ? 'items-start' : 'items-center'} gap-3 cursor-pointer select-none ${className}`}
    >
      <input
        type="checkbox"
        className="peer sr-only"
        checked={checked}
        required={required}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span
        aria-hidden="true"
        className={`w-4 h-4 flex items-center justify-center border transition-all shrink-0 ${
          align === 'start' ? 'mt-px' : ''
        } peer-focus-visible:ring-1 peer-focus-visible:ring-[#00f59b] peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-[#13151f] ${
          checked
            ? 'bg-[#00f59b] border-[#00f59b] text-black shadow-[0_0_8px_rgba(var(--theme-color-rgb,0,245,155),0.4)]'
            : 'bg-[#1f2331] border-[#2c3144] text-transparent group-hover:border-[#00f59b]/60'
        }`}
      >
        <Check className="w-3 h-3 stroke-[3]" />
      </span>
      <span className="min-w-0">{children}</span>
    </label>
  );
}
