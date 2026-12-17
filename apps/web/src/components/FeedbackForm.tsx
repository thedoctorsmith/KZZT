import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, AlertCircle, Loader2, Send } from 'lucide-react';
import {
  FEEDBACK_MESSAGE_MAX_LENGTH,
  FEEDBACK_TYPES,
  type FeedbackContext,
  type FeedbackType,
  type MyFeedbackItem,
} from '@kzzt/shared';
import { API_BASE_URL, fetchWithAuth } from '../lib/api';
import { CURRENT_APP_VERSION } from '../context/UpdateContext';
import { useTranslation } from 'react-i18next';
import i18n from '../i18n';

const PLACEHOLDERS: Record<FeedbackType, string> = {
  get BUG() {
    return i18n.t('feedbackForm.whatHappenedAndWhatYou');
  },
  get IDEA() {
    return i18n.t('feedbackForm.whatYouAreMissingOr');
  },
  get OTHER() {
    return i18n.t('feedbackForm.yourMessage');
  },
};

/** Desktop app or browser, and system: enough to reproduce a bug without asking. */
function describePlatform(): string {
  const app = (window as any).__TAURI_INTERNALS__
    ? i18n.t('feedbackForm.desktopApp')
    : 'Navigateur';
  const ua = navigator.userAgent;
  const os = /Android/.test(ua)
    ? 'Android'
    : /iPhone|iPad/.test(ua)
      ? 'iOS'
      : /Mac/.test(ua)
        ? 'macOS'
        : /Win/.test(ua)
          ? 'Windows'
          : /Linux/.test(ua)
            ? 'Linux'
            : i18n.t('feedbackForm.otherSystem');
  return `${app} · ${os}`;
}

/** Their feedback and the team's replies, signed "Équipe KZZT" (never an admin's name). */
function MyFeedbackList({ items }: { items: MyFeedbackItem[] }) {
  const { t } = useTranslation();
  if (items.length === 0) return null;
  return (
    <div className="mt-8">
      <div className="flex items-center gap-2 mb-2">
        <span className="font-mono text-[10px] uppercase tracking-wider text-[#00f59b]">
          {t('feedbackForm.myFeedback')}
        </span>
        <span className="flex-1 h-px bg-gradient-to-r from-[#00f59b]/40 to-transparent" />
      </div>
      <div className="divide-y divide-[#262a39] border-y border-[#262a39]">
        {items.map((f) => (
          <div key={f.id} className="py-3 space-y-2">
            <p className="font-mono text-[10px] uppercase text-[#717588]">
              {t(`feedbackTypes.${f.type}`)} ·{' '}
              {new Date(f.createdAt).toLocaleDateString(i18n.language)} ·{' '}
              <span className={f.status === 'DONE' ? 'text-[#00f59b]' : ''}>
                {f.status === 'DONE' ? t('feedbackForm.handled') : t('friendsView.pending')}
              </span>
            </p>
            <p className="text-xs text-[#c4c7d4] whitespace-pre-wrap break-words line-clamp-3">
              {f.message}
            </p>
            {f.reply && (
              <div className="border-l-2 border-[#00f59b] pl-3">
                <p className="font-mono text-[10px] uppercase tracking-wider text-[#00f59b] font-bold">
                  {t('feedbackForm.kzztTeam')}
                </p>
                <p className="text-xs text-white whitespace-pre-wrap break-words select-text">
                  {f.reply}
                </p>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/** "Signaler un problème" tab of the help: bug, idea or other, sent to the administration. */
export function FeedbackForm({
  screen,
  onRepliesSeen,
}: {
  screen: string;
  onRepliesSeen: () => void;
}) {
  const { t } = useTranslation();
  const [mine, setMine] = useState<MyFeedbackItem[]>([]);
  // Showing them marks the replies as read (on the server): the dot goes off
  const loadMine = useCallback(() => {
    fetchWithAuth(`${API_BASE_URL}/api/feedback/mine`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (Array.isArray(data)) {
          setMine(data);
          onRepliesSeen();
        }
      })
      .catch(() => {});
  }, [onRepliesSeen]);
  useEffect(() => loadMine(), [loadMine]);
  const [type, setType] = useState<FeedbackType>('BUG');
  const [message, setMessage] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const context: FeedbackContext = {
    version: CURRENT_APP_VERSION,
    platform: describePlatform(),
    screen,
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSending || message.trim().length < 5) return;
    setIsSending(true);
    setError(null);
    try {
      const res = await fetchWithAuth(`${API_BASE_URL}/api/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type, message: message.trim(), context }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || t('feedbackForm.couldNotSendTheFeedback'));
      setMessage('');
      setSent(true);
      loadMine();
    } catch (err: any) {
      setError(err.message || t('feedbackForm.couldNotSendTheFeedback'));
    } finally {
      setIsSending(false);
    }
  };

  if (sent) {
    return (
      <>
        <div className="py-6 flex flex-col items-center text-center gap-3">
          <CheckCircle2 className="w-8 h-8 text-[#00f59b]" />
          <p className="font-['Space_Grotesk'] font-bold text-white uppercase tracking-wide">
            {t('feedbackForm.thanksItHasBeenSent')}
          </p>
          <button
            type="button"
            onClick={() => setSent(false)}
            className="font-mono text-[11px] uppercase tracking-wider text-[#737686] hover:text-white transition cursor-pointer"
          >
            {t('feedbackForm.sendMoreFeedback')}
          </button>
        </div>
        <MyFeedbackList items={mine} />
      </>
    );
  }

  return (
    <>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div
          className="flex flex-wrap gap-1.5 font-mono text-xs"
          role="radiogroup"
          aria-label={t('feedbackForm.feedbackType')}
        >
          {FEEDBACK_TYPES.map((kind) => (
            <button
              key={kind}
              type="button"
              role="radio"
              aria-checked={type === kind}
              onClick={() => setType(kind)}
              className={`px-3 py-1.5 border uppercase transition cursor-pointer ${
                type === kind
                  ? 'border-[#00f59b] text-[#00f59b] bg-[#00f59b]/10 font-bold'
                  : 'border-[#2c3144] text-[#717588] hover:text-white'
              }`}
            >
              {t(`feedbackTypes.${kind}`)}
            </button>
          ))}
        </div>

        <div>
          <div className="flex justify-end mb-1.5">
            <span className="font-mono text-[10px] text-[#585b6a]">
              {message.length} / {FEEDBACK_MESSAGE_MAX_LENGTH}
            </span>
          </div>
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            maxLength={FEEDBACK_MESSAGE_MAX_LENGTH}
            rows={6}
            aria-label={t('feedbackForm.yourMessage2')}
            placeholder={PLACEHOLDERS[type]}
            className="w-full bg-[#141622] border border-[#2c3144] focus:border-[#00f59b] px-3.5 py-2.5 text-xs text-white placeholder-[#585b6a] outline-none transition font-mono resize-none focus:ring-1 focus:ring-[#00f59b]"
          />
        </div>

        {error && (
          <div className="flex items-center gap-2 border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-400 font-mono">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          <p className="flex-1 font-mono text-[10px] text-[#5c6074] leading-relaxed">
            {t('feedbackForm.sentWithKzzt')} {context.version} · {context.platform} ·{' '}
            {context.screen}
          </p>
          <button
            type="submit"
            disabled={isSending || message.trim().length < 5}
            className="clip-chamfer shrink-0 bg-[#00f59b] hover:bg-white text-black font-['Space_Grotesk'] font-bold text-xs uppercase tracking-wider py-2.5 px-5 transition cursor-pointer disabled:opacity-40 disabled:pointer-events-none flex items-center justify-center gap-2"
          >
            {isSending ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-4 h-4" />
            )}
            <span>{isSending ? t('feedbackForm.sending') : t('feedbackForm.send')}</span>
          </button>
        </div>
      </form>
      <MyFeedbackList items={mine} />
    </>
  );
}
