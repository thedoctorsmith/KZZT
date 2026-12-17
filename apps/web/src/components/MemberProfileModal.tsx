import { useEffect, useState } from 'react';
import { type FriendUser, type Server, type UserProfileSummary } from '@kzzt/shared';
import {
  Ban,
  Clock,
  Flag,
  Gavel,
  Loader2,
  MessageSquare,
  ShieldPlus,
  UserCheck,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import { API_BASE_URL, fetchWithAuth, getAvatarUrl } from '../lib/api';
import { requestFriendship } from '../lib/friends';
import { canModerateMember } from '../lib/serverRoles';
import { type ReportTarget } from './ReportModal';
import type { MemberModalTarget, PresenceInfo, StateSetter } from '../lib/uiTypes';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useBlockedUsers } from '../context/BlockedUsersContext';
import { formatPlayingSince, useSteam } from '../context/SteamContext';
import { useLatencies } from '../lib/latencyStore';
import { latencyQuality, NetworkGauge } from './NetworkGauge';
import { AvatarFrame } from './AvatarFrame';
import { ProfileBanner } from './ProfilePlate';
import { useCosmetics } from '../lib/cosmetics';
import { useTranslation } from 'react-i18next';
import i18n from '../i18n';

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString(i18n.language, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

/** Section title in the right column, as in the shortcuts help. */
function SectionTitle({ label, count }: { label: string; count?: number }) {
  return (
    <div className="flex items-center gap-2 mb-2">
      <span className="font-mono text-[10px] uppercase tracking-wider text-[#00f59b]">
        // {label}
        {count !== undefined && <span className="text-[#717588]"> · {count}</span>}
      </span>
      <span className="flex-1 h-px bg-gradient-to-r from-[#00f59b]/40 to-transparent" />
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="font-mono text-[10px] uppercase tracking-wider text-[#717588]">{label}</dt>
      <dd className="font-mono text-xs text-[#c4c7d4] mt-0.5">{value}</dd>
    </div>
  );
}

/**
 * A user's card, opened from a server (role, moderation) or from private messages:
 * identity, what you share with them (servers, friends), friend / private message, block and report.
 */
export function MemberProfileModal({
  selectedMemberModal,
  setSelectedMemberModal,
  activeServer,
  getPresenceInfo,
  isModeratingMember,
  memberBanReason,
  setMemberBanReason,
  memberModConfirm,
  setMemberModConfirm,
  runMemberModeration,
  loadFriendsList,
  selectDmFriend,
  setReportTarget,
  isDmOpenWith,
  onOpenServer,
  onOpenProfile,
}: {
  selectedMemberModal: MemberModalTarget | null;
  setSelectedMemberModal: StateSetter<MemberModalTarget | null>;
  activeServer: Server | null;
  getPresenceInfo: (userId: string) => PresenceInfo;
  isModeratingMember: boolean;
  memberBanReason: string;
  setMemberBanReason: StateSetter<string>;
  memberModConfirm: 'KICK' | 'BAN' | null;
  setMemberModConfirm: StateSetter<'KICK' | 'BAN' | null>;
  runMemberModeration: (action: 'PROMOTE' | 'DEMOTE' | 'KICK' | 'BAN') => Promise<void>;
  loadFriendsList: () => Promise<void>;
  selectDmFriend: (friend: FriendUser) => Promise<void>;
  setReportTarget: StateSetter<ReportTarget | null>;
  /** Private conversation with this user already open: no "Message privé" button. */
  isDmOpenWith: (userId: string) => boolean;
  onOpenServer: (serverId: string) => void;
  onOpenProfile: (user: MemberModalTarget['user']) => void;
}) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { nowPlaying } = useSteam();
  const latencies = useLatencies();
  const { toast } = useToast();
  const { blockedIds, blockUser } = useBlockedUsers();
  const targetId = selectedMemberModal?.user.id;
  const cosmetics = useCosmetics(targetId);

  // What you share with them: loaded on every open (unavailable if they are not a contact)
  const [profile, setProfile] = useState<UserProfileSummary | null>(null);
  const [profileState, setProfileState] = useState<'loading' | 'ready' | 'error'>('loading');
  useEffect(() => {
    if (!targetId) return;
    let cancelled = false;
    setProfile(null);
    setProfileState('loading');
    fetchWithAuth(`${API_BASE_URL}/api/friends/profile/${targetId}`)
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as UserProfileSummary;
        if (!cancelled) {
          setProfile(data);
          setProfileState('ready');
        }
      })
      .catch(() => !cancelled && setProfileState('error'));
    return () => {
      cancelled = true;
    };
  }, [targetId]);

  // Profile picture enlarged over the card: Escape closes the picture first, then the card
  const [isAvatarZoomed, setIsAvatarZoomed] = useState(false);
  useEffect(() => setIsAvatarZoomed(false), [targetId]);
  useEffect(() => {
    if (!targetId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (isAvatarZoomed) setIsAvatarZoomed(false);
      else setSelectedMemberModal(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [targetId, isAvatarZoomed, setSelectedMemberModal]);

  if (!selectedMemberModal) return null;
  const target = selectedMemberModal.user;
  const member = selectedMemberModal.member;
  const isSelf = target.id === user?.id;
  const presence = getPresenceInfo(target.id);
  const playing = presence.status !== 'OFFLINE' ? nowPlaying[target.id] : undefined;
  const latency = latencies[target.id] ?? null;
  const showMessageButton = !isSelf && !isDmOpenWith(target.id);
  const close = () => setSelectedMemberModal(null);

  const sendFriendRequest = async () => {
    try {
      await requestFriendship(target);
      toast.success(
        t('app.friendRequestSentTo', { username: target.username }),
        t('app.networkFriends'),
      );
      setSelectedMemberModal((prev) => (prev ? { ...prev, isPending: true } : null));
      loadFriendsList();
    } catch (err: any) {
      toast.error(
        err.message || t('memberProfileModal.couldNotSendTheRequest'),
        t('app.networkError'),
      );
    }
  };

  // Moderation: the owner over everyone, an admin over plain members
  const myRole =
    activeServer && user
      ? activeServer.ownerId === user.id
        ? 'OWNER'
        : activeServer.members?.find((m) => m.userId === user.id)?.role
      : undefined;
  const canModerate = canModerateMember(activeServer, user?.id, member);

  return (
    <div
      onClick={close}
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/55 p-4 animate-modal-backdrop"
    >
      <div
        role="dialog"
        aria-labelledby="member-profile-title"
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-3xl max-h-[calc(100dvh-2rem)] flex flex-col bg-[#1a1d29] border border-[#2c3144] shadow-2xl animate-modal-content"
      >
        <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-[#00f59b] to-transparent shadow-[0_0_10px_#00f59b] z-10" />
        <button
          type="button"
          onClick={close}
          className={`absolute right-4 top-4 z-10 hover:text-[#00f59b] transition cursor-pointer ${
            // Phone: the close button sits over the scene
            cosmetics?.plate
              ? 'text-white bg-[#141622]/85 p-1 -m-1 md:text-[#737686] md:bg-transparent'
              : 'text-[#737686]'
          }`}
          aria-label={t('common.close')}
        >
          <X className="w-5 h-5" />
        </button>

        {/* Only the content scrolls: the frame and the top row stay in place */}
        <div className="overflow-y-auto">
          <div className="md:flex">
            {/* ---------- Identity and actions ---------- */}
            <section className="md:w-[320px] md:shrink-0 bg-[#141622] border-b md:border-b-0 md:border-r border-[#262a39]">
              <div
                className={`relative isolate h-20 border-b border-[#262a39] ${cosmetics?.plate ? 'bg-[#10121b]' : 'arena-card-grid'}`}
              >
                <ProfileBanner cosmetics={cosmetics} />
              </div>
              <div className="px-6 pb-6">
                <div className="relative -mt-10 w-20 h-20">
                  {target.avatarUrl ? (
                    <button
                      type="button"
                      onClick={() => setIsAvatarZoomed(true)}
                      aria-label={t('memberProfileModal.enlargeTheProfilePicture')}
                      className="block w-20 h-20 border border-[#00f59b]/50 hover:border-[#00f59b] bg-[#222636] overflow-hidden shadow-[0_0_16px_rgba(var(--theme-color-rgb,0,245,155),0.2)] cursor-zoom-in transition"
                    >
                      <img
                        src={getAvatarUrl(target.avatarUrl)}
                        alt=""
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ) : (
                    <div className="w-20 h-20 border border-[#00f59b]/50 bg-[#222636] flex items-center justify-center font-['Space_Grotesk'] font-bold text-2xl text-[#00f59b] shadow-[0_0_16px_rgba(var(--theme-color-rgb,0,245,155),0.2)]">
                      {target.username.charAt(0).toUpperCase()}
                    </div>
                  )}
                  <AvatarFrame userId={target.id} square />
                </div>

                <h2
                  id="member-profile-title"
                  className="mt-3 font-['Space_Grotesk'] font-bold text-xl text-white uppercase tracking-wide break-all"
                >
                  {target.username}
                  <span className="font-mono text-xs font-normal text-[#717486] tracking-normal">
                    {' '}
                    #{target.discriminator || '0001'}
                  </span>
                </h2>
                <div className="flex flex-wrap items-center gap-1.5 mt-2">
                  <span
                    className={`font-mono text-[9px] px-1.5 py-0.5 uppercase border rounded-xs font-bold flex items-center gap-1 ${presence.borderCol} ${presence.textCol}`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${presence.dotBg}`} />
                    {presence.code}
                  </span>
                  {member && (
                    <span
                      className={`font-mono text-[9px] px-1.5 py-0.5 uppercase border rounded-xs font-bold ${
                        member.role === 'OWNER'
                          ? 'border-[#00f59b]/40 bg-[#00f59b]/10 text-[#00f59b]'
                          : member.role === 'ADMIN'
                            ? 'border-amber-400/40 bg-amber-400/10 text-amber-400'
                            : 'border-[#2d3042] text-[#8e92a4]'
                      }`}
                    >
                      {member.role}
                    </span>
                  )}
                </div>
                {playing && (
                  <p className="mt-2 font-mono text-[11px] text-[#9ea1b2]">
                    {t('memberProfileModal.playing')}{' '}
                    <span className="text-[#00f59b] font-bold">{playing.name}</span> ·{' '}
                    {formatPlayingSince(playing.since)}
                  </p>
                )}
                {presence.status !== 'OFFLINE' && latency !== null && (
                  <p className="mt-1.5 font-mono text-[11px] text-[#9ea1b2] flex items-center gap-1.5">
                    <span>{t('memberProfileModal.latency')}</span>
                    <NetworkGauge ping={latency} status={presence.status} showText />
                    <span className={latencyQuality(latency).textColor}>
                      · {latencyQuality(latency).label}
                    </span>
                  </p>
                )}

                {!isSelf && (
                  <div className="mt-5 space-y-2.5">
                    {showMessageButton && (
                      <button
                        type="button"
                        onClick={() => {
                          close();
                          selectDmFriend({
                            ...target,
                            discriminator: target.discriminator || '0001',
                            avatarUrl: target.avatarUrl || null,
                            status: presence.status,
                          });
                        }}
                        className="clip-chamfer w-full bg-[#00f59b] hover:bg-white text-black font-['Space_Grotesk'] font-bold text-xs uppercase tracking-wider py-2.5 px-4 transition-all neon-glow flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <MessageSquare className="w-4 h-4" />
                        <span>{t('app.privateMessage')}</span>
                      </button>
                    )}
                    {selectedMemberModal.isFriend ? (
                      <p className="font-mono text-[11px] uppercase tracking-wide text-[#00f59b] flex items-center gap-1.5">
                        <UserCheck className="w-3.5 h-3.5" />{' '}
                        {t('memberProfileModal.youAreFriends')}
                      </p>
                    ) : selectedMemberModal.isPending ? (
                      <p className="font-mono text-[11px] uppercase tracking-wide text-[#a0a3b2] flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-amber-400" />{' '}
                        {t('memberProfileModal.friendRequestPending')}
                      </p>
                    ) : (
                      <button
                        type="button"
                        onClick={sendFriendRequest}
                        className={`clip-chamfer w-full font-['Space_Grotesk'] font-bold text-xs uppercase tracking-wider py-2.5 px-4 transition-all flex items-center justify-center gap-2 cursor-pointer ${
                          showMessageButton
                            ? 'bg-[#222636] hover:bg-[#00f59b] text-white hover:text-black border border-[#2e3346]'
                            : 'bg-[#00f59b] hover:bg-white text-black neon-glow'
                        }`}
                      >
                        <UserPlus className="w-4 h-4" />
                        <span>{t('app.addFriend')}</span>
                      </button>
                    )}
                  </div>
                )}

                <dl className="mt-6 space-y-3">
                  {/* Rows kept while loading (empty value): Bloquer / Signaler do not jump */}
                  {(profile || profileState === 'loading') && (
                    <InfoRow
                      label={t('memberProfileModal.onKzztSince')}
                      value={profile ? formatDate(profile.user.createdAt) : ' '}
                    />
                  )}
                  {(profile
                    ? profile.friendsSince
                    : profileState === 'loading' && selectedMemberModal.isFriend) && (
                    <InfoRow
                      label={t('memberProfileModal.friendsSince')}
                      value={profile?.friendsSince ? formatDate(profile.friendsSince) : ' '}
                    />
                  )}
                  {member && (
                    <InfoRow
                      label={t('memberProfileModal.serverMemberSince')}
                      value={formatDate(member.joinedAt)}
                    />
                  )}
                </dl>

                {canModerate && member && (
                  <div className="mt-6 pt-4 border-t border-[#262a39] space-y-2.5">
                    <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-wider text-[#8e92a4]">
                      <Gavel className="w-3.5 h-3.5 text-amber-400" />
                      <span>{t('memberProfileModal.serverModeration')}</span>
                    </div>
                    {myRole === 'OWNER' && (
                      <button
                        type="button"
                        disabled={isModeratingMember}
                        onClick={() =>
                          runMemberModeration(member.role === 'ADMIN' ? 'DEMOTE' : 'PROMOTE')
                        }
                        className="clip-chamfer w-full bg-[#222636] hover:bg-amber-400/10 text-[#a0a3b5] hover:text-amber-400 border border-[#2e3346] hover:border-amber-400/60 font-mono text-xs font-bold uppercase tracking-wider py-2.5 px-4 transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                      >
                        <ShieldPlus className="w-4 h-4" />
                        <span>
                          {member.role === 'ADMIN'
                            ? t('memberProfileModal.removeAdminRole')
                            : t('memberProfileModal.makeAdmin')}
                        </span>
                      </button>
                    )}
                    {memberModConfirm === 'BAN' && (
                      <input
                        type="text"
                        maxLength={255}
                        value={memberBanReason}
                        onChange={(e) => setMemberBanReason(e.target.value)}
                        placeholder={t('memberProfileModal.banReasonOptional')}
                        className="w-full bg-[#1a1d29] border border-rose-500/40 focus:border-rose-400 px-3 py-2 text-xs text-white placeholder-[#585b6a] outline-none font-mono"
                      />
                    )}
                    <div className="grid grid-cols-2 gap-2">
                      {(['KICK', 'BAN'] as const).map((action) => (
                        <button
                          key={action}
                          type="button"
                          disabled={isModeratingMember}
                          onClick={() =>
                            memberModConfirm === action
                              ? runMemberModeration(action)
                              : setMemberModConfirm(action)
                          }
                          className={`clip-chamfer-sm border font-mono text-[11px] font-bold uppercase py-2 px-2 transition flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                            memberModConfirm === action
                              ? 'border-rose-500 bg-rose-600 text-white animate-pulse'
                              : 'border-rose-500/40 bg-rose-500/10 text-rose-400 hover:bg-rose-500 hover:text-white hover:border-rose-500'
                          }`}
                        >
                          {isModeratingMember && memberModConfirm === action ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : action === 'KICK' ? (
                            <UserMinus className="w-3.5 h-3.5" />
                          ) : (
                            <Gavel className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {memberModConfirm === action
                              ? t('memberProfileModal.confirm')
                              : action === 'KICK'
                                ? t('memberProfileModal.kick')
                                : t('memberProfileModal.ban')}
                          </span>
                        </button>
                      ))}
                    </div>
                    {memberModConfirm && (
                      <p className="font-mono text-[10px] text-[#717588] text-center">
                        {memberModConfirm === 'KICK'
                          ? t('memberProfileModal.theMemberCanComeBack')
                          : t('memberProfileModal.theMemberCanNeverCome')}
                      </p>
                    )}
                  </div>
                )}

                {!isSelf && (
                  <div className="mt-6 flex flex-wrap gap-x-4 gap-y-1">
                    {!blockedIds.has(target.id) && (
                      <button
                        type="button"
                        onClick={async () => {
                          if (await blockUser(target)) close();
                        }}
                        className="font-mono text-[11px] uppercase tracking-wider text-[#737686] hover:text-rose-400 transition py-1 flex items-center gap-1.5 cursor-pointer"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        <span>{t('app.block')}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        close();
                        setReportTarget({
                          targetType: 'USER',
                          userId: target.id,
                          username: target.username,
                        });
                      }}
                      className="font-mono text-[11px] uppercase tracking-wider text-[#737686] hover:text-amber-400 transition py-1 flex items-center gap-1.5 cursor-pointer"
                    >
                      <Flag className="w-3.5 h-3.5" />
                      <span>{t('messageRow.report')}</span>
                    </button>
                  </div>
                )}
              </div>
            </section>

            {/* ---------- What you share ---------- */}
            <section className="flex-1 min-w-0 p-6 md:pt-12 space-y-6">
              {profileState === 'loading' ? (
                // Fast load: nothing shows, so it does not flicker between cards
                <div className="flex items-center gap-2 font-mono text-xs text-[#717588] animate-[glitchFadeIn_0.2s_ease-out_0.4s_both]">
                  <Loader2 className="w-4 h-4 animate-spin text-[#00f59b]" />{' '}
                  {t('memberProfileModal.loading')}
                </div>
              ) : profileState === 'error' || !profile ? (
                <p className="font-mono text-xs text-[#717588]">
                  {t('memberProfileModal.couldNotLoadTheServers')}
                </p>
              ) : (
                <>
                  <div>
                    <SectionTitle
                      label={t('memberProfileModal.serversInCommon')}
                      count={profile.mutualServers.length}
                    />
                    {profile.mutualServers.length === 0 ? (
                      <p className="font-mono text-xs text-[#5c6074]">
                        {t('memberProfileModal.noServersInCommon')}
                      </p>
                    ) : (
                      <ul className="space-y-1">
                        {profile.mutualServers.map((s) => (
                          <li key={s.id}>
                            <button
                              type="button"
                              onClick={() => {
                                close();
                                onOpenServer(s.id);
                              }}
                              className="w-full flex items-center gap-3 px-2 py-1.5 -mx-2 text-left hover:bg-[#222636] transition cursor-pointer group"
                            >
                              <span className="w-8 h-8 shrink-0 border border-[#2c3143] bg-[#1a1d28] group-hover:border-[#00f59b]/60 overflow-hidden flex items-center justify-center font-['Space_Grotesk'] font-bold text-[11px] text-[#a4a7b8]">
                                {s.iconUrl ? (
                                  <img
                                    src={getAvatarUrl(s.iconUrl)}
                                    alt=""
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  s.name.slice(0, 2).toUpperCase()
                                )}
                              </span>
                              <span className="font-['Space_Grotesk'] font-bold text-sm text-white uppercase truncate group-hover:text-[#00f59b] transition">
                                {s.name}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div>
                    <SectionTitle
                      label={t('memberProfileModal.friendsInCommon')}
                      count={profile.mutualFriends.length}
                    />
                    {profile.mutualFriends.length === 0 ? (
                      <p className="font-mono text-xs text-[#5c6074]">
                        {t('memberProfileModal.noFriendsInCommon')}
                      </p>
                    ) : (
                      <ul className="space-y-1">
                        {profile.mutualFriends.map((f) => {
                          const p = getPresenceInfo(f.id);
                          return (
                            <li key={f.id}>
                              <button
                                type="button"
                                onClick={() => onOpenProfile(f)}
                                className="w-full flex items-center gap-3 px-2 py-1.5 -mx-2 text-left hover:bg-[#222636] transition cursor-pointer group"
                              >
                                <span className="relative shrink-0">
                                  <span className="w-8 h-8 border border-[#2e3449] group-hover:border-[#00f59b] bg-[#222636] overflow-hidden flex items-center justify-center font-['Space_Grotesk'] font-bold text-xs text-white">
                                    {f.avatarUrl ? (
                                      <img
                                        src={getAvatarUrl(f.avatarUrl)}
                                        alt=""
                                        className="w-full h-full object-cover"
                                      />
                                    ) : (
                                      f.username.charAt(0).toUpperCase()
                                    )}
                                  </span>
                                  <AvatarFrame userId={f.id} square />
                                  <span
                                    className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-[#1a1d29] ${p.dotBg}`}
                                    title={p.label}
                                  />
                                </span>
                                <span className="min-w-0">
                                  <span className="font-['Space_Grotesk'] font-bold text-sm text-white uppercase truncate group-hover:text-[#00f59b] transition">
                                    {f.username}
                                  </span>
                                  <span className="font-mono text-[10px] text-[#717486]">
                                    {' '}
                                    #{f.discriminator}
                                  </span>
                                </span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                </>
              )}
            </section>
          </div>
        </div>
      </div>

      {/* Enlarged picture: half the window's shorter side (image viewer style) */}
      {isAvatarZoomed && target.avatarUrl && (
        <div
          onClick={(e) => {
            e.stopPropagation();
            setIsAvatarZoomed(false);
          }}
          className="fixed inset-0 z-[110] flex items-center justify-center bg-black/70 backdrop-blur-[2px] p-4 animate-in fade-in cursor-zoom-out"
        >
          <img
            src={getAvatarUrl(target.avatarUrl)}
            alt={t('memberProfileModal.sProfilePicture', { username: target.username })}
            className="w-[50vmin] h-[50vmin] min-w-48 min-h-48 object-cover border border-[#00f59b]/40 shadow-2xl neon-glow-strong"
          />
        </div>
      )}
    </div>
  );
}
