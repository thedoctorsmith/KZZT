import { getMediaUrl } from '../../lib/api';
import type { AdminFileItem } from '@kzzt/shared';
import { FileText, Lock, Trash2 } from 'lucide-react';
import i18n from '../../i18n';
import { useTranslation } from 'react-i18next';

/** Admin console > Fichiers. */
export function AdminFilesTab({
  fileToDelete,
  filteredFiles,
  handleDeleteFile,
}: {
  fileToDelete: string | null;
  filteredFiles: AdminFileItem[];
  handleDeleteFile: (file: AdminFileItem) => Promise<void>;
}) {
  const { t } = useTranslation();
  return (
    <div className="space-y-3">
      <p className="flex items-start gap-2 text-xs text-[#848796] font-mono">
        <Lock className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[#00f59b]" />
        <span>{t('adminFilesTab.channelFilesNamePreviewAnd')}</span>
      </p>
      <div className="bg-[#141620] border border-[#262a39] overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs font-mono">
          <thead>
            <tr className="bg-[#0f1118] text-[#717588] border-b border-[#262a39]">
              <th className="p-3.5">{t('adminFilesTab.preview')}</th>
              <th className="p-3.5">{t('adminFilesTab.file')}</th>
              <th className="p-3.5">{t('adminFilesTab.size')}</th>
              <th className="p-3.5">{t('adminFilesTab.sentBy')}</th>
              <th className="p-3.5">{t('adminFilesTab.where')}</th>
              <th className="p-3.5">{t('adminFilesTab.date')}</th>
              <th className="p-3.5 text-right">{t('adminFilesTab.action')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1e2230]">
            {filteredFiles.length === 0 ? (
              <tr>
                <td colSpan={7} className="p-6 text-center text-[#717588]">
                  {t('adminFilesTab.noFilesUploaded')}
                </td>
              </tr>
            ) : (
              filteredFiles.map((f, index) => (
                <tr
                  key={`${f.scope}-${f.id}-${index}`}
                  className="hover:bg-[#1a1d29] transition-colors"
                >
                  <td className="p-3.5">
                    {f.url && f.mimeType?.startsWith('image/') ? (
                      <a href={getMediaUrl(f.url)} target="_blank" rel="noopener noreferrer">
                        <img
                          src={getMediaUrl(f.url)}
                          alt=""
                          className="w-10 h-10 object-cover border border-[#2e3346]"
                        />
                      </a>
                    ) : (
                      <div className="w-10 h-10 bg-[#202534] border border-[#2e3346] flex items-center justify-center text-[#717588]">
                        {f.scope === 'DM' ? (
                          <Lock className="w-4 h-4" />
                        ) : (
                          <FileText className="w-4 h-4" />
                        )}
                      </div>
                    )}
                  </td>
                  <td className="p-3.5">
                    {f.scope === 'CHANNEL' && f.url ? (
                      <a
                        href={getMediaUrl(f.url)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-white hover:text-[#00f59b] break-all"
                      >
                        {f.filename}
                      </a>
                    ) : (
                      <span className="text-[#717588] italic">
                        {t('adminFilesTab.fileInAPrivateMessage')}
                      </span>
                    )}
                    <div className="text-[10px] text-[#585c6e]">{f.mimeType || '—'}</div>
                  </td>
                  <td className="p-3.5 text-white whitespace-nowrap">
                    {f.fileSize !== null
                      ? t('adminFilesTab.kb', { v1: Math.max(1, Math.round(f.fileSize / 1024)) })
                      : '—'}
                  </td>
                  <td className="p-3.5 text-[#a1a4b6]">{f.uploader || '—'}</td>
                  <td className="p-3.5 text-[#a1a4b6]">{f.location || t('app.privateMessage')}</td>
                  <td className="p-3.5 text-[#717588] whitespace-nowrap">
                    {new Date(f.createdAt).toLocaleString(i18n.language)}
                  </td>
                  <td className="p-3.5 text-right">
                    {f.scope === 'CHANNEL' && (
                      <button
                        type="button"
                        onClick={() => handleDeleteFile(f)}
                        className={`btn-cyber-interactive px-2 py-1 border text-[10px] cursor-pointer ${
                          fileToDelete === f.id
                            ? 'bg-rose-600 border-rose-500 text-white'
                            : 'bg-rose-500/10 hover:bg-rose-500/25 border-rose-500/30 text-rose-400'
                        }`}
                      >
                        <Trash2 className="w-3.5 h-3.5 inline mr-1" />
                        {fileToDelete === f.id
                          ? t('accountSettingsTab.confirm')
                          : t('messageRow.delete')}
                      </button>
                    )}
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
