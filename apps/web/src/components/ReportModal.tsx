import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Flag, AlertCircle, Loader2 } from 'lucide-react';
import { REPORT_REASONS, REPORT_DETAILS_MAX_LENGTH, type ReportReason } from '@kzzt/shared';
import { fetchWithAuth } from '../lib/api';
import { useToast } from '../context/ToastContext';
import { useTranslation } from 'react-i18next';
import { label } from '../i18n';

const API_BASE_URL =
  import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:4000' : '');

export interface ReportTarget {
  targetType: 'MESSAGE' | 'DM' | 'USER';
  messageId?: string;
  userId?: string;
  username: string;
  /** Excerpt of the reported message, shown as a reminder */
  preview?: string;
}

interface ReportModalProps {
  target: ReportTarget | null;
  onClose: () => void;
}

/**
 * Reports a channel message, a received private message or a user to the administration.
 */
export function ReportModal({ target, onClose }: ReportModalProps) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (target) {
      setReason(null);
      setDetails('');
      setError(null);
      setIsSubmitting(false);
    }
  }, [target]);

  if (!target) return null;

  const title =
    target.targetType === 'USER' ? t('reportModal.reportAUser') : t('reportModal.reportAMessage');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason || isSubmitting) return;
    setIsSubmitting(true);
    setError(null);
    try {
      const res = await fetchWithAuth(`${API_BASE_URL}/api/reports`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetType: target.targetType,
          ...(target.messageId ? { messageId: target.messageId } : {}),
          ...(target.userId ? { userId: target.userId } : {}),
          reason,
          ...(details.trim() ? { details: details.trim() } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || t('reportModal.couldNotSendTheReport'));
      toast.success(
        data.duplicate
          ? t('reportModal.youAlreadyReportedThisContent')
          : t('reportModal.reportSentToTheAdministrators'),
        t('reportModal.moderationReport'),
      );
      onClose();
    } catch (err: any) {
      setError(err.message || t('reportModal.couldNotSendTheReport'));
      setIsSubmitting(false);
    }
  };

  const modalContent = (
    <div
      className="fixed inset-0 z-[140] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 select-none animate-in fade-in duration-200"
      onClick={() => !isSubmitting && onClose()}
    >
      <div
        className="relative w-full max-w-md max-h-[calc(100vh-2rem)] overflow-y-auto bg-[#181a24] border border-[#2c3144] p-6 sm:p-7 shadow-[0_25px_70px_rgba(0,0,0,0.85)] animate-modal-content"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-amber-400 to-transparent shadow-[0_0_12px_rgba(251,191,36,0.7)]" />

        <button
          type="button"
          onClick={onClose}
          disabled={isSubmitting}
          className="absolute top-4 right-4 text-[#717588] hover:text-white transition p-1 cursor-pointer"
          aria-label={t('common.close')}
        >
          <X className="w-5 h-5" />
        </button>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex items-center gap-2.5">
            <Flag className="w-5 h-5 text-amber-400" />
            <div>
              <h2 className="font-['Space_Grotesk'] text-base font-bold text-white uppercase tracking-wider">
                {title}
              </h2>
              <p className="font-mono text-[11px] text-[#717588]">
                // @{target.username} {t('reportModal.sentToTheKzztAdministrators')}
              </p>
            </div>
          </div>

          {target.preview && (
            <div className="p-3 bg-[#13151f] border border-[#232736] font-mono text-[11px] text-[#a1a4b6] italic line-clamp-3 break-words">
              "{target.preview}"
            </div>
          )}

          {error && (
            <div className="flex items-center gap-2 border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-400 font-mono">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <fieldset className="space-y-1.5">
            <legend className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[#9ea1b2] mb-1.5">
              {t('reportModal.reason')} <span className="text-amber-400">*</span>
            </legend>
            {REPORT_REASONS.map((r) => (
              <label
                key={r}
                className={`flex items-center gap-2.5 px-3 py-2 border cursor-pointer transition font-mono text-xs ${
                  reason === r
                    ? 'border-amber-400/70 bg-amber-400/10 text-white'
                    : 'border-[#2c3144] bg-[#141622] text-[#a1a4b6] hover:border-[#3e4560] hover:text-white'
                }`}
              >
                <input
                  type="radio"
                  name="report-reason"
                  value={r}
                  checked={reason === r}
                  onChange={() => setReason(r)}
                  className="accent-amber-400"
                />
                <span>{label('reportReason', r)}</span>
              </label>
            ))}
          </fieldset>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[#9ea1b2]">
                {t('reportModal.detailsOptional')}
              </label>
              <span className="font-mono text-[10px] text-[#585b6a]">
                {details.length} / {REPORT_DETAILS_MAX_LENGTH}
              </span>
            </div>
            <textarea
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              maxLength={REPORT_DETAILS_MAX_LENGTH}
              rows={3}
              placeholder={t('reportModal.usefulContextForTheAdministrators')}
              className="w-full bg-[#141622] border border-[#2c3144] focus:border-amber-400 px-3.5 py-2.5 text-xs text-white placeholder-[#585b6a] outline-none transition font-mono resize-none focus:ring-1 focus:ring-amber-400"
            />
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="w-full sm:flex-1 clip-chamfer border border-[#2c3144] hover:border-[#3e4560] bg-[#1a1d29] hover:bg-[#222638] text-[#d6d8e2] font-mono text-xs py-2.5 transition cursor-pointer uppercase disabled:opacity-50"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={!reason || isSubmitting}
              className="w-full sm:flex-1 clip-chamfer bg-amber-400 hover:bg-white text-black font-['Space_Grotesk'] font-bold text-xs py-2.5 transition cursor-pointer uppercase shadow-[0_0_15px_rgba(251,191,36,0.35)] disabled:opacity-40 disabled:pointer-events-none flex items-center justify-center gap-2"
            >
              {isSubmitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Flag className="w-4 h-4" />
              )}
              <span>{isSubmitting ? t('common.sending') : t('messageRow.report')}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
}
