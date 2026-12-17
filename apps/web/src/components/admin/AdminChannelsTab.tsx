import type { Dispatch, SetStateAction } from 'react';
import type { AdminChannelItem } from '@kzzt/shared';
import { Eraser, Trash2 } from 'lucide-react';
import i18n from '../../i18n';
import { useTranslation } from 'react-i18next';

/** Admin console > Salons. */
export function AdminChannelsTab({
  filteredChannels,
  setConfirmModal,
}: {
  filteredChannels: AdminChannelItem[];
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
            <th className="p-3.5">{t('adminChannelsTab.parentServer')}</th>
            <th className="p-3.5">{t('adminChannelsTab.channelName')}</th>
            <th className="p-3.5">{t('adminChannelsTab.type')}</th>
            <th className="p-3.5">{t('adminChannelsTab.messagesInIt')}</th>
            <th className="p-3.5">{t('adminChannelsTab.created')}</th>
            <th className="p-3.5 text-right">{t('adminChannelsTab.actions')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#1e2230]">
          {filteredChannels.length === 0 ? (
            <tr>
              <td colSpan={6} className="p-6 text-center text-[#717588]">
                {t('adminChannelsTab.noChannelsFound')}
              </td>
            </tr>
          ) : (
            filteredChannels.map((c) => (
              <tr key={c.id} className="hover:bg-[#1a1d29] transition-colors">
                <td className="p-3.5 text-white font-bold">{c.serverName}</td>
                <td className="p-3.5 text-white">
                  {c.type === 'TEXT' ? `#${c.name}` : `🔊 ${c.name}`}
                </td>
                <td className="p-3.5">
                  <span
                    className={`px-2 py-0.5 text-[10px] ${
                      c.type === 'TEXT'
                        ? 'bg-indigo-500/10 text-indigo-300 border border-indigo-500/30'
                        : 'bg-emerald-500/10 text-emerald-300 border border-emerald-500/30'
                    }`}
                  >
                    {c.type}
                  </span>
                </td>
                <td className="p-3.5 text-white font-bold">{c.messageCount}</td>
                <td className="p-3.5 text-[#717588]">
                  {new Date(c.createdAt).toLocaleDateString(i18n.language)}
                </td>
                <td className="p-3.5 text-right space-x-2">
                  {c.type === 'TEXT' && (
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmModal({
                          type: 'purge',
                          id: c.id,
                          name: `#${c.name} (${c.serverName})`,
                        })
                      }
                      disabled={c.messageCount === 0}
                      className="btn-cyber-interactive px-2.5 py-1 bg-amber-500/10 hover:bg-amber-500/25 border border-amber-500/30 text-[10px] text-amber-300 disabled:opacity-40 cursor-pointer"
                      title={t('adminChannelsTab.deleteAllTheMessagesOf')}
                    >
                      <Eraser className="w-3.5 h-3.5 inline mr-1" />
                      {t('adminChannelsTab.emptyTheChannel')}
                      {c.messageCount})
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      setConfirmModal({
                        type: 'channel',
                        id: c.id,
                        name: `#${c.name} (${c.serverName})`,
                      })
                    }
                    className="btn-cyber-interactive px-2.5 py-1 bg-rose-500/10 hover:bg-rose-500/25 border border-rose-500/30 text-[10px] text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5 inline mr-1" />
                    {t('messageRow.delete')}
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
