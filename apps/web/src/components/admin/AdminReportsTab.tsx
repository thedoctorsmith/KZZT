import type { Dispatch, SetStateAction } from 'react';
import { getMediaUrl } from '../../lib/api';
import type { AdminReportItem, ReportStatus } from '@kzzt/shared';
import { Ban, CheckCircle2, Flag, RefreshCw, Trash2, XCircle } from 'lucide-react';
import i18n, { label } from '../../i18n';
import { useTranslation } from 'react-i18next';

/** Admin console > Signalements. */
export function AdminReportsTab({
  filteredReports,
  handleReportAction,
  loadReports,
  openSuspendDialog,
  reportActionId,
  reportFilter,
  setReportFilter,
}: {
  filteredReports: AdminReportItem[];
  handleReportAction: (
    report: AdminReportItem,
    action: 'OPEN' | 'RESOLVED' | 'DISMISSED' | 'REMOVE',
  ) => Promise<void>;
  loadReports: () => Promise<void>;
  openSuspendDialog: (target: {
    userId: string;
    name: string;
    reportId?: string | undefined;
    defaultReason?: string | undefined;
  }) => void;
  reportActionId: string | null;
  reportFilter: ReportStatus | 'ALL';
  setReportFilter: Dispatch<SetStateAction<ReportStatus | 'ALL'>>;
}) {
  const { t } = useTranslation();
  return (
    <div className="max-w-5xl mx-auto space-y-4">
      <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
        {(
          [
            ['OPEN', 'OUVERTS'],
            ['RESOLVED', t('adminReportsTab.handled')],
            ['DISMISSED', 'SANS SUITE'],
            ['ALL', t('adminReportsTab.all')],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            onClick={() => setReportFilter(value)}
            className={`px-3 py-1.5 border transition cursor-pointer ${
              reportFilter === value
                ? 'border-[#00f59b] text-[#00f59b] bg-[#00f59b]/10 font-bold'
                : 'border-[#2c3144] text-[#717588] hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
        <button
          type="button"
          onClick={loadReports}
          className="ml-auto px-3 py-1.5 border border-[#2c3144] text-[#717588] hover:text-[#00f59b] hover:border-[#00f59b] transition cursor-pointer flex items-center gap-1.5"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>{t('adminReportsTab.refresh')}</span>
        </button>
      </div>

      {filteredReports.length === 0 ? (
        <div className="bg-[#141620] border border-[#262a39] p-8 text-center font-mono text-xs text-[#717588]">
          {t('adminReportsTab.noReportsInThisCategory')}
        </div>
      ) : (
        filteredReports.map((r) => {
          const busy = reportActionId === r.id;
          return (
            <div key={r.id} className="bg-[#141620] border border-[#262a39] p-4 space-y-3">
              <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 border border-amber-400/40 bg-amber-400/10 text-amber-400 font-bold uppercase">
                  <Flag className="w-3 h-3" />
                  {label('reportReason', r.reason)}
                </span>
                <span className="px-2 py-0.5 border border-[#2d3447] text-[#a1a4b6] uppercase">
                  {r.targetType === 'MESSAGE'
                    ? t('adminReportsTab.channelMessage')
                    : r.targetType === 'DM'
                      ? t('app.privateMessage')
                      : t('profileSettingsTab.user')}
                </span>
                {r.status !== 'OPEN' && (
                  <span
                    className={`px-2 py-0.5 border uppercase ${
                      r.status === 'RESOLVED'
                        ? 'border-[#00f59b]/40 text-[#00f59b] bg-[#00f59b]/10'
                        : 'border-[#2d3447] text-[#717588]'
                    }`}
                  >
                    {r.status === 'RESOLVED'
                      ? t('feedbackForm.handled')
                      : t('adminReportsTab.dismissed')}
                  </span>
                )}
                <span className="ml-auto text-[#717588]">
                  {new Date(r.createdAt).toLocaleString(i18n.language)}
                </span>
              </div>

              <div className="grid sm:grid-cols-2 gap-2 font-mono text-xs">
                <div className="text-[#717588]">
                  {t('adminReportsTab.reported')}{' '}
                  <span
                    className={
                      r.reportedUser?.isDeleted ? 'text-[#585c6e]' : 'text-white font-bold'
                    }
                  >
                    {r.reportedUser
                      ? `${r.reportedUser.username}#${r.reportedUser.discriminator}`
                      : 'inconnu'}
                  </span>
                  {r.reportedUser?.isSuspended && (
                    <span className="ml-2 text-rose-400">{t('adminReportsTab.suspended')}</span>
                  )}
                </div>
                <div className="text-[#717588]">
                  {t('adminReportsTab.by')}{' '}
                  <span className="text-[#a1a4b6]">
                    {r.reporter
                      ? `${r.reporter.username}#${r.reporter.discriminator}`
                      : t('adminReportsTab.deletedAccount')}
                  </span>
                </div>
                {r.context && (
                  <div className="text-[#717588] sm:col-span-2">
                    {t('adminReportsTab.where')} <span className="text-[#a1a4b6]">{r.context}</span>
                  </div>
                )}
              </div>

              {(r.contentSnapshot || r.attachmentsSnapshot.length > 0) && (
                <div className="p-3 bg-[#0f1118] border border-[#262a39] space-y-1.5">
                  <div className="font-mono text-[10px] text-[#717588] uppercase">
                    {t('adminReportsTab.contentAtTheTimeOf')}{' '}
                    {r.messageId && !r.contentStillExists && t('adminReportsTab.deletedSince')}
                  </div>
                  {r.contentSnapshot && (
                    <p className="text-xs text-[#d6d8e2] whitespace-pre-wrap break-words select-text">
                      {r.contentSnapshot}
                    </p>
                  )}
                  {r.attachmentsSnapshot.map((a) => (
                    <a
                      key={a.url}
                      href={getMediaUrl(a.url)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block font-mono text-[11px] text-[#00f59b] hover:underline truncate"
                    >
                      📎 {a.filename || a.url}
                    </a>
                  ))}
                </div>
              )}

              {r.details && (
                <p className="font-mono text-xs text-[#a1a4b6] break-words">
                  <span className="text-[#717588]">{t('adminReportsTab.details')} </span>
                  {r.details}
                </p>
              )}
              {r.resolutionNote && (
                <p className="font-mono text-xs text-[#00f59b]/80 break-words">
                  // {r.resolutionNote}
                </p>
              )}

              <div className="flex flex-wrap justify-end gap-2 pt-1 font-mono text-[11px]">
                {r.status === 'OPEN' ? (
                  <>
                    {r.contentStillExists && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleReportAction(r, 'REMOVE')}
                        className="btn-cyber-interactive px-3 py-1.5 bg-rose-500/10 hover:bg-rose-500 border border-rose-500/40 text-rose-400 hover:text-white cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> {t('adminReportsTab.deleteTheContent')}
                      </button>
                    )}
                    {r.reportedUser && !r.reportedUser.isDeleted && !r.reportedUser.isSuspended && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          openSuspendDialog({
                            userId: r.reportedUser!.id,
                            name: `${r.reportedUser!.username}#${r.reportedUser!.discriminator}`,
                            reportId: r.id,
                            defaultReason: label('reportReason', r.reason),
                          })
                        }
                        className="btn-cyber-interactive px-3 py-1.5 bg-amber-400/10 hover:bg-amber-400 border border-amber-400/40 text-amber-400 hover:text-black cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                      >
                        <Ban className="w-3.5 h-3.5" /> {t('adminReportsTab.suspendTheAccount')}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleReportAction(r, 'RESOLVED')}
                      className="btn-cyber-interactive px-3 py-1.5 bg-[#00f59b]/10 hover:bg-[#00f59b] border border-[#00f59b]/40 text-[#00f59b] hover:text-black cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> {t('adminReportsTab.markAsHandled')}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleReportAction(r, 'DISMISSED')}
                      className="btn-cyber-interactive px-3 py-1.5 bg-[#1a1e2b] hover:bg-[#252a3d] border border-[#2d3447] text-[#a1a4b6] hover:text-white cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                    >
                      <XCircle className="w-3.5 h-3.5" /> {t('adminReportsTab.dismiss')}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleReportAction(r, 'OPEN')}
                    className="btn-cyber-interactive px-3 py-1.5 bg-[#1a1e2b] hover:bg-[#252a3d] border border-[#2d3447] text-[#a1a4b6] hover:text-white cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> {t('adminReportsTab.reopen')}
                  </button>
                )}
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}
