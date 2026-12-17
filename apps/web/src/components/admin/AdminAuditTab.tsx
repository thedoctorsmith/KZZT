import type { AdminAuditEntry } from '@kzzt/shared';
import { RefreshCw, ScrollText } from 'lucide-react';
import i18n, { label } from '../../i18n';
import { useTranslation } from 'react-i18next';

/** Admin console > Journal d’audit. */
export function AdminAuditTab({
  auditLog,
  loadAuditLog,
  q,
}: {
  auditLog: AdminAuditEntry[];
  loadAuditLog: () => Promise<void>;
  q: string;
}) {
  const { t } = useTranslation();
  return (
    <div className="max-w-5xl mx-auto space-y-3">
      <div className="flex items-center gap-2">
        <ScrollText className="w-4 h-4 text-[#00f59b]" />
        <h3 className="font-['Space_Grotesk'] text-sm font-bold uppercase tracking-wider text-white">
          {t('adminAuditTab.administrationActionLog')}
        </h3>
        <button
          type="button"
          onClick={loadAuditLog}
          className="ml-auto px-3 py-1.5 border border-[#2c3144] text-[#717588] hover:text-[#00f59b] hover:border-[#00f59b] transition cursor-pointer flex items-center gap-1.5 font-mono text-xs"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>{t('adminReportsTab.refresh')}</span>
        </button>
      </div>
      <p className="text-xs text-[#848796] font-mono">
        {t('adminAuditTab.everyConsoleActionDeletionSuspension')}
      </p>
      <div className="bg-[#141620] border border-[#262a39] overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs font-mono">
          <thead>
            <tr className="bg-[#0f1118] text-[#717588] border-b border-[#262a39]">
              <th className="p-3.5">{t('adminFilesTab.date')}</th>
              <th className="p-3.5">ADMIN</th>
              <th className="p-3.5">{t('adminFilesTab.action')}</th>
              <th className="p-3.5">{t('adminAuditTab.target')}</th>
              <th className="p-3.5">{t('adminAuditTab.details')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1e2230]">
            {auditLog.filter((e) => !q || JSON.stringify(e).toLowerCase().includes(q)).length ===
            0 ? (
              <tr>
                <td colSpan={5} className="p-6 text-center text-[#717588]">
                  {t('adminAuditTab.noActionsRecorded')}
                </td>
              </tr>
            ) : (
              auditLog
                .filter((e) => !q || JSON.stringify(e).toLowerCase().includes(q))
                .map((e) => (
                  <tr key={e.id} className="hover:bg-[#1a1d29] transition-colors">
                    <td className="p-3.5 text-[#717588] whitespace-nowrap">
                      {new Date(e.createdAt).toLocaleString(i18n.language)}
                    </td>
                    <td className="p-3.5 text-white">
                      {e.admin ? `${e.admin.username}#${e.admin.discriminator}` : '—'}
                    </td>
                    <td className="p-3.5 text-[#00f59b]">{label('adminAction', e.action)}</td>
                    <td className="p-3.5 text-[#a1a4b6]">{e.targetLabel || '—'}</td>
                    <td className="p-3.5 text-[#717588] break-words">
                      {e.details
                        ? Object.entries(e.details)
                            .map(([k, v]) => t('common.keyValue', { k, v: String(v) }))
                            .join(' · ')
                        : '—'}
                    </td>
                  </tr>
                ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
