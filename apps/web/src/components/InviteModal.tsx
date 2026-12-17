import { useEffect, useState } from 'react';
import {
  X,
  Copy,
  Check,
  Loader2,
  AlertCircle,
  Share2,
  Clock,
  Users,
  Search,
  CheckCircle2,
} from 'lucide-react';
import { fetchWithAuth, publicAppUrl } from '../lib/api';
import { useToast } from '../context/ToastContext';
import { socket } from '../lib/socket';
import { copyToClipboard } from '../lib/clipboard';
import type { Server, Channel, Friendship, InviteQuota } from '@kzzt/shared';
import { InviteQuotaNote } from './InviteQuotaNote';
import { useTranslation } from 'react-i18next';
import i18n from '../i18n';

const API_BASE_URL =
  import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:4000' : '');

interface InviteModalProps {
  isOpen: boolean;
  server: Server | null;
  channel?: Channel | null;
  onClose: () => void;
}

export function InviteModal({ isOpen, server, channel, onClose }: InviteModalProps) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [quota, setQuota] = useState<InviteQuota | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hasCopied, setHasCopied] = useState(false);

  // Friends & realtime invitation states
  const [friends, setFriends] = useState<Friendship[]>([]);
  const [searchFriend, setSearchFriend] = useState('');
  const [inviteStatus, setInviteStatus] = useState<
    Record<string, 'SENDING' | 'INVITED' | 'PENDING' | 'DECLINED'>
  >({});
  const [acceptedFriendIds, setAcceptedFriendIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!isOpen || !server) {
      setInviteCode(null);
      setError(null);
      setHasCopied(false);
      setSearchFriend('');
      return;
    }

    async function generateInvite() {
      setError(null);
      try {
        const res = await fetchWithAuth(`${API_BASE_URL}/api/servers/${server?.id}/invites`, {
          method: 'POST',
        });

        if (!res.ok) {
          const data = await res.json();
          throw new Error(data.error || i18n.t('inviteModal.couldNotGenerateTheInvitation'));
        }

        const data = await res.json();
        setInviteCode(data.code);
        setQuota(data.quota ?? null);
      } catch (err: any) {
        setError(err.message || i18n.t('inviteModal.couldNotGenerateTheInvitation2'));
      }
    }

    async function loadFriends() {
      try {
        const res = await fetchWithAuth(`${API_BASE_URL}/api/friends`);
        if (res.ok) {
          const data = await res.json();
          setFriends(data.filter((f: Friendship) => f.status === 'ACCEPTED'));
        }
      } catch (err) {
        console.warn('Erreur chargement amis pour invitation :', err);
      }
    }

    generateInvite();
    loadFriends();
  }, [isOpen, server?.id]);

  // Realtime listening for invitation answers (accepted / declined) and new members
  useEffect(() => {
    if (!isOpen || !server?.id) return;

    function onInviteResponse(data: {
      serverId: string;
      friendId: string;
      status: 'ACCEPTED' | 'DECLINED';
    }) {
      if (data.serverId !== server?.id) return;
      if (data.status === 'ACCEPTED') {
        setAcceptedFriendIds((prev) => new Set(prev).add(data.friendId));
        toast.success(
          i18n.t('inviteModal.yourFriendAcceptedTheInvitation'),
          i18n.t('inviteModal.invitationAccepted'),
        );
      } else if (data.status === 'DECLINED') {
        setInviteStatus((prev) => ({ ...prev, [data.friendId]: 'DECLINED' }));
        setTimeout(() => {
          setInviteStatus((prev) => {
            if (prev[data.friendId] === 'DECLINED') {
              const next = { ...prev };
              delete next[data.friendId];
              return next;
            }
            return prev;
          });
        }, 2000);
      }
    }

    function onServerMemberJoined(data: { serverId: string; member: any }) {
      if (data.serverId !== server?.id) return;
      setAcceptedFriendIds((prev) => new Set(prev).add(data.member.userId));
    }

    socket.on('friend:invite_response', onInviteResponse);
    socket.on('server:member_joined', onServerMemberJoined);

    return () => {
      socket.off('friend:invite_response', onInviteResponse);
      socket.off('server:member_joined', onServerMemberJoined);
    };
  }, [isOpen, server?.id, toast]);

  if (!isOpen || !server) return null;

  const fullInviteUrl = publicAppUrl(`/invite/${inviteCode || ''}`);

  const handleCopyLink = async () => {
    if (!inviteCode) return;
    const ok = await copyToClipboard(fullInviteUrl);
    if (ok) {
      setHasCopied(true);
      setTimeout(() => setHasCopied(false), 2500);
    } else {
      toast.error(t('inviteModal.couldNotCopyTheLink'), t('friendsView.errorClipboard'));
    }
  };

  // Invite a friend straight into the channel / server
  const handleInviteFriend = async (friendId: string) => {
    const targetChannelId = channel?.id || server.channels?.[0]?.id;
    if (!targetChannelId) return;

    setInviteStatus((prev) => ({ ...prev, [friendId]: 'SENDING' }));
    try {
      const res = await fetchWithAuth(`${API_BASE_URL}/api/friends/invite-to-channel`, {
        method: 'POST',
        body: JSON.stringify({
          friendId,
          channelId: targetChannelId,
          serverId: server.id,
        }),
      });

      if (res.ok) {
        setInviteStatus((prev) => ({ ...prev, [friendId]: 'INVITED' }));
        toast.success(t('inviteModal.invitationSent'), t('inviteModal.invitationTransmission'));
        // "INVITÉ !" for 2 seconds, then switches to orange "EN ATTENTE"
        setTimeout(() => {
          setInviteStatus((prev) => {
            if (prev[friendId] === 'INVITED') {
              return { ...prev, [friendId]: 'PENDING' };
            }
            return prev;
          });
        }, 2000);
      } else {
        const data = await res.json().catch(() => ({}));
        toast.error(
          data.error || t('inviteModal.couldNotInviteThisFriend'),
          t('inviteModal.invitationError'),
        );
        setInviteStatus((prev) => {
          const next = { ...prev };
          delete next[friendId];
          return next;
        });
      }
    } catch (err: any) {
      toast.error(
        err.message || t('inviteModal.couldNotSendTheInvitation'),
        t('inviteModal.invitationError'),
      );
      setInviteStatus((prev) => {
        const next = { ...prev };
        delete next[friendId];
        return next;
      });
    }
  };

  const friendsToInvite = friends.filter((f) => {
    // If the friend accepted or is already a member of the server, the block disappears
    if (acceptedFriendIds.has(f.friend.id)) return false;
    const isMember = server.members?.some((m) => m.userId === f.friend.id);
    if (isMember) return false;
    return true;
  });

  const filteredFriends = friendsToInvite.filter((f) =>
    f.friend.username.toLowerCase().includes(searchFriend.toLowerCase()),
  );

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/55 p-4 animate-modal-backdrop"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-lg bg-[#1a1d29] border border-[#2c3144] p-7 shadow-2xl max-h-[80vh] overflow-y-auto flex flex-col animate-modal-content"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Green neon top accent */}
        <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-[#00f59b] to-transparent shadow-[0_0_10px_#00f59b]" />

        {/* Bouton Fermer */}
        <button
          onClick={onClose}
          className="absolute right-5 top-5 text-[#737686] hover:text-[#00f59b] transition cursor-pointer"
          title={t('common.close')}
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header */}
        <div className="mb-4 shrink-0 pr-8">
          <div className="flex items-center gap-2 mb-1.5 min-w-0">
            <Share2 className="w-4 h-4 text-[#00f59b] shrink-0" />
            <span className="font-['Space_Grotesk'] font-bold text-xs tracking-wider text-[#8e92a4] uppercase truncate">
              {channel
                ? t('inviteModal.inviteToChannel', { name: channel.name })
                : t('app.serverInvitation')}
            </span>
          </div>

          <h2 className="text-lg font-bold tracking-tight text-white font-['Space_Grotesk'] uppercase break-words">
            {t('inviteModal.inviteFriendsTo')} {server.name}
          </h2>
        </div>

        {/* General error */}
        {error && (
          <div className="mb-4 flex items-center gap-2 border border-rose-500/30 bg-rose-500/10 p-2.5 text-xs text-rose-400 font-mono shrink-0">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Section 1: invite an existing friend */}
        <div className="flex-1 min-h-[140px] flex flex-col mb-4">
          <div className="relative mb-2">
            <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-[#585c6e]" />
            <input
              type="text"
              value={searchFriend}
              onChange={(e) => setSearchFriend(e.target.value)}
              placeholder={t('inviteModal.searchForAFriendTo')}
              className="w-full bg-[#1f2331] border border-[#2c3144] focus:border-[#00f59b] text-white text-xs pl-8 pr-3 py-2 rounded-sm outline-none font-mono placeholder:text-[#525566]"
            />
          </div>

          {/* The list takes the free space (modal ≤ 80 % of the window) and scrolls past that */}
          <div className="flex-1 min-h-[96px] overflow-y-auto space-y-1.5 pr-1 border border-[#262a39] p-2 bg-[#141622] rounded-sm">
            {friends.length === 0 ? (
              <div className="py-4 text-center text-xs font-mono text-[#5f6274]">
                <Users className="w-6 h-6 mx-auto mb-1 text-[#3b3d4d]" />
                <p>{t('inviteModal.youHaveNoFriendsIn')}</p>
                <p className="text-[10px] text-[#424555] mt-0.5">
                  {t('inviteModal.shareTheServerInviteLink')}
                </p>
              </div>
            ) : filteredFriends.length === 0 ? (
              <p className="text-center text-xs font-mono text-[#5f6274] py-3">
                {t('inviteModal.noMatchingFriends')}
              </p>
            ) : (
              filteredFriends.map((f) => {
                const currentStatus = inviteStatus[f.friend.id] || 'IDLE';

                return (
                  <div
                    key={f.id}
                    className="flex items-center justify-between p-2 bg-[#181a26] hover:bg-[#202534] border border-[#262a39] rounded-sm transition animate-in fade-in"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-7 h-7 rounded-full bg-[#181a26] border border-[#00f59b]/40 flex items-center justify-center font-bold text-xs text-[#00f59b] shrink-0">
                        {f.friend.username.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <p className="font-['Space_Grotesk'] font-bold text-xs text-white uppercase truncate">
                          {f.friend.username}
                        </p>
                        <p className="font-mono text-[9px] text-[#717486]">
                          #{f.friend.discriminator}
                        </p>
                      </div>
                    </div>

                    {currentStatus === 'SENDING' && (
                      <span className="flex items-center gap-1.5 px-3 py-1 bg-[#222636] text-white border border-[#2e3346] font-['Space_Grotesk'] font-bold text-[10px] uppercase tracking-wider rounded opacity-60">
                        <Loader2 className="w-3 h-3 animate-spin text-[#00f59b]" />
                        <span>{t('friendsView.sending')}</span>
                      </span>
                    )}

                    {currentStatus === 'INVITED' && (
                      <span className="flex items-center gap-1 text-[10px] font-mono font-bold text-[#00f59b] bg-[#00f59b]/10 border border-[#00f59b]/30 px-2.5 py-1 rounded animate-in fade-in">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{t('inviteModal.invited')}</span>
                      </span>
                    )}

                    {currentStatus === 'PENDING' && (
                      <span className="flex items-center gap-1 text-[10px] font-mono font-bold text-amber-400 bg-amber-400/10 border border-amber-400/30 px-2.5 py-1 rounded animate-in fade-in">
                        <Clock className="w-3.5 h-3.5" />
                        <span>{t('inviteModal.pending')}</span>
                      </span>
                    )}

                    {currentStatus === 'DECLINED' && (
                      <span className="flex items-center gap-1 text-[10px] font-mono font-bold text-rose-400 bg-rose-500/10 border border-rose-500/40 px-2.5 py-1 rounded animate-in fade-in">
                        <X className="w-3.5 h-3.5" />
                        <span>{t('inviteModal.declined')}</span>
                      </span>
                    )}

                    {currentStatus === 'IDLE' && (
                      <button
                        type="button"
                        onClick={() => handleInviteFriend(f.friend.id)}
                        className="px-3 py-1 bg-[#222636] hover:bg-[#00f59b] text-white hover:text-black border border-[#2e3346] hover:border-[#00f59b] font-['Space_Grotesk'] font-bold text-[10px] uppercase tracking-wider rounded transition cursor-pointer"
                      >
                        {t('inviteModal.invite')}
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Section 2: regular invitation link */}
        <div className="pt-3 border-t border-[#262a39] space-y-3 shrink-0">
          <div>
            <label className="block font-mono text-[10px] font-semibold uppercase tracking-wider text-[#8e92a4] mb-1">
              {t('inviteModal.orShareTheServerInvite')}
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={fullInviteUrl}
                className="flex-1 bg-[#1f2331] border border-[#2c3144] px-3 py-2 text-xs text-white outline-none font-mono selection:bg-[#00f59b] selection:text-black"
              />
              <button
                type="button"
                onClick={handleCopyLink}
                className={`clip-chamfer flex items-center gap-1.5 px-3 py-2 font-['Space_Grotesk'] font-bold text-xs uppercase tracking-wider transition cursor-pointer ${
                  hasCopied
                    ? 'bg-[#00f59b] text-black shadow-[0_0_12px_#00f59b]'
                    : 'bg-[#222636] hover:bg-[#00f59b] text-white hover:text-black border border-[#2e3346]'
                }`}
              >
                {hasCopied ? (
                  <>
                    <Check className="w-3 h-3" />
                    <span>{t('inviteModal.copied')}</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    <span>{t('inviteModal.copy')}</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[11px] font-mono text-[#686c7f]">
            <span className="flex items-center gap-1.5 text-[#00f59b]/90">
              <Clock className="w-3.5 h-3.5 text-[#00f59b]" />
              <span>{t('inviteModal.expiresIn24Hours')}</span>
            </span>
            <InviteQuotaNote quota={quota} />
          </div>
        </div>

        {/* Close button (same style as a member card) */}
        <button
          type="button"
          onClick={onClose}
          className="mt-4 w-full font-mono text-[11px] uppercase tracking-wider text-[#737686] hover:text-white transition py-1 text-center cursor-pointer shrink-0"
        >
          {t('shortcutsHelp.close')}
        </button>
      </div>
    </div>
  );
}
