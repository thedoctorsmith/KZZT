import React, {
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import {
  BarChart2,
  FileText,
  Loader2,
  Paperclip,
  Plus,
  Reply,
  Send,
  Swords,
  X,
} from 'lucide-react';
import { MAX_MESSAGE_LENGTH } from '@kzzt/shared';
import { isCaretInCodeBlock } from '../lib/codeBlock';
import type { useEmoticonSuggestion } from '../hooks/useEmoticonSuggestion';
import { ComposerPickerButtons, type PickerTab } from './ComposerPickerButtons';
import { EmojiGifPicker } from './EmojiGifPicker';
import { EmoticonSuggestion } from './EmoticonSuggestion';
import { SelfDestructTag } from './SelfDestructTag';
import { SlashCommandMenu, type SlashCommandItem } from './SlashCommandMenu';
import { Tooltip } from './Tooltip';
import { useTranslation } from 'react-i18next';

interface MessageComposerProps {
  inputRef: RefObject<HTMLTextAreaElement | null>;
  value: string;
  onChange: (e: ChangeEvent<HTMLTextAreaElement>) => void;
  onSend: (e: FormEvent) => void;
  /** "#general" or "@NAME", shown in the empty field */
  placeholderTarget: string;
  isUploading: boolean;
  /** Slow mode: seconds left before the next message (0 = can send) */
  slowmodeRemaining?: number;
  emoticon: ReturnType<typeof useEmoticonSuggestion>;

  picker: {
    isOpen: boolean;
    tab: PickerTab;
    setOpen: (open: boolean) => void;
    setTab: (tab: PickerTab) => void;
    onSelectEmoji: (emoji: string) => void;
    onSelectGif: (url: string) => void;
  };
  slash: {
    isOpen: boolean;
    setOpen: (open: boolean) => void;
    filter: string;
    commands: SlashCommandItem[];
    selectedIndex: number;
    setSelectedIndex: React.Dispatch<React.SetStateAction<number>>;
    onSelect: (cmd: SlashCommandItem) => void;
    isDm?: boolean;
  };
  file: {
    selected: File | null;
    previewUrl: string | null;
    inputRef: RefObject<HTMLInputElement | null>;
    onChoose: (e: ChangeEvent<HTMLInputElement>) => void;
    onRemove: () => void;
  };
  plusMenu: {
    isOpen: boolean;
    setOpen: (open: boolean) => void;
    ref: RefObject<HTMLDivElement | null>;
  };
  onCreatePoll: () => void;
  /** Channels only */
  onCreateArena?: () => void;
  selfDestructDuration: number | null;
  setSelfDestructDuration: (duration: number | null) => void;

  replyTarget: { id: string; authorName: string; content: string } | null;
  onCancelReply: () => void;
  onScrollToReply: (messageId: string) => void;

  /** ↑ in an empty field edits this message */
  findLastEditableId: () => string | undefined;
  onEditMessage: (messageId: string) => void;

  /** @mentions (channels only): menu, keyboard and highlighted names under the text */
  mentions?: {
    menu: ReactNode;
    handleKeyDown: (e: KeyboardEvent<HTMLTextAreaElement>) => boolean;
    ranges: { start: number; end: number }[];
    backdropRef: RefObject<HTMLDivElement | null>;
  };
  /** Shown instead of the reply banner and the form (DM not allowed) */
  blockedNotice?: ReactNode;
}

/** Message input shared by channels and private messages. */
export function MessageComposer({
  inputRef,
  value,
  onChange,
  onSend,
  placeholderTarget,
  isUploading,
  slowmodeRemaining = 0,
  emoticon,
  picker,
  slash,
  file,
  plusMenu,
  onCreatePoll,
  onCreateArena,
  selfDestructDuration,
  setSelfDestructDuration,
  replyTarget,
  onCancelReply,
  onScrollToReply,
  findLastEditableId,
  onEditMessage,
  mentions,
  blockedNotice,
}: MessageComposerProps) {
  const { t } = useTranslation();
  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (emoticon.handleKeyDown(e)) return;
    if (mentions?.handleKeyDown(e)) return;
    if (slash.isOpen && slash.commands.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        slash.setSelectedIndex((prev) => (prev + 1) % slash.commands.length);
        return;
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        slash.setSelectedIndex(
          (prev) => (prev - 1 + slash.commands.length) % slash.commands.length,
        );
        return;
      } else if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        const cmd = slash.commands[slash.selectedIndex] || slash.commands[0];
        if (cmd) {
          slash.onSelect(cmd);
        }
        return;
      } else if (e.key === 'Escape') {
        e.preventDefault();
        slash.setOpen(false);
        return;
      }
    }

    // ↑ in an empty field: edit your last message
    if (
      e.key === 'ArrowUp' &&
      !e.altKey &&
      !e.metaKey &&
      !e.ctrlKey &&
      !e.shiftKey &&
      value === ''
    ) {
      const lastId = findLastEditableId();
      if (lastId) {
        e.preventDefault();
        onEditMessage(lastId);
        return;
      }
    }

    // Enter alone (no Shift): send the message; inside a code frame, new line (Ctrl/Cmd + Enter sends)
    if (
      e.key === 'Enter' &&
      !e.shiftKey &&
      (e.ctrlKey || e.metaKey || !isCaretInCodeBlock(value, e.currentTarget.selectionStart))
    ) {
      e.preventDefault();
      onSend(e);
      return;
    }

    // Shift + Enter: the textarea's default behavior (new line)
    if (
      selfDestructDuration !== null &&
      value === '' &&
      (e.key === 'Backspace' || e.key === 'Delete')
    ) {
      e.preventDefault();
      setSelfDestructDuration(null);
    }
  };

  const textarea = (
    <textarea
      ref={inputRef}
      rows={1}
      maxLength={MAX_MESSAGE_LENGTH}
      value={value}
      onChange={onChange}
      onScroll={
        mentions
          ? (e) => {
              if (mentions.backdropRef.current)
                mentions.backdropRef.current.scrollTop = e.currentTarget.scrollTop;
            }
          : undefined
      }
      onKeyDown={handleKeyDown}
      onFocus={() => picker.setOpen(false)}
      onBlur={emoticon.dismiss}
      placeholder={
        slowmodeRemaining > 0
          ? t('messageComposer.slowModeSLeft', { slowmodeRemaining })
          : file.selected
            ? t('messageComposer.addACommentTo', { name: file.selected.name })
            : selfDestructDuration !== null
              ? t('messageComposer.ephemeralTransmissionS', { selfDestructDuration })
              : t('messageComposer.transmitTo', { placeholderTarget })
      }
      className={
        mentions
          ? `relative flex-1 bg-transparent text-base sm:text-sm placeholder-[#5a5d70] placeholder:truncate outline-none font-mono py-2.5 resize-none max-h-52 overflow-y-auto leading-normal chat-scrollbar ${
              mentions.ranges.length > 0 ? 'text-transparent caret-white' : 'text-white'
            }`
          : 'flex-1 bg-transparent text-base sm:text-sm text-white placeholder-[#5a5d70] placeholder:truncate outline-none font-mono py-2.5 resize-none max-h-52 overflow-y-auto leading-normal chat-scrollbar'
      }
    />
  );

  const plusItemClass =
    'w-full flex items-center gap-2.5 px-3 py-2 text-xs font-mono uppercase tracking-wider text-[#9ea1b2] hover:text-[#00f59b] hover:bg-[#00f59b]/10 border border-transparent hover:border-[#00f59b]/30 transition-all text-left cursor-pointer group';

  return (
    <div className="relative">
      {/* Emoji & GIPHY GIF popover */}
      <EmojiGifPicker
        isOpen={picker.isOpen}
        initialTab={picker.tab}
        onClose={() => picker.setOpen(false)}
        onSelectEmoji={picker.onSelectEmoji}
        onSelectGif={picker.onSelectGif}
      />

      {/* Slash commands menu */}
      {slash.isOpen && (
        <SlashCommandMenu
          filter={slash.filter}
          selectedIndex={slash.selectedIndex}
          onSelect={slash.onSelect}
          isDm={slash.isDm}
        />
      )}

      {/* @name mention menu */}
      {!slash.isOpen && mentions?.menu}

      {/* Text smiley typed ("<3"): emoji suggestion above it */}
      <EmoticonSuggestion
        inputRef={inputRef}
        suggestion={emoticon.suggestion}
        onAccept={emoticon.accept}
      />

      {/* Preview of the selected file before sending */}
      {file.selected && (
        <div className="mb-2 p-2 border border-[#00f59b]/40 bg-[#1a1d29] inline-flex items-center gap-3 animate-in fade-in slide-in-from-bottom-2">
          {file.previewUrl ? (
            <img
              src={file.previewUrl}
              alt={t('messageComposer.preview')}
              className="w-10 h-10 object-cover border border-[#2e3449]"
            />
          ) : (
            <FileText className="w-7 h-7 text-[#00f59b]" />
          )}
          <div className="leading-tight">
            <p className="font-mono text-xs font-bold text-white truncate max-w-xs">
              {file.selected.name}
            </p>
            <p className="font-mono text-[9px] text-[#00f59b]">
              {(file.selected.size / 1024).toFixed(1)} {t('messageComposer.kbReadyToTransmit')}
            </p>
          </div>
          <button
            type="button"
            onClick={file.onRemove}
            className="p-1 text-[#636677] hover:text-rose-400 hover:bg-rose-500/10 transition ml-2 cursor-pointer touch-manipulation"
            title={t('messageComposer.removeTheAttachment')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {blockedNotice ?? (
        <>
          {/* Reply banner */}
          {replyTarget && (
            <div
              onClick={() => onScrollToReply(replyTarget.id)}
              className="px-3 py-1.5 bg-[#141622] hover:bg-[#1a1e2d] border-t border-x border-[#2e3449] border-t-[#00f59b] flex items-center justify-between text-xs font-mono animate-in fade-in duration-150 cursor-pointer select-none transition-colors group/replybar"
            >
              <div className="flex items-center gap-2 min-w-0">
                <Reply className="w-3.5 h-3.5 text-[#00f59b] shrink-0 group-hover/replybar:scale-110 transition-transform" />
                <span className="text-[#8e92a4] shrink-0">{t('messageComposer.replyingTo')}</span>
                <span className="text-[#00f59b] font-bold shrink-0">@{replyTarget.authorName}</span>
                <span className="text-[#a0a3b2] truncate italic max-w-sm">
                  "{replyTarget.content}"
                </span>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onCancelReply();
                }}
                className="p-1 text-[#717588] hover:text-white transition cursor-pointer shrink-0 ml-2 touch-manipulation"
                title={t('messageComposer.cancelTheReply')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          <form
            onSubmit={onSend}
            className={`relative border border-[#2e3449] focus-within:border-[#00f59b] bg-[#1b1e2a] p-1.5 sm:p-2 flex items-start gap-2 sm:gap-3 transition-all focus-within:shadow-[0_0_16px_rgba(var(--theme-color-rgb,0,245,155),0.15)] ${
              replyTarget ? 'border-t-0' : ''
            }`}
          >
            {/* Hidden file input */}
            <input
              type="file"
              ref={file.inputRef}
              onChange={file.onChoose}
              accept="image/png,image/jpeg,image/webp,image/gif,.pdf,.txt"
              className="hidden"
            />

            <div className="relative shrink-0">
              <Tooltip position="top" content={t('messageComposer.addCreate')}>
                <button
                  type="button"
                  onClick={() => plusMenu.setOpen(!plusMenu.isOpen)}
                  className={`w-11 h-11 flex items-center justify-center transition cursor-pointer touch-manipulation ${
                    plusMenu.isOpen || file.selected
                      ? 'text-[#00f59b] bg-[#00f59b]/10 border border-[#00f59b]/40 shadow-[0_0_8px_rgba(var(--theme-color-rgb,0,245,155),0.2)]'
                      : 'text-[#717588] hover:text-[#00f59b]'
                  }`}
                >
                  <Plus
                    className={`w-5 h-5 transition-transform duration-200 ${plusMenu.isOpen ? 'rotate-45 text-[#00f59b]' : ''}`}
                  />
                </button>
              </Tooltip>

              {/* "+" popover */}
              {plusMenu.isOpen && (
                <div
                  ref={plusMenu.ref}
                  className="absolute bottom-full left-0 mb-2.5 z-40 w-56 bg-[#1a1d29] border border-[#2c3144] shadow-[0_15px_40px_rgba(0,0,0,0.85)] p-1.5 animate-tooltip"
                >
                  {/* Small neon top accent */}
                  <div className="absolute top-0 inset-x-0 h-[2px] bg-gradient-to-r from-transparent via-[#00f59b] to-transparent" />

                  <button
                    type="button"
                    onClick={() => {
                      plusMenu.setOpen(false);
                      file.inputRef.current?.click();
                    }}
                    className={plusItemClass}
                  >
                    <Paperclip className="w-4 h-4 text-[#00f59b] shrink-0 transition-transform group-hover:scale-110" />
                    <span className="font-semibold tracking-wide">
                      {t('messageComposer.addAFile')}
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={selfDestructDuration !== null}
                    onClick={() => {
                      if (selfDestructDuration !== null) return;
                      plusMenu.setOpen(false);
                      onCreatePoll();
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-mono uppercase tracking-wider transition-all text-left ${
                      selfDestructDuration !== null
                        ? 'opacity-40 cursor-not-allowed text-[#5e6274]'
                        : 'text-[#9ea1b2] hover:text-[#00f59b] hover:bg-[#00f59b]/10 border border-transparent hover:border-[#00f59b]/30 cursor-pointer group'
                    }`}
                    title={
                      selfDestructDuration !== null
                        ? t('messageComposer.aPollCannotBeCreated')
                        : undefined
                    }
                  >
                    <BarChart2
                      className={`w-4 h-4 shrink-0 transition-transform ${selfDestructDuration !== null ? 'text-[#5e6274]' : 'text-[#00f59b] group-hover:scale-110'}`}
                    />
                    <span className="font-semibold tracking-wide">
                      {t('messageComposer.createAPoll')}
                    </span>
                  </button>
                  {onCreateArena && (
                    <button
                      type="button"
                      onClick={() => {
                        plusMenu.setOpen(false);
                        onCreateArena();
                      }}
                      className={plusItemClass}
                    >
                      <Swords className="w-4 h-4 text-[#00f59b] shrink-0 transition-transform group-hover:scale-110" />
                      <span className="font-semibold tracking-wide">
                        {t('messageComposer.arenaChallenge')}
                      </span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Self-destruct command tag */}
            {selfDestructDuration !== null && (
              <div className="shrink-0 self-start mt-1.5">
                <SelfDestructTag
                  duration={selfDestructDuration}
                  onChangeDuration={setSelfDestructDuration}
                  onRemove={() => setSelfDestructDuration(null)}
                />
              </div>
            )}

            {mentions ? (
              <div className="relative flex-1 min-w-0 flex">
                {/* @NAME tag layer: same text, same layout, under the field whose text is transparent */}
                {mentions.ranges.length > 0 && (
                  <div
                    ref={mentions.backdropRef}
                    aria-hidden
                    className="absolute inset-0 text-base sm:text-sm text-white font-mono py-2.5 leading-normal overflow-y-auto chat-scrollbar whitespace-pre-wrap break-words pointer-events-none"
                  >
                    {mentions.ranges.map((r, idx) => (
                      <React.Fragment key={r.start}>
                        {value.slice(idx === 0 ? 0 : mentions.ranges[idx - 1]!.end, r.start)}
                        <span className="rounded-xs bg-[#00f59b]/15 text-[#00f59b] shadow-[0_0_0_2px_rgba(var(--theme-color-rgb,0,245,155),0.15)]">
                          {value.slice(r.start, r.end)}
                        </span>
                      </React.Fragment>
                    ))}
                    {/* Trailing space: an empty line at the end of the text keeps its height */}
                    {value.slice(mentions.ranges[mentions.ranges.length - 1]!.end)}{' '}
                  </div>
                )}
                {textarea}
              </div>
            ) : (
              textarea
            )}

            {value.length > 2000 && (
              <span
                className={`font-mono text-[10px] px-2 py-1 border shrink-0 transition-colors self-start mt-2 ${
                  value.length >= MAX_MESSAGE_LENGTH
                    ? 'text-rose-400 border-rose-500/60 bg-rose-500/10 font-bold animate-pulse'
                    : value.length >= 2700
                      ? 'text-amber-400 border-amber-500/50 bg-amber-500/10'
                      : 'text-[#8e92a4] border-[#2c3144] bg-[#161824]'
                }`}
                title={t('messageComposer.characters', {
                  length: value.length,
                  MAX_MESSAGE_LENGTH,
                })}
              >
                {MAX_MESSAGE_LENGTH - value.length}
              </span>
            )}

            <ComposerPickerButtons
              isOpen={picker.isOpen}
              tab={picker.tab}
              onToggle={(tab) => {
                if (picker.isOpen && picker.tab === tab) return picker.setOpen(false);
                inputRef.current?.blur();
                picker.setTab(tab);
                picker.setOpen(true);
              }}
            />

            {slowmodeRemaining > 0 ? (
              <Tooltip position="top" content={t('messageComposer.slowModeOneMessagePer')}>
                <span
                  role="timer"
                  aria-label={t('messageComposer.slowModeSecondsLeft', { slowmodeRemaining })}
                  className="clip-chamfer-sm border border-[#2c3144] bg-[#1f2331] text-[#00f59b] font-mono font-bold text-xs w-11 h-11 flex items-center justify-center shrink-0"
                >
                  {slowmodeRemaining}
                </span>
              </Tooltip>
            ) : (
              <Tooltip position="top" content={t('messageComposer.sendTheMessageEnterShift')}>
                <button
                  type="submit"
                  disabled={isUploading || (!value.trim() && !file.selected)}
                  className="clip-chamfer-sm bg-[#00f59b] hover:bg-white text-black font-['Space_Grotesk'] font-bold text-xs uppercase w-11 h-11 transition-all neon-glow disabled:opacity-30 disabled:pointer-events-none cursor-pointer flex items-center justify-center shrink-0 touch-manipulation"
                  aria-label={t('messageComposer.send')}
                >
                  {isUploading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                </button>
              </Tooltip>
            )}
          </form>
        </>
      )}
    </div>
  );
}
