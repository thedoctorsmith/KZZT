import { type Channel, type Friendship, type Server, type ServerMember } from '@kzzt/shared';
import { useState } from 'react';
import { ChevronRight, Circle, Gamepad2, Music, Users, X } from 'lucide-react';
import { music, useMusic } from '../lib/music/musicStore';
import { MusicVideoSlot } from './music/MusicPlayerHost';
import { MusicQueuePanel } from './music/MusicQueuePanel';
import { MusicEq, useIsWide } from './music/musicUi';
import { API_BASE_URL, getAvatarUrl } from '../lib/api';
import type { MemberModalTarget, PresenceInfo, StateSetter } from '../lib/uiTypes';
import { useAuth } from '../context/AuthContext';
import { useSteam } from '../context/SteamContext';
import { AvatarFrame } from './AvatarFrame';
import { ProfilePlate } from './ProfilePlate';
import { useTranslation } from 'react-i18next';

const COLLAPSED_KEY = 'kzzt_members_collapsed';

const COLLAPSE_BTN =
  'hidden lg:flex w-7 h-7 items-center justify-center shrink-0 border border-[#262a39] rounded text-[#8e92a4] hover:text-[#00f59b] hover:bg-[#1a1d29] transition cursor-pointer';

/** Right column with the server members (drawer on mobile, collapsible on desktop). */
export function MembersSidebar({
  activeServer,
  isFriendsView,
  friendsList,
  getPresenceInfo,
  isMobileMembersOpen,
  setIsMobileMembersOpen,
  setSelectedMemberModal,
  onMemberContextMenu,
  musicChannel,
}: {
  // Text channel on screen: if it has music, the panel offers the "File" tab
  musicChannel: Channel | null;
  activeServer: Server | null;
  isFriendsView: boolean;
  friendsList: Friendship[];
  getPresenceInfo: (userId: string) => PresenceInfo;
  isMobileMembersOpen: boolean;
  setIsMobileMembersOpen: StateSetter<boolean>;
  setSelectedMemberModal: StateSetter<MemberModalTarget | null>;
  /** Right-click on a member: action menu (profile, private message, mention…) */
  onMemberContextMenu: (e: React.MouseEvent, member: ServerMember) => void;
}) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { nowPlaying } = useSteam();
  const { states, listening, prefs, panelTab } = useMusic();
  const [collapsed, setCollapsedState] = useState(() => {
    try {
      return localStorage.getItem(COLLAPSED_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const setCollapsed = (next: boolean) => {
    setCollapsedState(next);
    try {
      localStorage.setItem(COLLAPSED_KEY, String(next));
    } catch {}
  };
  const wide = useIsWide();
  const musicState = musicChannel ? states[musicChannel.id] : undefined;
  const musicOn = Boolean(musicState?.enabled);
  const tab = musicOn ? panelTab : 'members';
  const listeningState = listening ? states[listening.channelId] : undefined;
  const listeningElsewhere = Boolean(listening && listening.channelId !== musicChannel?.id);
  // Video at the top of the panel (large screen): collapsed banner, or listening to another channel of the server
  const showMini = Boolean(
    wide &&
    listening &&
    activeServer &&
    listening.serverId === activeServer.id &&
    listeningState?.current &&
    (prefs.folded || listeningElsewhere),
  );
  // YouTube mutes without a visible video: the column stays open while it holds the video
  const isCollapsed = collapsed && !showMini;
  const collapseButton = !showMini && (
    <button
      type="button"
      onClick={() => setCollapsed(true)}
      className={COLLAPSE_BTN}
      aria-label={t('membersSidebar.collapseTheColumn')}
      title={t('membersSidebar.collapseTheColumn')}
    >
      <ChevronRight className="w-4 h-4" />
    </button>
  );
  const listeningName = listening
    ? activeServer?.channels?.find((c) => c.id === listening.channelId)?.name
    : undefined;
  const onlineCount =
    activeServer?.members?.filter((m) => getPresenceInfo(m.userId).status !== 'OFFLINE').length ||
    (user ? 1 : 0);
  const totalCount = activeServer?.members?.length || activeServer?.membersCount || 1;
  const tabClass = (selected: boolean) =>
    `flex-1 -mb-px border-b-2 px-1 pt-2 pb-2.5 min-h-[40px] font-mono text-[10px] uppercase flex items-center justify-center gap-1.5 cursor-pointer transition ${
      selected
        ? 'text-white border-[#00f59b]'
        : 'text-[#717588] border-transparent hover:text-[#d3d5de]'
    }`;
  return (
    <>
      {/* Right sidebar: members (only shown on a server) */}
      {activeServer && !isFriendsView && (
        <>
          {/* Mobile backdrop for the member drawer */}
          {isMobileMembersOpen && (
            <div
              data-drawer-backdrop="members"
              onClick={() => setIsMobileMembersOpen(false)}
              className="fixed inset-0 z-40 bg-black/75 backdrop-blur-xs lg:hidden animate-in fade-in duration-200"
              aria-hidden="true"
            />
          )}

          {/* Collapsed column (desktop): narrow strip to reopen it */}
          {isCollapsed && (
            <aside className="hidden lg:flex w-12 shrink-0 flex-col items-center gap-2 py-4 bg-[#13151e] border-l border-[#262a39]">
              <button
                type="button"
                onClick={() => setCollapsed(false)}
                className="flex flex-col items-center gap-1 text-[#8e92a4] hover:text-[#00f59b] transition cursor-pointer"
                aria-label={t('membersSidebar.membersOnlineOf', { onlineCount, totalCount })}
              >
                <Users className="w-4 h-4" />
                <span className="font-mono text-[10px] text-[#00f59b]">{onlineCount}</span>
              </button>
            </aside>
          )}

          <aside
            data-drawer="members"
            className={`
            fixed inset-y-0 right-0 z-50 w-72 max-w-[85vw] bg-[#13151e] border-l border-[#262a39] shadow-2xl p-4 flex flex-col h-full shrink-0 overflow-hidden transition-transform duration-300 ease-in-out
            lg:static lg:inset-auto lg:w-64 lg:translate-x-0 lg:z-auto lg:shadow-none ${isCollapsed ? 'lg:hidden' : 'lg:flex'}
            ${isMobileMembersOpen ? 'translate-x-0' : 'translate-x-full lg:translate-x-0'}
          `}
          >
            {showMini && (
              <div className="mb-3 shrink-0">
                <div className="border border-[#2c3144] bg-black">
                  <MusicVideoSlot className="w-full h-[200px]" />
                </div>
                {listeningElsewhere && (
                  <div className="mt-1.5 flex items-center gap-2 min-w-0">
                    <MusicEq paused={!listeningState?.playing} />
                    <span
                      className="flex-1 min-w-0 font-mono text-[10px] uppercase text-[#717588] truncate"
                      title={t('membersSidebar.listeningIn', { v1: listeningName ?? 'salon' })}
                    >
                      // <span className="text-[#d3d5de]">#{listeningName ?? 'salon'}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => music.unlisten()}
                      className="font-mono text-[11px] uppercase tracking-wider text-[#737686] hover:text-white px-1 min-h-[32px] cursor-pointer shrink-0"
                    >
                      {t('membersSidebar.leave')}
                    </button>
                  </div>
                )}
              </div>
            )}
            <div className="mb-4 flex-1 min-h-0 flex flex-col">
              {musicOn && musicState ? (
                <div
                  role="tablist"
                  className="flex items-stretch border-b border-[#262a39] mb-3 shrink-0"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'members'}
                    onClick={() => music.setPanelTab('members')}
                    className={tabClass(tab === 'members')}
                  >
                    <span className="whitespace-nowrap">
                      {t('membersSidebar.members')}{' '}
                      <span className="text-[#00f59b]">[ {totalCount} ]</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'queue'}
                    onClick={() => music.setPanelTab('queue')}
                    className={tabClass(tab === 'queue')}
                  >
                    <Music className="w-3.5 h-3.5 shrink-0" />{' '}
                    <span className="whitespace-nowrap">{t('membersSidebar.queue')}</span>{' '}
                    <span className="text-[#00f59b] whitespace-nowrap">
                      [ {musicState.queue.length + (musicState.current ? 1 : 0)} ]
                    </span>
                  </button>
                  <div className="hidden lg:flex items-center pl-1">{collapseButton}</div>
                  <button
                    type="button"
                    onClick={() => setIsMobileMembersOpen(false)}
                    className="lg:hidden w-10 flex items-center justify-center text-[#717588] hover:text-[#00f59b] transition cursor-pointer touch-manipulation"
                    title={t('common.close')}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <div className="flex items-center justify-between font-mono text-[10px] uppercase text-[#717588] mb-3 shrink-0">
                  <span>{t('membersSidebar.hubMembers')}</span>
                  <div className="flex items-center gap-2">
                    {collapseButton}
                    <button
                      type="button"
                      onClick={() => setIsMobileMembersOpen(false)}
                      className="lg:hidden w-10 h-10 flex items-center justify-center text-[#717588] hover:text-[#00f59b] transition cursor-pointer touch-manipulation"
                      title={t('common.close')}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}

              {tab === 'queue' && musicState ? (
                <MusicQueuePanel state={musicState} />
              ) : (
                <div className="space-y-2 flex-1 min-h-0 overflow-y-auto chat-scrollbar">
                  {(() => {
                    const rawMembers = activeServer?.members || [];
                    const sortedMembers = [...rawMembers].sort((a, b) => {
                      const isMeA = a.userId === user?.id;
                      const isMeB = b.userId === user?.id;
                      if (isMeA) return -1;
                      if (isMeB) return 1;
                      const presA = getPresenceInfo(a.userId).status;
                      const presB = getPresenceInfo(b.userId).status;
                      const isOnlineA = presA !== 'OFFLINE';
                      const isOnlineB = presB !== 'OFFLINE';
                      if (isOnlineA && !isOnlineB) return -1;
                      if (!isOnlineA && isOnlineB) return 1;
                      return (a.user?.username || '').localeCompare(b.user?.username || '');
                    });

                    if (sortedMembers.length > 0) {
                      return sortedMembers.map((mem) => {
                        const isMe = mem.userId === user?.id;
                        const memberUser = isMe && user ? { ...mem.user, ...user } : mem.user;
                        const avatar = memberUser.avatarUrl;
                        const isOwner = mem.role === 'OWNER' || mem.userId === activeServer.ownerId;
                        const isAdmin = mem.role === 'ADMIN';
                        const mPres = getPresenceInfo(mem.userId);
                        const playing =
                          mPres.status !== 'OFFLINE' ? nowPlaying[mem.userId] : undefined;

                        return (
                          <div
                            key={mem.id || mem.userId}
                            onContextMenu={(e) => onMemberContextMenu(e, mem)}
                            onClick={() => {
                              if (isMe) return;
                              setIsMobileMembersOpen(false);
                              const existingFriendship = friendsList.find(
                                (f) =>
                                  f.friend.id === mem.userId ||
                                  f.requesterId === mem.userId ||
                                  f.addresseeId === mem.userId,
                              );
                              setSelectedMemberModal({
                                user: mem.user,
                                member: mem,
                                isFriend: existingFriendship?.status === 'ACCEPTED',
                                isPending: existingFriendship?.status === 'PENDING',
                              });
                            }}
                            className={`relative isolate p-2.5 min-h-[44px] border border-[#2c3144] hover:border-[#00f59b]/50 bg-[#1a1d29] flex items-center justify-between group transition rounded-sm touch-manipulation ${
                              !isMe ? 'cursor-pointer hover:bg-[#202536]' : ''
                            }`}
                          >
                            <ProfilePlate userId={mem.userId} fade="narrow" />
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="relative shrink-0">
                                {avatar ? (
                                  <img
                                    src={
                                      avatar.startsWith('http')
                                        ? avatar
                                        : `${API_BASE_URL}${avatar}`
                                    }
                                    alt={memberUser.username}
                                    className="w-7 h-7 rounded-full object-cover border border-[#00f59b]/50"
                                  />
                                ) : (
                                  <div className="w-7 h-7 rounded-full border border-[#00f59b]/50 bg-[#222636] flex items-center justify-center font-['Space_Grotesk'] font-bold text-xs text-[#00f59b]">
                                    {memberUser.username?.charAt(0).toUpperCase()}
                                  </div>
                                )}
                                <AvatarFrame userId={mem.userId} />
                                <span
                                  className={`w-2 h-2 rounded-full border border-[#1a1d29] absolute -bottom-0.5 -right-0.5 ${mPres.dotBg}`}
                                  title={mPres.label}
                                />
                              </div>
                              <div className="truncate">
                                <p className="font-['Space_Grotesk'] font-bold text-xs text-white uppercase truncate group-hover:text-[#00f59b] transition">
                                  {memberUser.username}
                                </p>
                                <div className="flex items-center gap-1.5">
                                  {playing ? (
                                    <span
                                      className="font-mono text-[9px] text-[#00f59b] truncate flex items-center gap-1 min-w-0"
                                      title={t('membersSidebar.playing', { name: playing.name })}
                                    >
                                      <Gamepad2 className="w-2.5 h-2.5 shrink-0" />
                                      <span className="truncate">{playing.name}</span>
                                    </span>
                                  ) : (
                                    <span className="font-mono text-[9px] text-[#717486]">
                                      #{memberUser.discriminator || '0001'}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            {/* Opaque background: the label stays readable on a plate */}
                            <span className="flex shrink-0 bg-[#1a1d29] rounded-sm">
                              <span
                                className={`font-mono text-[8px] px-1 py-0.5 uppercase border rounded-sm ${
                                  isOwner
                                    ? 'border-[#00f59b]/40 bg-[#00f59b]/10 text-[#00f59b]'
                                    : isAdmin
                                      ? 'border-amber-400/40 bg-amber-400/10 text-amber-400'
                                      : 'border-[#2d3042] text-[#7a7d8d]'
                                }`}
                              >
                                {isOwner ? 'OWNER' : isAdmin ? 'ADMIN' : t('membersSidebar.member')}
                              </span>
                            </span>
                          </div>
                        );
                      });
                    }

                    if (user) {
                      return (
                        <div className="p-2 border border-[#2c3144] bg-[#1a1d29] flex items-center justify-between group hover:border-[#00f59b] transition rounded-sm">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="relative shrink-0">
                              {user.avatarUrl ? (
                                <img
                                  src={getAvatarUrl(user.avatarUrl)}
                                  alt={user.username}
                                  className="w-7 h-7 rounded-full object-cover border border-[#00f59b]/50"
                                />
                              ) : (
                                <div className="w-7 h-7 border border-[#00f59b] bg-[#222636] flex items-center justify-center font-['Space_Grotesk'] font-bold text-xs text-[#00f59b] rounded-full">
                                  {user.username.charAt(0).toUpperCase()}
                                </div>
                              )}
                              <Circle className="w-2 h-2 fill-[#00f59b] text-[#00f59b] absolute -bottom-0.5 -right-0.5" />
                            </div>
                            <div className="truncate">
                              <p className="font-['Space_Grotesk'] font-bold text-xs text-white uppercase truncate">
                                {user.username}
                              </p>
                              <div className="flex items-center gap-1.5">
                                <span className="font-mono text-[9px] text-[#00f59b]">
                                  #{user.discriminator || '0001'}
                                </span>
                              </div>
                            </div>
                          </div>
                          <span className="font-mono text-[8px] border border-[#00f59b]/40 bg-[#00f59b]/10 text-[#00f59b] px-1 py-0.5 uppercase rounded-sm">
                            OWNER
                          </span>
                        </div>
                      );
                    }

                    return null;
                  })()}
                </div>
              )}
            </div>
          </aside>
        </>
      )}
    </>
  );
}
