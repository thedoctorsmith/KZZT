import { useState, type MouseEvent } from 'react';
import { ArrowUpCircle, CircleHelp, Loader2, Plus, ShieldCheck, Volume2 } from 'lucide-react';
import type { FriendUser, Server } from '@kzzt/shared';
import { getAvatarUrl, getMediaUrl } from '../lib/api';
import { useAppUpdate, CURRENT_APP_VERSION } from '../context/UpdateContext';
import { ThemeLogo } from './ThemeLogo';
import { Tooltip } from './Tooltip';
import type { HelpTab } from './ShortcutsHelp';
import { useTranslation } from 'react-i18next';

interface ServerRailProps {
  servers: Server[];
  activeServerId: string | null;
  /** Server of the voice channel we are connected to (null when not in voice) */
  voiceServerId: string | null;
  isHomeActive: boolean;
  selectedDmFriendId: string | null;
  unreadUsers: { friend: FriendUser; count: number }[];
  newAcceptedFriends: FriendUser[];
  /** Server id → unread mention count (0: unread messages only) */
  unreadServers: Map<string, number>;
  pendingIncomingCount: number;
  /** Signed in: create-server button (and the admin console for admins) */
  showServerActions: boolean;
  isAdmin: boolean;
  adminOpenReports: number;
  unreadFeedbackReplies: number;
  onHome: () => void;
  onOpenNewFriend: (friend: FriendUser) => void;
  onOpenDm: (friend: FriendUser) => void;
  onOpenServer: (server: Server) => void;
  onServerContextMenu: (e: MouseEvent, server: Server) => void;
  onOpenAdmin: () => void;
  onCreateServer: () => void;
  onOpenHelp: (tab: HelpTab) => void;
}

/** Left rail: home, unread DMs and new friends, servers, admin console, update, help. */
export function ServerRail({
  servers,
  activeServerId,
  voiceServerId,
  isHomeActive,
  selectedDmFriendId,
  unreadUsers,
  newAcceptedFriends,
  unreadServers,
  pendingIncomingCount,
  showServerActions,
  isAdmin,
  adminOpenReports,
  unreadFeedbackReplies,
  onHome,
  onOpenNewFriend,
  onOpenDm,
  onOpenServer,
  onServerContextMenu,
  onOpenAdmin,
  onCreateServer,
  onOpenHelp,
}: ServerRailProps) {
  const { t } = useTranslation();
  const [failedServerIcons, setFailedServerIcons] = useState<Record<string, boolean>>({});
  const { isUpdateAvailable, updateVersion, isUpdating, updateStatusText, requestUpdate } =
    useAppUpdate();

  return (
    <aside className="w-[72px] md:w-[84px] bg-[#11131a] border-r border-[#262a39] flex flex-col items-center py-4 gap-3 shrink-0 z-20 overflow-y-auto overflow-x-hidden no-scrollbar">
      <Tooltip position="right" content={t('serverRail.homeFriendsDms')}>
        <button
          type="button"
          onClick={onHome}
          className="relative flex items-center justify-center w-14 h-14 cursor-pointer"
        >
          {isHomeActive && (
            <div className="absolute -left-2 w-1 h-7 bg-[#00f59b] shadow-[0_0_8px_#00f59b]" />
          )}
          <ThemeLogo className="w-full h-full object-contain" />

          {pendingIncomingCount > 0 && (
            <span className="absolute -top-1.5 -right-1.5 min-w-4.5 h-4.5 px-1 rounded-full bg-rose-500 text-white font-mono text-[10px] font-bold flex items-center justify-center border-2 border-[#11131a] shadow-[0_0_8px_rgba(244,63,94,0.6)] animate-pulse z-20 pointer-events-none">
              {pendingIncomingCount > 99 ? '99+' : pendingIncomingCount}
            </span>
          )}
        </button>
      </Tooltip>

      <div className="w-10 h-[1px] bg-[#262a39]" />

      {/* New private messages (squares of users with unread messages) & newly accepted friends.
        Limited height with clean scrolling: with many unread, servers stay reachable. */}
      {(unreadUsers.length > 0 || newAcceptedFriends.length > 0) && (
        <>
          <div className="space-y-3 flex flex-col items-center w-full px-2 py-1 shrink-0 max-h-[35%] overflow-y-auto overflow-x-hidden no-scrollbar">
            {/* Squares of newly accepted friends with a rotating animated green gradient outline */}
            {newAcceptedFriends
              .filter((friend) => !unreadUsers.some((u) => u.friend.id === friend.id))
              .map((friend) => {
                const avatar = friend.avatarUrl;
                return (
                  <Tooltip
                    key={`new-friend-${friend.id}`}
                    position="right"
                    content={t('serverRail.newFriend', { username: friend.username })}
                  >
                    <button
                      onClick={() => onOpenNewFriend(friend)}
                      className="group relative flex items-center justify-center w-12 h-12 transition-all duration-300 cursor-pointer shrink-0"
                    >
                      {/* Container with a rotating animated green gradient outline */}
                      <div className="relative w-12 h-12 p-[2px] overflow-hidden flex items-center justify-center shadow-[0_0_15px_rgba(var(--theme-color-rgb,0,245,155),0.4)]">
                        {/* Theme-colored gradient laser spinning around the square */}
                        <div
                          className="absolute inset-[-100%] animate-[spin_2.5s_linear_infinite]"
                          style={{
                            background:
                              'conic-gradient(from 0deg, transparent 0deg, var(--theme-color, #00f59b) 90deg, transparent 180deg, var(--theme-color, #00f59b) 270deg, transparent 360deg)',
                          }}
                        />
                        {/* Dark inner background */}
                        <div className="relative w-full h-full bg-[#161823] flex items-center justify-center z-10 overflow-hidden">
                          {avatar ? (
                            <img
                              src={getAvatarUrl(avatar)}
                              alt={friend.username}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                            />
                          ) : (
                            <span className="font-['Space_Grotesk'] font-bold text-xs uppercase text-[#00f59b] tracking-wider">
                              {friend.username.slice(0, 2).toUpperCase()}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  </Tooltip>
                );
              })}

            {unreadUsers.map(({ friend, count }) => {
              const isSelected = selectedDmFriendId === friend.id;
              const avatar = friend.avatarUrl;
              return (
                <Tooltip
                  key={friend.id}
                  position="right"
                  content={t('serverRail.unreadFrom', { username: friend.username, count })}
                >
                  <button
                    onClick={() => onOpenDm(friend)}
                    className="group relative flex items-center justify-center w-12 h-12 transition-all duration-300 cursor-pointer shrink-0"
                  >
                    {isSelected && (
                      <div className="absolute -left-2 w-1 h-7 bg-[#00f59b] shadow-[0_0_8px_#00f59b]" />
                    )}
                    <div
                      className={`w-12 h-12 border flex items-center justify-center transition-all duration-300 relative overflow-hidden ${
                        isSelected
                          ? 'border-[#00f59b] bg-[#00f59b]/15 shadow-[0_0_16px_rgba(var(--theme-color-rgb,0,245,155),0.35)]'
                          : 'border-[#2e3346] group-hover:border-[#00f59b] bg-[#1a1d28] group-hover:bg-[#202534]'
                      }`}
                    >
                      {avatar ? (
                        <img
                          src={getAvatarUrl(avatar)}
                          alt={friend.username}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                        />
                      ) : (
                        <span className="font-['Space_Grotesk'] font-bold text-xs uppercase text-white">
                          {friend.username.slice(0, 2).toUpperCase()}
                        </span>
                      )}
                    </div>

                    {count > 0 && (
                      <span className="absolute -top-1.5 -right-1.5 min-w-4.5 h-4.5 px-1 rounded-full bg-rose-500 text-white font-mono text-[10px] font-bold flex items-center justify-center border-2 border-[#11131a] shadow-[0_0_8px_rgba(244,63,94,0.6)] animate-pulse z-20 pointer-events-none">
                        {count > 99 ? '99+' : count}
                      </span>
                    )}
                  </button>
                </Tooltip>
              );
            })}
          </div>

          <div className="w-10 h-[1px] bg-[#262a39]" />
        </>
      )}

      {/* Server list */}
      <div className="flex-1 w-full overflow-y-auto space-y-3 flex flex-col items-center px-2 py-1">
        {servers.map((server) => {
          const isActive = activeServerId === server.id;
          const isVoiceOnThisServer = voiceServerId === server.id;
          return (
            <Tooltip key={server.id} position="right" content={server.name}>
              <button
                onClick={() => onOpenServer(server)}
                onContextMenu={(e) => onServerContextMenu(e, server)}
                className="group relative flex items-center justify-center w-12 h-12 transition-all duration-200 cursor-pointer"
              >
                {isActive ? (
                  <div className="absolute -left-2 w-1 h-7 bg-[#00f59b] shadow-[0_0_8px_#00f59b]" />
                ) : (
                  unreadServers.has(server.id) && (
                    <div
                      className="absolute -left-2 w-1 h-2.5 bg-white"
                      aria-label={t('serverRail.unreadMessages')}
                    />
                  )
                )}
                {!isActive && (unreadServers.get(server.id) ?? 0) > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-4.5 h-4.5 px-1 rounded-full bg-rose-500 text-white font-mono text-[10px] font-bold flex items-center justify-center border-2 border-[#11131a] shadow-[0_0_8px_rgba(244,63,94,0.6)] animate-pulse z-20 pointer-events-none">
                    {unreadServers.get(server.id)! > 99 ? '99+' : unreadServers.get(server.id)}
                  </span>
                )}

                <div
                  className={`w-12 h-12 flex items-center justify-center font-['Space_Grotesk'] font-bold text-sm border transition-all duration-200 relative overflow-hidden ${
                    isActive
                      ? 'border-[#00f59b] bg-[#00f59b]/15 text-[#00f59b] shadow-[0_0_16px_rgba(var(--theme-color-rgb,0,245,155),0.25)]'
                      : 'border-[#2c3143] bg-[#1a1d28] text-[#a4a7b8] hover:border-[#00f59b]/60 hover:text-white'
                  }`}
                >
                  {server.iconUrl && !failedServerIcons[server.id] ? (
                    <img
                      src={getMediaUrl(server.iconUrl)}
                      alt={server.name}
                      className="w-full h-full object-cover"
                      onError={() => {
                        setFailedServerIcons((prev) => ({ ...prev, [server.id]: true }));
                      }}
                    />
                  ) : (
                    <span>{server.name.slice(0, 2).toUpperCase()}</span>
                  )}
                </div>

                {/* Green voice speaker badge */}
                {isVoiceOnThisServer && (
                  <span
                    title={t('serverRail.inVoiceOnThisServer')}
                    className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-[#00f59b] text-black flex items-center justify-center shadow-[0_0_8px_#00f59b] animate-pulse z-10"
                  >
                    <Volume2 className="w-2.5 h-2.5" />
                  </span>
                )}
              </button>
            </Tooltip>
          );
        })}

        {showServerActions && (
          <>
            {isAdmin && (
              <Tooltip
                position="right"
                content={
                  adminOpenReports > 0
                    ? t('serverRail.adminOpenReports', { count: adminOpenReports })
                    : t('serverRail.adminConsole')
                }
              >
                <button
                  type="button"
                  onClick={onOpenAdmin}
                  className="btn-cyber-interactive group relative flex items-center justify-center w-12 h-12 border border-[#00f59b]/50 bg-[#00f59b]/15 hover:bg-[#00f59b]/30 text-[#00f59b] shadow-[0_0_12px_rgba(var(--theme-color-rgb,0,245,155),0.25)] cursor-pointer"
                >
                  <ShieldCheck className="w-5 h-5 transition-transform group-hover:scale-110 duration-200" />
                  {adminOpenReports > 0 ? (
                    <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 flex items-center justify-center bg-amber-400 text-black font-mono text-[10px] font-bold leading-none shadow-[0_0_10px_rgba(251,191,36,0.6)]">
                      {adminOpenReports > 99 ? '99+' : adminOpenReports}
                    </span>
                  ) : (
                    <span className="absolute -top-1 -right-1 flex h-2.5 w-2.5">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#00f59b] opacity-75" />
                      <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#00f59b]" />
                    </span>
                  )}
                </button>
              </Tooltip>
            )}
            <Tooltip position="right" content={t('help.serveur.title')}>
              <button
                onClick={onCreateServer}
                className="btn-cyber-interactive group flex items-center justify-center w-12 h-12 border border-dashed border-[#2e3346] hover:border-[#00f59b] bg-[#191c26] hover:bg-[#00f59b]/10 text-[#7a7d8d] hover:text-[#00f59b] transition-all duration-200 cursor-pointer"
              >
                <Plus className="w-5 h-5 transition-transform group-hover:rotate-90 duration-300" />
              </button>
            </Tooltip>
          </>
        )}
      </div>

      <div className="pt-2 flex flex-col items-center gap-1">
        {/* Update available: visible from any screen */}
        {isUpdateAvailable && (
          <Tooltip
            position="right"
            content={
              isUpdating
                ? updateStatusText || t('serverRail.updating')
                : t('serverRail.installTheUpdate', {
                    v1: updateVersion ? ` v${updateVersion}` : '',
                  })
            }
          >
            <button
              type="button"
              onClick={requestUpdate}
              disabled={isUpdating}
              aria-label={
                updateVersion
                  ? t('serverRail.installUpdateV', { updateVersion })
                  : t('serverRail.installTheUpdate2')
              }
              className="mb-2 flex items-center justify-center w-12 h-12 bg-[#00f59b] hover:bg-[#00d688] text-black border border-[#00f59b] shadow-[0_0_20px_rgba(var(--theme-color-rgb,0,245,155),0.6)] animate-pulse cursor-pointer active:scale-95 transition disabled:cursor-wait"
            >
              {isUpdating ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <ArrowUpCircle className="w-5 h-5" />
              )}
            </button>
          </Tooltip>
        )}
        <div className="mb-1 flex items-center">
          {/* Help: guide, shortcuts and feedback (the only access to feedback on phones) */}
          <Tooltip
            position="right"
            content={
              unreadFeedbackReplies > 0
                ? t('serverRail.replyFromTheKzztTeam')
                : t('shortcuts.helpAndKeyboardShortcuts')
            }
            shortcut="?"
          >
            <button
              type="button"
              onClick={() => onOpenHelp(unreadFeedbackReplies > 0 ? 'feedback' : 'help')}
              aria-label={
                unreadFeedbackReplies > 0
                  ? t('serverRail.helpAReplyFromThe')
                  : t('shortcuts.helpAndKeyboardShortcuts')
              }
              className="relative block p-1.5 text-white/80 hover:text-[#00f59b] transition-colors cursor-pointer"
            >
              <CircleHelp className="w-4 h-4" />
              {unreadFeedbackReplies > 0 && (
                <span className="absolute top-0.5 right-0.5 w-2 h-2 rounded-full bg-[#00f59b] shadow-[0_0_6px_#00f59b] animate-pulse" />
              )}
            </button>
          </Tooltip>
        </div>
        <div className="flex gap-0.5">
          <span className="w-1.5 h-1 bg-[#00f59b]" />
          <span className="w-1.5 h-1 bg-[#00f59b]" />
          <span className="w-1.5 h-1 bg-[#252835]" />
        </div>
        <span className="font-mono text-[8px] text-[#5c5f6e]">// V {CURRENT_APP_VERSION}</span>
      </div>
    </aside>
  );
}
