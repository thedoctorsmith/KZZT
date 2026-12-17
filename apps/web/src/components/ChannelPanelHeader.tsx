import { useState } from 'react';
import { ChevronDown, Gamepad2, LogOut, Plus, Settings, UserPlus, X } from 'lucide-react';
import type { Server } from '@kzzt/shared';
import { Tooltip } from './Tooltip';
import { useTranslation } from 'react-i18next';

interface ChannelPanelHeaderProps {
  /** null: private messages */
  activeServer: Server | null;
  isOwner: boolean;
  /** The displayed server was deleted by its owner */
  isServerDeleted: boolean;
  isConnected: boolean;
  steamEnabled: boolean;
  onInvite: () => void;
  onOpenServerSettings: () => void;
  onOpenSteamCommon: () => void;
  onCreateChannel: () => void;
  onCloseMobileNav: () => void;
}

/** Top of the channel column: server name and connection status, server actions and menu. */
export function ChannelPanelHeader({
  activeServer,
  isOwner,
  isServerDeleted,
  isConnected,
  steamEnabled,
  onInvite,
  onOpenServerSettings,
  onOpenSteamCommon,
  onCreateChannel,
  onCloseMobileNav,
}: ChannelPanelHeaderProps) {
  const { t } = useTranslation();
  const [isServerMenuOpen, setIsServerMenuOpen] = useState(false);

  return (
    <header className="relative h-14 px-4 flex items-center justify-between border-b border-[#262a39] bg-[#151821]">
      <div
        onClick={() => activeServer && setIsServerMenuOpen(!isServerMenuOpen)}
        className={`flex flex-col min-w-0 flex-1 mr-2 ${activeServer ? 'cursor-pointer group' : ''}`}
      >
        <span className="font-mono text-[9px] uppercase tracking-wider text-[#00f59b] flex items-center gap-1.5 truncate">
          {isServerDeleted ? (
            <>
              <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shadow-[0_0_6px_#f43f5e] animate-pulse shrink-0" />
              <span className="text-rose-400 font-mono truncate">
                {t('channelPanelHeader.serverPurgedDisconnected')}
              </span>
            </>
          ) : (
            <>
              <span className="w-1.5 h-1.5 rounded-full bg-[#00f59b] shadow-[0_0_6px_#00f59b] animate-pulse shrink-0" />
              <span className="truncate">
                {isConnected ? 'SIGNAL // ONLINE' : 'SIGNAL // OFFLINE'}
              </span>
            </>
          )}
        </span>
        <div className="flex items-center gap-1 min-w-0">
          <h1 className="font-['Space_Grotesk'] font-bold text-sm tracking-wide text-white uppercase truncate group-hover:text-[#00f59b] transition">
            {activeServer ? activeServer.name : t('channelPanelHeader.privateMessages')}
          </h1>
          {activeServer && (
            <ChevronDown
              className={`w-3.5 h-3.5 text-[#7a7d8d] shrink-0 group-hover:text-[#00f59b] transition-transform ${isServerMenuOpen ? 'rotate-180 text-[#00f59b]' : ''}`}
            />
          )}
        </div>
      </div>

      <div className="flex items-center gap-1.5">
        {activeServer && (
          <>
            <Tooltip position="bottom" content={t('app.inviteMembers')}>
              <button
                onClick={onInvite}
                className="w-9 h-9 sm:w-auto sm:h-auto p-1.5 border border-[#2e3346] hover:border-[#00f59b] text-[#7a7d8d] hover:text-[#00f59b] transition cursor-pointer flex items-center justify-center touch-manipulation"
              >
                <UserPlus className="w-3.5 h-3.5" />
              </button>
            </Tooltip>
            <Tooltip
              position="bottom"
              content={isOwner ? t('app.serverSettings') : t('channelPanelHeader.serverOptions')}
            >
              <button
                onClick={onOpenServerSettings}
                className="w-9 h-9 sm:w-auto sm:h-auto p-1.5 border border-[#2e3346] hover:border-[#00f59b] text-[#7a7d8d] hover:text-[#00f59b] transition cursor-pointer flex items-center justify-center touch-manipulation"
              >
                <Settings className="w-3.5 h-3.5" />
              </button>
            </Tooltip>
          </>
        )}
        <button
          type="button"
          onClick={onCloseMobileNav}
          className="md:hidden w-10 h-10 border border-[#2e3346] hover:border-[#00f59b] text-[#7a7d8d] hover:text-[#00f59b] transition cursor-pointer flex items-center justify-center touch-manipulation"
          title={t('channelPanelHeader.closeThePanel')}
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Server dropdown menu */}
      {activeServer && isServerMenuOpen && (
        <div className="absolute top-14 left-2 right-2 z-40 bg-[#1a1d28] border border-[#31374d] shadow-2xl p-1 animate-in fade-in slide-in-from-top-2">
          <div className="px-3 py-2 border-b border-[#262a39] mb-1">
            <span className="font-mono text-[9px] text-[#636677] uppercase block">
              {t('channelPanelHeader.serverId')}
            </span>
            <span className="font-mono text-[10px] text-white truncate block">
              {activeServer.id}
            </span>
          </div>
          <button
            onClick={() => {
              onInvite();
              setIsServerMenuOpen(false);
            }}
            className="w-full flex items-center justify-between px-3 py-2 text-xs font-mono text-[#00f59b] hover:bg-[#00f59b]/10 transition text-left cursor-pointer"
          >
            <span>{t('channelPanelHeader.inviteMembers')}</span>
            <UserPlus className="w-3.5 h-3.5" />
          </button>
          {steamEnabled && (
            <button
              onClick={() => {
                onOpenSteamCommon();
                setIsServerMenuOpen(false);
              }}
              className="w-full flex items-center justify-between px-3 py-2 text-xs font-mono text-[#c6c8d4] hover:bg-[#181a24] hover:text-white transition text-left cursor-pointer"
            >
              <span>{t('channelPanelHeader.gamesInCommon')}</span>
              <Gamepad2 className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            onClick={() => {
              onCreateChannel();
              setIsServerMenuOpen(false);
            }}
            className="w-full flex items-center justify-between px-3 py-2 text-xs font-mono text-[#c6c8d4] hover:bg-[#181a24] hover:text-white transition text-left cursor-pointer"
          >
            <span>{t('channelPanelHeader.createAChannel')}</span>
            <Plus className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => {
              onOpenServerSettings();
              setIsServerMenuOpen(false);
            }}
            className="w-full flex items-center justify-between px-3 py-2 text-xs font-mono text-[#c6c8d4] hover:bg-[#181a24] hover:text-white transition text-left cursor-pointer"
          >
            <span>
              &gt;{' '}
              {isOwner
                ? t('channelPanelHeader.serverSettings')
                : t('channelPanelHeader.serverInfo')}
            </span>
            <Settings className="w-3.5 h-3.5" />
          </button>
          <div className="my-1 border-t border-[#1c1e28]" />
          <button
            onClick={() => {
              onOpenServerSettings();
              setIsServerMenuOpen(false);
            }}
            className="w-full flex items-center justify-between px-3 py-2 text-xs font-mono text-rose-400 hover:bg-rose-500/10 transition text-left cursor-pointer"
          >
            <span>
              &gt;{' '}
              {isOwner ? t('channelPanelHeader.deleteServer') : t('channelPanelHeader.leaveServer')}
            </span>
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </header>
  );
}
