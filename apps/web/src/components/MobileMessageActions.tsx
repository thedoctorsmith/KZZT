import { Flag, Pencil, Pin, PinOff, Reply, Smile, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export interface AnchorRect {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/**
 * A message's actions, always visible on phones (no hover): react, reply, edit (own
 * messages), pin, then delete (own messages) or report (others'). Hidden from md up.
 */
export function MobileMessageActions({
  onReact,
  onReply,
  onEdit,
  onPin,
  isPinned = false,
  onDelete,
  onReport,
}: {
  onReact: (anchor: AnchorRect) => void;
  onReply: () => void;
  onEdit?: () => void;
  onPin?: () => void;
  isPinned?: boolean;
  onDelete?: () => void;
  onReport?: () => void;
}) {
  const { t } = useTranslation();
  const btn =
    'w-9 h-9 flex items-center justify-center text-[#8e92a4] transition cursor-pointer touch-manipulation';
  return (
    <div
      className="md:hidden flex items-center -mr-1.5 -mt-1 shrink-0"
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          onReact({ top: r.top, right: r.right, bottom: r.bottom, left: r.left });
        }}
        className={`${btn} hover:text-[#00f59b]`}
        title={t('messageRow.addAReaction')}
      >
        <Smile className="w-4 h-4" />
      </button>
      <button
        type="button"
        onClick={onReply}
        className={`${btn} hover:text-[#00f59b]`}
        title={t('messageRow.reply')}
      >
        <Reply className="w-4 h-4" />
      </button>
      {onEdit && (
        <button
          type="button"
          onClick={onEdit}
          className={`${btn} hover:text-[#00f59b]`}
          title={t('messageRow.edit')}
        >
          <Pencil className="w-4 h-4" />
        </button>
      )}
      {onPin && (
        <button
          type="button"
          onClick={onPin}
          className={`${btn} hover:text-[#00f59b] ${isPinned ? 'text-[#00f59b]!' : ''}`}
          title={isPinned ? t('messagePanel.unpin') : t('messageRow.pin')}
        >
          {isPinned ? <PinOff className="w-4 h-4" /> : <Pin className="w-4 h-4" />}
        </button>
      )}
      {onDelete ? (
        <button
          type="button"
          onClick={onDelete}
          className={`${btn} hover:text-rose-400`}
          title={t('messageRow.delete')}
        >
          <Trash2 className="w-4 h-4" />
        </button>
      ) : onReport ? (
        <button
          type="button"
          onClick={onReport}
          className={`${btn} hover:text-amber-400`}
          title={t('messageRow.reportTheMessage')}
        >
          <Flag className="w-4 h-4" />
        </button>
      ) : null}
    </div>
  );
}
