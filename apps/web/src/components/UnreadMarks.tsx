import i18n from '../i18n';
import { useTranslation } from 'react-i18next';
/** Unread dot (green). */
export function UnreadDot() {
  const { t } = useTranslation();
  return (
    <span
      className="w-1.5 h-1.5 rounded-full bg-[#00f59b] shadow-[0_0_6px_#00f59b] shrink-0"
      aria-label={t('unreadMarks.unread')}
    />
  );
}

/** Unread mentions: pink dot, like unread private messages. */
export function MentionBadge({ count }: { count: number }) {
  return (
    <span
      className="min-w-4.5 h-4.5 px-1 rounded-full bg-rose-500 text-white font-mono text-[10px] font-bold flex items-center justify-center shadow-[0_0_8px_rgba(244,63,94,0.6)] shrink-0"
      aria-label={i18n.t('unreadMarks.mentions', { count })}
    >
      {count > 99 ? '99+' : count}
    </span>
  );
}

/** Mention badge if there are unread mentions, otherwise the unread dot; nothing if read. */
export function UnreadMark({ mentions }: { mentions: number | undefined }) {
  if (mentions === undefined) return null;
  return mentions > 0 ? <MentionBadge count={mentions} /> : <UnreadDot />;
}
