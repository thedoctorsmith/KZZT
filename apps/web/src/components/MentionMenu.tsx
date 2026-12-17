import { AtSign } from 'lucide-react';
import type { MentionCandidate } from '../lib/mentions';
import { useTranslation } from 'react-i18next';

interface MentionMenuProps {
  items: MentionCandidate[];
  selectedIndex: number;
  onSelect: (item: MentionCandidate) => void;
}

/** "@" menu above a channel's input: server members to mention (same style as the / commands). */
export function MentionMenu({ items, selectedIndex, onSelect }: MentionMenuProps) {
  const { t } = useTranslation();
  if (items.length === 0) return null;
  return (
    <div className="absolute bottom-full left-0 mb-2.5 w-full sm:w-[360px] max-w-[calc(100vw-32px)] z-50 pointer-events-auto">
      <div className="bg-[#151722]/98 border border-[#2e3449] backdrop-blur-xl shadow-[0_16px_50px_rgba(0,0,0,0.9)] clip-chamfer-sm overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        <div className="px-3.5 py-2 border-b border-[#262a39] bg-[#11131c] flex items-center justify-between text-[11px] font-mono text-[#717588] uppercase tracking-wider">
          <div className="flex items-center gap-1.5 text-[#00f59b]">
            <AtSign className="w-3.5 h-3.5" />
            <span className="font-bold">{t('mentionMenu.mentionAMember')}</span>
          </div>
          <span className="text-[10px] text-[#555869]">{t('mentionMenu.tabOrToConfirm')}</span>
        </div>
        <div className="p-1.5 space-y-1">
          {items.map((item, idx) => {
            const isSelected = idx === selectedIndex;
            return (
              <button
                key={item.id}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  onSelect(item);
                }}
                className={`w-full flex items-center gap-3 px-3 py-1.5 text-left transition-all cursor-pointer rounded-xs ${
                  isSelected
                    ? 'bg-[#00f59b]/15 border-l-2 border-[#00f59b] text-white shadow-[inset_0_0_12px_rgba(var(--theme-color-rgb,0,245,155),0.1)]'
                    : 'hover:bg-[#1f2230] text-[#a0a3b2] border-l-2 border-transparent'
                }`}
              >
                <div
                  className={`w-7 h-7 flex items-center justify-center rounded-xs shrink-0 font-mono text-xs font-bold ${
                    isSelected
                      ? 'bg-[#00f59b] text-black shadow-[0_0_12px_rgba(var(--theme-color-rgb,0,245,155),0.45)]'
                      : 'bg-[#222533] text-[#00f59b]'
                  }`}
                >
                  {item.name.charAt(0).toUpperCase()}
                </div>
                <span className="font-mono font-bold text-xs text-white truncate">{item.name}</span>
                <span className="font-mono text-[11px] text-[#555869]">#{item.discriminator}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
