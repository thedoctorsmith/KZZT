import { Activity, AtSign, Flame, Heart, History, Reply } from 'lucide-react';
import type { WhileAwayItem, WhileAwaySummary } from '@kzzt/shared';
import { formatMessageTimestamp } from '../lib/formatTime';
import i18n from '../i18n';
import { useTranslation } from 'react-i18next';

const ICONS: Record<WhileAwayItem['kind'], typeof Reply> = {
  mention: AtSign,
  reply: Reply,
  reactions: Heart,
  hot: Flame,
  peak: Activity,
};

function itemTitle(item: WhileAwayItem): string {
  switch (item.kind) {
    case 'mention':
      return i18n.t('whileAway.mention', { authorName: item.authorName });
    case 'reply':
      return i18n.t('whileAway.reply', { authorName: item.authorName });
    case 'reactions':
      return i18n.t('whileAway.reactions', { count: item.count });
    case 'hot':
      return i18n.t('whileAway.hot', { count: item.count });
    case 'peak':
      return i18n.t('whileAway.peak', {
        messages: i18n.t('whileAway.messages', { count: item.count }),
        people: i18n.t('whileAway.people', { count: item.people }),
      });
  }
}

function itemExcerpt(item: WhileAwayItem): string | null {
  if (item.kind === 'reactions') return null;
  const text =
    item.excerpt === null
      ? i18n.t('whileAway.ephemeral')
      : item.excerpt || i18n.t('whileAway.fileOrGif');
  return item.kind === 'reply' || item.kind === 'mention' ? text : `${item.authorName} : ${text}`;
}

interface Props {
  summary: WhileAwaySummary;
  onJump: (messageId: string) => void;
  onClose: () => void;
}

/** "Pendant ton absence": notable moments in the channel since the last visit, at the top of the chat. */
export function WhileAwayPanel({ summary, onJump, onClose }: Props) {
  const { t } = useTranslation();
  return (
    <div className="relative shrink-0 mx-2.5 mt-2 mb-1 sm:mx-3 border border-[#00f59b]/50 bg-[#151a24] shadow-[0_0_18px_rgba(var(--theme-color-rgb,0,245,155),0.2)] p-3 animate-in fade-in duration-200">
      <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-[#00f59b] to-transparent" />
      <div className="flex items-center justify-between gap-3 mb-2">
        <div className="flex items-center gap-2 font-mono text-xs text-[#00f59b] uppercase min-w-0">
          <History className="w-4 h-4 shrink-0" />
          <span className="truncate">{t('whileAwayPanel.whileYouWereAway')}</span>
          {summary.since && (
            <span className="hidden sm:inline shrink-0 normal-case text-[10px] text-[#555869]">
              {t('whileAwayPanel.since')} {formatMessageTimestamp(summary.since)}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="shrink-0 font-mono text-[11px] uppercase tracking-wider text-[#737686] hover:text-white transition cursor-pointer"
        >
          {t('shortcutsHelp.close')}
        </button>
      </div>

      <div className="space-y-1">
        {summary.items.map((item, idx) => {
          const Icon = ICONS[item.kind];
          const excerpt = itemExcerpt(item);
          const body = (
            <>
              <div className="w-7 h-7 flex items-center justify-center rounded-xs shrink-0 bg-[#222533] text-[#00f59b] group-hover:bg-[#00f59b] group-hover:text-black transition-colors">
                <Icon className="w-3.5 h-3.5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-mono text-xs font-bold text-white truncate">{itemTitle(item)}</p>
                {excerpt && (
                  <p className="font-mono text-[11px] text-[#717588] truncate">{excerpt}</p>
                )}
              </div>
              {item.messageId && (
                <span className="shrink-0 font-mono text-[10px] text-[#555869]">
                  {formatMessageTimestamp(item.at)}
                </span>
              )}
            </>
          );
          return item.messageId ? (
            <button
              key={`${item.kind}-${item.messageId}`}
              type="button"
              onClick={() => onJump(item.messageId!)}
              className="group w-full flex items-center gap-3 px-2.5 py-1.5 text-left border-l-2 border-transparent hover:border-[#00f59b] hover:bg-[#1f2230] rounded-xs transition-all cursor-pointer"
            >
              {body}
            </button>
          ) : (
            <div
              key={`${item.kind}-${idx}`}
              className="w-full flex items-center gap-3 px-2.5 py-1.5 border-l-2 border-transparent"
            >
              {body}
            </div>
          );
        })}
      </div>
    </div>
  );
}
