import type { Dispatch, SetStateAction } from 'react';
import { getMediaUrl } from '../../lib/api';
import type { AdminServerItem } from '@kzzt/shared';
import { Trash2 } from 'lucide-react';
import i18n from '../../i18n';
import { useTranslation } from 'react-i18next';

/** Admin console > Serveurs. */
export function AdminServersTab({
  filteredServers,
  setConfirmModal,
}: {
  filteredServers: AdminServerItem[];
  setConfirmModal: Dispatch<
    SetStateAction<{
      type: 'user' | 'server' | 'channel' | 'purge';
      id: string;
      name: string;
    } | null>
  >;
}) {
  const { t } = useTranslation();
  return (
    <div className="bg-[#141620] border border-[#262a39] overflow-x-auto">
      <table className="w-full text-left border-collapse text-xs font-mono">
        <thead>
          <tr className="bg-[#0f1118] text-[#717588] border-b border-[#262a39]">
            <th className="p-3.5">{t('adminServersTab.serverName')}</th>
            <th className="p-3.5">{t('adminServersTab.owner')}</th>
            <th className="p-3.5">{t('adminServersTab.members')}</th>
            <th className="p-3.5">{t('adminServersTab.channels')}</th>
            <th className="p-3.5">{t('adminServersTab.totalMessages')}</th>
            <th className="p-3.5">{t('adminChannelsTab.created')}</th>
            <th className="p-3.5 text-right">{t('adminFilesTab.action')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#1e2230]">
          {filteredServers.length === 0 ? (
            <tr>
              <td colSpan={7} className="p-6 text-center text-[#717588]">
                {t('adminServersTab.noServersFound')}
              </td>
            </tr>
          ) : (
            filteredServers.map((s) => (
              <tr key={s.id} className="hover:bg-[#1a1d29] transition-colors">
                <td className="p-3.5 flex items-center gap-2.5">
                  <div className="w-7 h-7 bg-[#202534] border border-[#2e3346] flex items-center justify-center text-white font-bold">
                    {s.iconUrl ? (
                      <img
                        src={getMediaUrl(s.iconUrl)}
                        alt=""
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      s.name.slice(0, 2).toUpperCase()
                    )}
                  </div>
                  <span className="text-white font-bold">{s.name}</span>
                </td>
                <td className="p-3.5">
                  <span className="text-white">{s.owner.username}</span>
                  <div className="text-[10px] text-[#717588]">{s.owner.emailMasked}</div>
                </td>
                <td className="p-3.5 text-white">{s.memberCount}</td>
                <td className="p-3.5 text-white">{s.channelCount}</td>
                <td className="p-3.5 text-white">{s.messageCount}</td>
                <td className="p-3.5 text-[#717588]">
                  {new Date(s.createdAt).toLocaleDateString(i18n.language)}
                </td>
                <td className="p-3.5 text-right">
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmModal({
                        type: 'server',
                        id: s.id,
                        name: s.name,
                      })
                    }
                    className="btn-cyber-interactive px-2.5 py-1 bg-rose-500/10 hover:bg-rose-500/25 border border-rose-500/30 text-[10px] text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5 inline mr-1" />
                    {t('adminServersTab.destroyTheServer')}
                  </button>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
