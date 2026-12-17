import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, RefreshCw, RotateCcw, Send } from 'lucide-react';
import {
  FEEDBACK_REPLY_MAX_LENGTH,
  type AdminFeedbackItem,
  type FeedbackStatus,
  type FeedbackType,
} from '@kzzt/shared';
import { API_BASE_URL, fetchWithAuth } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import { useTranslation } from 'react-i18next';
import i18n from '../../i18n';

const TYPE_BADGE: Record<FeedbackType, string> = {
  BUG: 'border-amber-400/40 bg-amber-400/10 text-amber-400',
  IDEA: 'border-[#00f59b]/40 bg-[#00f59b]/10 text-[#00f59b]',
  OTHER: 'border-[#2d3447] text-[#a1a4b6]',
};

/** Console › Retours: bugs and ideas sent from the help panel, to mark as handled. */
export function FeedbackPanel({
  onOpenCountChange,
}: {
  onOpenCountChange: (count: number) => void;
}) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const [filter, setFilter] = useState<FeedbackStatus | 'ALL'>('OPEN');
  const [items, setItems] = useState<AdminFeedbackItem[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    try {
      const [res, count] = await Promise.all([
        fetchWithAuth(`${API_BASE_URL}/api/admin/feedback?status=${filter}`),
        fetchWithAuth(`${API_BASE_URL}/api/admin/feedback/open-count`),
      ]);
      if (res.ok) setItems(await res.json());
      if (count.ok) onOpenCountChange((await count.json()).count ?? 0);
    } catch {
      toast.error(t('feedbackPanel.couldNotLoadTheFeedback'), t('adminDashboard.consoleError'));
    }
  }, [filter, onOpenCountChange, toast, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const update = async (
    item: AdminFeedbackItem,
    change: { status: FeedbackStatus } | { reply: string },
  ) => {
    setBusyId(item.id);
    try {
      const res = await fetchWithAuth(`${API_BASE_URL}/api/admin/feedback/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify(change),
      });
      if (!res.ok) throw new Error();
      if ('reply' in change) setDrafts(({ [item.id]: _sent, ...rest }) => rest);
      await load();
    } catch {
      toast.error(t('feedbackPanel.couldNotUpdateThisFeedback'), t('adminDashboard.consoleError'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
        {(
          [
            ['OPEN', t('feedbackPanel.toHandle')],
            ['DONE', t('adminReportsTab.handled')],
            ['ALL', t('adminReportsTab.all')],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            onClick={() => setFilter(value)}
            className={`px-3 py-1.5 border transition cursor-pointer ${
              filter === value
                ? 'border-[#00f59b] text-[#00f59b] bg-[#00f59b]/10 font-bold'
                : 'border-[#2c3144] text-[#717588] hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => void load()}
          className="ml-auto px-3 py-1.5 border border-[#2c3144] text-[#717588] hover:text-[#00f59b] hover:border-[#00f59b] transition cursor-pointer flex items-center gap-1.5"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>{t('adminReportsTab.refresh')}</span>
        </button>
      </div>

      {items && items.length === 0 ? (
        <div className="bg-[#141620] border border-[#262a39] p-8 text-center font-mono text-xs text-[#717588]">
          {t('feedbackPanel.noFeedbackInThisCategory')}
        </div>
      ) : (
        items?.map((f) => (
          <div key={f.id} className="bg-[#141620] border border-[#262a39] p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
              <span className={`px-2 py-0.5 border font-bold uppercase ${TYPE_BADGE[f.type]}`}>
                {t(`feedbackTypes.${f.type}`)}
              </span>
              {f.status === 'DONE' && (
                <span className="px-2 py-0.5 border border-[#00f59b]/40 text-[#00f59b] bg-[#00f59b]/10 uppercase">
                  {t('feedbackForm.handled')}
                </span>
              )}
              <span className="text-[#a1a4b6]">
                {f.author
                  ? `${f.author.username}#${f.author.discriminator}`
                  : t('adminReportsTab.deletedAccount')}
              </span>
              <span className="ml-auto text-[#717588]">
                {new Date(f.createdAt).toLocaleString(i18n.language)}
              </span>
            </div>
            <p className="text-xs text-[#d6d8e2] whitespace-pre-wrap break-words select-text">
              {f.message}
            </p>
            <p className="font-mono text-[10px] text-[#5c6074]">
              KZZT {f.context.version} · {f.context.platform} · {f.context.screen}
            </p>
            {f.reply ? (
              <div className="border-l-2 border-[#00f59b] pl-3">
                <p className="font-mono text-[10px] uppercase tracking-wider text-[#00f59b] font-bold">
                  {t('feedbackPanel.kzztTeam')}{' '}
                  {new Date(f.repliedAt!).toLocaleString(i18n.language)}
                </p>
                <p className="text-xs text-white whitespace-pre-wrap break-words select-text">
                  {f.reply}
                </p>
              </div>
            ) : (
              f.author && (
                <div className="flex flex-col sm:flex-row sm:items-end gap-2">
                  <textarea
                    value={drafts[f.id] ?? ''}
                    onChange={(e) => setDrafts((d) => ({ ...d, [f.id]: e.target.value }))}
                    maxLength={FEEDBACK_REPLY_MAX_LENGTH}
                    rows={2}
                    aria-label={t('feedbackPanel.replySignedKzztTeam')}
                    placeholder={t('feedbackPanel.replySignedKzztTeamShown')}
                    className="flex-1 bg-[#0f1118] border border-[#262a39] focus:border-[#00f59b] px-3 py-2 text-xs text-white placeholder-[#585b6a] outline-none transition font-mono resize-none"
                  />
                  <button
                    type="button"
                    disabled={busyId === f.id || !(drafts[f.id] ?? '').trim()}
                    onClick={() => void update(f, { reply: (drafts[f.id] ?? '').trim() })}
                    className="btn-cyber-interactive shrink-0 px-3 py-1.5 bg-[#00f59b]/10 hover:bg-[#00f59b] border border-[#00f59b]/40 text-[#00f59b] hover:text-black font-mono text-[11px] cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5" /> {t('feedbackPanel.reply')}
                  </button>
                </div>
              )
            )}
            <div className="flex justify-end font-mono text-[11px]">
              {f.status === 'OPEN' ? (
                <button
                  type="button"
                  disabled={busyId === f.id}
                  onClick={() => void update(f, { status: 'DONE' })}
                  className="btn-cyber-interactive px-3 py-1.5 bg-[#00f59b]/10 hover:bg-[#00f59b] border border-[#00f59b]/40 text-[#00f59b] hover:text-black cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" /> {t('adminReportsTab.markAsHandled')}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busyId === f.id}
                  onClick={() => void update(f, { status: 'OPEN' })}
                  className="btn-cyber-interactive px-3 py-1.5 bg-[#1a1e2b] hover:bg-[#252a3d] border border-[#2d3447] text-[#a1a4b6] hover:text-white cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> {t('adminReportsTab.reopen')}
                </button>
              )}
            </div>
          </div>
        ))
      )}
    </div>
  );
}
