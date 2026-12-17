import { useEffect, useRef, useState } from 'react';
import { MAX_MESSAGE_LENGTH, MENTION_TOKEN_REGEX } from '@kzzt/shared';
import { encodeMentions, type MentionCandidate } from '../lib/mentions';
import { useAutoGrowTextarea } from '../hooks/useAutoGrowTextarea';
import { useTranslation } from 'react-i18next';
import i18n from '../i18n';

/**
 * Editing a message in place: Enter saves, Escape cancels, Shift+Enter adds a line break.
 * <@id> mentions show as "@NAME" while typing and are encoded again on save.
 */
export function MessageEditForm({
  content,
  nameOf,
  candidates = [],
  onSave,
  onCancel,
}: {
  content: string;
  nameOf?: (userId: string) => string | undefined;
  candidates?: MentionCandidate[];
  onSave: (content: string) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  // Mentions already present: "@NAME" → id, to find them even if two members share the same name
  const [{ initial, picked }] = useState(() => {
    const names = new Map<string, string>();
    const text = content.replace(MENTION_TOKEN_REGEX, (token, id: string) => {
      const name = nameOf?.(id);
      if (!name) return token;
      names.set(name, id);
      return `@${name}`;
    });
    return { initial: text, picked: names };
  });
  const [value, setValue] = useState(initial);
  const ref = useRef<HTMLTextAreaElement>(null);
  useAutoGrowTextarea(ref, value);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    el.setSelectionRange(el.value.length, el.value.length);
    // Last message edited with ↑: the input area must stay fully visible
    el.closest('[id^="message-"]')?.scrollIntoView({ block: 'nearest' });
  }, []);

  const save = () => {
    const text = value.trim();
    if (!text || text === initial.trim()) return onCancel();
    onSave(encodeMentions(text, picked, candidates));
  };

  return (
    <div className="pt-0.5" onClick={(e) => e.stopPropagation()}>
      <textarea
        ref={ref}
        rows={1}
        maxLength={MAX_MESSAGE_LENGTH}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            onCancel();
          } else if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            save();
          }
        }}
        aria-label={t('messageEditForm.editTheMessage')}
        className="w-full resize-none bg-[#11131b] border border-[#2e3449] focus:border-[#00f59b] outline-none px-3 py-2 text-sm text-[#e1e3e8] leading-relaxed chat-scrollbar"
      />
      <div className="mt-1 font-mono text-[10px] text-[#717588]">
        {t('messageEditForm.escTo')}{' '}
        <button
          type="button"
          onClick={onCancel}
          className="text-[#00f59b] hover:underline cursor-pointer"
        >
          {t('messageEditForm.cancel')}
        </button>{' '}
        {t('messageEditForm.enterTo')}{' '}
        <button
          type="button"
          onClick={save}
          className="text-[#00f59b] hover:underline cursor-pointer"
        >
          {t('messageEditForm.save')}
        </button>
      </div>
    </div>
  );
}

/** "(modifié)" label after a message's text, with the date on hover. */
export function EditedMark({ at }: { at: string }) {
  const { t } = useTranslation();
  const date = new Date(at);
  return (
    <span
      className="ml-1 font-mono text-[10px] text-[#717588] select-none whitespace-nowrap"
      title={t('messageEditForm.editedAt', {
        date: date.toLocaleDateString(i18n.language),
        time: date.toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' }),
      })}
    >
      {t('messageEditForm.edited')}
    </span>
  );
}
