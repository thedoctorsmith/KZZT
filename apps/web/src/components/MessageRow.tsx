import type { MouseEvent, ReactNode, RefObject } from 'react';
import {
  Ban,
  Copy,
  Download,
  FileText,
  Flag,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Reply,
  Smile,
  Trash2,
} from 'lucide-react';
import { mentionsToText, type DirectMessage } from '@kzzt/shared';
import { getAvatarUrl, getMediaUrl } from '../lib/api';
import { copyToClipboard } from '../lib/clipboard';
import { formatMessageTimestamp } from '../lib/formatTime';
import type { MentionCandidate } from '../lib/mentions';
import { AvatarFrame } from './AvatarFrame';
import type { ContextMenuItem } from './ContextMenu';
import { FormattedMessageText } from './FormattedMessageText';
import { JammedMediaMask, JammedPollMask } from './JammedMasks';
import { JammedText } from './JammedText';
import { MessageEditForm } from './MessageEditForm';
import { MobileMessageActions, type AnchorRect } from './MobileMessageActions';
import { PollCard } from './PollCard';
import { SelfDestructMessage } from './SelfDestructMessage';
import { useTranslation } from 'react-i18next';

/** What a channel message and a private message have in common. */
export type RowMessage = Pick<
  DirectMessage,
  | 'id'
  | 'content'
  | 'attachments'
  | 'replyTo'
  | 'reactions'
  | 'poll'
  | 'selfDestruct'
  | 'createdAt'
  | 'updatedAt'
>;

interface MessageRowProps {
  msg: RowMessage;
  /** Author, with the avatar already resolved by the caller */
  author: { id: string; username: string; avatarUrl?: string | null };
  currentUserId?: string;
  isOwn: boolean;
  isEditing: boolean;
  isSelectedForReaction: boolean;
  isDissolving: boolean;
  isJammed: boolean;
  isMentioned?: boolean;
  isPinned?: boolean;
  /** Private conversation (changes the self-destruct wording) */
  isDirect?: boolean;
  recentEmojis: string[];
  canEdit: boolean;
  deleteTitle: string;
  /** Resolves mention ids to names (for "Copy text") */
  nameOf: (userId: string) => string | undefined;
  /** Mention support while editing (channels only) */
  editMentions?: {
    nameOf: (userId: string) => string | undefined;
    candidates: MentionCandidate[];
  };
  /** Arena challenge card: replaces the text */
  arena?: ReactNode;
  scrollContainerRef: RefObject<HTMLDivElement | null>;
  openMenu: (e: MouseEvent, items: ContextMenuItem[]) => void;
  onOpenReactions: (anchorRect: AnchorRect) => void;
  onToggleReaction: (emoji: string) => void;
  onReply: () => void;
  onEdit: () => void;
  onSaveEdit: (content: string) => void;
  onCancelEdit: () => void;
  onTogglePin?: () => void;
  onReport?: () => void;
  onDelete?: () => void;
  onOpenAuthor: () => void;
  onAuthorContextMenu?: (e: MouseEvent) => void;
  onScrollToReply: (messageId: string) => void;
  onOpenImage: (url: string) => void;
  onRevealSelfDestruct: () => void;
  onDissolved: () => void;
  onVotePoll: (optionIds: string[], clear?: boolean) => void;
}

/** One message in a channel or a private conversation. */
export function MessageRow({
  msg,
  author,
  currentUserId,
  isOwn,
  isEditing,
  isSelectedForReaction,
  isDissolving,
  isJammed,
  isMentioned = false,
  isPinned = false,
  isDirect,
  recentEmojis,
  canEdit,
  deleteTitle,
  nameOf,
  editMentions,
  arena,
  scrollContainerRef,
  openMenu,
  onOpenReactions,
  onToggleReaction,
  onReply,
  onEdit,
  onSaveEdit,
  onCancelEdit,
  onTogglePin,
  onReport,
  onDelete,
  onOpenAuthor,
  onAuthorContextMenu,
  onScrollToReply,
  onOpenImage,
  onRevealSelfDestruct,
  onDissolved,
  onVotePoll,
}: MessageRowProps) {
  const { t } = useTranslation();
  const openMessageMenu = (e: MouseEvent) => {
    const text = mentionsToText(msg.content, nameOf);
    const items: ContextMenuItem[] = [
      { label: t('messageRow.reply'), icon: Reply, onSelect: onReply },
      {
        label: t('messageRow.react'),
        icon: Smile,
        onSelect: () =>
          onOpenReactions({
            top: e.clientY,
            right: e.clientX,
            bottom: e.clientY,
            left: e.clientX,
          }),
      },
    ];
    // Scrambled conversation: nothing of its content leaves through the menu
    if (text && !isJammed && !msg.selfDestruct)
      items.push({
        label: t('messageRow.copyText'),
        icon: Copy,
        onSelect: () => void copyToClipboard(text),
      });
    if (canEdit) items.push({ label: t('messageRow.edit'), icon: Pencil, onSelect: onEdit });
    if (onTogglePin)
      items.push({
        label: isPinned ? t('messagePanel.unpin') : t('messageRow.pin'),
        icon: isPinned ? PinOff : Pin,
        onSelect: onTogglePin,
      });
    if (onReport)
      items.push({
        label: t('messageRow.report'),
        icon: Flag,
        tone: 'warning',
        onSelect: onReport,
      });
    if (onDelete)
      items.push({
        label: t('messageRow.delete'),
        icon: Trash2,
        tone: 'danger',
        onSelect: onDelete,
      });
    openMenu(e, items);
  };

  const pollNode =
    msg.poll &&
    (isJammed ? (
      <JammedPollMask />
    ) : (
      <PollCard
        messageId={msg.id}
        poll={msg.poll}
        currentUserId={currentUserId || ''}
        onVote={onVotePoll}
      />
    ));

  const attachmentList =
    msg.attachments && msg.attachments.length > 0 ? (
      <div className="space-y-2 pt-1">
        {msg.attachments.map((att) => {
          const isImage = att.mimeType.startsWith('image/');

          if (isImage) {
            const isGif =
              att.mimeType === 'image/gif' ||
              att.filename === 'giphy.gif' ||
              att.url.toLowerCase().endsWith('.gif') ||
              att.url.includes('giphy.com');
            return (
              <div key={att.id || att.url} className="inline-block max-w-md">
                <div
                  data-media-url={att.url}
                  onClick={() => onOpenImage(att.url)}
                  className="group/img relative border border-[#2e3449] hover:border-[#00f59b] overflow-hidden bg-[#1e2230] cursor-pointer transition-all hover:shadow-[0_0_20px_rgba(var(--theme-color-rgb,0,245,155),0.2)]"
                >
                  <img
                    src={getMediaUrl(att.url)}
                    alt={att.filename}
                    onLoad={() => {
                      const container = scrollContainerRef.current;
                      if (container) {
                        const isNearBottom =
                          container.scrollHeight - container.scrollTop - container.clientHeight <
                          400;
                        if (isNearBottom || isOwn) {
                          container.scrollTop = container.scrollHeight;
                        }
                      }
                    }}
                    className="max-h-80 w-auto max-w-full object-contain block transition-transform duration-300 group-hover/img:scale-[1.01]"
                  />
                  {!isGif && (
                    <div className="absolute bottom-0 inset-x-0 bg-black/75 backdrop-blur-xs px-2 py-1 flex items-center justify-between gap-2 text-[10px] font-mono text-[#a0a3b2]">
                      <span className="truncate max-w-[50%]" title={att.filename}>
                        {att.filename}
                      </span>
                      <span className="text-[#00f59b] font-bold shrink-0 whitespace-nowrap">
                        {`${(att.fileSize / 1024).toFixed(1)} KB`}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            );
          }

          // Other document type (PDF, TXT, etc.)
          return (
            <div
              key={att.id || att.url}
              className="inline-flex items-center gap-3 border border-[#2e3449] bg-[#1e2230] hover:border-[#00f59b] p-3 transition-all"
            >
              <FileText className="w-6 h-6 text-[#00f59b] shrink-0" />
              <div className="min-w-0">
                <p className="font-mono text-xs font-bold text-white truncate max-w-xs">
                  {att.filename}
                </p>
                <p className="font-mono text-[9px] text-[#717588] uppercase">
                  {att.mimeType} // {(att.fileSize / 1024).toFixed(1)} KB
                </p>
              </div>
              <a
                href={att.url}
                download={att.filename}
                target="_blank"
                rel="noreferrer"
                className="p-1.5 border border-[#2e3449] hover:border-[#00f59b] text-[#7a7d8d] hover:text-[#00f59b] transition ml-2"
                title={t('messageRow.download')}
              >
                <Download className="w-3.5 h-3.5" />
              </a>
            </div>
          );
        })}
      </div>
    ) : null;

  const actionButtonClass =
    'w-8 h-8 sm:w-7 sm:h-7 flex items-center justify-center text-[#8e92a4] transition cursor-pointer touch-manipulation';

  return (
    <div
      id={`message-${msg.id}`}
      onContextMenu={openMessageMenu}
      className={`relative flex flex-col py-1.5 px-2.5 sm:py-1.5 sm:px-3 border transition-all group ${
        isDissolving
          ? 'animate-message-delete-glitch pointer-events-none'
          : isSelectedForReaction
            ? 'border-[#2e3449] bg-[#1e212d]'
            : isMentioned
              ? 'border-transparent bg-[#00f59b]/[0.07] shadow-[inset_2px_0_0_#00f59b] hover:bg-[#00f59b]/10'
              : 'border-transparent hover:border-[#2e3449] hover:bg-[#1e212d]'
      }`}
    >
      {/* Action bar on hover / shown on tap on mobile */}
      <div
        onClick={(e) => e.stopPropagation()}
        className={`absolute -top-3.5 right-2 sm:right-3 z-20 items-center bg-[#181b26] border border-[#2e3449] shadow-[0_4px_16px_rgba(0,0,0,0.6)] p-0.5 animate-in fade-in zoom-in-95 duration-100 ${
          isSelectedForReaction ? 'hidden md:flex' : 'hidden md:group-hover:flex'
        }`}
      >
        {/* Last 3 emojis */}
        {recentEmojis.slice(0, 3).map((emoji) => (
          <button
            key={emoji}
            type="button"
            onClick={() => onToggleReaction(emoji)}
            className="h-8 px-2.5 sm:h-8 sm:px-2 hover:bg-[#252a3b] transition text-xl sm:text-[19px] leading-none cursor-pointer touch-manipulation flex items-center justify-center rounded-sm hover:scale-115 active:scale-125"
            title={t('messageRow.reactWith', { emoji })}
          >
            {emoji}
          </button>
        ))}

        {/* Divider */}
        <div className="w-[1px] h-5 bg-[#2e3449] mx-1" />

        {/* Open emojis button */}
        <button
          type="button"
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            onOpenReactions({
              top: rect.top,
              right: rect.right,
              bottom: rect.bottom,
              left: rect.left,
            });
          }}
          className={`w-8 h-8 sm:w-8 sm:h-8 flex items-center justify-center transition cursor-pointer touch-manipulation rounded-sm ${
            isSelectedForReaction
              ? 'text-[#00f59b] bg-[#252a3b]'
              : 'text-[#8e92a4] hover:text-[#00f59b] hover:bg-[#252a3b]'
          }`}
          title={t('messageRow.addAReaction')}
        >
          <Smile className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onReply}
          className={`${actionButtonClass} hover:text-[#00f59b] hover:bg-[#252a3b]`}
          title={t('messageRow.reply')}
        >
          <Reply className="w-4 h-4" />
        </button>

        {canEdit && (
          <button
            type="button"
            onClick={onEdit}
            className={`${actionButtonClass} hover:text-[#00f59b] hover:bg-[#252a3b]`}
            title={t('messageRow.edit')}
          >
            <Pencil className="w-4 h-4" />
          </button>
        )}

        {onTogglePin && (
          <button
            type="button"
            onClick={onTogglePin}
            className={`${actionButtonClass} hover:text-[#00f59b] hover:bg-[#252a3b]`}
            title={isPinned ? t('messagePanel.unpin') : t('messageRow.pin')}
          >
            {isPinned ? <PinOff className="w-4 h-4" /> : <Pin className="w-4 h-4" />}
          </button>
        )}

        {onReport && (
          <button
            type="button"
            onClick={onReport}
            className={`${actionButtonClass} hover:text-amber-400 hover:bg-amber-400/10`}
            title={t('messageRow.reportTheMessage')}
          >
            <Flag className="w-4 h-4" />
          </button>
        )}

        {onDelete && (
          <button
            type="button"
            onClick={onDelete}
            className={`${actionButtonClass} hover:text-rose-400 hover:bg-rose-500/10`}
            title={deleteTitle}
          >
            <Trash2 className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Reply quote with a curved branch */}
      {msg.replyTo && (
        <div
          onClick={(e) => {
            e.stopPropagation();
            onScrollToReply(msg.replyTo!.id);
          }}
          className="flex items-center gap-2 mb-1.5 pl-4 text-xs font-mono text-[#8a8d9f] cursor-pointer transition-colors group/replycite select-none hover:text-white"
        >
          <div className="w-5 h-3.5 border-l-2 border-t-2 border-[#3e455f] group-hover/replycite:border-[#00f59b] rounded-tl-sm -mb-2 shrink-0 opacity-80 group-hover/replycite:opacity-100 transition-colors" />
          <span className="text-[#00f59b] group-hover/replycite:underline font-bold shrink-0">
            @{msg.replyTo.authorName}
          </span>
          <span className="text-[#8e92a4] group-hover/replycite:text-[#cfd2de] truncate max-w-lg italic">
            {isJammed ? (
              <JammedText
                text={msg.replyTo.content}
                glow={false}
                singleLine={true}
                className="text-[11px]"
              />
            ) : (
              `"${msg.replyTo.content}"`
            )}
          </span>
        </div>
      )}

      <div className="flex items-start justify-between gap-4">
        <div className="flex gap-3.5 min-w-0 flex-1">
          <div className="relative w-9 h-9 shrink-0 mt-0.5">
            <button
              type="button"
              onClick={onOpenAuthor}
              onContextMenu={onAuthorContextMenu}
              disabled={isOwn}
              aria-label={t('messageRow.sProfile', { username: author.username })}
              className="w-9 h-9 border border-[#2e3449] group-hover:border-[#00f59b] bg-[#222636] flex items-center justify-center font-['Space_Grotesk'] font-bold text-xs text-white overflow-hidden cursor-pointer disabled:cursor-default"
            >
              {author.avatarUrl ? (
                <img
                  src={getAvatarUrl(author.avatarUrl)}
                  alt={author.username}
                  className="w-full h-full object-cover"
                />
              ) : (
                author.username.charAt(0).toUpperCase()
              )}
            </button>
            <AvatarFrame userId={author.id} square />
          </div>

          <div className="flex-1 min-w-0 space-y-1">
            <div className="flex items-start md:items-baseline justify-between gap-2.5">
              <div className="flex flex-col md:flex-row md:items-baseline md:gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={onOpenAuthor}
                  onContextMenu={onAuthorContextMenu}
                  disabled={isOwn}
                  className="text-left font-['Space_Grotesk'] font-bold text-sm text-white tracking-wide uppercase enabled:hover:text-[#00f59b] transition cursor-pointer disabled:cursor-default truncate"
                >
                  {author.username}
                </button>
                <span className="font-mono text-[10px] text-[#717588] shrink-0">
                  {formatMessageTimestamp(msg.createdAt)}
                </span>
                {isPinned && (
                  <span
                    className="hidden md:inline-flex self-center text-[#00f59b]"
                    title={t('messageRow.pinnedMessage')}
                  >
                    <Pin className="w-3 h-3" />
                  </span>
                )}
              </div>
              <MobileMessageActions
                onReact={onOpenReactions}
                onReply={onReply}
                onEdit={canEdit ? onEdit : undefined}
                onPin={onTogglePin}
                isPinned={isPinned}
                onDelete={onDelete}
                onReport={onReport}
              />
            </div>

            {/* Text, polls and attachments (with self-destruct support) */}
            {msg.selfDestruct ? (
              <SelfDestructMessage
                selfDestruct={msg.selfDestruct}
                isOwn={isOwn}
                isDirect={isDirect}
                textContent={msg.content || undefined}
                isDissolving={isDissolving}
                onReveal={onRevealSelfDestruct}
                onDissolved={onDissolved}
                textNode={
                  msg.content ? (
                    <FormattedMessageText content={msg.content} isJammed={isJammed} />
                  ) : null
                }
                attachmentsNode={
                  isJammed && msg.attachments && msg.attachments.length > 0 ? (
                    <JammedMediaMask />
                  ) : (
                    attachmentList
                  )
                }
              >
                {pollNode}
              </SelfDestructMessage>
            ) : (
              <>
                {/* Message text (or its edit in progress) */}
                {isEditing ? (
                  <MessageEditForm
                    content={msg.content}
                    nameOf={editMentions?.nameOf}
                    candidates={editMentions?.candidates}
                    onSave={onSaveEdit}
                    onCancel={onCancelEdit}
                  />
                ) : (
                  msg.content &&
                  !arena && (
                    <FormattedMessageText
                      content={msg.content}
                      isJammed={isJammed}
                      editedAt={msg.updatedAt}
                    />
                  )
                )}

                {pollNode}

                {/* Arena challenge */}
                {arena && (isJammed ? <JammedPollMask /> : arena)}

                {attachmentList && (isJammed ? <JammedMediaMask /> : attachmentList)}
              </>
            )}

            {/* Reaction chips under the message */}
            {msg.reactions && msg.reactions.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                {msg.reactions.map((r) => {
                  const hasReacted = currentUserId ? r.users.includes(currentUserId) : false;
                  return (
                    <button
                      key={r.emoji}
                      type="button"
                      onClick={() => onToggleReaction(r.emoji)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 min-h-[30px] border text-xs font-mono transition-all cursor-pointer touch-manipulation ${
                        hasReacted
                          ? 'border-[#00f59b] bg-[#00f59b]/15 text-[#00f59b] shadow-[0_0_8px_rgba(var(--theme-color-rgb,0,245,155),0.25)]'
                          : 'border-[#2e3449] bg-[#1a1d29] text-[#a0a3b5] hover:border-[#3e455f] hover:text-white'
                      }`}
                      title={t('messageRow.reactionCount', { count: r.users.length })}
                    >
                      <span className="text-sm leading-none">{r.emoji}</span>
                      <span className="font-bold text-[11px]">{r.count}</span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    onOpenReactions({
                      top: rect.top,
                      right: rect.right,
                      bottom: rect.bottom,
                      left: rect.left,
                    });
                  }}
                  className="inline-flex items-center justify-center w-7 h-7 sm:w-6 sm:h-6 border border-[#2e3449] hover:border-[#00f59b] bg-[#1a1d29] text-[#717588] hover:text-[#00f59b] transition-all cursor-pointer touch-manipulation"
                  title={t('messageRow.addAReaction')}
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Message from a blocked user: hidden, can be shown on demand. */
export function BlockedMessageRow({ id, onReveal }: { id: string; onReveal: () => void }) {
  const { t } = useTranslation();
  return (
    <div
      id={`message-${id}`}
      className="flex items-center gap-2 py-1.5 px-2.5 sm:px-3 font-mono text-[11px] text-[#585c6e] select-none"
    >
      <Ban className="w-3.5 h-3.5 text-rose-400/70 shrink-0" />
      <span>{t('messageRow.messageFromABlockedUser')}</span>
      <button
        type="button"
        onClick={onReveal}
        className="text-[#00f59b] hover:underline uppercase cursor-pointer"
      >
        {t('common.show')}
      </button>
    </div>
  );
}
