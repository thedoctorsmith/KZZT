import type { MouseEvent } from 'react';
import { EyeOff, Trash2, WifiOff } from 'lucide-react';
import type { FriendUser, Friendship, Server } from '@kzzt/shared';
import { getAvatarUrl } from '../lib/api';
import type { PresenceInfo } from '../lib/uiTypes';
import { AvatarFrame } from './AvatarFrame';
import { ProfilePlate } from './ProfilePlate';
import { ThemeLogo } from './ThemeLogo';
import { UnreadMark } from './UnreadMarks';
import { useTranslation } from 'react-i18next';

interface DmSidebarProps {
  isFriendsView: boolean;
  selectedDmFriendId: string | null;
  contacts: FriendUser[];
  friendsList: Friendship[];
  unreadDms: Record<string, number>;
  hasUnreadDms: boolean;
  deletedContactIds: Set<string>;
  disconnectedDmFriendId: string | null;
  newBadgeFriendIds: Set<string>;
  servers: Server[];
  /** Server id → unread mention count (0: unread messages only) */
  unreadServers: Map<string, number>;
  getPresenceInfo: (userId: string) => PresenceInfo;
  onOpenFriends: () => void;
  onSelectContact: (contact: FriendUser) => void;
  onContactContextMenu: (
    e: MouseEvent,
    contact: FriendUser,
    isDeleted: boolean,
    isAcceptedFriend: boolean,
  ) => void;
  onPurgeConversation: (contactId: string) => void;
  onHideConversation: (contactId: string) => void;
  onSelectServer: (server: Server) => void;
}

/** Channel column outside a server: friend list link, private conversations, servers. */
export function DmSidebar({
  isFriendsView,
  selectedDmFriendId,
  contacts: activeDmContacts,
  friendsList,
  unreadDms,
  hasUnreadDms,
  deletedContactIds,
  disconnectedDmFriendId,
  newBadgeFriendIds,
  servers,
  unreadServers,
  getPresenceInfo,
  onOpenFriends,
  onSelectContact,
  onContactContextMenu,
  onPurgeConversation,
  onHideConversation,
  onSelectServer,
}: DmSidebarProps) {
  const { t } = useTranslation();
  return (
    <div className="space-y-4">
      <div
        onClick={onOpenFriends}
        className={`flex items-center justify-between px-3 py-2.5 min-h-[44px] sm:min-h-0 rounded-sm border font-mono text-xs cursor-pointer transition touch-manipulation ${
          isFriendsView && !selectedDmFriendId
            ? 'bg-[#00f59b]/15 border-[#00f59b] text-white shadow-[0_0_12px_rgba(var(--theme-color-rgb,0,245,155),0.2)]'
            : 'bg-[#1a1d29] border-[#262a39] text-[#8a8d9e] hover:text-white hover:bg-[#202534]'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0 truncate">
          <ThemeLogo className="w-4 h-4 object-contain shrink-0" />
          <span className="font-bold tracking-wide truncate">{t('dmSidebar.friendsList')}</span>
        </div>
        {hasUnreadDms && (
          <span className="w-2 h-2 rounded-full bg-[#00f59b] shadow-[0_0_6px_#00f59b] animate-pulse shrink-0" />
        )}
      </div>

      {/* MESSAGES PRIVÉS section */}
      <div className="pt-2 border-t border-[#1a1c27]">
        <div className="px-1 mb-2 flex items-center justify-between text-[10px] font-mono font-bold uppercase tracking-wider text-[#636677]">
          <span className="truncate">{t('dmSidebar.privateMessages')}</span>
          <span className="text-[9px] text-[#00f59b] shrink-0 ml-1">
            [ {activeDmContacts.length} ]
          </span>
        </div>

        <div className="space-y-1">
          {activeDmContacts.length === 0 ? (
            <p className="text-[11px] font-mono text-[#525566] px-2 py-1">
              {t('dmSidebar.noContactsAvailable')}
            </p>
          ) : (
            activeDmContacts.map((contact) => {
              const isSelected = selectedDmFriendId === contact.id;
              const unread = unreadDms[contact.id] || 0;
              const fPresence = getPresenceInfo(contact.id);
              const isContactDeleted = Boolean(
                deletedContactIds.has(contact.id) ||
                (disconnectedDmFriendId === contact.id &&
                  !friendsList.some((f) => f.friend.id === contact.id)),
              );
              const isAcceptedFriend = friendsList.some(
                (f) => f.friend.id === contact.id && f.status === 'ACCEPTED',
              );

              return (
                <button
                  key={contact.id}
                  type="button"
                  onClick={() => onSelectContact(contact)}
                  onContextMenu={(e) =>
                    onContactContextMenu(e, contact, isContactDeleted, isAcceptedFriend)
                  }
                  className={`relative isolate w-full flex items-center justify-between px-2.5 py-2 min-h-[44px] sm:min-h-0 rounded-sm text-xs font-mono transition text-left cursor-pointer group touch-manipulation ${
                    isSelected
                      ? 'bg-[#00f59b]/15 text-white border border-[#00f59b]/50 shadow-[0_0_10px_rgba(var(--theme-color-rgb,0,245,155),0.15)]'
                      : isContactDeleted
                        ? 'text-[#6a6d7e] hover:text-rose-200 hover:bg-rose-500/10 border border-transparent'
                        : 'text-[#8a8d9e] hover:text-white hover:bg-[#1e2230] border border-transparent'
                  }`}
                >
                  {!isContactDeleted && <ProfilePlate userId={contact.id} fade="narrow" />}
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <div className="relative shrink-0">
                      {contact.avatarUrl ? (
                        <img
                          src={getAvatarUrl(contact.avatarUrl)}
                          alt={contact.username}
                          className="w-6 h-6 rounded-full object-cover"
                        />
                      ) : (
                        <div className="w-6 h-6 rounded-full bg-[#181a26] border border-[#2c3144] flex items-center justify-center font-bold text-[9px] text-[#00f59b]">
                          {contact.username.charAt(0).toUpperCase()}
                        </div>
                      )}
                      {!isContactDeleted && <AvatarFrame userId={contact.id} />}
                      {isContactDeleted ? (
                        <span
                          className="absolute -bottom-1 -right-1 w-3.5 h-3.5 rounded-full bg-[#181a26] border border-rose-500/80 flex items-center justify-center text-rose-400 shadow-[0_0_8px_#f43f5e]"
                          title={t('app.signalLostAccountNotFound')}
                        >
                          <WifiOff className="w-2 h-2 text-rose-400" />
                        </span>
                      ) : (
                        <span
                          className={`absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full border border-[#151821] ${fPresence.dotBg}`}
                          title={fPresence.label}
                        />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <span
                        className={`truncate block ${isContactDeleted ? 'line-through text-[#717486] group-hover:text-rose-300' : ''}`}
                      >
                        {contact.username}
                      </span>
                      {isContactDeleted && (
                        <span className="flex items-center gap-1 text-[9px] font-mono text-rose-400/90 leading-none mt-0.5 truncate">
                          <WifiOff className="w-2.5 h-2.5 shrink-0" />
                          <span className="truncate">{t('dmSidebar.disconnected')}</span>
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 ml-2">
                    {isContactDeleted ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onPurgeConversation(contact.id);
                        }}
                        className="p-1 rounded-sm text-[#717588] hover:text-rose-400 hover:bg-rose-500/20 transition cursor-pointer"
                        title={t('app.purgeTheConversationFromThe')}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    ) : (
                      <>
                        {newBadgeFriendIds.has(contact.id) && (
                          <span className="flex bg-[#151821]">
                            <span className="px-1.5 py-0.5 bg-[#00f59b]/20 border border-[#00f59b]/60 text-[#00f59b] font-mono text-[9px] font-bold uppercase tracking-wider shadow-[0_0_8px_rgba(var(--theme-color-rgb,0,245,155),0.4)]">
                              new
                            </span>
                          </span>
                        )}
                        {unread > 0 && (
                          <span className="px-1.5 py-0.5 bg-[#00f59b] text-black font-bold text-[9px] rounded-full shadow-[0_0_8px_#00f59b] animate-bounce">
                            {unread > 99 ? '99+' : unread}
                          </span>
                        )}
                        {!isAcceptedFriend && (
                          <span
                            role="button"
                            tabIndex={0}
                            onClick={(e) => {
                              e.stopPropagation();
                              onHideConversation(contact.id);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                e.stopPropagation();
                                onHideConversation(contact.id);
                              }
                            }}
                            className="opacity-100 sm:opacity-0 group-hover:opacity-100 focus-visible:opacity-100 p-1 rounded-sm text-[#717588] hover:text-white hover:bg-[#252938] transition cursor-pointer"
                            title={t('app.hideTheConversationOnlyFor')}
                          >
                            <EyeOff className="w-3.5 h-3.5" />
                          </span>
                        )}
                      </>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      <div className="pt-2 border-t border-[#1a1c27]">
        <div className="px-1 mb-2 flex items-center justify-between text-[10px] font-mono font-bold uppercase tracking-wider text-[#636677]">
          <span>{t('dmSidebar.yourServers')}</span>
          <span className="text-[9px] text-[#00f59b]">[ {servers.length} ]</span>
        </div>
        <div className="space-y-1">
          {servers.map((s) => (
            <button
              key={s.id}
              onClick={() => onSelectServer(s)}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-xs font-mono hover:text-white hover:bg-[#1e2230] rounded-sm transition text-left cursor-pointer ${unreadServers.has(s.id) ? 'text-white font-bold' : 'text-[#8a8d9e]'}`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <span className="truncate">{s.name}</span>
                <UnreadMark mentions={unreadServers.get(s.id)} />
              </span>
              <span className="text-[10px] text-[#00f59b]">&gt;</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
