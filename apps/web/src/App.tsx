import { useAppShortcuts } from './hooks/useAppShortcuts';
import { usePushToTalk } from './hooks/usePushToTalk';
import { useUnreadChannels } from './hooks/useUnreadChannels';
import { isAnyModalOpen, shortcutHint } from './lib/shortcuts';
import { ShortcutsHelpModal, type HelpTab } from './components/ShortcutsHelp';
import { CommandPalette, type CommandItem } from './components/CommandPalette';
import { WhileAwayPanel } from './components/WhileAwayPanel';
import { MentionMenu } from './components/MentionMenu';
import { useDesktopAudioWatchdog } from './hooks/useDesktopAudioWatchdog';
import { MentionContext, type MentionCandidate, type MentionDisplay } from './lib/mentions';
import { QrLoginHost } from './components/QrLoginModals';
import React, { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import { socket, authenticateSocket } from './lib/socket';
import { fetchWithAuth, getAvatarUrl, getMediaUrl } from './lib/api';
import { sessionCache } from './lib/sessionCache';
import {
  getScopedKey,
  getStoredNav,
  setStoredNav,
  STORAGE_CACHED_DM_FRIEND_KEY,
  STORAGE_CACHED_FRIENDS_KEY,
  STORAGE_CACHED_PRESENCES_KEY,
  STORAGE_CACHED_RECENT_DM_SENDERS_KEY,
  STORAGE_CACHED_SERVERS_KEY,
  APP_PATH,
} from './lib/navStorage';
import { RemoteAudioPlayer, SCREEN_AUDIO_SUFFIX } from './components/CallMedia';
import { StartupScreen } from './components/StartupScreen';
import { ServerRail } from './components/ServerRail';
import { ChannelPanelHeader } from './components/ChannelPanelHeader';
import { DmSidebar } from './components/DmSidebar';
import { ServerChannelList } from './components/ServerChannelList';
import { VoiceChannelView } from './components/VoiceChannelView';
import { AvatarFrame } from './components/AvatarFrame';
import { VoiceControls } from './components/VoiceControls';
import { DmCallPanel } from './components/DmCallPanel';
import { DmCallEventRow } from './components/DmCallEventRow';
import { ImageLightbox } from './components/ImageLightbox';
import { ExternalLinkModal } from './components/ExternalLinkModal';
import { IncomingCallToast } from './components/IncomingCallToast';
import { MemberProfileModal } from './components/MemberProfileModal';
import type { MemberModalTarget } from './lib/uiTypes';
import { VoiceStatusPanel } from './components/VoiceStatusPanel';
import { UserPanel } from './components/UserPanel';
import { MembersSidebar } from './components/MembersSidebar';
import { SessionBootstrap } from './components/SessionBootstrap';
import { useVoiceChatWidth } from './hooks/useVoiceChatWidth';
import { useSidebarWidth } from './hooks/useSidebarWidth';
import { useDesktopWindowPersistence } from './hooks/useDesktopWindowPersistence';
import { useNetworkPing } from './hooks/useNetworkPing';
import { useAdminOpenReports } from './hooks/useAdminOpenReports';
import { useUserStatus } from './hooks/useUserStatus';
import { useStealthShortcuts } from './hooks/useStealthShortcuts';
import { MessageRow, BlockedMessageRow } from './components/MessageRow';
import { MessageComposer } from './components/MessageComposer';
import { MessagePanel, type MessagePanelMode } from './components/MessagePanel';
import { useChannelPins } from './hooks/useChannelPins';
import { useMobileSwipe } from './hooks/useMobileSwipe';
import { useOlderMessages } from './hooks/useOlderMessages';
import { useChatScroll } from './hooks/useChatScroll';
import { isDmCallChannel, type DmCallState } from './lib/dmCall';
import { loadVoiceIceConfig } from './lib/voiceIce';
import { getAccessToken } from './lib/authToken';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider, useToast } from './context/ToastContext';
import { UpdateProvider } from './context/UpdateContext';
import { BlockedUsersProvider, useBlockedUsers } from './context/BlockedUsersContext';
import { SteamProvider, useSteam } from './context/SteamContext';
import { SteamCommonGamesModal } from './components/SteamCommonGamesModal';
import { ReportModal, type ReportTarget } from './components/ReportModal';
import { ScreenShareModal } from './components/ScreenShareModal';
import { AuthScreen } from './components/AuthScreen';
import { AuthModal } from './components/AuthModal';
import { ContextMenu, type ContextMenuItem } from './components/ContextMenu';
import { useContextMenu } from './hooks/useContextMenu';
import { useFeedbackReplies } from './hooks/useFeedbackReplies';
import { useSuppressNativeContextMenu } from './hooks/useSuppressNativeContextMenu';
import { copyToClipboard } from './lib/clipboard';
import { requestFriendship } from './lib/friends';
import { canModerateMember } from './lib/serverRoles';
import { LegalPage } from './components/LegalDocuments';
import { LegalAcceptanceScreen } from './components/LegalAcceptanceScreen';
import { getLegalDocFromPath } from './data/legal';
import { CreateServerModal } from './components/CreateServerModal';
import { CreateChannelModal } from './components/CreateChannelModal';
import { JoinServerModal } from './components/JoinServerModal';
import { InviteModal } from './components/InviteModal';
import { UserSettingsModal } from './components/UserSettingsModal';
import { type UserStatusType } from './components/UserStatusPopover';
import { ServerSettingsModal } from './components/ServerSettingsModal';
import { ChannelSettingsModal } from './components/ChannelSettingsModal';
import { FriendsView } from './components/FriendsView';
import { AdminDashboard } from './components/AdminDashboard';
import { WelcomeModal } from './components/WelcomeModal';
import { Tooltip } from './components/Tooltip';
import { ReactionPicker } from './components/ReactionPicker';
import { CreatePollModal } from './components/CreatePollModal';
import { ArenaChallengeCard } from './components/ArenaChallengeCard';
import { ArenaStage } from './components/ArenaStage';
import { StealthUnlockModal } from './components/StealthUnlockModal';
import { StealthTerminal } from './components/StealthTerminal';
import { soundEffects } from './lib/soundEffects';
import { openExternalUrl } from './lib/openExternal';
import { openUserLink } from './lib/linkGuard';
import { useChannelRoom } from './hooks/useChannelRoom';
import { useDirectMessages } from './hooks/useDirectMessages';
import { useChannelMessages } from './hooks/useChannelMessages';
import { useVoiceEngine } from './hooks/useVoiceEngine';
import { music, useMusic } from './lib/music/musicStore';
import { keyboardSound, refreshCustomKeyboardSounds } from './lib/keyboardSound';
import { MusicDeck } from './components/music/MusicDeck';
import { MusicEq } from './components/music/musicUi';
import {
  LEGAL_VERSION,
  type Server,
  type Channel,
  type DirectMessage,
  type FriendUser,
  type Friendship,
  type DmConversationSummary,
  type ServerMember,
  type PollData,
  type WhileAwaySummary,
  mentionsToText,
} from '@kzzt/shared';
import {
  Volume2,
  Plus,
  ArrowDown,
  Settings,
  LogIn,
  LogOut,
  Layers,
  Radio,
  Sparkles,
  Trash2,
  ShieldAlert,
  Ban,
  UserMinus,
  X,
  Loader2,
  ExternalLink,
  User,
  UserPlus,
  Users,
  Link2,
  Clock,
  Mic,
  MicOff,
  Headphones,
  Phone,
  PhoneOff,
  Video,
  MessageSquare,
  Menu,
  WifiOff,
  EyeOff,
  Music,
  CircleHelp,
  Hash,
  Pin,
  Search,
  Gamepad2,
  AtSign,
  Image as ImageIcon,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import i18n from './i18n';

const API_BASE_URL =
  import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:4000' : '');

// Socket error codes for a refused user action (shown as a toast)
const SOCKET_USER_ERROR_CODES = new Set([
  'MESSAGE_TOO_LONG',
  'SLOWMODE',
  'RATE_LIMIT_EXCEEDED',
  'MESSAGE_SEND_ERROR',
  'MESSAGE_DELETE_ERROR',
  'MESSAGE_EDIT_ERROR',
  'MESSAGE_PIN_ERROR',
  'POLL_VOTE_ERROR',
  'DM_SEND_ERROR',
  'DM_FORBIDDEN',
]);

type MessageHighlight = 'reply' | 'flash';

function ChatDashboard() {
  const { t } = useTranslation();
  const { user, accessToken, logout, updateUser } = useAuth();
  const { toast } = useToast();
  useDesktopAudioWatchdog();
  const { blockedIds, blockUser, unblockUser } = useBlockedUsers();
  const { contextMenu, openContextMenu, closeContextMenu } = useContextMenu();
  const { me: steamMe } = useSteam();
  // Channel messages from blocked users that the user chose to show once
  const [revealedBlockedMessageIds, setRevealedBlockedMessageIds] = useState<Set<string>>(
    () => new Set(),
  );
  // Report in progress (channel message, private message or user)
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);

  // Width of the side panel (channels / DMs), saved per user in localStorage
  const {
    sidebarWidth,
    isResizingSidebar,
    secondarySidebarRef,
    handleStartResizeSidebar,
    handleResetSidebarWidth,
  } = useSidebarWidth(user?.id);
  // Width of the voice channel chat, laid over the stage
  const {
    voiceChatWidth,
    isResizingVoiceChat,
    voiceChatContainerRef,
    startResizeVoiceChat,
    resetVoiceChatWidth,
  } = useVoiceChatWidth();

  // Restores and automatically saves the desktop app's window size (Tauri)
  useDesktopWindowPersistence(user?.id);

  // Shared music: account switch or sign-out → stop listening and forget the states
  useEffect(() => () => music.reset(), [user?.id]);
  // Typing sounds created in the sound studio: loaded on sign-in
  useEffect(() => {
    keyboardSound.setSessionActive(Boolean(user?.id));
    if (user?.id) void refreshCustomKeyboardSounds();
    // Sign-out: the sign-in screen replaces the app (unmounted), hence stopping it here
    return () => keyboardSound.setSessionActive(false);
  }, [user?.id]);
  const { states: musicStates, activity: musicActivity, panelTab: musicPanelTab } = useMusic();

  // Smooth scroll and centering on the quoted message when a reply is clicked
  /** Brings a displayed message to the center and highlights it (quote: green border; summary: green flash). */
  const highlightMessage = (el: HTMLElement, highlight: MessageHighlight) => {
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const className = highlight === 'reply' ? 'animate-reply-highlight' : 'message-flash';
    el.classList.remove(className);
    void el.offsetWidth;
    el.classList.add(className);
    if (highlight === 'reply') {
      setTimeout(() => {
        el.classList.remove(className);
      }, 1000);
    }
  };

  // Quote in a reply: if the quoted message is not loaded yet, the history is loaded up to it
  const handleScrollToRepliedMessage = (messageId: string) => {
    if (!messageId) return;
    const el = document.getElementById(`message-${messageId}`);
    if (el) highlightMessage(el, 'reply');
    else setPendingJump({ id: messageId, highlight: 'reply' });
  };

  const [isAdminDashboardOpen, setIsAdminDashboardOpen] = useState(false);
  // Open reports (shield badge, administrators only), updated live
  const adminOpenReports = useAdminOpenReports(user?.isAdmin, user?.id);
  const { unreadFeedbackReplies, markRepliesSeen } = useFeedbackReplies(user?.id);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isWelcomeModalOpen, setIsWelcomeModalOpen] = useState(false);
  const [isCreateServerOpen, setIsCreateServerOpen] = useState(false);
  const [isCreateChannelOpen, setIsCreateChannelOpen] = useState(false);
  const [createChannelDefaultType, setCreateChannelDefaultType] = useState<'TEXT' | 'VOICE'>(
    'TEXT',
  );
  const [isJoinServerOpen, setIsJoinServerOpen] = useState(false);
  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
  const [inviteChannel, setInviteChannel] = useState<Channel | null>(null);
  const [pendingServerInvite, setPendingServerInvite] = useState<{
    serverId: string;
    serverName: string;
    channelId: string;
    channelName: string;
    invitedBy: string;
    inviterId: string;
    inviteCode: string;
  } | null>(null);
  const [isJoiningPendingInvite, setIsJoiningPendingInvite] = useState(false);
  const [isUserSettingsOpen, setIsUserSettingsOpen] = useState(false);
  const [userSettingsInitialTab, setUserSettingsInitialTab] = useState<
    'profile' | 'voice' | 'customization' | 'steam' | 'account'
  >('profile');
  // Stealth scrambling protocol
  const [jammedDiscussions, setJammedDiscussions] = useState<Record<string, boolean>>({});
  const [isStealthUnlockOpen, setIsStealthUnlockOpen] = useState(false);
  const [isStealthTerminalOpen, setIsStealthTerminalOpen] = useState(false);
  const [isUserStatusCardOpen, setIsUserStatusCardOpen] = useState(false);
  const [isServerSettingsOpen, setIsServerSettingsOpen] = useState(false);
  const [isSteamCommonOpen, setIsSteamCommonOpen] = useState(false);
  const [channelToEdit, setChannelToEdit] = useState<Channel | null>(null);
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);
  const [isMobileMembersOpen, setIsMobileMembersOpen] = useState(false);

  const [userPresences, setUserPresences] = useState<Record<string, UserStatusType>>(() => {
    const presences: Record<string, UserStatusType> = {};
    try {
      // Read the dedicated presence cache
      const rawPresences = sessionCache.getItem(
        getScopedKey(STORAGE_CACHED_PRESENCES_KEY, user?.id),
      );
      if (rawPresences) {
        Object.assign(presences, JSON.parse(rawPresences));
      }
      // Fill in with the cached friends' presence
      const rawFriends = sessionCache.getItem(getScopedKey(STORAGE_CACHED_FRIENDS_KEY, user?.id));
      if (rawFriends) {
        const list: Friendship[] = JSON.parse(rawFriends);
        for (const f of list) {
          if (f.friend?.id && f.friend?.status && !presences[f.friend.id]) {
            presences[f.friend.id] = f.friend.status;
          }
        }
      }
      // Fill in with the cached active private contact
      const rawDm = sessionCache.getItem(getScopedKey(STORAGE_CACHED_DM_FRIEND_KEY, user?.id));
      if (rawDm) {
        const dmUser: FriendUser = JSON.parse(rawDm);
        if (dmUser?.id && dmUser?.status && !presences[dmUser.id]) {
          presences[dmUser.id] = dmUser.status;
        }
      }
    } catch {}
    return presences;
  });

  useEffect(() => {
    if (!user?.id) return;
    try {
      sessionCache.setItem(
        getScopedKey(STORAGE_CACHED_PRESENCES_KEY, user.id),
        JSON.stringify(userPresences),
      );
    } catch {}
  }, [userPresences, user?.id]);

  // Chosen status (possibly temporary), expiry and sending to the server
  const { myStatus, statusExpiresAt, handleUpdateMyStatus } = useUserStatus(
    user?.id,
    setUserPresences,
  );

  // Shared presence helper for every user display (members, DMs, friends, profiles)
  const getPresenceInfo = (userId: string) => {
    const isMe = userId === user?.id;
    let status: UserStatusType;
    if (isMe) {
      status = myStatus;
    } else if (userPresences[userId]) {
      status = userPresences[userId];
    } else if (selectedDmFriend?.id === userId && selectedDmFriend.status) {
      status = selectedDmFriend.status;
    } else {
      const cachedFriend = friendsList.find((f) => f.friend.id === userId)?.friend;
      const serverMember = activeServer?.members?.find((m) => m.userId === userId);
      status =
        (cachedFriend?.status as UserStatusType) ||
        (serverMember?.user?.status as UserStatusType) ||
        'OFFLINE';
    }

    switch (status) {
      case 'ONLINE':
        return {
          status,
          label: t('app.online'),
          code: t('app.onlineCode'),
          dotBg: 'bg-[#00f59b] shadow-[0_0_6px_#00f59b]',
          textCol: 'text-[#00f59b]',
          borderCol: 'border-[#00f59b]/50',
        };
      case 'IDLE':
        return {
          status,
          label: t('app.idle'),
          code: t('app.away'),
          dotBg: 'bg-amber-400 shadow-[0_0_6px_#fbbf24]',
          textCol: 'text-amber-400',
          borderCol: 'border-amber-400/50',
        };
      case 'DND':
        return {
          status,
          label: t('app.doNotDisturb'),
          code: t('app.dndCode'),
          dotBg: 'bg-rose-500 shadow-[0_0_6px_#f43f5e]',
          textCol: 'text-rose-400',
          borderCol: 'border-rose-500/50',
        };
      case 'OFFLINE':
      default:
        return {
          status: 'OFFLINE' as UserStatusType,
          label: t('app.offline'),
          code: t('app.offline2'),
          dotBg: 'bg-[#434657]',
          textCol: 'text-[#717486]',
          borderCol: 'border-[#434657]',
        };
    }
  };

  // Show the welcome modal once for new users
  useEffect(() => {
    if (!user) return;
    const welcomeKey = `kzzt_welcome_shown_${user.id}`;
    const alreadyShown = localStorage.getItem(welcomeKey) === 'true';
    if (alreadyShown) return;

    const shouldShow =
      sessionStorage.getItem('kzzt_show_welcome_modal') === 'true' ||
      localStorage.getItem('kzzt_show_welcome_modal') === 'true';

    if (shouldShow) {
      localStorage.setItem(welcomeKey, 'true');
      setIsWelcomeModalOpen(true);
      sessionStorage.removeItem('kzzt_show_welcome_modal');
      localStorage.removeItem('kzzt_show_welcome_modal');
    }
  }, [user]);

  const handleCloseWelcomeModal = () => {
    if (user) {
      localStorage.setItem(`kzzt_welcome_shown_${user.id}`, 'true');
    }
    sessionStorage.removeItem('kzzt_show_welcome_modal');
    localStorage.removeItem('kzzt_show_welcome_modal');
    setIsWelcomeModalOpen(false);
  };

  // Continuous live network latency measurement (WebSocket ping)
  const networkPing = useNetworkPing();

  // Initialize the view from the saved navigation
  const [isFriendsView, setIsFriendsView] = useState<boolean>(() => {
    const nav = getStoredNav(user?.id);
    if (!nav) return false;
    if (nav.type === 'friends') return true;
    if (nav.type === 'dm') {
      if (nav.friendId) {
        try {
          const raw = sessionCache.getItem(getScopedKey(STORAGE_CACHED_FRIENDS_KEY, user?.id));
          if (raw) {
            const list: Friendship[] = JSON.parse(raw);
            const match = list.find((f) => f.friend.id === nav.friendId && f.status === 'ACCEPTED');
            if (match) return false;
          }
        } catch {}
      }
      return true; // No matching accepted friend in the cache -> friend list view
    }
    if (nav.type === 'server' && nav.serverId) {
      try {
        const raw = sessionCache.getItem(getScopedKey(STORAGE_CACHED_SERVERS_KEY, user?.id));
        if (raw) {
          const list: Server[] = JSON.parse(raw);
          const found = list.find((s) => s.id === nav.serverId);
          if (found) return false;
        }
      } catch {}
      return true; // The target server no longer exists in the cache -> friend list view
    }
    return false;
  });

  const persistServers = (list: Server[]) => {
    if (!user?.id) return;
    try {
      sessionCache.setItem(getScopedKey(STORAGE_CACHED_SERVERS_KEY, user.id), JSON.stringify(list));
    } catch {}
  };

  const [servers, setServers] = useState<Server[]>(() => {
    try {
      const raw = sessionCache.getItem(getScopedKey(STORAGE_CACHED_SERVERS_KEY, user?.id));
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  const [activeServer, setActiveServer] = useState<Server | null>(() => {
    const nav = getStoredNav(user?.id);
    if (nav?.type === 'server' && nav.serverId) {
      try {
        const raw = sessionCache.getItem(getScopedKey(STORAGE_CACHED_SERVERS_KEY, user?.id));
        if (raw) {
          const list: Server[] = JSON.parse(raw);
          const found = list.find((s) => s.id === nav.serverId);
          if (found) return found;
        }
      } catch {}
      setStoredNav({ type: 'friends' }, user?.id);
    }
    return null;
  });

  const [activeChannel, setActiveChannel] = useState<Channel | null>(() => {
    const nav = getStoredNav(user?.id);
    if (nav?.type === 'server' && nav.serverId) {
      try {
        const raw = sessionCache.getItem(getScopedKey(STORAGE_CACHED_SERVERS_KEY, user?.id));
        if (raw) {
          const list: Server[] = JSON.parse(raw);
          const s = list.find((item) => item.id === nav.serverId);
          if (s?.channels && s.channels.length > 0) {
            if (nav.channelId) {
              const ch = s.channels.find((c) => c.id === nav.channelId);
              if (ch) return ch;
            }
            return s.channels[0] ?? null;
          }
        }
      } catch {}
    }
    return null;
  });

  const [friendsList, setFriendsList] = useState<Friendship[]>(() => {
    try {
      const raw = sessionCache.getItem(getScopedKey(STORAGE_CACHED_FRIENDS_KEY, user?.id));
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  const pendingIncomingCount = useMemo(() => {
    return friendsList.filter((f) => f.status === 'PENDING' && !f.isRequester).length;
  }, [friendsList]);

  const [selectedDmFriend, setSelectedDmFriend] = useState<FriendUser | null>(() => {
    const nav = getStoredNav(user?.id);
    if (nav?.type === 'dm' && nav.friendId) {
      try {
        const rawDm = sessionCache.getItem(getScopedKey(STORAGE_CACHED_DM_FRIEND_KEY, user?.id));
        if (rawDm) {
          const parsed: FriendUser = JSON.parse(rawDm);
          if (parsed && parsed.id === nav.friendId) {
            return parsed;
          }
        }
        const raw = sessionCache.getItem(getScopedKey(STORAGE_CACHED_FRIENDS_KEY, user?.id));
        if (raw) {
          const list: Friendship[] = JSON.parse(raw);
          const match = list.find((f) => f.friend.id === nav.friendId);
          if (match) return match.friend;
        }
        // Contact without a friendship (shared server): conversation list loaded at startup
        const rawSenders = sessionCache.getItem(
          getScopedKey(STORAGE_CACHED_RECENT_DM_SENDERS_KEY, user?.id),
        );
        if (rawSenders) {
          const sender: FriendUser | undefined = JSON.parse(rawSenders)[nav.friendId];
          if (sender) return sender;
        }
      } catch {}
    }
    return null;
  });

  useEffect(() => {
    if (!user?.id) return;
    if (selectedDmFriend) {
      try {
        sessionCache.setItem(
          getScopedKey(STORAGE_CACHED_DM_FRIEND_KEY, user.id),
          JSON.stringify(selectedDmFriend),
        );
      } catch {}
    } else {
      try {
        sessionCache.removeItem(getScopedKey(STORAGE_CACHED_DM_FRIEND_KEY, user.id));
      } catch {}
    }
  }, [selectedDmFriend, user?.id]);

  const [disconnectedDmFriendId, setDisconnectedDmFriendId] = useState<string | null>(null);
  const [deletedContactIds, setDeletedContactIds] = useState<Set<string>>(() => new Set());
  const [disconnectedServerInfo, setDisconnectedServerInfo] = useState<{
    id: string;
    name: string;
  } | null>(null);

  const activeServerRef = useRef<Server | null>(activeServer);
  useEffect(() => {
    activeServerRef.current = activeServer;
  }, [activeServer]);

  const activeChannelRef = useRef<Channel | null>(activeChannel);
  useEffect(() => {
    activeChannelRef.current = activeChannel;
  }, [activeChannel]);

  // ---------- Shared music ----------
  const activeMusicState =
    activeChannel?.type === 'TEXT' ? musicStates[activeChannel.id] : undefined;
  const activeServerId = isFriendsView ? null : (activeServer?.id ?? null);
  // "Music playing" icons in the channel list, re-read on every reconnection
  useEffect(() => {
    if (!activeServerId) return;
    music.loadServerActivity(activeServerId);
    const reload = () => music.loadServerActivity(activeServerId);
    socket.on('connect', reload);
    return () => {
      socket.off('connect', reload);
    };
  }, [activeServerId]);
  // Listening follows the server: switching server (or opening private messages) stops it
  useEffect(() => {
    const current = music.getSnapshot().listening;
    if (current && current.serverId !== activeServerId) music.unlisten();
  }, [activeServerId]);
  const isFriendsViewRef = useRef<boolean>(isFriendsView);
  useEffect(() => {
    isFriendsViewRef.current = isFriendsView;
  }, [isFriendsView]);

  const handleLeaveVoiceChannelRef = useRef<() => void>(() => {});

  // Id of the currently active conversation (server channel or DM)
  const activeDiscussionId = useMemo(() => {
    if (selectedDmFriend) return `dm-${selectedDmFriend.id}`;
    if (!isFriendsView && activeChannel) return activeChannel.id;
    return null;
  }, [selectedDmFriend, isFriendsView, activeChannel]);

  const isCurrentDiscussionJammed = activeDiscussionId
    ? Boolean(jammedDiscussions[activeDiscussionId])
    : false;

  // Global stealth mode shortcuts: CTRL/⌘ + SHIFT + H (scrambling) and CTRL/⌘ + SHIFT + S (terminal)
  const { toggleJam } = useStealthShortcuts({
    hasStealthKey: user?.hasStealthKey,
    activeDiscussionId,
    isCurrentDiscussionJammed,
    setJammedDiscussions,
    setIsStealthUnlockOpen,
    setIsStealthTerminalOpen,
  });

  const [isServersLoaded, setIsServersLoaded] = useState(false);

  // Detect and handle an invitation link (URL or session), and always clean up the URL
  useEffect(() => {
    const pathInviteMatch = window.location.pathname.match(/\/invite\/([a-zA-Z0-9_-]+)/);
    const params = new URLSearchParams(window.location.search);
    const inviteCodeToProcess =
      pathInviteMatch?.[1] ||
      params.get('invite') ||
      params.get('code') ||
      sessionStorage.getItem('kzzt_pending_invite');

    // Always clean up the URL (/invite/..., /reset-password, ?token=...)
    if (window.location.pathname !== APP_PATH || window.location.search) {
      window.history.replaceState({}, document.title, APP_PATH);
    }

    // Handle the invitation if the user is signed in
    if (inviteCodeToProcess && accessToken) {
      try {
        sessionStorage.removeItem('kzzt_pending_invite');
      } catch {}

      fetchWithAuth(`${API_BASE_URL}/api/servers/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ inviteCode: inviteCodeToProcess }),
      })
        .then(async (res) => {
          if (res.ok) {
            const data = await res.json();
            if (data.type === 'FRIEND' || data.isFriend) {
              setIsFriendsView(true);
              setActiveServer(null);
              setActiveChannel(null);
              if (data.friend) {
                setSelectedDmFriend(data.friend);
              }
              toast.success(
                data.alreadyFriends
                  ? i18n.t('app.youAreAlreadyFriendsWith', {
                      v1: data.friend?.username || i18n.t('app.thisContact'),
                    })
                  : i18n.t('app.connectedYouAreNowFriends', {
                      v1: data.friend?.username || i18n.t('app.yourContact'),
                    }),
                i18n.t('auth.invite.friendValid'),
              );
            } else {
              const joinedServer = data;
              setServers((prev) => {
                if (prev.some((s) => s.id === joinedServer.id)) return prev;
                const next = [...prev, joinedServer];
                persistServers(next);
                return next;
              });
              setActiveServer(joinedServer);
              const firstCh = joinedServer.channels?.[0] || null;
              setActiveChannel(firstCh);
              setIsFriendsView(false);
              setSelectedDmFriend(null);
              setStoredNav(
                { type: 'server', serverId: joinedServer.id, channelId: firstCh?.id },
                user?.id,
              );
            }
          }
        })
        .catch((err) => {
          console.warn('Erreur adhésion automatique via invitation:', err);
        });
    }
  }, [accessToken, toast]);

  const [isConnected, setIsConnected] = useState(() => {
    return typeof navigator !== 'undefined' ? navigator.onLine : true;
  });

  // Message reactions and replies
  const [recentEmojis, setRecentEmojis] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('kzzt_recent_emojis');
      if (saved) return JSON.parse(saved);
    } catch {}
    return ['😂', '✌️', '😍'];
  });

  const addRecentEmoji = useCallback((emoji: string) => {
    setRecentEmojis((prev) => {
      const next = [emoji, ...prev.filter((e) => e !== emoji)].slice(0, 3);
      try {
        localStorage.setItem('kzzt_recent_emojis', JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);

  const [reactionPickerTarget, setReactionPickerTarget] = useState<{
    messageId: string;
    isDm: boolean;
    anchorRect?: { top: number; right: number; bottom: number; left: number } | null;
  } | null>(null);

  // Attachments and media
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);

  // Polls and "+" menus
  const [isCreatePollOpen, setIsCreatePollOpen] = useState(false);
  const [pollTarget, setPollTarget] = useState<
    { type: 'channel'; channelId: string } | { type: 'dm'; recipientId: string } | null
  >(null);
  const [unreadDms, setUnreadDms] = useState<Record<string, number>>({});
  const [newAcceptedFriends, setNewAcceptedFriends] = useState<FriendUser[]>([]);
  const [newBadgeFriendIds, setNewBadgeFriendIds] = useState<Set<string>>(new Set());

  const [dissolvingMessageIds, setDissolvingMessageIds] = useState<Set<string>>(new Set());
  const selectedDmFriendRef = useRef<FriendUser | null>(null);
  const dmEndRef = useRef<HTMLDivElement>(null);
  const dmContainerRef = useRef<HTMLDivElement>(null);
  const loadFriendsListRef = useRef<() => void>(() => {});
  const loadDmConversationsRef = useRef<() => void>(() => {});
  const [recentDmSenders, setRecentDmSenders] = useState<Record<string, FriendUser>>(() => {
    try {
      const raw = sessionCache.getItem(
        getScopedKey(STORAGE_CACHED_RECENT_DM_SENDERS_KEY, user?.id),
      );
      if (raw) return JSON.parse(raw);
    } catch {}
    return {};
  });

  useEffect(() => {
    if (!user?.id) return;
    try {
      sessionCache.setItem(
        getScopedKey(STORAGE_CACHED_RECENT_DM_SENDERS_KEY, user.id),
        JSON.stringify(recentDmSenders),
      );
    } catch {}
  }, [recentDmSenders, user?.id]);

  // Private messages: history, realtime events, input area and message actions
  const {
    dmMessages,
    setDmMessages,
    dmHasMore,
    setDmHasMore,
    dmOlderLoadedRef,
    isLoadingDmMessages,
    isDmTyping,
    dmPermission,
    isSendingDmFriendRequest,
    handleSendDmFriendRequest,
    dmReplyTarget,
    setDmReplyTarget,
    dmMessageInputRef,
    dmFileInputRef,
    dmPlusMenuRef,
    isDmPlusMenuOpen,
    setIsDmPlusMenuOpen,
    dmInputContent,
    dmSelectedFile,
    dmFilePreviewUrl,
    isDmUploading,
    isDmEmojiPickerOpen,
    setIsDmEmojiPickerOpen,
    dmEmojiPickerTab,
    setDmEmojiPickerTab,
    dmSelfDestructDuration,
    setDmSelfDestructDuration,
    isDmSlashMenuOpen,
    setIsDmSlashMenuOpen,
    dmSlashFilter,
    dmSlashSelectedIndex,
    setDmSlashSelectedIndex,
    filteredDmCommands,
    dmEmoticon,
    handleDmFileSelect,
    removeSelectedDmFile,
    handleSelectDmEmoji,
    handleSelectDmGif,
    handleSendDirectMessage,
    handleVoteDmPoll,
    handleDmInputChange,
    handleSelectDmSlashCommand,
    handleRevealDmMessage,
    handleEditDmMessage,
    handleToggleDmReaction,
    handleDeleteDmMessage,
  } = useDirectMessages({
    selectedDmFriend,
    selectedDmFriendRef,
    activeServerRef,
    isFriendsViewRef,
    friendsList,
    blockedIds,
    setDissolvingMessageIds,
    setDeletedContactIds,
    setUnreadDms,
    setRecentDmSenders,
    addRecentEmoji,
    // Declared further down: only called after the first render
    ensureConnectedToSend: () => ensureConnectedToSend(),
    scrollToBottom: (force) => scrollToBottomDm(force),
    stopEditing: () => stopEditing(),
    loadFriendsList: () => loadFriendsList(),
    onOpenStealth: () => setIsStealthTerminalOpen(true),
    onOpenPoll: (recipientId) => {
      setPollTarget({ type: 'dm', recipientId });
      setIsCreatePollOpen(true);
    },
    onToggleJam: () => toggleJam(),
  });

  // Strict reset and sync when the user account changes
  const prevUserIdRef = useRef<string | null>(user?.id || null);
  useEffect(() => {
    const currentId = user?.id || null;
    if (prevUserIdRef.current !== currentId) {
      prevUserIdRef.current = currentId;
      if (currentId) {
        try {
          const rawSenders = sessionCache.getItem(
            getScopedKey(STORAGE_CACHED_RECENT_DM_SENDERS_KEY, currentId),
          );
          setRecentDmSenders(rawSenders ? JSON.parse(rawSenders) : {});
        } catch {
          setRecentDmSenders({});
        }
        try {
          const rawFriends = sessionCache.getItem(
            getScopedKey(STORAGE_CACHED_FRIENDS_KEY, currentId),
          );
          setFriendsList(rawFriends ? JSON.parse(rawFriends) : []);
        } catch {
          setFriendsList([]);
        }
        try {
          const rawServers = sessionCache.getItem(
            getScopedKey(STORAGE_CACHED_SERVERS_KEY, currentId),
          );
          setServers(rawServers ? JSON.parse(rawServers) : []);
        } catch {
          setServers([]);
        }
        setSelectedDmFriend(null);
        setActiveServer(null);
        setActiveChannel(null);
        setUnreadDms({});
        setDeletedContactIds(new Set());
      } else {
        setRecentDmSenders({});
        setSelectedDmFriend(null);
        setFriendsList([]);
        setServers([]);
        setActiveServer(null);
        setActiveChannel(null);
        setUnreadDms({});
        setDeletedContactIds(new Set());
      }
    }
  }, [user?.id]);

  // Users who sent a DM with unread messages
  const unreadUsers = useMemo(() => {
    const entries = Object.entries(unreadDms).filter(([_, count]) => count > 0);
    return entries.map(([userId, count]) => {
      const friendship = friendsList.find((f) => f.friend.id === userId);
      const friendUser: FriendUser = friendship?.friend ||
        recentDmSenders[userId] || {
          id: userId,
          username: 'Contact',
          discriminator: '0001',
          avatarUrl: null,
          status: 'ONLINE',
        };
      return { friend: friendUser, count };
    });
  }, [unreadDms, friendsList, recentDmSenders]);

  // Active contacts in the MESSAGES PRIVÉS section (accepted friends + open contact + recent senders)
  const activeDmContacts = useMemo(() => {
    const map = new Map<string, FriendUser>();
    for (const f of friendsList) {
      if (f.status === 'ACCEPTED') {
        map.set(f.friend.id, f.friend);
      }
    }
    if (selectedDmFriend) {
      map.set(selectedDmFriend.id, selectedDmFriend);
    }
    for (const [id, user] of Object.entries(recentDmSenders)) {
      if (!map.has(id)) {
        map.set(id, user);
      }
    }
    return Array.from(map.values());
  }, [friendsList, selectedDmFriend, recentDmSenders]);

  // Check that contacts still exist on the KZZT network (detect deleted accounts)
  useEffect(() => {
    if (!user || !accessToken) return;
    const contactIds = activeDmContacts.map((c) => c.id);
    if (contactIds.length === 0) return;

    let isMounted = true;
    (async () => {
      try {
        const res = await fetchWithAuth(`${API_BASE_URL}/api/friends/validate-contacts`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userIds: contactIds }),
        });
        if (res.ok && isMounted) {
          const data: {
            existingUserIds: string[];
            deletedUserIds: string[];
            users?: {
              id: string;
              username: string;
              discriminator: string;
              avatarUrl: string | null;
            }[];
          } = await res.json();

          if (data.deletedUserIds && data.deletedUserIds.length > 0) {
            setDeletedContactIds((prev) => {
              const next = new Set(prev);
              for (const id of data.deletedUserIds) {
                next.add(id);
              }
              return next;
            });

            // Remove these deleted users from the friend list and the local presence
            setFriendsList((prev) => {
              const next = prev.filter((f) => !data.deletedUserIds.includes(f.friend.id));
              if (user?.id) {
                try {
                  sessionCache.setItem(
                    getScopedKey(STORAGE_CACHED_FRIENDS_KEY, user.id),
                    JSON.stringify(next),
                  );
                } catch {}
              }
              return next;
            });

            setUserPresences((prev) => {
              const next = { ...prev };
              for (const id of data.deletedUserIds) {
                delete next[id];
              }
              return next;
            });
          }

          if (data.users && data.users.length > 0) {
            // Refresh the latest names, tags and avatars of every contact
            setRecentDmSenders((prev) => {
              let changed = false;
              const next = { ...prev };
              for (const u of data.users!) {
                const existing = next[u.id];
                if (
                  existing &&
                  (existing.username !== u.username ||
                    existing.discriminator !== u.discriminator ||
                    existing.avatarUrl !== u.avatarUrl)
                ) {
                  next[u.id] = {
                    ...existing,
                    username: u.username,
                    discriminator: u.discriminator,
                    avatarUrl: u.avatarUrl,
                  };
                  changed = true;
                }
              }
              return changed ? next : prev;
            });

            setSelectedDmFriend((prev) => {
              if (!prev) return prev;
              const match = data.users!.find((u) => u.id === prev.id);
              if (
                match &&
                (prev.username !== match.username ||
                  prev.discriminator !== match.discriminator ||
                  prev.avatarUrl !== match.avatarUrl)
              ) {
                return {
                  ...prev,
                  username: match.username,
                  discriminator: match.discriminator,
                  avatarUrl: match.avatarUrl,
                };
              }
              return prev;
            });

            setFriendsList((prev) => {
              let changed = false;
              const next = prev.map((f) => {
                const match = data.users!.find((u) => u.id === f.friend.id);
                if (
                  match &&
                  (f.friend.username !== match.username ||
                    f.friend.discriminator !== match.discriminator ||
                    f.friend.avatarUrl !== match.avatarUrl)
                ) {
                  changed = true;
                  return {
                    ...f,
                    friend: {
                      ...f.friend,
                      username: match.username,
                      discriminator: match.discriminator,
                      avatarUrl: match.avatarUrl,
                    },
                  };
                }
                return f;
              });
              return changed ? next : prev;
            });
          }
        }
      } catch (err) {
        console.warn('Erreur vérification contacts :', err);
      }
    })();

    return () => {
      isMounted = false;
    };
  }, [
    user?.id,
    accessToken,
    activeDmContacts
      .map((c) => c.id)
      .sort()
      .join(','),
  ]);

  // The "new" badge goes away on page change
  useEffect(() => {
    if (activeServer || isFriendsView) {
      if (newBadgeFriendIds.size > 0) {
        setNewBadgeFriendIds(new Set());
      }
    }
  }, [activeServer?.id, isFriendsView]);

  // Mobile touch gestures: swipe left/right to open and close the burger menu and the member panel
  useMobileSwipe({
    isModalOpen:
      isUserSettingsOpen ||
      isServerSettingsOpen ||
      isCreateServerOpen ||
      isCreateChannelOpen ||
      isJoinServerOpen ||
      isInviteModalOpen ||
      isAdminDashboardOpen ||
      isAuthModalOpen,
    hasActiveServer: Boolean(activeServer),
    isMobileNavOpen,
    setIsMobileNavOpen,
    isMobileMembersOpen,
    setIsMobileMembersOpen,
  });

  // Voice channels
  // Voice engine: mic, WebRTC links, voice channels, camera, screen sharing and private calls
  const {
    acceptDmCall,
    activeVoiceChannel,
    activeVoiceChannelRef,
    activeVoiceServer,
    activeVoiceServerRef,
    applyMicOpen,
    closeAllPeers,
    declineDmCall,
    dmCall,
    formatVoiceDuration,
    handleJoinVoiceChannel,
    handleLeaveVoiceChannel,
    isDeafened,
    isDeafenedRef,
    isMuted,
    isMutedRef,
    isScreenShareModalOpen,
    isScreenSharing,
    isScreenSharingRef,
    isVideoEnabled,
    isVideoEnabledRef,
    localScreenStream,
    localVideoStream,
    micTestingRef,
    peerConnStates,
    pttTalkingRef,
    remoteAudioStreams,
    remoteStreams,
    setIsScreenShareModalOpen,
    setSpeakingUsers,
    setVoiceParticipants,
    speakingUsers,
    startDmCall,
    startScreenShare,
    toggleDeafen,
    toggleMute,
    toggleScreenShare,
    toggleVideo,
    voiceDuration,
    voiceJoinAckedRef,
    voiceParticipants,
    voiceSettings,
  } = useVoiceEngine({
    activeChannel,
    activeServer,
    servers,
    setActiveChannel,
    isConnected,
    isServersLoaded,
    selectedDmFriend,
    handleLeaveVoiceChannelRef,
    // Declared further down: only called after the first render
    goToServer: (server, channel) => goToServer(server, channel),
    selectDmFriend: (friend) => selectDmFriend(friend),
  });
  const [isVoiceChatOpen, setIsVoiceChatOpen] = useState(false);
  const isVoiceChatOpenRef = useRef(false);
  isVoiceChatOpenRef.current = isVoiceChatOpen;
  // New messages in the (closed) chat of the displayed voice channel: dot on the CHAT button
  const [voiceChatUnread, setVoiceChatUnread] = useState(0);
  useEffect(() => {
    if (isVoiceChatOpen) setVoiceChatUnread(0);
  }, [isVoiceChatOpen]);
  useEffect(() => setVoiceChatUnread(0), [activeChannel?.id]);

  const [isFullscreen, setIsFullscreen] = useState(false);
  // Call tile shown large, picked with a click (null: screen share first)
  const [stageFocusKey, setStageFocusKey] = useState<string | null>(null);
  useEffect(() => {
    setStageFocusKey(null);
  }, [activeVoiceChannel?.id]);

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
    };
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  };

  const [selectedMemberModal, setSelectedMemberModal] = useState<MemberModalTarget | null>(null);
  // Moderation from a member's card: two-step confirmation for kick and ban
  const [memberModConfirm, setMemberModConfirm] = useState<'KICK' | 'BAN' | null>(null);
  const [memberBanReason, setMemberBanReason] = useState('');
  const [isModeratingMember, setIsModeratingMember] = useState(false);
  useEffect(() => {
    setMemberModConfirm(null);
    setMemberBanReason('');
  }, [selectedMemberModal?.user.id]);

  // target: member targeted from the right-click (otherwise the one of the open card)
  const runMemberModeration = async (
    action: 'PROMOTE' | 'DEMOTE' | 'KICK' | 'BAN',
    target = selectedMemberModal?.member,
  ) => {
    if (!target || !activeServer || isModeratingMember) return;
    const base = `${API_BASE_URL}/api/servers/${activeServer.id}`;
    const request =
      action === 'PROMOTE' || action === 'DEMOTE'
        ? fetchWithAuth(`${base}/members/${target.userId}/role`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ role: action === 'PROMOTE' ? 'ADMIN' : 'MEMBER' }),
          })
        : action === 'KICK'
          ? fetchWithAuth(`${base}/members/${target.userId}`, { method: 'DELETE' })
          : fetchWithAuth(`${base}/bans`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                userId: target.userId,
                reason: memberBanReason.trim() || null,
              }),
            });

    setIsModeratingMember(true);
    try {
      const res = await request;
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || t('app.moderationActionRefused'));
      if (action === 'KICK' || action === 'BAN') setSelectedMemberModal(null);
    } catch (err: any) {
      toast.error(err.message || t('app.moderationActionRefused'), t('app.moderationError'));
    } finally {
      setIsModeratingMember(false);
      setMemberModConfirm(null);
    }
  };

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  // Mentionable members of the displayed server (except yourself)
  const mentionCandidates = useMemo<MentionCandidate[]>(
    () =>
      (activeServer?.members ?? [])
        .filter((m) => m.userId !== user?.id)
        .map((m) => ({ id: m.userId, name: m.user.username, discriminator: m.user.discriminator })),
    [activeServer?.members, user?.id],
  );

  // Messages of the displayed channel: history, realtime events, input area and message actions
  // Owner or admin of the displayed server: channel settings, exempt from slow mode
  const canManageChannels =
    !!user &&
    !!activeServer &&
    (user.id === activeServer.ownerId ||
      !!activeServer.members?.some(
        (m) => m.userId === user.id && ['OWNER', 'ADMIN'].includes(m.role),
      ));

  const {
    slowmodeRemaining,
    messages,
    setMessages,
    isLoadingMessages,
    typingAuthor,
    channelHistory,
    setChannelHistory,
    fetchChannelMessages,
    inputContent,
    replyTarget,
    setReplyTarget,
    messageInputRef,
    fileInputRef,
    selectedFile,
    filePreviewUrl,
    isUploading,
    isEmojiPickerOpen,
    setIsEmojiPickerOpen,
    emojiPickerTab,
    setEmojiPickerTab,
    isChannelPlusMenuOpen,
    setIsChannelPlusMenuOpen,
    channelPlusMenuRef,
    channelSelfDestructDuration,
    setChannelSelfDestructDuration,
    isChannelSlashMenuOpen,
    setIsChannelSlashMenuOpen,
    channelSlashFilter,
    channelSlashSelectedIndex,
    setChannelSlashSelectedIndex,
    filteredChannelCommands,
    mentionQuery,
    setMentionQuery,
    mentionIndex,
    setMentionIndex,
    filteredMentions,
    inputMentions,
    mentionBackdropRef,
    channelEmoticon,
    handleFileSelect,
    removeSelectedFile,
    mentionInChannel,
    handleSelectMention,
    handleInputChange,
    handleCreateArenaChallenge,
    handleSelectChannelSlashCommand,
    handleRevealChannelMessage,
    handleSendMessage,
    handleSelectEmoji,
    handleSelectGif,
    handleEditChannelMessage,
    handleTogglePin,
    handleDeleteMessage,
    handleToggleChannelReaction,
    handleVoteChannelPoll,
  } = useChannelMessages({
    activeChannel,
    activeChannelRef,
    activeServerRef,
    isFriendsViewRef,
    isVoiceChatOpenRef,
    setVoiceChatUnread,
    setDissolvingMessageIds,
    setDmMessages,
    mentionCandidates,
    addRecentEmoji,
    // Declared further down: only called after the first render
    ensureConnectedToSend: () => ensureConnectedToSend(),
    scrollToBottom: (force) => scrollToBottomChannel(force),
    stopEditing: () => stopEditing(),
    onAuthRequired: () => setIsAuthModalOpen(true),
    onOpenStealth: () => setIsStealthTerminalOpen(true),
    onOpenPoll: (channelId) => {
      setPollTarget({ type: 'channel', channelId });
      setIsCreatePollOpen(true);
    },
    onToggleJam: () => toggleJam(),
    slowmodeExempt: canManageChannels,
  });

  // Older history, loaded when scrolling up the chat (channels and private messages)
  const {
    prependAnchorRef,
    isLoadingOlder,
    hasOlderMessages,
    loadOlderMessages,
    handleChatScroll,
  } = useOlderMessages({
    isFriendsView,
    activeChannel,
    activeChannelRef,
    selectedDmFriend,
    selectedDmFriendRef,
    messages,
    setMessages,
    channelHistory,
    setChannelHistory,
    dmMessages,
    setDmMessages,
    dmHasMore,
    setDmHasMore,
    dmOlderLoadedRef,
    messagesContainerRef,
    dmContainerRef,
  });

  // Load the user's servers
  useEffect(() => {
    async function fetchServers() {
      if (!accessToken) {
        setServers([]);
        setActiveServer(null);
        setActiveChannel(null);
        setIsServersLoaded(true);
        return;
      }

      try {
        const response = await fetchWithAuth(`${API_BASE_URL}/api/servers`);

        if (response.ok) {
          const data = await response.json();
          const fetchedServers: Server[] = data.servers || [];
          setServers(fetchedServers);
          persistServers(fetchedServers);

          const currentNav = getStoredNav(user?.id);

          // The user chose the Friends page: STAY on Friends
          if (currentNav?.type === 'friends') {
            setIsFriendsView(true);
            setActiveServer(null);
            setActiveChannel(null);
            setSelectedDmFriend(null);
            return;
          }

          // The user is in a private DM: STAY in the DM
          if (currentNav?.type === 'dm') {
            setIsFriendsView(false);
            setActiveServer(null);
            setActiveChannel(null);
            return;
          }

          // The user has a target server:
          if (currentNav?.type === 'server' && currentNav.serverId) {
            const targetServer = fetchedServers.find((s) => s.id === currentNav.serverId);
            if (targetServer) {
              setActiveServer((prev) =>
                prev?.id === targetServer.id ? { ...prev, ...targetServer } : targetServer,
              );
              setIsFriendsView(false);
              const targetChannel =
                (currentNav.channelId &&
                  targetServer.channels?.find((c) => c.id === currentNav.channelId)) ||
                targetServer.channels?.[0] ||
                null;
              setActiveChannel(targetChannel);
              return;
            } else {
              // The target server was deleted by its host: redirect to the friend list
              setActiveServer(null);
              setActiveChannel(null);
              setIsFriendsView(true);
              setStoredNav({ type: 'friends' });
              return;
            }
          }

          // Default: if there are servers, select the first one
          if (fetchedServers.length > 0 && fetchedServers[0]) {
            const first = fetchedServers[0];
            setActiveServer((current) => current || first);
            const firstCh =
              first.channels && first.channels.length > 0 ? (first.channels[0] ?? null) : null;
            setActiveChannel((curCh) => curCh || firstCh);
            setIsFriendsView(false);
            setStoredNav({ type: 'server', serverId: first.id, channelId: firstCh?.id });
          } else {
            // No server: show friends by default
            setActiveServer(null);
            setActiveChannel(null);
            setIsFriendsView(true);
            setStoredNav({ type: 'friends' });
          }
        }
      } catch (err) {
        console.error('Erreur chargement serveurs:', err);
      } finally {
        setIsServersLoaded(true);
      }
    }

    fetchServers();
  }, [accessToken]);

  // Load the members and full details of the active server
  const fetchServerDetails = useCallback(async () => {
    if (!activeServer?.id || !accessToken) return;
    try {
      const response = await fetchWithAuth(`${API_BASE_URL}/api/servers/${activeServer.id}`);
      if (response.ok) {
        const freshServer = await response.json();
        setActiveServer((cur) => (cur?.id === freshServer.id ? { ...cur, ...freshServer } : cur));
        setServers((prev) => {
          const nextServers = prev.map((s) =>
            s.id === freshServer.id ? { ...s, ...freshServer } : s,
          );
          persistServers(nextServers);
          return nextServers;
        });
      }
    } catch (err) {
      console.warn('Erreur chargement détails serveur :', err);
    }
  }, [activeServer?.id, accessToken]);

  useEffect(() => {
    fetchServerDetails();
  }, [fetchServerDetails]);

  // Join the server's socket room to receive member arrivals live
  useEffect(() => {
    if (activeServer?.id) {
      socket.emit('server:join', { serverId: activeServer.id });
      return () => {
        socket.emit('server:leave', { serverId: activeServer.id });
      };
    }
  }, [activeServer?.id]);

  // "Pendant ton absence": summary when the channel opens (or when coming back after 1 h in the background),
  // then the visit is kept up to date while the channel stays on screen
  const [whileAway, setWhileAway] = useState<{
    channelId: string;
    summary: WhileAwaySummary;
  } | null>(null);
  const isSignedIn = !!accessToken;
  const whileAwayChannelId = !isFriendsView && !selectedDmFriend ? activeChannel?.id : undefined;
  useEffect(() => {
    if (!whileAwayChannelId || !isSignedIn) return;
    const channelId = whileAwayChannelId;
    let cancelled = false;
    const loadSummary = () =>
      fetchWithAuth(`${API_BASE_URL}/api/channels/${channelId}/while-away`)
        .then((r) => (r.ok ? r.json() : null))
        .then((summary: WhileAwaySummary | null) => {
          if (cancelled || !summary?.items.length) return;
          setWhileAway({ channelId, summary });
          // The box shrinks the chat's height: keep the latest messages visible
          requestAnimationFrame(() =>
            window.dispatchEvent(
              new CustomEvent('chat:scroll-to-bottom', { detail: { smooth: false } }),
            ),
          );
        })
        .catch(() => {});
    const visit = () =>
      fetchWithAuth(`${API_BASE_URL}/api/channels/${channelId}/visit`, { method: 'PUT' }).catch(
        () => {},
      );
    void loadSummary();
    const timer = setInterval(
      () => {
        if (document.visibilityState === 'visible') void visit();
      },
      2 * 60 * 1000,
    );
    let hiddenAt = 0;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
        void visit();
      } else if (hiddenAt && Date.now() - hiddenAt >= 60 * 60 * 1000) {
        void loadSummary();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      void visit();
    };
  }, [whileAwayChannelId, isSignedIn]);

  // Unread channels (all servers): name in white with a green dot, marker on the server icon
  const { unreadChannels, unreadServers } = useUnreadChannels(
    isSignedIn,
    user?.id,
    whileAwayChannelId,
    blockedIds,
  );
  // A user's card: server member (member column, settings, avatar in the chat)
  // or DM partner (avatar in private messages, friend in common)
  const openUserProfile = (target: MemberModalTarget['user'], member?: ServerMember) => {
    const friendship = friendsList.find(
      (f) =>
        f.friend.id === target.id || f.requesterId === target.id || f.addresseeId === target.id,
    );
    setSelectedMemberModal({
      user: target,
      // Opened from a friend in common or a message: find their role in the displayed server
      member: member ?? activeServer?.members?.find((m) => m.userId === target.id),
      isFriend: friendship?.status === 'ACCEPTED',
      isPending: friendship?.status === 'PENDING',
    });
  };
  const openMemberProfile = (member: ServerMember) => openUserProfile(member.user, member);
  const openAuthorProfile = (authorId: string) => {
    const member = activeServer?.members?.find((m) => m.userId === authorId);
    if (member && member.userId !== user?.id) openMemberProfile(member);
  };
  // Right-click on a name or an avatar: same actions as the member card
  const openUserContextMenu = (
    e: React.MouseEvent,
    target: MemberModalTarget['user'],
    member?: ServerMember,
  ) => {
    if (!user || target.id === user.id) return;
    const serverMember = member ?? activeServer?.members?.find((m) => m.userId === target.id);
    const friendship = friendsList.find(
      (f) =>
        f.friend.id === target.id || f.requesterId === target.id || f.addresseeId === target.id,
    );
    const items: ContextMenuItem[] = [
      {
        label: t('app.viewProfile'),
        icon: User,
        onSelect: () => openUserProfile(target, serverMember),
      },
      {
        label: t('app.privateMessage'),
        icon: MessageSquare,
        onSelect: () =>
          selectDmFriend({
            ...target,
            discriminator: target.discriminator || '0001',
            avatarUrl: target.avatarUrl || null,
            status: getPresenceInfo(target.id).status,
          }),
      },
    ];
    if (activeChannel && !isFriendsView && serverMember) {
      items.push({
        label: t('app.mention'),
        icon: AtSign,
        onSelect: () => mentionInChannel(target),
      });
    }
    if (!friendship) {
      items.push({
        label: t('app.addFriend'),
        icon: UserPlus,
        onSelect: () =>
          requestFriendship(target)
            .then(() => {
              toast.success(
                t('app.friendRequestSentTo', { username: target.username }),
                t('app.networkFriends'),
              );
              loadFriendsList();
            })
            .catch((err: Error) => toast.error(err.message, t('app.networkError'))),
      });
    }
    if (!blockedIds.has(target.id)) {
      items.push({
        label: t('app.block'),
        icon: Ban,
        tone: 'danger',
        confirmLabel: t('app.confirmBlock'),
        onSelect: () => void blockUser(target),
      });
    }
    if (canModerateMember(activeServer, user.id, serverMember)) {
      items.push({
        label: t('app.kickFromServer'),
        icon: UserMinus,
        tone: 'danger',
        confirmLabel: t('app.confirmKick'),
        onSelect: () => void runMemberModeration('KICK', serverMember),
      });
    }
    openContextMenu(e, items);
  };
  const openServer = (server: Server) => {
    setIsFriendsView(false);
    setSelectedDmFriend(null);
    setDisconnectedServerInfo(null);
    setDisconnectedDmFriendId(null);
    setActiveServer(server);
    const firstCh = server.channels?.[0] ?? null;
    setActiveChannel(firstCh);
    setStoredNav({ type: 'server', serverId: server.id, channelId: firstCh?.id });
  };
  // Voice channel participant (list or tile): their name's menu
  const openParticipantContextMenu = (e: React.MouseEvent, userId: string) => {
    const member = activeServer?.members?.find((m) => m.userId === userId);
    if (member) openUserContextMenu(e, member.user, member);
  };
  // Right-click on a server in the column: the server menu's actions (it opens first if it is not displayed)
  const openServerContextMenu = (e: React.MouseEvent, server: Server) => {
    const isOwner = server.ownerId === user?.id;
    const onServer = (action: () => void) => () => {
      if (activeServer?.id !== server.id) openServer(server);
      action();
    };
    const items: ContextMenuItem[] = [
      {
        label: t('app.inviteMembers'),
        icon: UserPlus,
        onSelect: onServer(() => setIsInviteModalOpen(true)),
      },
    ];
    if (steamMe?.enabled)
      items.push({
        label: t('app.gamesInCommon'),
        icon: Gamepad2,
        onSelect: onServer(() => setIsSteamCommonOpen(true)),
      });
    items.push(
      {
        label: t('app.createAChannel'),
        icon: Plus,
        onSelect: onServer(() => setIsCreateChannelOpen(true)),
      },
      {
        label: isOwner ? t('app.serverSettings') : t('app.serverInfo'),
        icon: Settings,
        onSelect: onServer(() => setIsServerSettingsOpen(true)),
      },
      // Like the server menu: confirmation happens in its settings
      {
        label: isOwner ? t('app.deleteServer') : t('app.leaveServer'),
        icon: LogOut,
        tone: 'danger',
        onSelect: onServer(() => setIsServerSettingsOpen(true)),
      },
    );
    openContextMenu(e, items);
  };
  // Right-click on a channel in the list: same actions as its hover buttons
  const openChannelContextMenu = (e: React.MouseEvent, channel: Channel, canManage: boolean) => {
    const items: ContextMenuItem[] = [];
    if (channel.type === 'VOICE') {
      if (activeVoiceChannel?.id !== channel.id) {
        items.push({
          label: t('app.joinChannel'),
          icon: Volume2,
          onSelect: () => handleJoinVoiceChannel(channel),
        });
      }
      items.push({
        label: t('app.openChat'),
        icon: MessageSquare,
        onSelect: () => {
          setActiveChannel(channel);
          setIsVoiceChatOpen(true);
          if (activeServer)
            setStoredNav({ type: 'server', serverId: activeServer.id, channelId: channel.id });
        },
      });
    }
    items.push({
      label: t('app.inviteToThisChannel'),
      icon: UserPlus,
      onSelect: () => {
        setInviteChannel(channel);
        setIsInviteModalOpen(true);
      },
    });
    if (canManage)
      items.push({
        label: t('app.channelSettings'),
        icon: Settings,
        onSelect: () => setChannelToEdit(channel),
      });
    openContextMenu(e, items);
  };
  // Right-click on a private conversation in the list: same actions as its buttons and header
  const openDmContactContextMenu = (
    e: React.MouseEvent,
    contact: FriendUser,
    isDeleted: boolean,
    isAcceptedFriend: boolean,
  ) => {
    if (isDeleted) {
      openContextMenu(e, [
        {
          label: t('app.purgeTheConversation'),
          icon: Trash2,
          tone: 'danger',
          confirmLabel: t('app.confirmPurge'),
          onSelect: () => void handlePurgeDmConversation(contact.id),
        },
      ]);
      return;
    }
    const call = (video: boolean) => () => {
      if (selectedDmFriend?.id !== contact.id) void selectDmFriend(contact);
      startDmCall(contact, video);
    };
    const items: ContextMenuItem[] = [
      { label: t('app.viewProfile'), icon: User, onSelect: () => openUserProfile(contact) },
    ];
    if (!dmCall)
      items.push(
        { label: t('app.voiceCall'), icon: Phone, onSelect: call(false) },
        { label: t('app.videoCall'), icon: Video, onSelect: call(true) },
      );
    if (!isAcceptedFriend)
      items.push({
        label: t('app.hideConversation'),
        icon: EyeOff,
        onSelect: () => void handleHideDmConversation(contact.id),
      });
    if (!blockedIds.has(contact.id)) {
      items.push({
        label: t('app.block'),
        icon: Ban,
        tone: 'danger',
        confirmLabel: t('app.confirmBlock'),
        onSelect: () => void blockUser(contact),
      });
    }
    openContextMenu(e, items);
  };
  // Right-click on a link or an image in a message: its actions go to the top of the menu
  const linkAndImageItems = (target: HTMLElement): ContextMenuItem[] => {
    const media = target.closest<HTMLElement>('[data-media-url]')?.dataset.mediaUrl;
    if (media) {
      return [
        { label: t('app.openImage'), icon: ImageIcon, onSelect: () => setLightboxImage(media) },
        {
          label: t('app.copyImageLink'),
          icon: Link2,
          onSelect: () =>
            void copyToClipboard(new URL(getMediaUrl(media), window.location.href).href),
        },
      ];
    }
    const anchor = target.closest<HTMLAnchorElement>('a[href]');
    const href = anchor?.href;
    if (href) {
      const open = anchor.dataset.userLink !== undefined ? openUserLink : openExternalUrl;
      return [
        { label: t('externalLink.open'), icon: ExternalLink, onSelect: () => void open(href) },
        { label: t('app.copyLink'), icon: Link2, onSelect: () => void copyToClipboard(href) },
      ];
    }
    return [];
  };
  // Right-click on a message (channel or DM)
  const openMessageMenu = (e: React.MouseEvent, items: ContextMenuItem[]) =>
    openContextMenu(e, [...linkAndImageItems(e.target as HTMLElement), ...items]);
  // Reply preview shown above the input (channel or DM)
  const replyTargetOf = (
    msg: Pick<DirectMessage, 'id' | 'content' | 'attachments'>,
    authorName: string,
  ) => ({
    id: msg.id,
    authorName,
    content:
      mentionsToText(msg.content, mentionDisplay.nameOf) ||
      (msg.attachments?.[0]?.filename
        ? t('app.file', { filename: msg.attachments[0].filename })
        : t('app.message')),
  });

  // Jump to a message from the summary: older pages loaded until it is found, then highlighted
  const [pendingJump, setPendingJump] = useState<{
    id: string;
    highlight: MessageHighlight;
  } | null>(null);
  // Message in another channel: the jump waits until that channel's history is loaded
  const [jumpAfterLoad, setJumpAfterLoad] = useState<{ channelId: string; id: string } | null>(
    null,
  );
  // Message being edited (channel or DM) and the Search / Pinned panel in place of the members
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [messagePanel, setMessagePanel] = useState<MessagePanelMode | null>(null);
  // Conversation switched during the search: give up
  useEffect(() => setPendingJump(null), [activeChannel?.id, selectedDmFriend?.id]);

  // Sync the JWT with Socket.IO
  useEffect(() => {
    authenticateSocket(accessToken);
  }, [accessToken]);

  const enterChannelRoom = useChannelRoom(user?.id, activeVoiceChannelRef);

  // WebSocket: listen to realtime events and resync reliably
  useEffect(() => {
    const channelId = activeChannel ? activeChannel.id : 'global-demo';

    // isSocketEvent: a real (re)connection of the realtime link, not just this effect running again
    // (channel change, server change…), which must not touch the ongoing call
    function onConnect(isSocketEvent = false) {
      setIsConnected(true);
      // Only the token in memory (cleared on sign-out): the `accessToken` copy captured by
      // this effect may belong to the account that just signed out and would reconnect it right away.
      const currentToken = getAccessToken();
      if (currentToken) {
        socket.emit('auth:authenticate', { token: currentToken, initialStatus: myStatus });
      }
      socket.emit('user:status_change', { status: myStatus });
      if (activeServer?.id) {
        socket.emit('server:join', { serverId: activeServer.id });
      }
      enterChannelRoom(channelId, isSocketEvent);

      // Server channel, or private call (virtual channel without a server): without this return, the server
      // ends the private call 30 s after a simple drop of the realtime link
      const voiceChannelToRejoin = activeVoiceChannelRef.current;
      if (
        isSocketEvent &&
        voiceChannelToRejoin &&
        (activeVoiceServerRef.current || isDmCallChannel(voiceChannelToRejoin.id))
      ) {
        // The other participants receive our departure then our return and send us an offer again:
        // the old links are closed to start over cleanly
        closeAllPeers();
        const voiceChannelId = voiceChannelToRejoin.id;
        const voiceServerId = activeVoiceServerRef.current?.id ?? '';
        loadVoiceIceConfig().then(() => {
          if (activeVoiceChannelRef.current?.id !== voiceChannelId) return;
          voiceJoinAckedRef.current = false;
          socket.emit('voice:join', {
            serverId: voiceServerId,
            channelId: voiceChannelId,
            isMuted: isMutedRef.current,
            isDeafened: isDeafenedRef.current,
            isVideoEnabled: isVideoEnabledRef.current,
            isScreenSharing: isScreenSharingRef.current,
          });
        });
      }

      // Silent background resync after reconnection
      fetchChannelMessages(true);
      fetchServerDetails();
      loadFriendsListRef.current?.();
      loadDmConversationsRef.current?.();
    }

    function onDisconnect() {
      setIsConnected(false);
    }

    function onServerMemberJoined(data: { serverId: string; member: ServerMember }) {
      if (activeServer?.id === data.serverId) {
        setActiveServer((cur) => {
          if (!cur || cur.id !== data.serverId) return cur;
          const exists = cur.members?.some((m) => m.userId === data.member.userId);
          if (exists) return cur;
          return {
            ...cur,
            membersCount: (cur.membersCount || cur.members?.length || 0) + 1,
            members: [...(cur.members || []), data.member],
          };
        });
      }
      setServers((prev) =>
        prev.map((s) =>
          s.id === data.serverId ? { ...s, membersCount: (s.membersCount || 0) + 1 } : s,
        ),
      );
    }

    function onServerMemberLeft(data: {
      serverId: string;
      userId: string;
      username?: string;
      newOwnerId?: string;
      serverName?: string;
    }) {
      // Owner gone (account deleted): ownership goes to the oldest member
      const newOwnerId = data.newOwnerId;
      if (activeServer?.id === data.serverId) {
        setActiveServer((cur) => {
          if (!cur || cur.id !== data.serverId) return cur;
          const updatedMembers = (cur.members || [])
            .filter((m) => m.userId !== data.userId)
            .map((m) =>
              newOwnerId && m.userId === newOwnerId ? { ...m, role: 'OWNER' as const } : m,
            );
          return {
            ...cur,
            ...(newOwnerId ? { ownerId: newOwnerId } : {}),
            membersCount: Math.max(0, updatedMembers.length),
            members: updatedMembers,
          };
        });
      }
      setServers((prev) =>
        prev.map((s) =>
          s.id === data.serverId
            ? {
                ...s,
                ...(newOwnerId ? { ownerId: newOwnerId } : {}),
                membersCount: Math.max(0, (s.membersCount || 1) - 1),
              }
            : s,
        ),
      );
      if (newOwnerId && user?.id === newOwnerId) {
        toast.info(
          i18n.t('app.youNowOwnTheServer', { v1: data.serverName || 'inconnu' }),
          i18n.t('app.serverOwnershipTransferred'),
        );
      }
    }

    function onServerDeleted(data: { serverId: string; serverName: string }) {
      setServers((prev) => {
        const next = prev.filter((s) => s.id !== data.serverId);
        persistServers(next);
        return next;
      });

      if (activeServerRef.current?.id === data.serverId) {
        handleLeaveVoiceChannelRef.current?.();
        setDisconnectedServerInfo({
          id: data.serverId,
          name: data.serverName || activeServerRef.current.name,
        });
        setStoredNav({ type: 'friends' });
        toast.warning(
          i18n.t('app.networkDisconnectTheServerWas', {
            v1: data.serverName || activeServerRef.current.name,
          }),
          i18n.t('app.spacePurgedDisconnected'),
        );
      }
    }

    // Kicked or banned by moderation: the server disappears from the list
    function onServerRemoved(data: {
      serverId: string;
      serverName: string;
      reason: 'KICKED' | 'BANNED';
    }) {
      setServers((prev) => {
        const next = prev.filter((s) => s.id !== data.serverId);
        persistServers(next);
        return next;
      });
      if (activeServerRef.current?.id === data.serverId) {
        handleLeaveVoiceChannelRef.current?.();
        setStoredNav({ type: 'friends' });
      }
      toast.warning(
        data.reason === 'BANNED'
          ? i18n.t('app.accessRevokedYouWereBanned', { serverName: data.serverName })
          : i18n.t('app.accessRevokedYouWereKicked', { serverName: data.serverName }),
        data.reason === 'BANNED' ? i18n.t('app.moderationBan') : i18n.t('app.moderationKick'),
      );
    }

    function onMemberRoleUpdated(data: {
      serverId: string;
      serverName: string;
      userId: string;
      role: 'ADMIN' | 'MEMBER';
    }) {
      if (activeServer?.id === data.serverId) {
        setActiveServer((cur) => {
          if (!cur || cur.id !== data.serverId) return cur;
          return {
            ...cur,
            members: (cur.members || []).map((m) =>
              m.userId === data.userId ? { ...m, role: data.role } : m,
            ),
          };
        });
      }
      setSelectedMemberModal((cur) =>
        cur?.member && cur.member.userId === data.userId && cur.member.serverId === data.serverId
          ? { ...cur, member: { ...cur.member, role: data.role } }
          : cur,
      );
      if (data.userId === user?.id) {
        const serverName = data.serverName || i18n.t('app.thisServer');
        toast.info(
          data.role === 'ADMIN'
            ? i18n.t('app.youAreNowAnAdmin', { serverName })
            : i18n.t('app.youAreNoLongerAn', { serverName }),
          i18n.t('app.serverRoleChanged'),
        );
      }
    }

    // A channel renamed or reconfigured by an admin (slow mode, music)
    function onChannelUpdated(channel: Channel) {
      const patch = (server: Server) =>
        server.id === channel.serverId
          ? {
              ...server,
              channels: (server.channels || []).map((c) =>
                c.id === channel.id ? { ...c, ...channel } : c,
              ),
            }
          : server;
      setServers((prev) => prev.map(patch));
      setActiveServer((cur) => (cur ? patch(cur) : cur));
      setActiveChannel((cur) => (cur?.id === channel.id ? { ...cur, ...channel } : cur));
    }

    function onError(data: { code: string; message: string }) {
      console.warn('Socket error:', data);
      if (data.code === 'ACCOUNT_SUSPENDED') {
        toast.error(data.message, i18n.t('app.accountSuspended'));
        logout();
        return;
      }
      if (data.code === 'UNAUTHORIZED' || data.code === 'ACCOUNT_DELETED') {
        logout();
        return;
      }
      // The server refused a user action: show it rather than failing silently
      if (SOCKET_USER_ERROR_CODES.has(data.code)) {
        toast.error(data.message, i18n.t('app.transmissionRefused'));
      }
    }

    const onSocketConnect = () => onConnect(true);
    socket.on('connect', onSocketConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('server:member_joined', onServerMemberJoined);
    socket.on('server:member_left', onServerMemberLeft);
    socket.on('server:deleted', onServerDeleted);
    socket.on('server:removed', onServerRemoved);
    socket.on('server:member_role_updated', onMemberRoleUpdated);
    socket.on('channel:updated', onChannelUpdated);
    socket.on('error', onError);

    if (socket.connected) {
      onConnect();
    }

    return () => {
      socket.off('connect', onSocketConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('server:member_joined', onServerMemberJoined);
      socket.off('server:member_left', onServerMemberLeft);
      socket.off('server:deleted', onServerDeleted);
      socket.off('server:removed', onServerRemoved);
      socket.off('server:member_role_updated', onMemberRoleUpdated);
      socket.off('channel:updated', onChannelUpdated);
      socket.off('error', onError);
    };
  }, [
    activeChannel?.id,
    activeServer?.id,
    user?.id,
    accessToken,
    myStatus,
    fetchChannelMessages,
    fetchServerDetails,
    toast,
  ]);

  // Automatic resync when the computer wakes up (sleep / wake / tab return)
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        if (!socket.connected) {
          socket.connect();
        }
        if (activeChannel && accessToken) {
          fetchChannelMessages(true);
        }
        if (activeServer && accessToken) {
          fetchServerDetails();
        }
      }
    };

    const handleOnline = () => {
      if (!socket.connected) {
        socket.connect();
      }
      if (activeChannel && accessToken) {
        fetchChannelMessages(true);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('online', handleOnline);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('online', handleOnline);
    };
  }, [activeChannel, activeServer, accessToken, fetchChannelMessages, fetchServerDetails]);

  // Automatic chat scrolling (channels and private messages)
  const {
    scrollToBottomChannel,
    scrollToBottomDm,
    scrollToBottomActiveDiscussion,
    newMessagesBelow,
    jumpToNewMessages,
  } = useChatScroll({
    userId: user?.id,
    isFriendsView,
    activeChannel,
    selectedDmFriend,
    messages,
    dmMessages,
    messagesContainerRef,
    messagesEndRef,
    dmContainerRef,
    dmEndRef,
    isCurrentDiscussionJammed,
    replyTarget,
    dmReplyTarget,
    prependAnchorRef,
  });

  // Intercepts every click on external links, for the Tauri desktop app and the web
  useEffect(() => {
    const handleGlobalLinkClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement)?.closest('a');
      if (!a || a.dataset.kzztOpened) return;
      const href = a.getAttribute('href');
      if (href && (href.startsWith('http://') || href.startsWith('https://'))) {
        const isExternal =
          a.getAttribute('target') === '_blank' ||
          a.getAttribute('rel')?.includes('external') ||
          !href.startsWith(window.location.origin);
        if (isExternal) {
          e.preventDefault();
          e.stopPropagation();
          // Written by a user (message, preview): confirmation showing the real domain
          if (a.dataset.userLink !== undefined) void openUserLink(href);
          else void openExternalUrl(href);
        }
      }
    };
    document.addEventListener('click', handleGlobalLinkClick, true);
    return () => {
      document.removeEventListener('click', handleGlobalLinkClick, true);
    };
  }, []);

  // Keep the selected friend in sync for the stable socket callbacks
  useEffect(() => {
    selectedDmFriendRef.current = selectedDmFriend;
  }, [selectedDmFriend]);

  // Row shown at the top of the chat while the start of the conversation is not loaded
  const renderOlderMessagesLoader = () => (
    <button
      type="button"
      onClick={() => loadOlderMessages()}
      disabled={isLoadingOlder}
      className={`w-full text-center py-4 font-mono text-xs transition-colors ${isLoadingOlder ? 'text-[#00f59b] animate-pulse' : 'text-[#5a5d70] hover:text-[#00f59b]'}`}
    >
      {isLoadingOlder ? t('app.loadingOlderMessages') : t('app.scrollUpToLoadOlder')}
    </button>
  );

  // Load the friend list for the private messages sidebar

  const loadFriendsList = async () => {
    try {
      const res = await fetchWithAuth(`${API_BASE_URL}/api/friends`);
      if (res.ok) {
        const data: Friendship[] = await res.json();
        const incomingPresences: Record<string, UserStatusType> = {};
        for (const f of data) {
          if (f.friend?.id && f.friend?.status) {
            incomingPresences[f.friend.id] = f.friend.status;
          }
        }
        if (Object.keys(incomingPresences).length > 0) {
          setUserPresences((prev) => ({ ...incomingPresences, ...prev }));
        }

        const filtered = data.filter((f) => !deletedContactIds.has(f.friend.id));
        const enriched = filtered.map((f) => ({
          ...f,
          friend: {
            ...f.friend,
            status:
              incomingPresences[f.friend.id] ||
              userPresences[f.friend.id] ||
              f.friend.status ||
              'OFFLINE',
          },
        }));
        setFriendsList(enriched);
        if (user?.id) {
          try {
            sessionCache.setItem(
              getScopedKey(STORAGE_CACHED_FRIENDS_KEY, user.id),
              JSON.stringify(enriched),
            );
          } catch {}
        }

        const nav = getStoredNav(user?.id);
        if (nav?.type === 'dm' && nav.friendId) {
          const match = data.find((f: Friendship) => f.friend.id === nav.friendId);
          if (match) {
            setSelectedDmFriend((prev) => (prev ? { ...prev, ...match.friend } : match.friend));
          }
        }
      }
    } catch {}
  };

  // Fetch active private conversations and unread counts
  const loadDmConversations = useCallback(async () => {
    if (!user?.id) return;
    try {
      const res = await fetchWithAuth(`${API_BASE_URL}/api/friends/conversations`);
      if (res.ok) {
        const convos: DmConversationSummary[] = await res.json();
        // Update recentDmSenders so every contact with a conversation shows in the sidebar
        setRecentDmSenders((prev) => {
          const next = { ...prev };
          for (const c of convos) {
            next[c.friend.id] = c.friend;
          }
          if (user?.id) {
            try {
              sessionCache.setItem(
                getScopedKey(STORAGE_CACHED_RECENT_DM_SENDERS_KEY, user.id),
                JSON.stringify(next),
              );
            } catch {}
          }
          return next;
        });

        // Update unreadDms with the real unread messages received
        setUnreadDms((prev) => {
          const next = { ...prev };
          for (const c of convos) {
            if (selectedDmFriendRef.current?.id === c.friend.id) {
              next[c.friend.id] = 0;
            } else if (c.unreadCount > 0) {
              next[c.friend.id] = c.unreadCount;
            } else {
              delete next[c.friend.id];
            }
          }
          return next;
        });
      }
    } catch (err) {
      console.warn('Erreur chargement des conversations DM :', err);
    }
  }, [user?.id]);

  loadFriendsListRef.current = loadFriendsList;
  loadDmConversationsRef.current = loadDmConversations;

  useEffect(() => {
    if (user) {
      loadFriendsList();
      loadDmConversations();
    }
  }, [user?.id, loadDmConversations]);

  useEffect(() => {
    const handleWindowFocus = () => {
      if (user?.id) {
        loadDmConversations();
      }
    };
    window.addEventListener('focus', handleWindowFocus);
    return () => window.removeEventListener('focus', handleWindowFocus);
  }, [user?.id, loadDmConversations]);

  // Open the private conversation with a friend or contact
  const selectDmFriend = async (friend: FriendUser) => {
    setSelectedDmFriend(friend);
    setIsFriendsView(false);
    setActiveServer(null);
    setDisconnectedDmFriendId(null);
    setIsMobileNavOpen(false);
    setUnreadDms((prev) => ({ ...prev, [friend.id]: 0 }));
    setStoredNav({ type: 'dm', friendId: friend.id }, user?.id);
    setRecentDmSenders((prev) => ({ ...prev, [friend.id]: friend }));

    // Mark this contact's messages as read on the server
    fetchWithAuth(`${API_BASE_URL}/api/friends/${friend.id}/read`, { method: 'PUT' }).catch(
      () => {},
    );

    if (user?.id) {
      try {
        sessionCache.setItem(
          getScopedKey(STORAGE_CACHED_DM_FRIEND_KEY, user.id),
          JSON.stringify(friend),
        );
      } catch {}
    }
  };

  // Purge the whole conversation with a contact (database + removal from the local list and friends)
  const handlePurgeDmConversation = async (friendId: string) => {
    try {
      // Purge the messages from the database
      await fetchWithAuth(`${API_BASE_URL}/api/friends/${friendId}/messages`, {
        method: 'DELETE',
      });
    } catch (err) {
      console.warn('Erreur purge messages API:', err);
    }

    try {
      // Delete the friendship through the API (if it still existed)
      await fetchWithAuth(`${API_BASE_URL}/api/friends/${friendId}`, {
        method: 'DELETE',
      });
    } catch (err) {
      console.warn('Erreur suppression ami API lors de la purge:', err);
    }

    // Remove for good from the friend list (state + localStorage)
    setFriendsList((prev) => {
      const next = prev.filter((f) => f.friend.id !== friendId);
      if (user?.id) {
        try {
          sessionCache.setItem(
            getScopedKey(STORAGE_CACHED_FRIENDS_KEY, user.id),
            JSON.stringify(next),
          );
        } catch {}
      }
      return next;
    });

    // Remove from presence
    setUserPresences((prev) => {
      const next = { ...prev };
      delete next[friendId];
      return next;
    });

    // Remove from recent senders and save
    setRecentDmSenders((prev) => {
      const next = { ...prev };
      delete next[friendId];
      if (user?.id) {
        try {
          sessionCache.setItem(
            getScopedKey(STORAGE_CACHED_RECENT_DM_SENDERS_KEY, user.id),
            JSON.stringify(next),
          );
        } catch {}
      }
      return next;
    });

    // Clear the messages cached in memory
    setDmMessages((prev) => {
      const next = { ...prev };
      delete next[friendId];
      return next;
    });

    // Clear the badges and disconnection statuses
    setNewAcceptedFriends((prev) => prev.filter((f) => f.id !== friendId));
    setNewBadgeFriendIds((prev) => {
      const next = new Set(prev);
      next.delete(friendId);
      return next;
    });
    setDeletedContactIds((prev) => {
      const next = new Set(prev);
      next.delete(friendId);
      return next;
    });
    setDisconnectedDmFriendId((prev) => (prev === friendId ? null : prev));

    // If this conversation is currently open, switch to the friends home
    if (selectedDmFriend?.id === friendId) {
      setSelectedDmFriend(null);
      if (user?.id) {
        try {
          sessionCache.removeItem(getScopedKey(STORAGE_CACHED_DM_FRIEND_KEY, user.id));
        } catch {}
      }
      setIsFriendsView(true);
      setStoredNav({ type: 'friends' }, user?.id);
    }

    // Reload the friend list to sync with the server
    loadFriendsList();
  };

  // Hide a conversation for yourself only (the other person keeps their history);
  // it comes back, with only the new messages, if the contact writes again.
  const handleHideDmConversation = async (friendId: string) => {
    try {
      const res = await fetchWithAuth(`${API_BASE_URL}/api/friends/${friendId}/hide-conversation`, {
        method: 'POST',
      });
      if (!res.ok) throw new Error();
    } catch {
      toast.error(t('app.couldNotHideThisConversation'), t('app.privateMessagesError'));
      return;
    }

    setRecentDmSenders((prev) => {
      const next = { ...prev };
      delete next[friendId];
      if (user?.id) {
        try {
          sessionCache.setItem(
            getScopedKey(STORAGE_CACHED_RECENT_DM_SENDERS_KEY, user.id),
            JSON.stringify(next),
          );
        } catch {}
      }
      return next;
    });
    setDmMessages((prev) => {
      const next = { ...prev };
      delete next[friendId];
      return next;
    });
    setUnreadDms((prev) => {
      const next = { ...prev };
      delete next[friendId];
      return next;
    });

    if (selectedDmFriend?.id === friendId) {
      setSelectedDmFriend(null);
      if (user?.id) {
        try {
          sessionCache.removeItem(getScopedKey(STORAGE_CACHED_DM_FRIEND_KEY, user.id));
        } catch {}
      }
      setIsFriendsView(true);
      setStoredNav({ type: 'friends' }, user?.id);
    }
  };

  // Create and broadcast a poll
  // Connection down: socket.io would keep the message and send it in a burst on reconnection (partly refused
  // by the anti-flood). It is not sent and the text stays in the input area.
  const ensureConnectedToSend = () => {
    if (socket.connected) return true;
    toast.warning(t('app.connectionToTheServerLost'), t('app.transmissionOffline'));
    return false;
  };

  const handleCreatePoll = (pollData: PollData) => {
    if (!pollTarget || !user) return;
    if (!ensureConnectedToSend()) return;

    if (pollTarget.type === 'channel') {
      const currentToken = getAccessToken() || undefined;
      socket.emit('message:send', {
        channelId: pollTarget.channelId,
        content: '',
        poll: pollData,
        token: currentToken,
      });
      soundEffects.playAction();
    } else if (pollTarget.type === 'dm') {
      socket.emit('dm:send', {
        recipientId: pollTarget.recipientId,
        content: '',
        poll: pollData,
      });
      soundEffects.playAction();
    }

    setIsCreatePollOpen(false);
    setPollTarget(null);
  };

  // Realtime friend, presence and account events
  useEffect(() => {
    function onFriendUpdate(data?: any) {
      loadFriendsList();
      if (data?.type === 'REQUEST_ACCEPTED' && data.isRequester && data.newFriend) {
        setNewAcceptedFriends((prev) => {
          if (prev.some((f) => f.id === data.newFriend.id)) return prev;
          return [...prev, data.newFriend];
        });
        setNewBadgeFriendIds((prev) => new Set(prev).add(data.newFriend.id));
      } else if (data?.type === 'REMOVED') {
        const removedUserId = data.targetUserId;
        if (removedUserId) {
          setNewAcceptedFriends((prev) => prev.filter((f) => f.id !== removedUserId));
          setNewBadgeFriendIds((prev) => {
            const next = new Set(prev);
            next.delete(removedUserId);
            return next;
          });
          setRecentDmSenders((prev) => {
            const next = { ...prev };
            delete next[removedUserId];
            return next;
          });
        }
        const currentDm = selectedDmFriendRef.current;
        if (currentDm && (!removedUserId || currentDm.id === removedUserId)) {
          setDisconnectedDmFriendId(currentDm.id);
          setStoredNav({ type: 'friends' });
          toast.warning(
            i18n.t('app.networkDisconnectDirectLinkWith', { username: currentDm.username }),
            i18n.t('app.disconnectProtocolEnded'),
          );
        }
      }
    }

    function onPresenceSync(data: { presences: Record<string, UserStatusType> }) {
      if (data?.presences) {
        setUserPresences((prev) => {
          const next: Record<string, UserStatusType> = {};
          for (const uid of Object.keys(prev)) {
            next[uid] = 'OFFLINE';
          }
          for (const [uid, st] of Object.entries(data.presences)) {
            next[uid] = st;
          }
          if (user?.id) {
            next[user.id] = myStatus;
          }
          return next;
        });

        setFriendsList((prev) =>
          prev.map((f) => ({
            ...f,
            friend: {
              ...f.friend,
              status: data.presences[f.friend.id] || 'OFFLINE',
            },
          })),
        );

        setSelectedDmFriend((prev) => {
          if (!prev) return null;
          return {
            ...prev,
            status: data.presences[prev.id] || 'OFFLINE',
          };
        });

        setActiveServer((prev) => {
          if (!prev?.members) return prev;
          return {
            ...prev,
            members: prev.members.map((m) => ({
              ...m,
              user: {
                ...m.user,
                status: data.presences[m.userId] || 'OFFLINE',
              },
            })),
          };
        });

        setServers((prev) =>
          prev.map((s) => {
            if (!s.members) return s;
            return {
              ...s,
              members: s.members.map((m) => ({
                ...m,
                user: {
                  ...m.user,
                  status: data.presences[m.userId] || 'OFFLINE',
                },
              })),
            };
          }),
        );
      }
    }

    function onPresenceUpdate({
      userId,
      status,
    }: {
      userId: string;
      status: 'ONLINE' | 'OFFLINE' | 'IDLE' | 'DND';
    }) {
      setUserPresences((prev) => ({ ...prev, [userId]: status }));

      setFriendsList((prev) =>
        prev.map((f) => (f.friend.id === userId ? { ...f, friend: { ...f.friend, status } } : f)),
      );

      setSelectedDmFriend((prev) => (prev && prev.id === userId ? { ...prev, status } : prev));

      setActiveServer((prev) => {
        if (!prev?.members) return prev;
        return {
          ...prev,
          members: prev.members.map((m) =>
            m.userId === userId ? { ...m, user: { ...m.user, status } } : m,
          ),
        };
      });

      setServers((prev) =>
        prev.map((s) => {
          if (!s.members) return s;
          return {
            ...s,
            members: s.members.map((m) =>
              m.userId === userId ? { ...m, user: { ...m.user, status } } : m,
            ),
          };
        }),
      );
    }

    function onFriendInvite(data: {
      serverId: string;
      serverName: string;
      channelId: string;
      channelName: string;
      invitedBy: string;
      inviterId: string;
      inviteCode: string;
    }) {
      setPendingServerInvite(data);
      soundEffects.playNewMessage();
    }

    function onUserDeleted(data: { userId: string; username?: string }) {
      if (!data?.userId) return;
      if (user && data.userId === user.id) {
        toast.warning(i18n.t('app.disconnectedYourAccountNoLonger'), i18n.t('app.accountDeleted'));
        logout();
        return;
      }
      setDeletedContactIds((prev) => new Set([...prev, data.userId]));

      // Remove straight from the friend list and the local presence
      setFriendsList((prev) => {
        const next = prev.filter((f) => f.friend.id !== data.userId);
        if (user?.id) {
          try {
            sessionCache.setItem(
              getScopedKey(STORAGE_CACHED_FRIENDS_KEY, user.id),
              JSON.stringify(next),
            );
          } catch {}
        }
        return next;
      });

      setUserPresences((prev) => {
        const next = { ...prev };
        delete next[data.userId];
        return next;
      });

      setNewAcceptedFriends((prev) => prev.filter((f) => f.id !== data.userId));
      setNewBadgeFriendIds((prev) => {
        const next = new Set(prev);
        next.delete(data.userId);
        return next;
      });

      const currentDm = selectedDmFriendRef.current;
      if (currentDm?.id === data.userId) {
        toast.warning(
          i18n.t('app.networkDisconnectTheAccountWas', { v1: data.username || currentDm.username }),
          i18n.t('app.userNotFound'),
        );
      }
    }

    function onUserUpdated(data: {
      id: string;
      username: string;
      discriminator: string;
      avatarUrl: string | null;
      email?: string;
    }) {
      if (!data?.id) return;

      // The signed-in user themselves (instant web <-> desktop sync)
      if (user?.id === data.id) {
        updateUser({
          ...user,
          username: data.username,
          discriminator: data.discriminator,
          avatarUrl: data.avatarUrl,
          ...(data.email ? { email: data.email } : {}),
        });
      }

      // Messages in the active channel sent by this user
      setMessages((prev) =>
        prev.map((m) =>
          m.authorId === data.id
            ? {
                ...m,
                author: {
                  ...m.author,
                  username: data.username,
                  discriminator: data.discriminator,
                  avatarUrl: data.avatarUrl,
                },
              }
            : m,
        ),
      );

      // Private messages sent by this user
      setDmMessages((prev) => {
        const next = { ...prev };
        for (const [k, list] of Object.entries(next)) {
          next[k] = list.map((m) =>
            m.senderId === data.id
              ? {
                  ...m,
                  sender: {
                    ...m.sender,
                    username: data.username,
                    discriminator: data.discriminator,
                    avatarUrl: data.avatarUrl,
                  },
                }
              : m,
          );
        }
        return next;
      });

      // Friend list
      setFriendsList((prev) =>
        prev.map((f) =>
          f.friend.id === data.id
            ? {
                ...f,
                friend: {
                  ...f.friend,
                  username: data.username,
                  discriminator: data.discriminator,
                  avatarUrl: data.avatarUrl,
                },
              }
            : f,
        ),
      );

      // Active private contact
      setSelectedDmFriend((prev) => {
        if (!prev || prev.id !== data.id) return prev;
        return {
          ...prev,
          username: data.username,
          discriminator: data.discriminator,
          avatarUrl: data.avatarUrl,
        };
      });

      // Recent DM senders
      setRecentDmSenders((prev) => {
        const existing = prev[data.id];
        if (!existing) return prev;
        return {
          ...prev,
          [data.id]: {
            ...existing,
            username: data.username,
            discriminator: data.discriminator,
            avatarUrl: data.avatarUrl,
          },
        };
      });

      // Server members
      setServers((prev) =>
        prev.map((s) => {
          if (!s.members) return s;
          return {
            ...s,
            members: s.members.map((m) =>
              m.userId === data.id
                ? {
                    ...m,
                    user: {
                      ...m.user,
                      username: data.username,
                      discriminator: data.discriminator,
                      avatarUrl: data.avatarUrl,
                    },
                  }
                : m,
            ),
          };
        }),
      );

      setActiveServer((prev) => {
        if (!prev?.members) return prev;
        return {
          ...prev,
          members: prev.members.map((m) =>
            m.userId === data.id
              ? {
                  ...m,
                  user: {
                    ...m.user,
                    username: data.username,
                    discriminator: data.discriminator,
                    avatarUrl: data.avatarUrl,
                  },
                }
              : m,
          ),
        };
      });

      // Voice channel participants (otherwise the avatar is frozen at join time)
      setVoiceParticipants((prev) =>
        prev.some((p) => p.userId === data.id)
          ? prev.map((p) =>
              p.userId === data.id
                ? { ...p, username: data.username, avatarUrl: data.avatarUrl }
                : p,
            )
          : prev,
      );
    }

    socket.on('friend:update', onFriendUpdate);
    socket.on('friend:invite', onFriendInvite);
    socket.on('presence:sync', onPresenceSync);
    socket.on('presence:update', onPresenceUpdate);
    socket.on('user:deleted', onUserDeleted);
    socket.on('user:updated', onUserUpdated);

    return () => {
      socket.off('friend:update', onFriendUpdate);
      socket.off('friend:invite', onFriendInvite);
      socket.off('presence:sync', onPresenceSync);
      socket.off('presence:update', onPresenceUpdate);
      socket.off('user:deleted', onUserDeleted);
      socket.off('user:updated', onUserUpdated);
    };
  }, [user?.id]);

  // Input handling with the "typing" indicator
  // Mentionable members of the displayed server (except yourself) and names for displaying mentions
  const { pins: channelPins, loading: pinsLoading } = useChannelPins(
    activeChannel?.type === 'TEXT' ? activeChannel.id : undefined,
  );
  const [searchFocusSignal, setSearchFocusSignal] = useState(0);
  const mentionNames = useMemo(() => {
    const names = new Map<string, string>();
    for (const msg of messages) names.set(msg.authorId, msg.author.username);
    for (const m of activeServer?.members ?? []) names.set(m.userId, m.user.username);
    return names;
  }, [messages, activeServer?.members]);
  const mentionDisplay = useMemo<MentionDisplay>(
    () => ({ nameOf: (id) => mentionNames.get(id), selfId: user?.id }),
    [mentionNames, user?.id],
  );
  /** End of editing: the input area takes the keyboard back (desktop only, not on touch screens). */
  const stopEditing = () => {
    const wasDm = Boolean(selectedDmFriend && !activeServer);
    setEditingMessageId(null);
    if (window.matchMedia('(pointer: fine)').matches) {
      requestAnimationFrame(() =>
        (wasDm ? dmMessageInputRef : messageInputRef).current?.focus({ preventScroll: true }),
      );
    }
  };

  const handleSelectReactionEmoji = (emoji: string) => {
    if (!reactionPickerTarget) return;
    if (reactionPickerTarget.isDm) {
      handleToggleDmReaction(reactionPickerTarget.messageId, emoji);
    } else {
      handleToggleChannelReaction(reactionPickerTarget.messageId, emoji);
    }
    setReactionPickerTarget(null);
  };

  const handleServerCreated = (newServer: any) => {
    setServers((prev) => {
      const next = [...prev, newServer];
      persistServers(next);
      return next;
    });
    setActiveServer(newServer);
    const firstCh =
      newServer.channels && newServer.channels.length > 0 ? newServer.channels[0] : null;
    setActiveChannel(firstCh);
    setIsFriendsView(false);
    setSelectedDmFriend(null);
    setStoredNav({ type: 'server', serverId: newServer.id, channelId: firstCh?.id }, user?.id);
  };

  const handleChannelCreated = (newChannel: any) => {
    if (!activeServer) return;
    const updatedServer = {
      ...activeServer,
      channels: [...(activeServer.channels || []), newChannel],
    };
    setActiveServer(updatedServer);
    setActiveChannel(newChannel);
    setServers((prev) => {
      const next = prev.map((s) => (s.id === updatedServer.id ? updatedServer : s));
      persistServers(next);
      return next;
    });
    setStoredNav(
      { type: 'server', serverId: updatedServer.id, channelId: newChannel.id },
      user?.id,
    );
  };

  const handleServerJoined = (joinedServer: any) => {
    if (joinedServer?.type === 'FRIEND' || joinedServer?.isFriend) {
      setIsFriendsView(true);
      setActiveServer(null);
      setActiveChannel(null);
      if (joinedServer.friend) {
        setSelectedDmFriend(joinedServer.friend);
      }
      toast.success(
        joinedServer.alreadyFriends
          ? t('app.youAreAlreadyFriendsWith', {
              v1: joinedServer.friend?.username || t('app.thisContact'),
            })
          : t('app.connectedYouAreNowFriends', {
              v1: joinedServer.friend?.username || t('app.yourContact'),
            }),
        t('auth.invite.friendValid'),
      );
      return;
    }

    setServers((prev) => {
      if (prev.some((s) => s.id === joinedServer.id)) return prev;
      const next = [...prev, joinedServer];
      persistServers(next);
      return next;
    });
    setActiveServer(joinedServer);
    const firstCh =
      joinedServer.channels && joinedServer.channels.length > 0 ? joinedServer.channels[0] : null;
    setActiveChannel(firstCh);
    setIsFriendsView(false);
    setSelectedDmFriend(null);
    setStoredNav({ type: 'server', serverId: joinedServer.id, channelId: firstCh?.id }, user?.id);
  };

  const handleAcceptServerInvite = async () => {
    if (!pendingServerInvite) return;
    setIsJoiningPendingInvite(true);
    try {
      const response = await fetchWithAuth(`${API_BASE_URL}/api/servers/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ inviteCode: pendingServerInvite.inviteCode }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || t('app.couldNotJoinThisServer'));
      }
      if (pendingServerInvite.inviterId) {
        socket.emit('friend:invite_response', {
          serverId: pendingServerInvite.serverId,
          inviterId: pendingServerInvite.inviterId,
          status: 'ACCEPTED',
        });
      }
      handleServerJoined(data);
      if (pendingServerInvite.channelId) {
        const targetChannel = data.channels?.find(
          (c: Channel) => c.id === pendingServerInvite.channelId,
        );
        if (targetChannel) {
          setActiveChannel(targetChannel);
          setStoredNav({ type: 'server', serverId: data.id, channelId: targetChannel.id });
        }
      }
      setPendingServerInvite(null);
    } catch (err: any) {
      toast.error(err.message || t('app.couldNotValidateTheInvitation'), t('app.invitationError'));
    } finally {
      setIsJoiningPendingInvite(false);
    }
  };

  const handleRefuseServerInvite = () => {
    if (pendingServerInvite) {
      if (pendingServerInvite.inviterId) {
        socket.emit('friend:invite_response', {
          serverId: pendingServerInvite.serverId,
          inviterId: pendingServerInvite.inviterId,
          status: 'DECLINED',
        });
      }
      setPendingServerInvite(null);
    }
  };

  const handleServerUpdated = (updatedServer: Server) => {
    setActiveServer((current) =>
      current?.id === updatedServer.id ? { ...current, ...updatedServer } : current,
    );
    setServers((prev) => {
      const next = prev.map((s) => (s.id === updatedServer.id ? { ...s, ...updatedServer } : s));
      persistServers(next);
      return next;
    });
  };

  const handleServerDeleted = (serverId: string) => {
    setServers((prev) => {
      const remaining = prev.filter((s) => s.id !== serverId);
      persistServers(remaining);
      if (activeServer?.id === serverId) {
        const next = remaining[0] || null;
        setActiveServer(next);
        const nextCh = next?.channels?.[0] || null;
        setActiveChannel(nextCh);
        if (next) {
          setStoredNav({ type: 'server', serverId: next.id, channelId: nextCh?.id }, user?.id);
        } else {
          setIsFriendsView(true);
          setStoredNav({ type: 'friends' }, user?.id);
        }
      }
      return remaining;
    });
  };

  const handleServerLeft = (serverId: string) => {
    setServers((prev) => {
      const remaining = prev.filter((s) => s.id !== serverId);
      persistServers(remaining);
      if (activeServer?.id === serverId) {
        const next = remaining[0] || null;
        setActiveServer(next);
        const nextCh = next?.channels?.[0] || null;
        setActiveChannel(nextCh);
        if (next) {
          setStoredNav({ type: 'server', serverId: next.id, channelId: nextCh?.id }, user?.id);
        } else {
          setIsFriendsView(true);
          setStoredNav({ type: 'friends' }, user?.id);
        }
      }
      return remaining;
    });
  };

  const handleChannelUpdated = (updatedChannel: Channel) => {
    if (!activeServer) return;
    const updatedChannels = (activeServer.channels || []).map((c) =>
      c.id === updatedChannel.id ? updatedChannel : c,
    );
    const updatedServer = { ...activeServer, channels: updatedChannels };
    setActiveServer(updatedServer);
    if (activeChannel?.id === updatedChannel.id) {
      setActiveChannel(updatedChannel);
    }
    setServers((prev) => prev.map((s) => (s.id === updatedServer.id ? updatedServer : s)));
  };

  const handleChannelDeleted = (channelId: string) => {
    if (!activeServer) return;
    const updatedChannels = (activeServer.channels || []).filter((c) => c.id !== channelId);
    const updatedServer = { ...activeServer, channels: updatedChannels };
    setActiveServer(updatedServer);
    if (activeChannel?.id === channelId) {
      setActiveChannel(updatedChannels[0] || null);
    }
    setServers((prev) => prev.map((s) => (s.id === updatedServer.id ? updatedServer : s)));
  };

  /** A participant's round avatar (image or initial), in the app's colors. */
  // A call's control console (voice channel and private call)
  // ── Keyboard shortcuts (list and help: lib/shortcuts.ts) ──
  const [helpTab, setHelpTab] = useState<HelpTab | null>(null);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  /** Opens a server, on the given channel or otherwise its first text channel. */
  const goToServer = (server: Server, channel?: Channel) => {
    setIsFriendsView(false);
    setSelectedDmFriend(null);
    setDisconnectedServerInfo(null);
    setDisconnectedDmFriendId(null);
    setIsMobileNavOpen(false);
    setActiveServer(server);
    const firstCh =
      channel ?? server.channels?.find((c) => c.type === 'TEXT') ?? server.channels?.[0] ?? null;
    setActiveChannel(firstCh);
    setStoredNav({ type: 'server', serverId: server.id, channelId: firstCh?.id });
  };
  const goToFriends = () => {
    setSelectedDmFriend(null);
    setIsFriendsView(true);
    setActiveServer(null);
    setActiveChannel(null);
    setIsMobileNavOpen(false);
    setStoredNav({ type: 'friends' });
  };
  const step = <T,>(list: T[], current: number, dir: 1 | -1): T | undefined =>
    list.length
      ? list[
          current < 0
            ? dir > 0
              ? 0
              : list.length - 1
            : (current + dir + list.length) % list.length
        ]
      : undefined;
  useAppShortcuts((id) => {
    const modalOpen = isAnyModalOpen();
    switch (id) {
      case 'prevChannel':
      case 'nextChannel': {
        if (modalOpen) return false;
        const dir = id === 'nextChannel' ? 1 : -1;
        if (selectedDmFriend && !activeServer) {
          const next = step(
            activeDmContacts,
            activeDmContacts.findIndex((c) => c.id === selectedDmFriend.id),
            dir,
          );
          if (next && next.id !== selectedDmFriend.id) void selectDmFriend(next);
          return;
        }
        if (!activeServer) return false;
        const textChannels = activeServer.channels?.filter((c) => c.type === 'TEXT') ?? [];
        const next = step(
          textChannels,
          textChannels.findIndex((c) => c.id === activeChannel?.id),
          dir,
        );
        if (next && next.id !== activeChannel?.id) {
          setActiveChannel(next);
          setStoredNav({ type: 'server', serverId: activeServer.id, channelId: next.id });
        }
        return;
      }
      case 'nextUnreadDm': {
        if (modalOpen) return false;
        const target = unreadUsers.find((u) => u.friend.id !== selectedDmFriend?.id)?.friend;
        if (target) void selectDmFriend(target);
        else toast.info(t('app.noUnreadPrivateMessages'), t('app.navigation'));
        return;
      }
      case 'prevServer':
      case 'nextServer': {
        if (modalOpen) return false;
        const next = step(
          servers,
          servers.findIndex((s) => s.id === activeServer?.id),
          id === 'nextServer' ? 1 : -1,
        );
        if (next && next.id !== activeServer?.id) goToServer(next);
        return;
      }
      case 'toggleMute':
        toggleMute();
        return;
      case 'toggleDeafen':
        toggleDeafen();
        return;
      case 'commandPalette':
        if (isCommandPaletteOpen) setIsCommandPaletteOpen(false);
        else if (modalOpen) return false;
        else setIsCommandPaletteOpen(true);
        return;
      case 'searchMessages':
        if (modalOpen || !activeServer || isFriendsView) return false;
        setIsMobileMembersOpen(false);
        setMessagePanel('search');
        setSearchFocusSignal((n) => n + 1);
        return;
      case 'openSettings':
        if (modalOpen) return false;
        setIsUserSettingsOpen(true);
        return;
      case 'openHelp':
        if (modalOpen) return false;
        setHelpTab(unreadFeedbackReplies > 0 ? 'feedback' : 'help');
        return;
      default:
        return false;
    }
  });

  usePushToTalk(
    Boolean(activeVoiceChannel) && voiceSettings.inputMode === 'ptt',
    voiceSettings.pttKey,
    voiceSettings.pttReleaseDelay,
    (talking) => {
      pttTalkingRef.current = talking;
      applyMicOpen();
      if (!isMutedRef.current && !isDeafenedRef.current) soundEffects.playPushToTalk();
    },
  );

  /** Content of the ⌘K bar, only computed while it is open. */
  const buildCommandItems = (): CommandItem[] => {
    const items: CommandItem[] = [];
    const unreadById = new Map(unreadUsers.map((u) => [u.friend.id, u.count]));
    // Unread DMs first: they are the first suggestions
    const contacts = [...activeDmContacts].sort(
      (a, b) => (unreadById.get(b.id) ?? 0) - (unreadById.get(a.id) ?? 0),
    );
    for (const friend of contacts) {
      const unread = unreadById.get(friend.id) ?? 0;
      items.push({
        id: `dm:${friend.id}`,
        kind: 'person',
        label: friend.username,
        badge: unread,
        icon: <MessageSquare className="w-3.5 h-3.5" />,
        suggested: unread > 0,
        run: () => void selectDmFriend(friend),
      });
    }
    // Displayed server first: its channels are suggested
    const orderedServers = activeServer
      ? [activeServer, ...servers.filter((s) => s.id !== activeServer.id)]
      : servers;
    for (const server of orderedServers) {
      const isCurrent = server.id === activeServer?.id;
      for (const channel of server.channels ?? []) {
        if (channel.type === 'TEXT') {
          items.push({
            id: `ch:${channel.id}`,
            kind: 'channel',
            label: channel.name,
            hint: server.name,
            icon: <Hash className="w-3.5 h-3.5" />,
            suggested: isCurrent && channel.id !== activeChannel?.id,
            run: () => goToServer(server, channel),
          });
        } else if (channel.type === 'VOICE') {
          items.push({
            id: `vc:${channel.id}`,
            kind: 'voice',
            label: channel.name,
            hint:
              activeVoiceChannel?.id === channel.id
                ? t('app.connected', { name: server.name })
                : server.name,
            icon: <Volume2 className="w-3.5 h-3.5" />,
            run: () => {
              if (activeServer?.id !== server.id) goToServer(server);
              handleJoinVoiceChannel(channel, server);
            },
          });
        }
      }
    }
    for (const server of servers) {
      items.push({
        id: `srv:${server.id}`,
        kind: 'server',
        label: server.name,
        icon: <Layers className="w-3.5 h-3.5" />,
        suggested: server.id !== activeServer?.id,
        run: () => goToServer(server),
      });
    }
    const action = (
      id: string,
      label: string,
      icon: React.ReactNode,
      run: () => void,
      hint?: string,
    ) => items.push({ id: `act:${id}`, kind: 'action', label, hint, icon, suggested: true, run });
    action('friends', t('app.homeFriendsDms'), <Users className="w-3.5 h-3.5" />, goToFriends);
    if (activeVoiceChannel) {
      action(
        'mute',
        isMuted ? t('app.unmuteMicrophone') : t('app.muteMicrophone'),
        isMuted ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />,
        toggleMute,
        shortcutHint('toggleMute'),
      );
      action(
        'deafen',
        isDeafened ? t('app.undeafen') : t('shortcuts.deafenMicrophoneAndSoundOff'),
        <Headphones className="w-3.5 h-3.5" />,
        toggleDeafen,
        shortcutHint('toggleDeafen'),
      );
      action(
        'leave',
        t('app.leaveVoice', { name: activeVoiceChannel.name }),
        <PhoneOff className="w-3.5 h-3.5" />,
        handleLeaveVoiceChannel,
      );
    }
    if (activeServer && !isFriendsView) {
      action(
        'search',
        t('shortcuts.searchTheServersMessages'),
        <Search className="w-3.5 h-3.5" />,
        () => setMessagePanel('search'),
        shortcutHint('searchMessages'),
      );
      if (activeChannel?.type === 'TEXT')
        action(
          'pins',
          t('app.pinnedMessagesIn', { name: activeChannel.name }),
          <Pin className="w-3.5 h-3.5" />,
          () => setMessagePanel('pins'),
        );
    }
    action(
      'settings',
      t('shortcuts.userSettings'),
      <Settings className="w-3.5 h-3.5" />,
      () => setIsUserSettingsOpen(true),
      shortcutHint('openSettings'),
    );
    action(
      'help',
      'Aide',
      <CircleHelp className="w-3.5 h-3.5" />,
      () => setHelpTab('help'),
      shortcutHint('openHelp'),
    );
    action('shortcuts', 'Raccourcis clavier', <CircleHelp className="w-3.5 h-3.5" />, () =>
      setHelpTab('shortcuts'),
    );
    action(
      'feedback',
      t('shortcutsHelp.reportAProblem'),
      <CircleHelp className="w-3.5 h-3.5" />,
      () => setHelpTab('feedback'),
    );
    action('create-server', t('help.serveur.title'), <Plus className="w-3.5 h-3.5" />, () =>
      setIsCreateServerOpen(true),
    );
    action('join-server', t('app.joinAServer'), <LogIn className="w-3.5 h-3.5" />, () =>
      setIsJoinServerOpen(true),
    );
    return items;
  };

  const renderVoiceControls = (hangupLabel: string) => (
    <VoiceControls
      hangupLabel={hangupLabel}
      isMuted={isMuted}
      isDeafened={isDeafened}
      isVideoEnabled={isVideoEnabled}
      isScreenSharing={isScreenSharing}
      onToggleMute={toggleMute}
      onToggleDeafen={toggleDeafen}
      onToggleVideo={toggleVideo}
      onToggleScreenShare={toggleScreenShare}
      onHangup={handleLeaveVoiceChannel}
    />
  );

  // Call panel at the top of the private conversation
  const renderDmCallPanel = (call: DmCallState) => (
    <DmCallPanel
      call={call}
      user={user}
      activeVoiceChannelId={activeVoiceChannel?.id}
      voiceParticipants={voiceParticipants}
      remoteStreams={remoteStreams}
      localVideoStream={localVideoStream}
      localScreenStream={localScreenStream}
      isVideoEnabled={isVideoEnabled}
      isScreenSharing={isScreenSharing}
      isMuted={isMuted}
      speakingUsers={speakingUsers}
      peerConnStates={peerConnStates}
      durationLabel={formatVoiceDuration(voiceDuration)}
      controls={renderVoiceControls('Raccrocher')}
      stageFocusKey={stageFocusKey}
      onStageFocus={setStageFocusKey}
      onAccept={acceptDmCall}
      onDecline={declineDmCall}
    />
  );

  useEffect(() => {
    if (!jumpAfterLoad || activeChannel?.id !== jumpAfterLoad.channelId || isLoadingMessages)
      return;
    if (!messages.some((m) => m.channelId === jumpAfterLoad.channelId)) return;
    setPendingJump({ id: jumpAfterLoad.id, highlight: 'flash' });
    setJumpAfterLoad(null);
  }, [jumpAfterLoad, activeChannel?.id, isLoadingMessages, messages]);

  /** Search result or pinned message: opens its channel if needed, then brings it on screen. */
  const jumpToChannelMessage = (channelId: string, messageId: string) => {
    // On phones, the panel covers the channel: close it
    if (!window.matchMedia('(min-width: 1024px)').matches) setMessagePanel(null);
    if (activeChannel?.id === channelId) {
      setPendingJump({ id: messageId, highlight: 'flash' });
      return;
    }
    const channel = activeServer?.channels?.find((c) => c.id === channelId);
    if (!activeServer || !channel) return;
    goToServer(activeServer, channel);
    setJumpAfterLoad({ channelId, id: messageId });
  };

  const toggleMessagePanel = (mode: MessagePanelMode) => {
    setIsMobileMembersOpen(false);
    setMessagePanel((prev) => (prev === mode ? null : mode));
  };

  useEffect(() => {
    if (!pendingJump) return;
    const el = document.getElementById(`message-${pendingJump.id}`);
    if (el) {
      setPendingJump(null);
      highlightMessage(el, pendingJump.highlight);
      return;
    }
    if (isLoadingOlder) return;
    if (hasOlderMessages) void loadOlderMessages();
    else {
      setPendingJump(null);
      toast.info(i18n.t('app.thisMessageWasDeleted'), i18n.t('app.messageNotFound'));
    }
  }, [pendingJump, messages, dmMessages, isLoadingOlder, hasOlderMessages]);

  // Floating button above the input bar: messages arrived further down
  const renderNewMessagesButton = () =>
    newMessagesBelow ? (
      <div className="relative h-0 z-20 shrink-0">
        <button
          type="button"
          onClick={jumpToNewMessages}
          className="absolute bottom-2 left-1/2 -translate-x-1/2 clip-chamfer-sm bg-[#00f59b] hover:bg-white text-black font-['Space_Grotesk'] font-bold text-xs uppercase tracking-wider px-4 py-1.5 transition-all neon-glow cursor-pointer flex items-center gap-1.5 whitespace-nowrap animate-in fade-in slide-in-from-bottom-2"
        >
          <ArrowDown className="w-3.5 h-3.5" />
          <span>{t('app.newMessages')}</span>
        </button>
      </div>
    ) : null;

  // A channel's history, typing indicator and input area: the same display for a text
  // channel and for a voice channel's chat (only one of them is mounted at a time: same refs).
  const renderChannelChat = () => (
    <MentionContext.Provider value={mentionDisplay}>
      {whileAway && activeChannel && whileAway.channelId === activeChannel.id && (
        <WhileAwayPanel
          summary={whileAway.summary}
          onJump={(id) => setPendingJump({ id, highlight: 'flash' })}
          onClose={() => setWhileAway(null)}
        />
      )}
      {/* Message history */}
      <div
        ref={messagesContainerRef}
        onScroll={handleChatScroll}
        className={`flex-1 min-h-0 ${reactionPickerTarget ? 'overflow-y-hidden' : 'overflow-y-auto'} chat-scrollbar px-2.5 pt-2 pb-1 sm:px-3 sm:pt-2.5 sm:pb-1.5 space-y-1 overscroll-contain`}
      >
        {/* Channel start banner (once the whole history is loaded) */}
        {hasOlderMessages ? (
          renderOlderMessagesLoader()
        ) : (
          <div className="border border-[#262a39] bg-[#1a1d29] p-3.5 mb-2 relative overflow-hidden">
            <div className="flex items-center gap-2 mb-2 font-mono text-xs text-[#00f59b]">
              <Sparkles className="w-4 h-4" />
              <span>{t('app.multimediaTransmissionTerminal')}</span>
            </div>
            <h3 className="font-['Space_Grotesk'] font-bold text-2xl uppercase text-white mb-1">
              {t('app.channel')}
              {activeChannel ? activeChannel.name : 'general'}
            </h3>
          </div>
        )}

        {isLoadingMessages && (
          <div className="text-center py-4 font-mono text-xs text-[#00f59b] animate-pulse">
            {t('app.loadingTransmissionHistory')}
          </div>
        )}

        {/* Actual message list (the previous channel's stay in memory until the new history arrives) */}
        {messages
          .filter((msg) => msg.channelId === activeChannel?.id)
          .map((msg) => {
            const isAuthor = user?.id === msg.authorId;
            // Message from a blocked user: hidden, can be shown on demand
            if (blockedIds.has(msg.authorId) && !revealedBlockedMessageIds.has(msg.id)) {
              return (
                <BlockedMessageRow
                  key={msg.id}
                  id={msg.id}
                  onReveal={() => setRevealedBlockedMessageIds((prev) => new Set(prev).add(msg.id))}
                />
              );
            }
            const canPin = activeChannel?.type === 'TEXT' && !msg.selfDestruct;
            return (
              <MessageRow
                key={msg.id}
                msg={msg}
                author={{
                  id: msg.authorId,
                  username: msg.author.username,
                  avatarUrl:
                    isAuthor && user?.avatarUrl
                      ? user.avatarUrl
                      : msg.author?.avatarUrl ||
                        activeServer?.members?.find((m) => m.userId === msg.authorId)?.user
                          ?.avatarUrl,
                }}
                currentUserId={user?.id}
                isOwn={isAuthor}
                isEditing={editingMessageId === msg.id}
                isSelectedForReaction={reactionPickerTarget?.messageId === msg.id}
                isDissolving={dissolvingMessageIds.has(msg.id)}
                isJammed={isCurrentDiscussionJammed}
                isMentioned={Boolean(user && msg.mentions?.includes(user.id))}
                isPinned={Boolean(msg.pinnedAt)}
                recentEmojis={recentEmojis}
                canEdit={isAuthor && !msg.poll && !msg.selfDestruct && !msg.arena}
                deleteTitle={t('app.deleteTheTransmission')}
                nameOf={mentionDisplay.nameOf}
                editMentions={{ nameOf: mentionDisplay.nameOf, candidates: mentionCandidates }}
                arena={
                  msg.arena ? (
                    <ArenaChallengeCard
                      messageId={msg.id}
                      channelId={msg.channelId}
                      arena={msg.arena}
                      currentUserId={user?.id || ''}
                    />
                  ) : undefined
                }
                scrollContainerRef={messagesContainerRef}
                openMenu={openMessageMenu}
                onOpenReactions={(anchorRect) =>
                  setReactionPickerTarget({ messageId: msg.id, isDm: false, anchorRect })
                }
                onToggleReaction={(emoji) => handleToggleChannelReaction(msg.id, emoji)}
                onReply={() => {
                  setReplyTarget(replyTargetOf(msg, msg.author.username));
                  // Focus during the touch: iOS Safari only opens the keyboard inside the gesture
                  messageInputRef.current?.focus({ preventScroll: true });
                  setTimeout(() => scrollToBottomChannel(true), 10);
                }}
                onEdit={() => setEditingMessageId(msg.id)}
                onSaveEdit={(content) => handleEditChannelMessage(msg, content)}
                onCancelEdit={stopEditing}
                onTogglePin={canPin ? () => handleTogglePin(msg) : undefined}
                onReport={
                  !isAuthor
                    ? () =>
                        setReportTarget({
                          targetType: 'MESSAGE',
                          messageId: msg.id,
                          username: msg.author.username,
                          preview: msg.content?.slice(0, 200) || msg.attachments?.[0]?.filename,
                        })
                    : undefined
                }
                onDelete={isAuthor || user?.isAdmin ? () => handleDeleteMessage(msg.id) : undefined}
                onOpenAuthor={() => openAuthorProfile(msg.authorId)}
                onAuthorContextMenu={(e) => openUserContextMenu(e, msg.author)}
                onScrollToReply={handleScrollToRepliedMessage}
                onOpenImage={setLightboxImage}
                onRevealSelfDestruct={() => handleRevealChannelMessage(msg.id)}
                onDissolved={() => {
                  setMessages((prev) => prev.filter((m) => m.id !== msg.id));
                  setDissolvingMessageIds((prev) => {
                    const next = new Set(prev);
                    next.delete(msg.id);
                    return next;
                  });
                }}
                onVotePoll={(optionIds, clear) => handleVoteChannelPoll(msg.id, optionIds, clear)}
              />
            );
          })}
        <div ref={messagesEndRef} />
      </div>

      {renderNewMessagesButton()}

      {/* Live typing indicator */}
      {typingAuthor && (
        <div className="px-3 sm:px-4 py-0.5 font-mono text-[10px] text-[#00f59b] flex items-center shrink-0 animate-pulse">
          <span>
            {t('app.incomingSignal')} {typingAuthor.toUpperCase()} {t('app.isTyping')}
          </span>
        </div>
      )}

      {/* Message input area or disconnection banner */}
      <div className="px-2 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))] sm:px-3 sm:pb-3 shrink-0">
        {activeServer && disconnectedServerInfo?.id === activeServer.id ? (
          <div className="border border-rose-500/50 bg-[#17141f] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-[0_0_24px_rgba(244,63,94,0.2)] animate-in fade-in slide-in-from-bottom-2">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 border border-rose-500/60 bg-rose-500/10 flex items-center justify-center shrink-0">
                <ShieldAlert className="w-5 h-5 text-rose-400 animate-pulse" />
              </div>
              <div className="min-w-0">
                <div className="font-['Space_Grotesk'] font-bold text-sm text-white flex items-center gap-2">
                  <span className="text-rose-400">{t('app.serverDissolved')}</span>
                  <span className="text-[10px] font-mono text-[#8e92a4]">
                    {t('app.spacePurged')}
                  </span>
                </div>
                <p className="font-mono text-xs text-[#a0a3b5] truncate sm:whitespace-normal">
                  {t('app.theSpace')}
                  {disconnectedServerInfo.name}
                  {t('app.wasPermanentlyDeletedByIts')}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setActiveServer(null);
                setActiveChannel(null);
                setIsFriendsView(true);
                setStoredNav({ type: 'friends' });
                setDisconnectedServerInfo(null);
              }}
              className="clip-chamfer-sm bg-rose-500 hover:bg-rose-400 text-black font-['Space_Grotesk'] font-bold text-xs uppercase px-4 py-2.5 transition-all shadow-[0_0_12px_rgba(244,63,94,0.3)] cursor-pointer shrink-0 flex items-center justify-center gap-2 touch-manipulation"
            >
              <span>{t('app.backToHome')}</span>
            </button>
          </div>
        ) : (
          <MessageComposer
            inputRef={messageInputRef}
            value={inputContent}
            onChange={handleInputChange}
            onSend={handleSendMessage}
            placeholderTarget={`#${activeChannel ? activeChannel.name : 'general'}`}
            isUploading={isUploading}
            slowmodeRemaining={slowmodeRemaining}
            emoticon={channelEmoticon}
            picker={{
              isOpen: isEmojiPickerOpen,
              tab: emojiPickerTab,
              setOpen: setIsEmojiPickerOpen,
              setTab: setEmojiPickerTab,
              onSelectEmoji: handleSelectEmoji,
              onSelectGif: handleSelectGif,
            }}
            slash={{
              isOpen: isChannelSlashMenuOpen,
              setOpen: setIsChannelSlashMenuOpen,
              filter: channelSlashFilter,
              commands: filteredChannelCommands,
              selectedIndex: channelSlashSelectedIndex,
              setSelectedIndex: setChannelSlashSelectedIndex,
              onSelect: handleSelectChannelSlashCommand,
            }}
            file={{
              selected: selectedFile,
              previewUrl: filePreviewUrl,
              inputRef: fileInputRef,
              onChoose: handleFileSelect,
              onRemove: removeSelectedFile,
            }}
            plusMenu={{
              isOpen: isChannelPlusMenuOpen,
              setOpen: setIsChannelPlusMenuOpen,
              ref: channelPlusMenuRef,
            }}
            onCreatePoll={() => {
              if (activeChannel) {
                setPollTarget({ type: 'channel', channelId: activeChannel.id });
                setIsCreatePollOpen(true);
              }
            }}
            onCreateArena={handleCreateArenaChallenge}
            selfDestructDuration={channelSelfDestructDuration}
            setSelfDestructDuration={setChannelSelfDestructDuration}
            replyTarget={replyTarget}
            onCancelReply={() => setReplyTarget(null)}
            onScrollToReply={handleScrollToRepliedMessage}
            findLastEditableId={() =>
              [...messages]
                .reverse()
                .find(
                  (m) =>
                    m.channelId === activeChannel?.id &&
                    m.authorId === user?.id &&
                    !m.poll &&
                    !m.selfDestruct &&
                    !m.arena,
                )?.id
            }
            onEditMessage={setEditingMessageId}
            mentions={{
              menu: mentionQuery ? (
                <MentionMenu
                  items={filteredMentions}
                  selectedIndex={mentionIndex}
                  onSelect={handleSelectMention}
                />
              ) : null,
              handleKeyDown: (e) => {
                if (!mentionQuery || filteredMentions.length === 0) return false;
                if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                  e.preventDefault();
                  const dir = e.key === 'ArrowDown' ? 1 : -1;
                  setMentionIndex(
                    (prev) => (prev + dir + filteredMentions.length) % filteredMentions.length,
                  );
                  return true;
                } else if (e.key === 'Enter' || e.key === 'Tab') {
                  e.preventDefault();
                  handleSelectMention(filteredMentions[mentionIndex] || filteredMentions[0]!);
                  return true;
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  setMentionQuery(null);
                  return true;
                }
                return false;
              },
              ranges: inputMentions,
              backdropRef: mentionBackdropRef,
            }}
          />
        )}
      </div>
    </MentionContext.Provider>
  );

  return (
    <div className="flex h-full h-[100dvh] max-h-[100dvh] w-full max-w-[100vw] overflow-hidden bg-[#181a24] text-[#e1e3e8] font-['Inter',sans-serif] select-none">
      <AuthModal isOpen={isAuthModalOpen} onClose={() => setIsAuthModalOpen(false)} />
      <WelcomeModal
        isOpen={isWelcomeModalOpen}
        onClose={handleCloseWelcomeModal}
        username={user?.username || ''}
      />
      <CreateServerModal
        isOpen={isCreateServerOpen}
        onClose={() => setIsCreateServerOpen(false)}
        onServerCreated={handleServerCreated}
      />
      <JoinServerModal
        isOpen={isJoinServerOpen}
        onClose={() => setIsJoinServerOpen(false)}
        onServerJoined={handleServerJoined}
      />
      <CreatePollModal
        isOpen={isCreatePollOpen}
        onClose={() => {
          setIsCreatePollOpen(false);
          setPollTarget(null);
        }}
        onSubmit={handleCreatePoll}
      />
      <InviteModal
        isOpen={isInviteModalOpen}
        server={activeServer}
        channel={inviteChannel}
        onClose={() => {
          setIsInviteModalOpen(false);
          setInviteChannel(null);
        }}
      />
      {pendingServerInvite && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/55 p-4 animate-modal-backdrop"
          onClick={handleRefuseServerInvite}
        >
          <div
            className="relative w-full max-w-md bg-[#1a1d29] border border-[#2c3144] p-8 shadow-2xl animate-modal-content"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-transparent via-[#00f59b] to-transparent shadow-[0_0_10px_#00f59b]" />
            <button
              onClick={handleRefuseServerInvite}
              className="absolute right-5 top-5 text-[#737686] hover:text-[#00f59b] transition cursor-pointer"
              title={t('common.close')}
            >
              <X className="w-5 h-5" />
            </button>

            <div className="mb-6">
              <div className="flex items-center gap-2 mb-2">
                <span className="w-2.5 h-2.5 rounded-full bg-[#00f59b] shadow-[0_0_8px_#00f59b] animate-pulse" />
                <span className="font-['Space_Grotesk'] font-bold text-sm tracking-wider text-[#8e92a4] uppercase">
                  {t('app.networkLinkIncomingInvitation')}
                </span>
              </div>
              <h2 className="text-2xl font-bold tracking-tight text-white font-['Space_Grotesk'] uppercase">
                {t('app.serverInvitation')}
              </h2>
              <p className="text-[#848796] text-xs mt-1 font-mono">
                // <span className="text-[#00f59b]">@{pendingServerInvite.invitedBy}</span>{' '}
                {t('app.invitesYouToJoinTheir')}
              </p>
            </div>

            <div className="mb-6 border border-[#2c3144] bg-[#14161f] p-4 font-mono">
              <div className="text-[11px] text-[#737686] uppercase tracking-wider mb-1">
                {t('app.targetServer')}
              </div>
              <div className="text-lg font-bold text-white font-['Space_Grotesk'] tracking-wide">
                {pendingServerInvite.serverName}
              </div>
              {pendingServerInvite.channelName && (
                <div className="text-xs text-[#8e92a4] mt-1 flex items-center gap-1.5">
                  <span className="text-[#00f59b]">#</span>
                  <span>{pendingServerInvite.channelName}</span>
                </div>
              )}
            </div>

            <div className="flex gap-3">
              <button
                type="button"
                onClick={handleRefuseServerInvite}
                disabled={isJoiningPendingInvite}
                className="flex-1 py-3 px-4 border border-[#2c3144] bg-[#14161f] text-[#8e92a4] hover:text-white hover:border-[#3e445b] font-mono text-xs font-semibold uppercase tracking-wider transition cursor-pointer disabled:opacity-50"
              >
                {t('app.decline')}
              </button>
              <button
                type="button"
                onClick={handleAcceptServerInvite}
                disabled={isJoiningPendingInvite}
                className="flex-1 py-3 px-4 bg-[#00f59b] hover:bg-[#00f59b]/90 text-black font-['Space_Grotesk'] text-xs font-bold uppercase tracking-wider transition shadow-[0_0_15px_rgba(var(--theme-color-rgb,0,245,155),0.3)] hover:shadow-[0_0_20px_rgba(var(--theme-color-rgb,0,245,155),0.5)] cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {isJoiningPendingInvite ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{t('app.connecting')}</span>
                  </>
                ) : (
                  <span>{t('app.acceptInvitation')}</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
      <ReactionPicker
        isOpen={reactionPickerTarget !== null}
        onClose={() => setReactionPickerTarget(null)}
        onSelectEmoji={handleSelectReactionEmoji}
        recentEmojis={recentEmojis}
        anchorRect={reactionPickerTarget?.anchorRect}
      />
      {helpTab && (
        <ShortcutsHelpModal
          initialTab={helpTab}
          onClose={() => setHelpTab(null)}
          onRepliesSeen={markRepliesSeen}
          screen={
            isFriendsView
              ? t('app.friends')
              : selectedDmFriend
                ? t('app.privateMessages')
                : activeServer
                  ? `${activeServer.name}${activeChannel ? ` › ${activeChannel.type === 'VOICE' ? '' : '#'}${activeChannel.name}` : ''}`
                  : t('app.home')
          }
        />
      )}
      {isCommandPaletteOpen && (
        <CommandPalette
          items={buildCommandItems()}
          onClose={() => setIsCommandPaletteOpen(false)}
        />
      )}
      <UserSettingsModal
        isOpen={isUserSettingsOpen}
        onClose={() => setIsUserSettingsOpen(false)}
        onOpenAdmin={() => setIsAdminDashboardOpen(true)}
        initialTab={userSettingsInitialTab}
        onMicTestChange={(testing) => {
          micTestingRef.current = testing;
          applyMicOpen();
        }}
      />
      <StealthUnlockModal
        isOpen={isStealthUnlockOpen}
        onClose={() => setIsStealthUnlockOpen(false)}
        onSuccess={() => {
          if (activeDiscussionId) {
            setJammedDiscussions((prev) => ({
              ...prev,
              [activeDiscussionId]: false,
            }));
            soundEffects.playAction();
            scrollToBottomActiveDiscussion(true);
          }
        }}
      />
      <StealthTerminal
        isOpen={isStealthTerminalOpen}
        onClose={() => setIsStealthTerminalOpen(false)}
      />
      {user?.isAdmin && (
        <AdminDashboard
          isOpen={isAdminDashboardOpen}
          onClose={() => setIsAdminDashboardOpen(false)}
          onRequireTwoFactor={() => {
            setIsAdminDashboardOpen(false);
            setUserSettingsInitialTab('account');
            setIsUserSettingsOpen(true);
          }}
        />
      )}
      {activeServer && isSteamCommonOpen && (
        <SteamCommonGamesModal
          server={activeServer}
          onClose={() => setIsSteamCommonOpen(false)}
          onOpenSettings={() => {
            setIsSteamCommonOpen(false);
            setUserSettingsInitialTab('steam');
            setIsUserSettingsOpen(true);
          }}
        />
      )}
      {activeServer && (
        <ServerSettingsModal
          isOpen={isServerSettingsOpen}
          server={activeServer}
          onClose={() => setIsServerSettingsOpen(false)}
          onServerUpdated={handleServerUpdated}
          onServerDeleted={handleServerDeleted}
          onServerLeft={handleServerLeft}
          onOpenMember={(member) => {
            // The member card (role, kick, ban) replaces the settings window
            setIsServerSettingsOpen(false);
            openMemberProfile(member);
          }}
        />
      )}
      {activeServer && channelToEdit && (
        <ChannelSettingsModal
          isOpen={!!channelToEdit}
          channel={channelToEdit}
          serverId={activeServer.id}
          canDelete={activeServer.ownerId === user?.id}
          onClose={() => setChannelToEdit(null)}
          onChannelUpdated={handleChannelUpdated}
          onChannelDeleted={handleChannelDeleted}
        />
      )}
      {activeServer && (
        <CreateChannelModal
          isOpen={isCreateChannelOpen}
          serverId={activeServer.id}
          defaultType={createChannelDefaultType}
          onClose={() => setIsCreateChannelOpen(false)}
          onChannelCreated={handleChannelCreated}
        />
      )}

      <ImageLightbox lightboxImage={lightboxImage} setLightboxImage={setLightboxImage} />
      <ExternalLinkModal />

      {/* Member action modal (add as friend / send a message) */}
      <ReportModal target={reportTarget} onClose={() => setReportTarget(null)} />
      <IncomingCallToast
        dmCall={dmCall}
        activeServer={activeServer}
        selectedDmFriend={selectedDmFriend}
        acceptDmCall={acceptDmCall}
        declineDmCall={declineDmCall}
      />
      <ScreenShareModal
        isOpen={isScreenShareModalOpen}
        onClose={() => setIsScreenShareModalOpen(false)}
        onStart={startScreenShare}
      />

      {contextMenu && <ContextMenu menu={contextMenu} onClose={closeContextMenu} />}

      <MemberProfileModal
        selectedMemberModal={selectedMemberModal}
        setSelectedMemberModal={setSelectedMemberModal}
        activeServer={activeServer}
        getPresenceInfo={getPresenceInfo}
        isModeratingMember={isModeratingMember}
        memberBanReason={memberBanReason}
        setMemberBanReason={setMemberBanReason}
        memberModConfirm={memberModConfirm}
        setMemberModConfirm={setMemberModConfirm}
        runMemberModeration={runMemberModeration}
        loadFriendsList={loadFriendsList}
        selectDmFriend={selectDmFriend}
        setReportTarget={setReportTarget}
        isDmOpenWith={(id) => selectedDmFriend?.id === id}
        onOpenServer={(serverId) => {
          const server = servers.find((sv) => sv.id === serverId);
          if (!server) return;
          setIsFriendsView(false);
          setSelectedDmFriend(null);
          setDisconnectedServerInfo(null);
          setDisconnectedDmFriendId(null);
          setActiveServer(server);
          const firstCh = server.channels?.[0] ?? null;
          setActiveChannel(firstCh);
          setStoredNav({ type: 'server', serverId: server.id, channelId: firstCh?.id });
        }}
        onOpenProfile={(target) => openUserProfile(target)}
      />

      {/* Remote WebRTC audio players to hear the other participants */}
      {Object.entries(remoteAudioStreams).map(([peerUserId, stream]) => (
        <RemoteAudioPlayer
          key={peerUserId}
          stream={stream}
          isDeafened={isDeafened}
          volume={voiceSettings.outputVolume}
          sinkId={voiceSettings.selectedOutputId}
          onSpeakingChange={
            peerUserId.endsWith(SCREEN_AUDIO_SUFFIX)
              ? undefined
              : (speaking) => {
                  setSpeakingUsers((prev) => {
                    if (speaking && !prev.has(peerUserId)) {
                      const next = new Set(prev);
                      next.add(peerUserId);
                      return next;
                    } else if (!speaking && prev.has(peerUserId)) {
                      const next = new Set(prev);
                      next.delete(peerUserId);
                      return next;
                    }
                    return prev;
                  });
                }
          }
        />
      ))}

      {/* Dark backdrop on mobile when the navigation panel is open */}
      {isMobileNavOpen && (
        <div
          data-drawer-backdrop="nav"
          onClick={() => setIsMobileNavOpen(false)}
          className="fixed inset-0 z-40 bg-black/75 backdrop-blur-xs md:hidden animate-in fade-in duration-200"
          aria-hidden="true"
        />
      )}

      {/* Navigation container (left rail + channels/DMs): sliding drawer on mobile, static bars on desktop */}
      <div
        data-drawer="nav"
        className={`fixed inset-y-0 left-0 z-50 flex h-full shrink-0 max-w-[92vw] transition-transform duration-300 ease-in-out md:relative md:inset-auto md:max-w-none md:transform-none ${
          isUserStatusCardOpen ? 'md:z-[60]' : 'md:z-20'
        } ${isMobileNavOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full md:translate-x-0'}`}
      >
        <ServerRail
          servers={servers}
          activeServerId={activeServer?.id ?? null}
          voiceServerId={activeVoiceChannel ? (activeVoiceServer?.id ?? null) : null}
          isHomeActive={
            isFriendsView ||
            (!activeServer && !selectedDmFriend && isServersLoaded && servers.length === 0)
          }
          selectedDmFriendId={selectedDmFriend?.id ?? null}
          unreadUsers={unreadUsers}
          newAcceptedFriends={newAcceptedFriends}
          unreadServers={unreadServers}
          pendingIncomingCount={pendingIncomingCount}
          showServerActions={!!user}
          isAdmin={!!user?.isAdmin}
          adminOpenReports={adminOpenReports}
          unreadFeedbackReplies={unreadFeedbackReplies}
          onHome={() => {
            setSelectedDmFriend(null);
            setIsFriendsView(true);
            setActiveServer(null);
            setActiveChannel(null);
            setIsMobileNavOpen(false);
            setStoredNav({ type: 'friends' });
          }}
          onOpenNewFriend={(friend) => {
            setNewAcceptedFriends((prev) => prev.filter((f) => f.id !== friend.id));
            selectDmFriend(friend);
          }}
          onOpenDm={selectDmFriend}
          onOpenServer={openServer}
          onServerContextMenu={openServerContextMenu}
          onOpenAdmin={() => setIsAdminDashboardOpen(true)}
          onCreateServer={() => setIsCreateServerOpen(true)}
          onOpenHelp={setHelpTab}
        />

        {/* 2. Channel panel (resizable from 220px to 350px, saved locally) */}
        <aside
          ref={secondarySidebarRef}
          style={
            {
              '--sidebar-width': `${sidebarWidth}px`,
            } as React.CSSProperties
          }
          className={`w-[calc(92vw-72px)] sm:w-72 md:w-[var(--sidebar-width)] md:min-w-[220px] md:max-w-[350px] bg-[#151821] border-r border-[#262a39] flex flex-col shrink-0 relative transition-[width] ${
            isResizingSidebar ? 'transition-none duration-0 select-none' : 'duration-150 ease-out'
          } ${isUserStatusCardOpen ? 'z-[60]' : 'z-20'}`}
        >
          <ChannelPanelHeader
            activeServer={activeServer}
            isOwner={!!activeServer && user?.id === activeServer.ownerId}
            isServerDeleted={!!activeServer && disconnectedServerInfo?.id === activeServer.id}
            isConnected={isConnected}
            steamEnabled={!!steamMe?.enabled}
            onInvite={() => setIsInviteModalOpen(true)}
            onOpenServerSettings={() => setIsServerSettingsOpen(true)}
            onOpenSteamCommon={() => setIsSteamCommonOpen(true)}
            onCreateChannel={() => setIsCreateChannelOpen(true)}
            onCloseMobileNav={() => setIsMobileNavOpen(false)}
          />

          <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
            {!activeServer &&
            (isFriendsView ||
              selectedDmFriend ||
              (isServersLoaded && servers.length === 0) ||
              getStoredNav()?.type !== 'server') ? (
              <DmSidebar
                isFriendsView={isFriendsView}
                selectedDmFriendId={selectedDmFriend?.id ?? null}
                contacts={activeDmContacts}
                friendsList={friendsList}
                unreadDms={unreadDms}
                hasUnreadDms={Object.values(unreadDms).some((c) => c > 0)}
                deletedContactIds={deletedContactIds}
                disconnectedDmFriendId={disconnectedDmFriendId}
                newBadgeFriendIds={newBadgeFriendIds}
                servers={servers}
                unreadServers={unreadServers}
                getPresenceInfo={getPresenceInfo}
                onOpenFriends={() => {
                  setSelectedDmFriend(null);
                  setIsFriendsView(true);
                  setActiveServer(null);
                  setActiveChannel(null);
                  setDisconnectedDmFriendId(null);
                  setIsMobileNavOpen(false);
                  setStoredNav({ type: 'friends' });
                }}
                onSelectContact={selectDmFriend}
                onContactContextMenu={openDmContactContextMenu}
                onPurgeConversation={handlePurgeDmConversation}
                onHideConversation={handleHideDmConversation}
                onSelectServer={(s) => {
                  setIsFriendsView(false);
                  setSelectedDmFriend(null);
                  setActiveServer(s);
                  const firstCh =
                    s.channels && s.channels.length > 0 ? (s.channels[0] ?? null) : null;
                  setActiveChannel(firstCh);
                  setStoredNav({ type: 'server', serverId: s.id, channelId: firstCh?.id });
                }}
              />
            ) : !activeServer ? (
              <div className="p-4 space-y-3 font-mono text-xs text-[#5a5d70] animate-pulse">
                {t('app.loadingChannels')}
              </div>
            ) : null}

            {activeServer && (
              <ServerChannelList
                server={activeServer}
                canManage={canManageChannels}
                activeChannelId={activeChannel?.id ?? null}
                voiceChannelId={activeVoiceChannel?.id ?? null}
                unreadChannels={unreadChannels}
                musicActivity={musicActivity}
                voiceParticipants={voiceParticipants}
                speakingUsers={speakingUsers}
                selfId={user?.id}
                self={{ isMuted, isDeafened, isScreenSharing, isVideoEnabled }}
                voiceChatUnread={voiceChatUnread}
                voiceDurationLabel={formatVoiceDuration(voiceDuration)}
                onCreateChannel={(type) => {
                  setCreateChannelDefaultType(type);
                  setIsCreateChannelOpen(true);
                }}
                onSelectTextChannel={(channel) => {
                  setActiveChannel(channel);
                  setIsMobileNavOpen(false);
                  setStoredNav({
                    type: 'server',
                    serverId: activeServer.id,
                    channelId: channel.id,
                  });
                }}
                onJoinVoice={(channel) => {
                  handleJoinVoiceChannel(channel);
                  setIsMobileNavOpen(false);
                }}
                onOpenVoiceChat={(channel) => {
                  setActiveChannel(channel);
                  setIsVoiceChatOpen(true);
                  setStoredNav({
                    type: 'server',
                    serverId: activeServer.id,
                    channelId: channel.id,
                  });
                }}
                onInvite={(channel) => {
                  setInviteChannel(channel);
                  setIsInviteModalOpen(true);
                }}
                onEditChannel={setChannelToEdit}
                onChannelContextMenu={(e, channel) =>
                  openChannelContextMenu(e, channel, canManageChannels)
                }
                onParticipantContextMenu={openParticipantContextMenu}
              />
            )}
          </div>

          <VoiceStatusPanel
            activeVoiceChannel={activeVoiceChannel}
            activeVoiceServer={activeVoiceServer}
            activeServer={activeServer}
            dmCall={dmCall}
            isVideoEnabled={isVideoEnabled}
            isScreenSharing={isScreenSharing}
            toggleVideo={toggleVideo}
            toggleScreenShare={toggleScreenShare}
            handleLeaveVoiceChannel={handleLeaveVoiceChannel}
            selectDmFriend={selectDmFriend}
            setActiveChannel={setActiveChannel}
          />

          <UserPanel
            activeVoiceChannel={activeVoiceChannel}
            isMuted={isMuted}
            isDeafened={isDeafened}
            toggleMute={toggleMute}
            toggleDeafen={toggleDeafen}
            myStatus={myStatus}
            statusExpiresAt={statusExpiresAt}
            handleUpdateMyStatus={handleUpdateMyStatus}
            isUserStatusCardOpen={isUserStatusCardOpen}
            setIsUserStatusCardOpen={setIsUserStatusCardOpen}
            networkPing={networkPing}
            setIsAuthModalOpen={setIsAuthModalOpen}
            setIsUserSettingsOpen={setIsUserSettingsOpen}
            setUserSettingsInitialTab={setUserSettingsInitialTab}
          />
        </aside>

        {/* Resize handle (desktop only) */}
        <div
          onMouseDown={isUserStatusCardOpen ? undefined : handleStartResizeSidebar}
          onDoubleClick={isUserStatusCardOpen ? undefined : handleResetSidebarWidth}
          className={`hidden md:flex absolute -right-1.5 top-0 bottom-0 w-3 items-center justify-center group/resizer touch-none ${
            isUserStatusCardOpen ? 'pointer-events-none z-10' : 'cursor-col-resize z-30'
          } ${isResizingSidebar ? 'select-none pointer-events-auto' : ''}`}
        >
          <div
            className={`w-[2px] h-full transition-colors duration-150 ${
              isResizingSidebar
                ? 'bg-[#00f59b] shadow-[0_0_12px_#00f59b]'
                : isUserStatusCardOpen
                  ? 'bg-transparent'
                  : 'bg-transparent group-hover/resizer:bg-[#00f59b]/50 group-hover/resizer:shadow-[0_0_8px_rgba(var(--theme-color-rgb,0,245,155),0.4)]'
            }`}
          />
        </div>
      </div>

      {/* 3. Center area: chat, or a welcome screen if there is no server */}
      <main className="flex-1 flex flex-col min-w-0 min-h-0 h-full max-h-full bg-[#181a24] overflow-hidden relative shadow-[-6px_0_18px_rgba(0,0,0,0.5)] z-10">
        {!activeServer &&
        !isFriendsView &&
        !selectedDmFriend &&
        !isServersLoaded &&
        getStoredNav()?.type === 'server' ? (
          /* Waiting for the server sync (avoids any flash of the friends view) */
          <div className="flex-1 flex flex-col items-center justify-center font-mono text-xs text-[#00f59b] bg-[#141620] gap-3 select-none">
            <Loader2 className="w-8 h-8 animate-spin text-[#00f59b]" />
            <span className="tracking-widest uppercase">{t('app.loadingTheTerminal')}</span>
          </div>
        ) : !activeServer ? (
          selectedDmFriend ? (
            /* PRIVATE CHAT VIEW (DIRECT MESSAGE) */
            <div className="flex-1 flex flex-col min-w-0 min-h-0 h-full max-h-full bg-[#141620] relative overflow-hidden">
              {/* Private chat header */}
              <header className="h-14 px-4 sm:px-6 flex items-center justify-between border-b border-[#262a39] bg-[#161822] shrink-0">
                <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => setIsMobileNavOpen(true)}
                    className="md:hidden w-11 h-11 flex items-center justify-center -ml-1 text-[#8e92a4] hover:text-[#00f59b] hover:bg-[#1a1d29] transition cursor-pointer touch-manipulation"
                    title={t('app.openTheNavigationMenu')}
                  >
                    <Menu className="w-5 h-5" />
                  </button>
                  <div className="relative shrink-0">
                    {selectedDmFriend.avatarUrl ? (
                      <img
                        src={getAvatarUrl(selectedDmFriend.avatarUrl)}
                        alt={selectedDmFriend.username}
                        className="w-8 h-8 rounded-full object-cover border border-[#00f59b]/50"
                      />
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-[#181a26] border border-[#00f59b]/50 flex items-center justify-center font-bold text-xs text-[#00f59b]">
                        {selectedDmFriend.username.charAt(0).toUpperCase()}
                      </div>
                    )}
                    <AvatarFrame userId={selectedDmFriend.id} />
                    {(() => {
                      const dmPresence = getPresenceInfo(selectedDmFriend.id);
                      const isSelectedDmDeleted = Boolean(
                        deletedContactIds.has(selectedDmFriend.id) ||
                        (disconnectedDmFriendId === selectedDmFriend.id &&
                          !friendsList.some((f) => f.friend.id === selectedDmFriend.id)),
                      );
                      return isSelectedDmDeleted ? (
                        <span
                          className="absolute -bottom-1 -right-1 w-3.5 h-3.5 rounded-full bg-[#181a26] border border-rose-500/80 flex items-center justify-center text-rose-400 shadow-[0_0_8px_#f43f5e]"
                          title={t('app.signalLostAccountNotFound')}
                        >
                          <WifiOff className="w-2 h-2 text-rose-400" />
                        </span>
                      ) : (
                        <span
                          className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border border-[#161822] ${dmPresence.dotBg}`}
                          title={dmPresence.label}
                        />
                      );
                    })()}
                  </div>

                  <div className="min-w-0 truncate">
                    {(() => {
                      const isSelectedDmDeleted = Boolean(
                        deletedContactIds.has(selectedDmFriend.id) ||
                        (disconnectedDmFriendId === selectedDmFriend.id &&
                          !friendsList.some((f) => f.friend.id === selectedDmFriend.id)),
                      );
                      return (
                        <>
                          <h2 className="font-['Space_Grotesk'] font-bold text-sm text-white uppercase tracking-wide flex items-center gap-2 truncate">
                            <span
                              className={isSelectedDmDeleted ? 'line-through text-[#8e92a4]' : ''}
                            >
                              {selectedDmFriend.username}
                            </span>
                            <span className="font-mono text-xs text-[#717486]">
                              #{selectedDmFriend.discriminator}
                            </span>
                          </h2>
                          {isSelectedDmDeleted ? (
                            <p className="font-mono text-[10px] text-rose-400 flex items-center gap-1.5 animate-pulse">
                              <WifiOff className="w-3 h-3 text-rose-400 shrink-0" />
                              <span>{t('app.networkDisconnectUserNotFound')}</span>
                            </p>
                          ) : (
                            (() => {
                              const dmPresence = getPresenceInfo(selectedDmFriend.id);
                              return (
                                <p className={`font-mono text-[10px] ${dmPresence.textCol}`}>
                                  {dmPresence.code}
                                </p>
                              );
                            })()
                          )}
                        </>
                      );
                    })()}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {deletedContactIds.has(selectedDmFriend.id) ||
                  (disconnectedDmFriendId === selectedDmFriend.id &&
                    !friendsList.some((f) => f.friend.id === selectedDmFriend.id)) ? (
                    <button
                      type="button"
                      onClick={() => handlePurgeDmConversation(selectedDmFriend.id)}
                      className="flex items-center justify-center gap-1.5 px-3 py-1.5 border border-rose-500/60 hover:border-rose-400 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 hover:text-white font-mono text-xs font-bold transition cursor-pointer"
                      title={t('app.purgeTheConversationFromThe')}
                    >
                      <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                      <span className="hidden sm:inline">{t('app.purgeTheConversation2')}</span>
                    </button>
                  ) : (
                    <>
                      {!friendsList.some(
                        (f) => f.friend.id === selectedDmFriend.id && f.status === 'ACCEPTED',
                      ) && (
                        <Tooltip position="bottom" content={t('app.hideTheConversationOnlyFor')}>
                          <button
                            type="button"
                            onClick={() => handleHideDmConversation(selectedDmFriend.id)}
                            className="flex items-center justify-center gap-1.5 w-10 h-10 sm:w-auto sm:h-auto px-0 sm:px-3 sm:py-1.5 border border-[#2e3449] hover:border-[#404660] bg-[#1a1d29] hover:bg-[#202534] text-[#a0a3b5] hover:text-white font-mono text-xs font-bold transition cursor-pointer touch-manipulation"
                          >
                            <EyeOff className="w-3.5 h-3.5" />
                            <span className="hidden xl:inline whitespace-nowrap">
                              {t('app.hide')}
                            </span>
                          </button>
                        </Tooltip>
                      )}
                      {!blockedIds.has(selectedDmFriend.id) && (
                        <Tooltip
                          position="bottom"
                          content={t('app.block2', { username: selectedDmFriend.username })}
                        >
                          <button
                            type="button"
                            onClick={() => blockUser(selectedDmFriend)}
                            className="flex items-center justify-center gap-1.5 w-10 h-10 sm:w-auto sm:h-auto px-0 sm:px-3 sm:py-1.5 border border-[#2e3449] hover:border-rose-500 bg-[#1a1d29] hover:bg-rose-500/10 text-[#a0a3b5] hover:text-rose-400 font-mono text-xs font-bold transition cursor-pointer touch-manipulation"
                          >
                            <Ban className="w-3.5 h-3.5 text-rose-400" />
                            <span className="hidden xl:inline whitespace-nowrap">
                              {t('app.block3')}
                            </span>
                          </button>
                        </Tooltip>
                      )}
                      <button
                        type="button"
                        onClick={toggleJam}
                        className={`lg:hidden flex items-center justify-center w-10 h-10 border border-[#2e3449] hover:border-[#00f59b] bg-[#1a1d29] hover:bg-[#00f59b]/10 text-[#a0a3b5] hover:text-[#00f59b] transition cursor-pointer touch-manipulation ${isCurrentDiscussionJammed ? 'text-[#00f59b] border-[#00f59b]/50 bg-[#00f59b]/10' : ''}`}
                        title={
                          isCurrentDiscussionJammed
                            ? t('app.showTheConversationStealthKey')
                            : t('app.scrambleTheConversation')
                        }
                      >
                        <ShieldAlert
                          className={`w-3.5 h-3.5 ${isCurrentDiscussionJammed ? 'text-[#00f59b]' : ''}`}
                        />
                      </button>
                      <Tooltip position="bottom" content={t('app.voiceCall')}>
                        <button
                          type="button"
                          onClick={() => startDmCall(selectedDmFriend, false)}
                          disabled={!!dmCall}
                          className="flex items-center justify-center gap-1.5 w-10 h-10 sm:w-auto sm:h-auto px-0 sm:px-3 sm:py-1.5 border border-[#2e3449] hover:border-[#00f59b] bg-[#1a1d29] hover:bg-[#00f59b]/10 text-[#a0a3b5] hover:text-[#00f59b] font-mono text-xs font-bold transition cursor-pointer touch-manipulation disabled:opacity-40 disabled:pointer-events-none"
                        >
                          <Phone className="w-3.5 h-3.5 text-[#00f59b]" />
                          <span className="hidden xl:inline whitespace-nowrap">
                            {t('app.voiceCall2')}
                          </span>
                        </button>
                      </Tooltip>
                      <Tooltip position="bottom" content={t('app.videoCall')}>
                        <button
                          type="button"
                          onClick={() => startDmCall(selectedDmFriend, true)}
                          disabled={!!dmCall}
                          className="flex items-center justify-center gap-1.5 w-10 h-10 sm:w-auto sm:h-auto px-0 sm:px-3 sm:py-1.5 border border-[#2e3449] hover:border-[#00f59b] bg-[#1a1d29] hover:bg-[#00f59b]/10 text-[#a0a3b5] hover:text-[#00f59b] font-mono text-xs font-bold transition cursor-pointer touch-manipulation disabled:opacity-40 disabled:pointer-events-none"
                        >
                          <Video className="w-3.5 h-3.5 text-[#00f59b]" />
                          <span className="hidden xl:inline whitespace-nowrap">
                            {t('app.videoCall2')}
                          </span>
                        </button>
                      </Tooltip>
                    </>
                  )}
                </div>
              </header>

              {/* Private call with this friend: ringing, incoming call or answered call */}
              {dmCall && dmCall.peer.id === selectedDmFriend.id && renderDmCallPanel(dmCall)}

              {/* Private message area */}
              <div
                ref={dmContainerRef}
                onScroll={handleChatScroll}
                className={`flex-1 min-h-0 ${reactionPickerTarget ? 'overflow-y-hidden' : 'overflow-y-auto'} chat-scrollbar px-2.5 pt-2 pb-1 sm:px-3 sm:pt-2.5 sm:pb-1.5 space-y-1 overscroll-contain`}
              >
                {/* Private conversation start banner (once the whole history is loaded) */}
                {hasOlderMessages ? (
                  renderOlderMessagesLoader()
                ) : (
                  <div className="border border-[#262a39] bg-[#1a1d29] p-3.5 mb-2 relative overflow-hidden">
                    <div className="flex items-center gap-2 mb-2 font-mono text-xs text-[#00f59b]">
                      <Sparkles className="w-4 h-4" />
                      <span>{t('app.directPrivateLink')}</span>
                    </div>
                    <h3 className="font-['Space_Grotesk'] font-bold text-2xl uppercase text-white mb-1 flex items-center gap-2">
                      <span>@{selectedDmFriend.username.toUpperCase()}</span>
                      <span className="text-sm font-mono text-[#717486] font-normal">
                        #{selectedDmFriend.discriminator}
                      </span>
                    </h3>
                    <p className="text-xs text-[#8a8d9f] font-mono">
                      {t('app.startOfYourPrivateTransmission')}
                      {selectedDmFriend.username}#{selectedDmFriend.discriminator}
                      {t('app.yourMessagesAreEncryptedIn')}
                    </p>
                  </div>
                )}

                {!isLoadingDmMessages && (dmMessages[selectedDmFriend.id] || []).length === 0 && (
                  <div className="py-12 flex flex-col items-center justify-center text-center space-y-3 border border-dashed border-[#262a39] bg-[#141622]/40 rounded-sm p-8 my-4">
                    <div className="w-12 h-12 rounded-full bg-[#1e2232] border border-[#2c3144] flex items-center justify-center text-[#00f59b]">
                      <Radio className="w-5 h-5 animate-pulse" />
                    </div>
                    <div>
                      <p className="font-['Space_Grotesk'] font-bold text-sm uppercase text-white tracking-wider">
                        {t('app.channelWaitingForTransmission')}
                      </p>
                      <p className="text-xs font-mono text-[#717486] mt-1 max-w-sm">
                        {t('app.sendAFirstMessageTo')}{' '}
                        <span className="text-[#00f59b]">@{selectedDmFriend.username}</span>{' '}
                        {t('app.toStartTheConversation')}
                      </p>
                    </div>
                  </div>
                )}

                {isLoadingDmMessages && (dmMessages[selectedDmFriend.id] || []).length === 0 ? (
                  <div className="flex items-center justify-center py-12 text-[#00f59b]">
                    <Loader2 className="w-6 h-6 animate-spin" />
                  </div>
                ) : (
                  (dmMessages[selectedDmFriend.id] || []).map((msg) => {
                    if (msg.callEvent) {
                      return (
                        <DmCallEventRow
                          key={msg.id}
                          msg={msg}
                          event={msg.callEvent}
                          selfId={user?.id}
                          peerName={selectedDmFriend.username}
                          canCallBack={!dmCall}
                          onCallBack={(video) => startDmCall(selectedDmFriend, video)}
                          onDismiss={() => handleDeleteDmMessage(msg.id)}
                        />
                      );
                    }
                    const isMine = msg.senderId === user?.id;
                    return (
                      <MessageRow
                        key={msg.id}
                        msg={msg}
                        author={{
                          id: msg.senderId,
                          username: msg.sender.username,
                          avatarUrl:
                            isMine && user?.avatarUrl ? user.avatarUrl : msg.sender.avatarUrl,
                        }}
                        currentUserId={user?.id}
                        isOwn={isMine}
                        isEditing={editingMessageId === msg.id}
                        isSelectedForReaction={reactionPickerTarget?.messageId === msg.id}
                        isDissolving={dissolvingMessageIds.has(msg.id)}
                        isJammed={isCurrentDiscussionJammed}
                        isDirect
                        recentEmojis={recentEmojis}
                        canEdit={isMine && !msg.poll && !msg.selfDestruct}
                        deleteTitle={t('app.deleteThePrivateMessage')}
                        nameOf={mentionDisplay.nameOf}
                        scrollContainerRef={dmContainerRef}
                        openMenu={openMessageMenu}
                        onOpenReactions={(anchorRect) =>
                          setReactionPickerTarget({ messageId: msg.id, isDm: true, anchorRect })
                        }
                        onToggleReaction={(emoji) => handleToggleDmReaction(msg.id, emoji)}
                        onReply={() => {
                          setDmReplyTarget(replyTargetOf(msg, msg.sender.username));
                          // Focus during the touch: iOS Safari only opens the keyboard inside the gesture
                          dmMessageInputRef.current?.focus({ preventScroll: true });
                          setTimeout(() => scrollToBottomDm(true), 10);
                        }}
                        onEdit={() => setEditingMessageId(msg.id)}
                        onSaveEdit={(content) => handleEditDmMessage(msg, content)}
                        onCancelEdit={stopEditing}
                        onReport={
                          !isMine
                            ? () =>
                                setReportTarget({
                                  targetType: 'DM',
                                  messageId: msg.id,
                                  username: msg.sender.username,
                                  preview:
                                    msg.content?.slice(0, 200) || msg.attachments?.[0]?.filename,
                                })
                            : undefined
                        }
                        onDelete={isMine ? () => handleDeleteDmMessage(msg.id) : undefined}
                        onOpenAuthor={() => openUserProfile(msg.sender)}
                        onScrollToReply={handleScrollToRepliedMessage}
                        onOpenImage={setLightboxImage}
                        onRevealSelfDestruct={() => handleRevealDmMessage(msg.id)}
                        onDissolved={() => {
                          setDmMessages((prev) => {
                            const next = { ...prev };
                            for (const [key, list] of Object.entries(next)) {
                              next[key] = list.filter((m) => m.id !== msg.id);
                            }
                            return next;
                          });
                          setDissolvingMessageIds((prev) => {
                            const next = new Set(prev);
                            next.delete(msg.id);
                            return next;
                          });
                        }}
                        onVotePoll={(optionIds, clear) =>
                          handleVoteDmPoll(msg.id, optionIds, clear)
                        }
                      />
                    );
                  })
                )}
                <div ref={dmEndRef} />
              </div>

              {renderNewMessagesButton()}

              {/* Friend's typing indicator */}
              {isDmTyping[selectedDmFriend.id] && (
                <div className="px-3 sm:px-4 py-0.5 text-[10px] font-mono text-[#00f59b] flex items-center gap-1.5 animate-pulse shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#00f59b]" />
                  <span>
                    {selectedDmFriend.username} {t('app.isTyping2')}
                  </span>
                </div>
              )}

              {/* DM input area or disconnection banner */}
              <div className="px-2 pb-[calc(0.5rem+env(safe-area-inset-bottom,0px))] sm:px-3 sm:pb-3 shrink-0">
                {deletedContactIds.has(selectedDmFriend.id) ||
                (disconnectedDmFriendId === selectedDmFriend.id &&
                  !friendsList.some((f) => f.friend.id === selectedDmFriend.id)) ? (
                  <div className="border border-rose-500/50 bg-[#17141f] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-[0_0_24px_rgba(244,63,94,0.2)] animate-in fade-in slide-in-from-bottom-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 border border-rose-500/60 bg-rose-500/10 flex items-center justify-center shrink-0">
                        <WifiOff className="w-5 h-5 text-rose-400 animate-pulse" />
                      </div>
                      <div className="min-w-0">
                        <div className="font-['Space_Grotesk'] font-bold text-sm text-white flex items-center gap-2">
                          <span className="text-rose-400">{t('app.userNotFound2')}</span>
                          <span className="text-[10px] font-mono text-[#8e92a4]">
                            {t('app.accountDeleted2')}
                          </span>
                        </div>
                        <p className="font-mono text-xs text-[#a0a3b5] truncate sm:whitespace-normal">
                          {t('app.thisUserNoLongerExists')}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedDmFriend(null);
                          setIsFriendsView(true);
                          setStoredNav({ type: 'friends' });
                          setDisconnectedDmFriendId(null);
                        }}
                        className="px-3.5 py-2.5 border border-[#2e3449] hover:border-[#404660] text-[#a0a3b5] hover:text-white font-mono text-xs uppercase transition cursor-pointer"
                      >
                        <span>{t('app.back')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePurgeDmConversation(selectedDmFriend.id)}
                        className="clip-chamfer-sm bg-rose-500 hover:bg-rose-400 text-black font-['Space_Grotesk'] font-bold text-xs uppercase px-4 py-2.5 transition-all shadow-[0_0_12px_rgba(244,63,94,0.3)] cursor-pointer shrink-0 flex items-center justify-center gap-2 touch-manipulation"
                      >
                        <Trash2 className="w-3.5 h-3.5 text-black" />
                        <span>{t('app.purgeTheConversation3')}</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <MessageComposer
                    inputRef={dmMessageInputRef}
                    value={dmInputContent}
                    onChange={(e) => {
                      handleDmInputChange(e.target.value);
                      dmEmoticon.update(
                        e.target.value,
                        e.target.selectionStart ?? e.target.value.length,
                      );
                    }}
                    onSend={handleSendDirectMessage}
                    placeholderTarget={`@${selectedDmFriend.username.toUpperCase()}`}
                    isUploading={isDmUploading}
                    emoticon={dmEmoticon}
                    picker={{
                      isOpen: isDmEmojiPickerOpen,
                      tab: dmEmojiPickerTab,
                      setOpen: setIsDmEmojiPickerOpen,
                      setTab: setDmEmojiPickerTab,
                      onSelectEmoji: handleSelectDmEmoji,
                      onSelectGif: handleSelectDmGif,
                    }}
                    slash={{
                      isOpen: isDmSlashMenuOpen,
                      setOpen: setIsDmSlashMenuOpen,
                      filter: dmSlashFilter,
                      commands: filteredDmCommands,
                      selectedIndex: dmSlashSelectedIndex,
                      setSelectedIndex: setDmSlashSelectedIndex,
                      onSelect: handleSelectDmSlashCommand,
                      isDm: true,
                    }}
                    file={{
                      selected: dmSelectedFile,
                      previewUrl: dmFilePreviewUrl,
                      inputRef: dmFileInputRef,
                      onChoose: handleDmFileSelect,
                      onRemove: removeSelectedDmFile,
                    }}
                    plusMenu={{
                      isOpen: isDmPlusMenuOpen,
                      setOpen: setIsDmPlusMenuOpen,
                      ref: dmPlusMenuRef,
                    }}
                    onCreatePoll={() => {
                      if (selectedDmFriend) {
                        setPollTarget({ type: 'dm', recipientId: selectedDmFriend.id });
                        setIsCreatePollOpen(true);
                      }
                    }}
                    selfDestructDuration={dmSelfDestructDuration}
                    setSelfDestructDuration={setDmSelfDestructDuration}
                    replyTarget={dmReplyTarget}
                    onCancelReply={() => setDmReplyTarget(null)}
                    onScrollToReply={handleScrollToRepliedMessage}
                    findLastEditableId={() =>
                      [...(dmMessages[selectedDmFriend.id] || [])]
                        .reverse()
                        .find(
                          (m) =>
                            m.senderId === user?.id && !m.callEvent && !m.poll && !m.selfDestruct,
                        )?.id
                    }
                    onEditMessage={setEditingMessageId}
                    blockedNotice={
                      dmPermission?.friendId === selectedDmFriend.id && !dmPermission.canMessage ? (
                        /* Banner: private messaging impossible (not confirmed friends, no shared server, or blocked) */
                        <div className="border border-[#2e3449] border-t-amber-400/60 bg-[#141622] px-3 sm:px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-3 text-xs font-mono animate-in fade-in duration-150">
                          <div className="flex items-start sm:items-center gap-2 min-w-0 flex-1">
                            <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5 sm:mt-0" />
                            {dmPermission.blockedByMe ? (
                              <span className="text-[#a0a3b2]">
                                {t('app.youBlocked')}{' '}
                                <span className="text-[#00f59b] font-bold">
                                  @{selectedDmFriend.username}
                                </span>
                                {t('app.unblockThemToChatAgain')}
                              </span>
                            ) : dmPermission.friendshipStatus === 'BLOCKED' ? (
                              <span className="text-[#a0a3b2]">
                                {t('app.privateMessagesWith')}{' '}
                                <span className="text-[#00f59b] font-bold">
                                  @{selectedDmFriend.username}
                                </span>{' '}
                                {t('app.areNotAvailable')}
                              </span>
                            ) : dmPermission.friendsOnly === 'them' ? (
                              <span className="text-[#a0a3b2]">
                                <span className="text-[#00f59b] font-bold">
                                  @{selectedDmFriend.username}
                                </span>{' '}
                                {t('app.onlyAcceptsPrivateMessagesFrom')}
                              </span>
                            ) : dmPermission.friendsOnly === 'me' ? (
                              <span className="text-[#a0a3b2]">
                                {t('app.youOnlyAcceptPrivateMessages')}
                              </span>
                            ) : (
                              <span className="text-[#a0a3b2]">
                                {t('app.youMustBeFriendsOr')}{' '}
                                <span className="text-[#00f59b] font-bold">
                                  @{selectedDmFriend.username}
                                </span>{' '}
                                {t('app.toExchangePrivateMessages')}
                              </span>
                            )}
                          </div>
                          {dmPermission.blockedByMe ? (
                            <button
                              type="button"
                              onClick={() => unblockUser(selectedDmFriend)}
                              className="clip-chamfer shrink-0 border border-[#2e3449] hover:border-[#00f59b] bg-[#1e2230] hover:bg-[#00f59b]/10 text-[#a0a3b2] hover:text-[#00f59b] font-mono text-xs font-bold uppercase tracking-wide py-2 px-4 transition flex items-center justify-center gap-2 cursor-pointer"
                            >
                              <Ban className="w-4 h-4" />
                              <span>{t('app.unblock')}</span>
                            </button>
                          ) : dmPermission.friendshipStatus === 'PENDING' ? (
                            <div className="shrink-0 py-2 px-3 bg-[#1e2230] border border-[#2e3449] text-[#a0a3b2] flex items-center justify-center gap-2 uppercase tracking-wide rounded-sm">
                              <Clock className="w-4 h-4 text-amber-400" />
                              <span>{t('app.friendRequestPending')}</span>
                            </div>
                          ) : dmPermission.friendshipStatus !== 'BLOCKED' ? (
                            <button
                              type="button"
                              onClick={handleSendDmFriendRequest}
                              disabled={isSendingDmFriendRequest}
                              className="clip-chamfer shrink-0 bg-[#00f59b] hover:bg-white text-black font-['Space_Grotesk'] font-bold text-xs uppercase tracking-wider py-2 px-4 transition-all neon-glow flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-wait"
                            >
                              <UserPlus className="w-4 h-4" />
                              <span>{t('app.addFriend2')}</span>
                            </button>
                          ) : null}
                        </div>
                      ) : undefined
                    }
                  />
                )}
              </div>
            </div>
          ) : (
            <FriendsView
              friends={friendsList}
              userPresences={userPresences}
              deletedContactIds={deletedContactIds}
              onOpenMobileNav={() => setIsMobileNavOpen(true)}
              onRefreshFriends={loadFriendsList}
              voiceParticipants={voiceParticipants}
              onStartDirectMessage={(friend) => {
                selectDmFriend(friend);
              }}
              onFriendContextMenu={(e, friend) => openUserContextMenu(e, friend)}
            />
          )
        ) : activeChannel?.type === 'VOICE' ? (
          <VoiceChannelView
            channel={activeChannel}
            isConnectedHere={activeVoiceChannel?.id === activeChannel.id}
            voiceDurationLabel={formatVoiceDuration(voiceDuration)}
            voiceParticipants={voiceParticipants}
            selfId={user?.id}
            self={{ isMuted, isDeafened, isScreenSharing, isVideoEnabled }}
            localVideoStream={localVideoStream}
            localScreenStream={localScreenStream}
            remoteStreams={remoteStreams}
            peerConnStates={peerConnStates}
            speakingUsers={speakingUsers}
            stageFocusKey={stageFocusKey}
            onStageFocus={setStageFocusKey}
            isVoiceChatOpen={isVoiceChatOpen}
            voiceChatUnread={voiceChatUnread}
            voiceChatWidth={voiceChatWidth}
            isResizingVoiceChat={isResizingVoiceChat}
            voiceChatContainerRef={voiceChatContainerRef}
            onToggleChat={setIsVoiceChatOpen}
            onStartResizeChat={startResizeVoiceChat}
            onResetChatWidth={resetVoiceChatWidth}
            isFullscreen={isFullscreen}
            onToggleFullscreen={toggleFullscreen}
            renderControls={() => renderVoiceControls(t('app.disconnectedFromTheVoiceChannel'))}
            renderChat={renderChannelChat}
            onOpenMobileNav={() => setIsMobileNavOpen(true)}
            onJoin={() => handleJoinVoiceChannel(activeChannel)}
            onInvite={() => {
              setInviteChannel(activeChannel);
              setIsInviteModalOpen(true);
            }}
            onToggleScreenShare={toggleScreenShare}
            onParticipantContextMenu={openParticipantContextMenu}
          />
        ) : (
          <div className="flex-1 flex flex-col min-w-0 min-h-0 h-full max-h-full bg-[#181a24] relative overflow-hidden">
            <header className="h-14 px-4 sm:px-6 flex items-center justify-between border-b border-[#262a39] bg-[#151821] shrink-0">
              <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setIsMobileNavOpen(true)}
                  className="md:hidden w-11 h-11 flex items-center justify-center -ml-1 text-[#8e92a4] hover:text-[#00f59b] hover:bg-[#1a1d29] transition cursor-pointer touch-manipulation"
                  title={t('app.openTheNavigationMenu')}
                >
                  <Menu className="w-5 h-5" />
                </button>
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono text-base text-[#00f59b] shrink-0">&gt;</span>
                  <h2 className="font-['Space_Grotesk'] font-bold text-base text-white uppercase tracking-wide truncate">
                    {activeChannel ? activeChannel.name : t('app.generalTerminal')}
                  </h2>
                </div>
                {disconnectedServerInfo?.id === activeServer.id ? (
                  <div className="flex items-center gap-2 pl-3 sm:pl-4 border-l border-[#262a39]">
                    <span className="font-mono text-[10px] text-rose-400 font-bold animate-pulse">
                      {t('app.transmissionInterruptedSpacePurged')}
                    </span>
                  </div>
                ) : null}
              </div>

              {/* Members button for mobile & tablet */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => toggleMessagePanel('search')}
                  className={`h-11 lg:h-8 min-w-11 lg:min-w-8 px-2 flex items-center justify-center gap-1.5 font-mono text-[10px] text-[#8e92a4] hover:text-[#00f59b] hover:bg-[#1a1d29] transition border border-[#262a39] rounded touch-manipulation cursor-pointer ${messagePanel === 'search' ? 'text-[#00f59b]! border-[#00f59b]! bg-[#00f59b]/10' : ''}`}
                  title={t('app.search', { v1: shortcutHint('searchMessages') })}
                  aria-label={t('app.searchMessages')}
                >
                  <Search className="w-4 h-4" />
                </button>
                {activeChannel?.type === 'TEXT' && (
                  <button
                    type="button"
                    onClick={() => toggleMessagePanel('pins')}
                    className={`h-11 lg:h-8 min-w-11 lg:min-w-8 px-2 flex items-center justify-center gap-1.5 font-mono text-[10px] text-[#8e92a4] hover:text-[#00f59b] hover:bg-[#1a1d29] transition border border-[#262a39] rounded touch-manipulation cursor-pointer ${messagePanel === 'pins' ? 'text-[#00f59b]! border-[#00f59b]! bg-[#00f59b]/10' : ''}`}
                    title={t('app.pinnedMessages')}
                    aria-label={t('app.pinnedMessages2', { length: channelPins.length })}
                  >
                    <Pin className="w-4 h-4" />
                    {channelPins.length > 0 && (
                      <span className="text-[#00f59b]">{channelPins.length}</span>
                    )}
                  </button>
                )}
                {activeMusicState?.enabled && (
                  <button
                    type="button"
                    onClick={() => {
                      setMessagePanel(null);
                      music.setPanelTab('queue');
                      setIsMobileMembersOpen(true);
                    }}
                    className={`lg:hidden h-11 px-3 flex items-center gap-2 font-mono text-[10px] uppercase text-[#8e92a4] hover:text-[#00f59b] hover:bg-[#1a1d29] transition border border-[#262a39] rounded touch-manipulation cursor-pointer ${isMobileMembersOpen && musicPanelTab === 'queue' ? 'text-[#00f59b] border-[#00f59b]/50 bg-[#00f59b]/10' : ''}`}
                    title={t('app.showTheListeningQueue')}
                  >
                    {activeMusicState.current && activeMusicState.playing ? (
                      <MusicEq />
                    ) : (
                      <Music className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {t('app.queue')}{' '}
                      {activeMusicState.queue.length + (activeMusicState.current ? 1 : 0)} ]
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={toggleJam}
                  className={`lg:hidden w-11 h-11 flex items-center justify-center text-[#8e92a4] hover:text-[#00f59b] hover:bg-[#1a1d29] transition border border-[#262a39] rounded touch-manipulation cursor-pointer ${isCurrentDiscussionJammed ? 'text-[#00f59b] border-[#00f59b]/50 bg-[#00f59b]/10' : ''}`}
                  title={
                    isCurrentDiscussionJammed
                      ? t('app.showTheConversationStealthKey')
                      : t('app.scrambleTheConversation')
                  }
                >
                  <ShieldAlert
                    className={`w-4 h-4 ${isCurrentDiscussionJammed ? 'text-[#00f59b]' : ''}`}
                  />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMessagePanel(null);
                    music.setPanelTab('members');
                    setIsMobileMembersOpen(!isMobileMembersOpen || musicPanelTab !== 'members');
                  }}
                  className={`lg:hidden w-11 h-11 flex items-center justify-center text-[#8e92a4] hover:text-[#00f59b] hover:bg-[#1a1d29] transition border border-[#262a39] rounded touch-manipulation cursor-pointer ${isMobileMembersOpen && (musicPanelTab === 'members' || !activeMusicState?.enabled) ? 'text-[#00f59b] border-[#00f59b]/50 bg-[#00f59b]/10' : ''}`}
                  title={t('app.showMembers')}
                >
                  <Users className="w-4 h-4" />
                </button>
              </div>
            </header>

            {activeChannel?.type === 'TEXT' && (
              <div className="@container shrink-0">
                <ArenaStage channelId={activeChannel.id} />
              </div>
            )}

            {activeChannel?.type === 'TEXT' && (
              <div className="@container shrink-0">
                <MusicDeck
                  channel={activeChannel}
                  members={activeServer.members ?? []}
                  onOpenQueue={() => {
                    music.setPanelTab('queue');
                    setIsMobileMembersOpen(true);
                  }}
                />
              </div>
            )}

            {renderChannelChat()}
          </div>
        )}
      </main>

      {messagePanel && activeServer && !isFriendsView ? (
        <MessagePanel
          mode={messagePanel}
          onModeChange={setMessagePanel}
          onClose={() => setMessagePanel(null)}
          serverId={activeServer.id}
          pins={channelPins}
          pinsLoading={pinsLoading}
          nameOf={mentionDisplay.nameOf}
          onJump={jumpToChannelMessage}
          onUnpin={(messageId) =>
            socket.emit('message:pin', { channelId: activeChannel!.id, messageId, pinned: false })
          }
          isMobileOpen
          focusSignal={searchFocusSignal}
        />
      ) : (
        <MembersSidebar
          activeServer={activeServer}
          isFriendsView={isFriendsView}
          friendsList={friendsList}
          getPresenceInfo={getPresenceInfo}
          isMobileMembersOpen={isMobileMembersOpen}
          setIsMobileMembersOpen={setIsMobileMembersOpen}
          setSelectedMemberModal={setSelectedMemberModal}
          onMemberContextMenu={(e, member) => openUserContextMenu(e, member.user, member)}
          musicChannel={activeChannel?.type === 'TEXT' && !isFriendsView ? activeChannel : null}
        />
      )}
    </div>
  );
}

function MainContent() {
  const { t } = useTranslation();
  const { user, isLoading, isServerUnreachable } = useAuth();
  useSuppressNativeContextMenu();
  // Public pages of the legal documents (/confidentialite, /conditions, /mentions-legales)
  const [legalPageDoc] = useState(() => getLegalDocFromPath(window.location.pathname));

  useEffect(() => {
    // If the user is authenticated, make sure the URL goes back to the app address (/app)
    if (
      !legalPageDoc &&
      user &&
      (window.location.pathname !== APP_PATH || window.location.search)
    ) {
      window.history.replaceState({}, document.title, APP_PATH);
    }
  }, [user, legalPageDoc]);

  if (legalPageDoc) {
    return <LegalPage docId={legalPageDoc} />;
  }

  if (isLoading) {
    return (
      <StartupScreen
        note={isServerUnreachable ? t('app.serverUnreachableRetryingAutomatically') : null}
      />
    );
  }

  // Not signed in: show the authentication screen directly
  if (!user) {
    return <AuthScreen />;
  }

  // Current terms of service and privacy policy not accepted yet
  if (user.legalAcceptedVersion !== LEGAL_VERSION) {
    return <LegalAcceptanceScreen />;
  }

  return (
    <SessionBootstrap userId={user.id}>
      <ChatDashboard />
      <QrLoginHost />
    </SessionBootstrap>
  );
}

export function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <UpdateProvider>
          <BlockedUsersProvider>
            <SteamProvider>
              <MainContent />
            </SteamProvider>
          </BlockedUsersProvider>
        </UpdateProvider>
      </ToastProvider>
    </AuthProvider>
  );
}

export default App;
