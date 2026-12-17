import React, { useState, useEffect } from 'react';
import {
  Users,
  UserPlus,
  Check,
  X,
  Trash2,
  Search,
  Loader2,
  Sparkles,
  ShieldCheck,
  Copy,
  Volume2,
  Menu,
  Share2,
  Ban,
} from 'lucide-react';
import { ScrollRow } from './ScrollRow';
import { fetchWithAuth, getAvatarUrl, publicAppUrl } from '../lib/api';
import { socket } from '../lib/socket';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useBlockedUsers } from '../context/BlockedUsersContext';
import { Tooltip } from './Tooltip';
import { copyToClipboard } from '../lib/clipboard';
import { sessionCache } from '../lib/sessionCache';
import type { Friendship, FriendUser, VoiceParticipant } from '@kzzt/shared';
import { AvatarFrame } from './AvatarFrame';
import { ProfilePlate } from './ProfilePlate';
import { useTranslation } from 'react-i18next';
import i18n from '../i18n';

const API_BASE_URL =
  import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:4000' : '');

interface FriendsViewProps {
  friends?: Friendship[];
  userPresences?: Record<string, 'ONLINE' | 'OFFLINE' | 'IDLE' | 'DND'>;
  deletedContactIds?: Set<string>;
  onRefreshFriends?: () => void;
  onStartDirectMessage?: (friend: FriendUser) => void;
  voiceParticipants?: VoiceParticipant[];
  onOpenMobileNav?: () => void;
  /** Right-click on a friend: the name's action menu */
  onFriendContextMenu?: (e: React.MouseEvent, friend: FriendUser) => void;
}

const getFriendsStorageKey = (userId?: string | null) =>
  userId ? `kzzt_cached_friends_${userId}` : 'kzzt_cached_friends';

export function FriendsView({
  friends: externalFriends,
  userPresences = {},
  deletedContactIds,
  onRefreshFriends,
  onStartDirectMessage,
  voiceParticipants = [],
  onOpenMobileNav,
  onFriendContextMenu,
}: FriendsViewProps) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [internalFriends, setInternalFriends] = useState<Friendship[]>(() => {
    try {
      const raw = sessionCache.getItem(getFriendsStorageKey(user?.id));
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  // Sync with the list provided by App.tsx, or update when the user changes
  useEffect(() => {
    if (externalFriends) {
      setInternalFriends(externalFriends);
    } else if (user?.id) {
      try {
        const raw = sessionCache.getItem(getFriendsStorageKey(user.id));
        setInternalFriends(raw ? JSON.parse(raw) : []);
      } catch {
        setInternalFriends([]);
      }
    } else {
      setInternalFriends([]);
    }
  }, [externalFriends, user?.id]);

  const friends = externalFriends ?? internalFriends;

  const [activeTab, setActiveTab] = useState<'ONLINE' | 'ALL' | 'PENDING' | 'BLOCKED' | 'ADD'>(
    'ONLINE',
  );
  const { blockedUsers, blockUser, unblockUser } = useBlockedUsers();
  const [unblockingId, setUnblockingId] = useState<string | null>(null);

  const handleBlockUser = async (target: FriendUser) => {
    const ok = await blockUser(target);
    if (ok) onRefreshFriends?.();
  };
  const [searchQuery, setSearchQuery] = useState('');
  const [addFriendInput, setAddFriendInput] = useState('');
  const [isLoading, setIsLoading] = useState(() => {
    try {
      const raw = sessionCache.getItem(getFriendsStorageKey(user?.id));
      return !raw;
    } catch {
      return true;
    }
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [addSuccessMessage, setAddSuccessMessage] = useState<string | null>(null);
  const [addErrorMessage, setAddErrorMessage] = useState<string | null>(null);
  const [isTagCopied, setIsTagCopied] = useState(false);
  const [friendInviteCode, setFriendInviteCode] = useState<string | null>(null);
  const [friendInviteExpiresAt, setFriendInviteExpiresAt] = useState<string | null>(null);
  const [isInviteLinkCopied, setIsInviteLinkCopied] = useState(false);
  // "Changer de lien": second confirmation click, the old link stops working
  const [isConfirmingNewLink, setIsConfirmingNewLink] = useState(false);
  const [isRenewingLink, setIsRenewingLink] = useState(false);

  // Load the personal friend invitation code when the Add tab is active
  useEffect(() => {
    if (activeTab === 'ADD') {
      fetchWithAuth(`${API_BASE_URL}/api/friends/invite`)
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data?.code) {
            setFriendInviteCode(data.code);
            setFriendInviteExpiresAt(data.expiresAt ?? null);
          }
        })
        .catch(() => {});
    }
  }, [activeTab]);

  const copyInviteLink = async (code: string) => {
    if (await copyToClipboard(publicAppUrl(`/invite/${code}`))) {
      setIsInviteLinkCopied(true);
      setTimeout(() => setIsInviteLinkCopied(false), 2500);
    }
  };
  const handleCopyInviteLink = () => {
    if (friendInviteCode) void copyInviteLink(friendInviteCode);
  };

  // New link: the old one is revoked right away, the new one is copied
  const handleRenewInviteLink = async () => {
    if (!isConfirmingNewLink) {
      setIsConfirmingNewLink(true);
      setTimeout(() => setIsConfirmingNewLink(false), 4000);
      return;
    }
    setIsConfirmingNewLink(false);
    setIsRenewingLink(true);
    try {
      const res = await fetchWithAuth(`${API_BASE_URL}/api/friends/invite/regenerate`, {
        method: 'POST',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.code)
        throw new Error(data.error || t('friendsView.couldNotChangeTheLink'));
      setFriendInviteCode(data.code);
      setFriendInviteExpiresAt(data.expiresAt ?? null);
      await copyInviteLink(data.code);
    } catch (err: any) {
      toast.error(err.message || t('friendsView.couldNotChangeTheLink'), t('app.networkError'));
    } finally {
      setIsRenewingLink(false);
    }
  };

  // Load the friend list
  const loadFriends = async (silent = false) => {
    if (!silent && friends.length === 0) {
      setIsLoading(true);
    }
    try {
      const res = await fetchWithAuth(`${API_BASE_URL}/api/friends`);
      if (res.ok) {
        const data = await res.json();
        setInternalFriends(data);
        if (user?.id) {
          try {
            sessionCache.setItem(getFriendsStorageKey(user.id), JSON.stringify(data));
          } catch {}
        }
      }
    } catch (err) {
      console.error('Erreur chargement amis :', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadFriends(friends.length > 0);
  }, []);

  // Listen for realtime friend updates over the socket
  useEffect(() => {
    const handleFriendUpdate = () => {
      loadFriends(true);
      onRefreshFriends?.();
    };

    socket.on('friend:update', handleFriendUpdate);
    return () => {
      socket.off('friend:update', handleFriendUpdate);
    };
  }, [onRefreshFriends]);

  const { toast } = useToast();

  // Copy the friend tag
  const handleCopyTag = async () => {
    if (!user) return;
    const tag = `${user.username}#${user.discriminator}`;
    const ok = await copyToClipboard(tag);
    if (ok) {
      setIsTagCopied(true);
      setTimeout(() => setIsTagCopied(false), 2000);
    } else {
      toast.error(t('friendsView.couldNotAccessTheClipboard'), t('friendsView.errorClipboard'));
    }
  };

  // Send a friend request
  const handleSendRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addFriendInput.trim()) return;

    setIsSubmitting(true);
    setAddSuccessMessage(null);
    setAddErrorMessage(null);

    try {
      const res = await fetchWithAuth(`${API_BASE_URL}/api/friends/request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: addFriendInput.trim() }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || t('friendsView.couldNotSendTheRequest'));
      }

      setAddSuccessMessage(
        t('friendsView.friendRequestSentTo', { v1: data.friend?.username || addFriendInput }),
      );
      setAddFriendInput('');
      loadFriends();
      onRefreshFriends?.();
    } catch (err: any) {
      // Result already shown under the field: no extra toast
      setAddErrorMessage(err.message || t('friendsView.couldNotSendTheRequest2'));
    } finally {
      setIsSubmitting(false);
    }
  };

  // Accept a friend request
  const handleAcceptRequest = async (friendshipId: string) => {
    try {
      const res = await fetchWithAuth(`${API_BASE_URL}/api/friends/${friendshipId}/accept`, {
        method: 'PUT',
      });
      if (res.ok) {
        loadFriends();
        onRefreshFriends?.();
      }
    } catch (err) {
      console.error('Erreur acceptation ami :', err);
      toast.error(t('friendsView.couldNotAcceptTheRequest'), t('app.networkError'));
    }
  };

  // Decline or remove a friend
  const handleRemoveFriend = async (friendshipId: string) => {
    try {
      const res = await fetchWithAuth(`${API_BASE_URL}/api/friends/${friendshipId}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        loadFriends();
        onRefreshFriends?.();
      }
    } catch (err) {
      console.error('Erreur suppression ami :', err);
      toast.error(t('friendsView.couldNotRemoveTheFriend'), t('app.networkError'));
    }
  };

  // Filtres
  const acceptedFriends = friends.filter(
    (f) => f.status === 'ACCEPTED' && (!deletedContactIds || !deletedContactIds.has(f.friend.id)),
  );
  const pendingRequests = friends.filter(
    (f) => f.status === 'PENDING' && (!deletedContactIds || !deletedContactIds.has(f.friend.id)),
  );
  const pendingIncoming = pendingRequests.filter((f) => !f.isRequester);
  const pendingOutgoing = pendingRequests.filter((f) => f.isRequester);

  // Friends filtered by search and status
  const displayedFriends = acceptedFriends.filter((f) => {
    if (deletedContactIds && deletedContactIds.has(f.friend.id)) return false;
    const effectiveStatus = userPresences[f.friend.id] || f.friend.status || 'OFFLINE';
    const matchesSearch =
      f.friend.username.toLowerCase().includes(searchQuery.toLowerCase()) ||
      f.friend.discriminator.includes(searchQuery);
    if (activeTab === 'ONLINE') {
      return matchesSearch && effectiveStatus !== 'OFFLINE';
    }
    return matchesSearch;
  });

  // Friends currently online
  const onlineFriends = acceptedFriends.filter((f) => {
    if (deletedContactIds && deletedContactIds.has(f.friend.id)) return false;
    const effectiveStatus = userPresences[f.friend.id] || f.friend.status || 'OFFLINE';
    return effectiveStatus !== 'OFFLINE';
  });

  return (
    <div className="flex-1 flex flex-col h-full bg-[#181a24] text-[#d6d9e0] select-none overflow-hidden">
      {/* Top tab bar */}
      <header className="h-14 px-4 sm:px-6 border-b border-[#262a39] bg-[#151821] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
          {onOpenMobileNav && (
            <button
              type="button"
              onClick={onOpenMobileNav}
              className="md:hidden w-11 h-11 flex items-center justify-center -ml-1 text-[#8e92a4] hover:text-[#00f59b] hover:bg-[#1a1d29] transition cursor-pointer shrink-0 touch-manipulation"
              title={t('friendsView.openTheMenu')}
            >
              <Menu className="w-5 h-5 text-[#00f59b]" />
            </button>
          )}

          <ScrollRow
            className="flex-1"
            innerClassName="flex items-center gap-1.5 text-xs font-mono py-1.5"
          >
            <button
              onClick={() => setActiveTab('ONLINE')}
              className={`px-3 py-2 transition cursor-pointer whitespace-nowrap touch-manipulation ${
                activeTab === 'ONLINE'
                  ? 'bg-[#222636] text-white font-bold border border-[#2e3448] shadow-sm'
                  : 'text-[#818496] hover:text-white hover:bg-[#1e2230] border border-transparent'
              }`}
            >
              {t('friendsView.online')}
              {onlineFriends.length})
            </button>

            <button
              onClick={() => setActiveTab('ALL')}
              className={`px-3 py-2 transition cursor-pointer whitespace-nowrap touch-manipulation ${
                activeTab === 'ALL'
                  ? 'bg-[#222636] text-white font-bold border border-[#2e3448] shadow-sm'
                  : 'text-[#818496] hover:text-white hover:bg-[#1e2230] border border-transparent'
              }`}
            >
              {t('friendsView.all')}
              {acceptedFriends.length})
            </button>

            <button
              onClick={() => setActiveTab('PENDING')}
              className={`px-3 py-2 transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap touch-manipulation ${
                activeTab === 'PENDING'
                  ? 'bg-[#222636] text-white font-bold border border-[#2e3448] shadow-sm'
                  : 'text-[#818496] hover:text-white hover:bg-[#1e2230] border border-transparent'
              }`}
            >
              <span>{t('friendsView.pending')}</span>
              {pendingIncoming.length > 0 && (
                <span className="w-4 h-4 rounded-full bg-rose-500 text-white text-[10px] flex items-center justify-center font-bold">
                  {pendingIncoming.length}
                </span>
              )}
            </button>

            <button
              onClick={() => setActiveTab('BLOCKED')}
              className={`px-3 py-2 transition cursor-pointer whitespace-nowrap touch-manipulation ${
                activeTab === 'BLOCKED'
                  ? 'bg-[#222636] text-white font-bold border border-[#2e3448] shadow-sm'
                  : 'text-[#818496] hover:text-white hover:bg-[#1e2230] border border-transparent'
              }`}
            >
              {t('friendsView.blocked')}
              {blockedUsers.length})
            </button>

            <button
              onClick={() => setActiveTab('ADD')}
              className={`px-3 py-2 transition cursor-pointer flex items-center gap-1.5 font-bold whitespace-nowrap touch-manipulation ${
                activeTab === 'ADD'
                  ? 'bg-[#00f59b] text-black shadow-[0_0_14px_rgba(var(--theme-color-rgb,0,245,155),0.35)]'
                  : 'bg-[#00f59b]/15 text-[#00f59b] hover:bg-[#00f59b] hover:text-black border border-[#00f59b]/30'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>{t('friendsView.add')}</span>
            </button>
          </ScrollRow>
        </div>

        {/* Update available button */}
      </header>

      {/* Main two-column layout, matching the rest of the app */}
      <div className="flex-1 flex overflow-hidden">
        {/* Center column: list and forms */}
        <div className="flex-1 min-w-0 p-4 sm:p-6 overflow-y-auto">
          {activeTab === 'ADD' ? (
            /* Add a friend tab */
            <div className="space-y-6 w-full">
              <div>
                <h2 className="font-['Space_Grotesk'] font-bold text-xl text-white uppercase tracking-wider">
                  {t('friendsView.addANewFriend')}
                </h2>
              </div>

              {/* Search and invitation form */}
              <div className="p-4 sm:p-5 bg-[#1a1d29] border border-[#2c3144] shadow-lg">
                <form onSubmit={handleSendRequest} className="space-y-4">
                  <div className="relative">
                    <input
                      type="text"
                      value={addFriendInput}
                      onChange={(e) => setAddFriendInput(e.target.value)}
                      placeholder={t('friendsView.enterAUsernameOrUsername')}
                      className="w-full bg-[#1f2331] border border-[#2c3144] focus:border-[#00f59b] text-white text-base sm:text-sm px-4 py-3 outline-none font-mono transition pr-32 sm:pr-40 placeholder:text-[#525566]"
                    />
                    <button
                      type="submit"
                      disabled={!addFriendInput.trim() || isSubmitting}
                      className="absolute right-1.5 sm:right-2 top-1.5 sm:top-2 bottom-1.5 sm:bottom-2 px-3 sm:px-4 clip-chamfer-sm bg-[#00f59b] hover:bg-white text-black font-['Space_Grotesk'] font-bold text-xs uppercase tracking-wider transition-all neon-glow disabled:opacity-40 disabled:pointer-events-none flex items-center justify-center gap-1.5 cursor-pointer touch-manipulation"
                    >
                      {isSubmitting ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>{t('friendsView.sending')}</span>
                        </>
                      ) : (
                        <>
                          <span>{t('friendsView.send')}</span>
                          <UserPlus className="w-3.5 h-3.5" />
                        </>
                      )}
                    </button>
                  </div>

                  {addSuccessMessage && (
                    <div className="p-3 bg-[#00f59b]/10 border border-[#00f59b]/40 text-[#00f59b] text-xs font-mono flex items-center gap-2">
                      <Check className="w-4 h-4" />
                      <span>{addSuccessMessage}</span>
                    </div>
                  )}

                  {addErrorMessage && (
                    <div className="p-3 bg-rose-500/10 border border-rose-500/40 text-rose-400 text-xs font-mono flex items-center gap-2">
                      <X className="w-4 h-4" />
                      <span>{addErrorMessage}</span>
                    </div>
                  )}
                </form>
              </div>

              {/* Identity and direct invitation cards */}
              {user && (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {/* Card 1: network id */}
                  <div className="p-5 bg-[#1a1d29] border border-[#2c3144] flex flex-col justify-between">
                    <div>
                      <span className="font-mono text-[10px] text-[#00f59b] uppercase tracking-wider block mb-1">
                        {t('friendsView.yourNetworkId')}
                      </span>
                      <p className="font-['Space_Grotesk'] font-bold text-lg text-white uppercase">
                        {user.username}
                        <span className="text-[#00f59b]">#{user.discriminator}</span>
                      </p>
                      <p className="text-xs font-mono text-[#717486] mt-1">
                        {t('friendsView.shareThisTagWithPeople')}
                      </p>
                    </div>

                    <div className="mt-4 pt-4 border-t border-[#262a39]">
                      <button
                        type="button"
                        onClick={handleCopyTag}
                        className={`clip-chamfer-sm w-full py-2.5 px-4 border text-xs font-mono font-bold uppercase transition flex items-center justify-center gap-2 cursor-pointer ${
                          isTagCopied
                            ? 'bg-[#00f59b] text-black border-[#00f59b]'
                            : 'bg-[#202434] hover:bg-[#282d40] text-white border-[#2c3144] hover:border-[#00f59b]'
                        }`}
                      >
                        {isTagCopied ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>{t('friendsView.copiedToTheClipboard')}</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5 text-[#00f59b]" />
                            <span>{t('friendsView.copyMyTag')}</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Card 2: direct friend invitation link */}
                  <div className="p-5 bg-[#1a1d29] border border-[#2c3144] flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-mono text-[10px] text-[#00f59b] uppercase tracking-wider font-bold flex items-center gap-1.5">
                          <Share2 className="w-3 h-3" />
                          {t('friendsView.friendInviteLink')}
                        </span>
                      </div>
                      <p className="font-['Space_Grotesk'] font-bold text-lg text-white uppercase">
                        {t('friendsView.directInvitation')}
                      </p>
                      <p className="text-xs font-mono text-[#8a8e9f] mt-1 leading-relaxed">
                        {t('friendsView.yourFriendCreatesAnAccount')}{' '}
                        <strong className="text-white">
                          {t('friendsView.automaticallyInYourFriends')}
                        </strong>
                        {t('friendsView.noServerNeeded')}
                      </p>
                    </div>

                    <div className="mt-4 pt-4 border-t border-[#262a39] flex flex-col gap-2">
                      <button
                        type="button"
                        onClick={handleCopyInviteLink}
                        disabled={!friendInviteCode}
                        className={`clip-chamfer-sm w-full py-2.5 px-4 border text-xs font-mono font-bold uppercase transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                          isInviteLinkCopied
                            ? 'bg-[#00f59b] text-black border-[#00f59b] shadow-[0_0_15px_rgba(var(--theme-color-rgb,0,245,155),0.4)]'
                            : 'bg-[#00f59b] hover:bg-[#00d688] text-black border-[#00f59b] shadow-[0_0_12px_rgba(var(--theme-color-rgb,0,245,155),0.25)]'
                        }`}
                      >
                        {isInviteLinkCopied ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>{t('friendsView.linkCopied')}</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>{t('friendsView.copyTheFriendLink')}</span>
                          </>
                        )}
                      </button>

                      <p className="flex flex-wrap items-center justify-center gap-x-1.5 text-[11px] font-mono text-[#717588]">
                        {friendInviteExpiresAt && !isConfirmingNewLink && (
                          <>
                            <span>
                              {t('friendsView.validUntil')}{' '}
                              {new Date(friendInviteExpiresAt).toLocaleDateString(i18n.language, {
                                day: '2-digit',
                                month: '2-digit',
                              })}
                            </span>
                            <span aria-hidden="true">·</span>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={handleRenewInviteLink}
                          disabled={isRenewingLink || !friendInviteCode}
                          className={`transition cursor-pointer disabled:opacity-50 ${
                            isConfirmingNewLink
                              ? 'text-amber-400 font-bold'
                              : 'hover:text-white hover:underline underline-offset-2'
                          }`}
                        >
                          {isConfirmingNewLink
                            ? t('friendsView.confirmTheOldOneWill')
                            : t('friendsView.changeLink')}
                        </button>
                      </p>
                    </div>
                  </div>

                  {/* Card 3: how it works */}
                  <div className="p-5 bg-[#1a1d29] border border-[#2c3144] flex flex-col justify-between md:col-span-2 lg:col-span-1">
                    <div>
                      <span className="font-mono text-[10px] text-[#717486] uppercase tracking-wider block mb-1 flex items-center gap-1.5">
                        <Sparkles className="w-3 h-3 text-[#00f59b]" />
                        {t('friendsView.howDoesItWork')}
                      </span>
                      <ul className="text-xs font-mono text-[#8a8d9e] space-y-2 mt-2">
                        <li className="flex items-start gap-2">
                          <span className="text-[#00f59b] font-bold">1.</span>
                          <span>{t('friendsView.sendYourInviteLinkTo')}</span>
                        </li>
                        <li className="flex items-start gap-2">
                          <span className="text-[#00f59b] font-bold">2.</span>
                          <span>{t('friendsView.theyCreateAnAccountIn')}</span>
                        </li>
                        <li className="flex items-start gap-2">
                          <span className="text-[#00f59b] font-bold">3.</span>
                          <span>{t('friendsView.youShowUpInEach')}</span>
                        </li>
                      </ul>
                    </div>

                    <div className="mt-4 pt-4 border-t border-[#262a39] flex items-center gap-2 text-[10px] font-mono text-[#585b6e]">
                      <ShieldCheck className="w-3.5 h-3.5 text-[#00f59b]" />
                      <span>{t('friendsView.encryptedNetworkSecureAuthentication')}</span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : activeTab === 'BLOCKED' ? (
            /* Blocked tab */
            <div className="w-full">
              <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-[#7e8296] mb-3 flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-rose-500" />
                {t('friendsView.blockedUsers')} {blockedUsers.length}
              </h3>
              <p className="text-xs font-mono text-[#686c7f] mb-4 leading-relaxed">
                {t('friendsView.aBlockedUserCanNo')}
              </p>
              {blockedUsers.length === 0 ? (
                <div className="p-6 bg-[#1a1d29] border border-[#2c3144] text-center w-full">
                  <p className="text-xs font-mono text-[#585c6e]">
                    {t('friendsView.noBlockedUsers')}
                  </p>
                </div>
              ) : (
                <div className="flex flex-col gap-2.5 w-full">
                  {blockedUsers.map((b) => (
                    <div
                      key={b.id}
                      className="flex items-center justify-between p-3.5 bg-[#1a1d29] border border-[#2c3144] w-full"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {b.avatarUrl ? (
                          <img
                            src={getAvatarUrl(b.avatarUrl)}
                            alt={b.username}
                            className="w-10 h-10 rounded-full object-cover border border-[#2c3042] shrink-0 grayscale"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-full bg-[#181a26] border border-[#2c3042] flex items-center justify-center font-bold text-sm text-[#8a8d9f] shrink-0">
                            {b.username.charAt(0).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="font-['Space_Grotesk'] font-bold text-sm text-white uppercase truncate">
                            {b.username}
                          </p>
                          <p className="font-mono text-[10px] text-rose-400">
                            #{b.discriminator} {t('friendsView.blockedOn')}{' '}
                            {new Date(b.blockedAt).toLocaleDateString(i18n.language)}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={async () => {
                          setUnblockingId(b.id);
                          await unblockUser(b);
                          setUnblockingId(null);
                        }}
                        disabled={unblockingId === b.id}
                        className="clip-chamfer-sm shrink-0 border border-[#2c3144] hover:border-[#00f59b] bg-[#222636] hover:bg-[#00f59b]/10 text-[#a0a3b5] hover:text-[#00f59b] font-mono text-xs font-bold uppercase px-3 py-2 transition cursor-pointer flex items-center gap-1.5 disabled:opacity-50 touch-manipulation"
                      >
                        {unblockingId === b.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Ban className="w-3.5 h-3.5" />
                        )}
                        <span>{t('friendsView.unblock')}</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : activeTab === 'PENDING' ? (
            /* Pending tab */
            <div className="space-y-8 w-full">
              <div>
                <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-[#7e8296] mb-3 flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-[#00f59b]" />
                  {t('friendsView.receivedRequests')} {pendingIncoming.length}
                </h3>
                {pendingIncoming.length === 0 ? (
                  <div className="p-6 bg-[#1a1d29] border border-[#2c3144] text-center w-full">
                    <p className="text-xs font-mono text-[#585c6e]">
                      {t('friendsView.noFriendRequestsWaitingFor')}
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-col gap-2.5 w-full">
                    {pendingIncoming.map((req) => (
                      <div
                        key={req.id}
                        className="flex items-center justify-between p-3.5 bg-[#1a1d29] hover:bg-[#202534] border border-[#2c3144] hover:border-[#00f59b]/50 transition w-full shadow-sm"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-full bg-[#181a26] border border-[#00f59b]/40 flex items-center justify-center font-bold text-sm text-[#00f59b] shrink-0">
                            {req.friend.username.charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <p className="font-['Space_Grotesk'] font-bold text-sm text-white uppercase truncate">
                              {req.friend.username}
                            </p>
                            <p className="font-mono text-[10px] text-[#00f59b]">
                              #{req.friend.discriminator} {t('friendsView.incomingRequest')}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            onClick={() => handleAcceptRequest(req.id)}
                            title={t('friendsView.acceptTheRequest')}
                            className="w-10 h-10 flex items-center justify-center p-2 bg-[#00f59b] hover:bg-white text-black transition cursor-pointer shadow-[0_0_10px_rgba(var(--theme-color-rgb,0,245,155),0.2)] touch-manipulation"
                          >
                            <Check className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleRemoveFriend(req.id)}
                            title={t('friendsView.declineTheRequest')}
                            className="w-10 h-10 flex items-center justify-center p-2 bg-[#222636] hover:bg-rose-500 text-rose-400 hover:text-white transition cursor-pointer touch-manipulation"
                          >
                            <X className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleBlockUser(req.friend)}
                            title={t('friendsView.blockThisUser')}
                            className="w-10 h-10 flex items-center justify-center p-2 bg-[#222636] hover:bg-rose-500 text-[#717486] hover:text-white transition cursor-pointer touch-manipulation"
                          >
                            <Ban className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-[#7e8296] mb-3 flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-[#585c6e]" />
                  {t('friendsView.sentRequests')} {pendingOutgoing.length}
                </h3>
                {pendingOutgoing.length === 0 ? (
                  <div className="p-6 bg-[#1a1d29] border border-[#2c3144] text-center w-full">
                    <p className="text-xs font-mono text-[#585c6e]">
                      {t('friendsView.noSentRequestsPending')}
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-col gap-2.5 w-full">
                    {pendingOutgoing.map((req) => (
                      <div
                        key={req.id}
                        className="flex items-center justify-between p-3.5 bg-[#1a1d29] border border-[#2c3144] w-full"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-full bg-[#181a26] border border-[#2c3042] flex items-center justify-center font-bold text-sm text-[#8a8d9f] shrink-0">
                            {req.friend.username.charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <p className="font-['Space_Grotesk'] font-bold text-sm text-white uppercase truncate">
                              {req.friend.username}
                            </p>
                            <p className="font-mono text-[10px] text-[#717486]">
                              #{req.friend.discriminator} {t('friendsView.waitingForApproval')}
                            </p>
                          </div>
                        </div>

                        <button
                          onClick={() => handleRemoveFriend(req.id)}
                          title={t('friendsView.cancelTheRequest')}
                          className="w-10 h-10 flex items-center justify-center p-2 bg-[#222636] hover:bg-rose-500 text-rose-400 hover:text-white transition cursor-pointer shrink-0 touch-manipulation"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* Online or All tab (dynamic full-width grid) */
            <div className="space-y-4">
              {/* Search bar */}
              <div className="relative">
                <Search className="w-4 h-4 absolute left-3.5 top-3.5 text-[#585c6e]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t('friendsView.searchForAFriend')}
                  className="w-full bg-[#1f2331] border border-[#2c3144] focus:border-[#00f59b] text-white text-base sm:text-xs pl-10 pr-4 py-2.5 outline-none font-mono placeholder:text-[#525566] transition shadow-inner"
                />
              </div>

              {/* Category title and counter */}
              <div className="flex items-center justify-between py-1">
                <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-[#7e8296] flex items-center gap-2">
                  <span
                    className={`w-2 h-2 rounded-full ${activeTab === 'ONLINE' ? 'bg-[#00f59b] animate-pulse' : 'bg-white'}`}
                  />
                  {activeTab === 'ONLINE'
                    ? t('friendsView.friendsOnline')
                    : t('friendsView.allFriends')}{' '}
                  — {displayedFriends.length}
                </h3>
              </div>

              {isLoading ? (
                <div className="flex items-center justify-center p-16 text-[#00f59b]">
                  <Loader2 className="w-8 h-8 animate-spin" />
                </div>
              ) : displayedFriends.length === 0 ? (
                <div className="p-12 text-center border border-dashed border-[#262a39] bg-[#141722]/60 space-y-3">
                  <div className="w-12 h-12 bg-[#1e2232] border border-[#2c3144] flex items-center justify-center mx-auto text-[#00f59b]">
                    <Users className="w-6 h-6" />
                  </div>
                  <p className="font-['Space_Grotesk'] text-base uppercase text-white font-bold">
                    {t('friendsView.noFriendsFound')}
                  </p>
                  <p className="text-xs font-mono text-[#686c7f] max-w-md mx-auto">
                    {searchQuery
                      ? t('friendsView.noContactMatchesYourSearch')
                      : t('friendsView.youHaveNoFriendsIn')}
                  </p>
                  {!searchQuery && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('ADD')}
                      className="clip-chamfer-sm bg-[#00f59b] hover:bg-white text-black font-['Space_Grotesk'] font-bold text-xs uppercase px-5 py-2.5 transition-all neon-glow cursor-pointer inline-flex items-center gap-2"
                    >
                      <span>{t('friendsView.addAContactNow')}</span>
                    </button>
                  )}
                </div>
              ) : (
                /* Full-width friend list (one block under the other) */
                <div className="flex flex-col gap-2.5 w-full">
                  {displayedFriends.map((f) => {
                    const effectiveStatus =
                      userPresences[f.friend.id] || f.friend.status || 'OFFLINE';
                    // Check whether this friend is in a voice channel
                    const voiceParticipant = voiceParticipants.find(
                      (vp) => vp.userId === f.friend.id,
                    );

                    return (
                      <div
                        key={f.id}
                        onClick={() => onStartDirectMessage?.(f.friend)}
                        onContextMenu={(e) => onFriendContextMenu?.(e, f.friend)}
                        className="relative isolate flex items-center justify-between p-3.5 bg-[#1a1d29] hover:bg-[#202534] border border-[#2c3144] hover:border-[#00f59b]/40 transition duration-200 group shadow-sm hover:shadow-[0_4px_20px_rgba(0,0,0,0.5)] w-full cursor-pointer select-none"
                      >
                        <ProfilePlate userId={f.friend.id} />
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="relative shrink-0">
                            {f.friend.avatarUrl ? (
                              <img
                                src={getAvatarUrl(f.friend.avatarUrl)}
                                alt={f.friend.username}
                                className={`w-10 h-10 rounded-full object-cover border ${
                                  effectiveStatus === 'ONLINE'
                                    ? 'border-[#00f59b]/60'
                                    : effectiveStatus === 'IDLE'
                                      ? 'border-amber-400/60'
                                      : effectiveStatus === 'DND'
                                        ? 'border-rose-500/60'
                                        : 'border-[#272a38]'
                                }`}
                              />
                            ) : (
                              <div
                                className={`w-10 h-10 rounded-full border flex items-center justify-center font-['Space_Grotesk'] font-bold text-sm ${
                                  effectiveStatus === 'ONLINE'
                                    ? 'border-[#00f59b]/60 bg-[#00f59b]/15 text-[#00f59b]'
                                    : effectiveStatus === 'IDLE'
                                      ? 'border-amber-400/60 bg-amber-400/15 text-amber-400'
                                      : effectiveStatus === 'DND'
                                        ? 'border-rose-500/60 bg-rose-500/15 text-rose-400'
                                        : 'border-[#272a38] bg-[#141620] text-[#7a7d8d]'
                                }`}
                              >
                                {f.friend.username.charAt(0).toUpperCase()}
                              </div>
                            )}
                            <AvatarFrame userId={f.friend.id} />
                            <span
                              className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-[#1a1d29] ${
                                effectiveStatus === 'ONLINE'
                                  ? 'bg-[#00f59b] shadow-[0_0_6px_#00f59b]'
                                  : effectiveStatus === 'IDLE'
                                    ? 'bg-amber-400 shadow-[0_0_6px_#fbbf24]'
                                    : effectiveStatus === 'DND'
                                      ? 'bg-rose-500 shadow-[0_0_6px_#f43f5e]'
                                      : 'bg-[#434657]'
                              }`}
                            />
                          </div>

                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <p className="font-['Space_Grotesk'] font-bold text-sm text-white uppercase truncate">
                                {f.friend.username}
                              </p>
                              <span className="font-mono text-[10px] text-[#717486]">
                                #{f.friend.discriminator}
                              </span>
                            </div>

                            {voiceParticipant ? (
                              <p className="font-mono text-[10px] text-[#00f59b] flex items-center gap-1 truncate mt-0.5 font-bold">
                                <Volume2 className="w-3 h-3 text-[#00f59b] animate-pulse shrink-0" />
                                <span>{t('friendsView.inAVoiceChannel')}</span>
                              </p>
                            ) : (
                              <p
                                className={`font-mono text-[10px] truncate mt-0.5 ${
                                  effectiveStatus === 'ONLINE'
                                    ? 'text-[#00f59b]'
                                    : effectiveStatus === 'IDLE'
                                      ? 'text-amber-400'
                                      : effectiveStatus === 'DND'
                                        ? 'text-rose-400'
                                        : 'text-[#626577]'
                                }`}
                              >
                                {effectiveStatus === 'ONLINE'
                                  ? t('friendsView.onlineReady')
                                  : effectiveStatus === 'IDLE'
                                    ? t('friendsView.idleAway')
                                    : effectiveStatus === 'DND'
                                      ? t('app.doNotDisturb')
                                      : t('app.offline')}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0 ml-2">
                          <Tooltip position="top" content={t('app.block')}>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleBlockUser(f.friend);
                              }}
                              aria-label={t('friendsView.blockThisUser')}
                              className="w-10 h-10 flex items-center justify-center p-2 bg-[#222636] hover:bg-rose-500 text-[#717486] hover:text-white transition cursor-pointer touch-manipulation"
                            >
                              <Ban className="w-4 h-4" />
                            </button>
                          </Tooltip>
                          <Tooltip position="top" content={t('friendsView.removeFriend')}>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleRemoveFriend(f.id);
                              }}
                              aria-label={t('friendsView.removeFromTheFriendsList')}
                              className="w-10 h-10 flex items-center justify-center p-2 bg-[#222636] hover:bg-rose-500 text-[#717486] hover:text-white transition cursor-pointer touch-manipulation"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </Tooltip>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
