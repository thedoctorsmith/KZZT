import { z } from 'zod';
import type {
  ArenaAck,
  ArenaMatch,
  ArenaMatchAction,
  ArenaMatchFormat,
  ArenaPerkId,
} from './arena.js';

// ==========================================
// Legal documents
// ==========================================
/**
 * Current version of the terms of service and privacy policy
 * (effective date, YYYY-MM-DD). Changing it makes every user accept
 * the documents again the next time they open the app.
 */
export const LEGAL_VERSION = '2026-12-04';

export const AcceptLegalSchema = z.object({
  version: z.string().min(1).max(32),
});
export type AcceptLegalInput = z.infer<typeof AcceptLegalSchema>;

// ==========================================
// 1. Auth Schemas & Types
// ==========================================
export const RegisterInputSchema = z.object({
  username: z
    .string()
    .min(3, 'Le pseudonyme doit comporter au moins 3 caractères')
    .max(32, 'Le pseudonyme ne peut pas dépasser 32 caractères')
    .regex(
      /^[a-zA-Z0-9_.]+$/,
      "Seuls les chiffres, les lettres, les '_' et les '.' sont autorisés",
    ),
  email: z.string().email('Adresse email invalide'),
  password: z
    .string()
    .min(8, 'Le mot de passe doit comporter au moins 8 caractères')
    .max(128, 'Le mot de passe est trop long'),
  // Optional when registration is open to everyone (a link then adds a friend or joins a server)
  inviteCode: z.string().max(512).optional(),
  // Turnstile CAPTCHA token (required by the API when the CAPTCHA is configured)
  captchaToken: z.string().max(2048).optional(),
  // Accepted version of the terms and privacy policy (box ticked at sign-up)
  acceptedLegalVersion: z
    .string()
    .min(1, 'Vous devez accepter les conditions d’utilisation')
    .max(32),
});
export type RegisterInput = z.infer<typeof RegisterInputSchema>;

export const VerifyEmailSchema = z.object({
  token: z.string().min(1, 'Jeton de vérification requis'),
});
export type VerifyEmailInput = z.infer<typeof VerifyEmailSchema>;

export const ResendVerificationSchema = z.object({
  email: z.string().email('Adresse email invalide'),
});
export type ResendVerificationInput = z.infer<typeof ResendVerificationSchema>;

export const ForgotPasswordSchema = z.object({
  email: z.string().email('Adresse email invalide'),
  captchaToken: z.string().max(2048).optional(),
});
export type ForgotPasswordInput = z.infer<typeof ForgotPasswordSchema>;

export const ResetPasswordSchema = z.object({
  token: z.string().min(1, 'Jeton de réinitialisation requis'),
  newPassword: z.string().min(8, 'Le mot de passe doit comporter au moins 8 caractères').max(128),
});
export type ResetPasswordInput = z.infer<typeof ResetPasswordSchema>;

export const ChangePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Mot de passe actuel requis'),
  newPassword: z.string().min(8, 'Le mot de passe doit comporter au moins 8 caractères').max(128),
});
export type ChangePasswordInput = z.infer<typeof ChangePasswordSchema>;

export const VerifyEmailChangeCodeSchema = z.object({
  code: z
    .string()
    .length(6, 'Le code doit comporter exactement 6 caractères')
    .regex(/^[a-zA-Z0-9]+$/, 'Le code ne contient que des chiffres et lettres majuscules'),
});
export type VerifyEmailChangeCodeInput = z.infer<typeof VerifyEmailChangeCodeSchema>;

export const SetStealthKeySchema = z.object({
  stealthKey: z
    .string()
    .max(25, 'La clé de déchiffrement ne peut excéder 25 caractères.')
    .nullable()
    .optional(),
  currentPassword: z.string().min(1, 'Le mot de passe actuel est requis.'),
});
export type SetStealthKeyInput = z.infer<typeof SetStealthKeySchema>;

export const RevealStealthKeySchema = z.object({
  currentPassword: z.string().min(1, 'Le mot de passe actuel est requis.'),
});
export type RevealStealthKeyInput = z.infer<typeof RevealStealthKeySchema>;

export const ConfirmEmailChangeSchema = z.object({
  verificationToken: z.string().min(20, 'Jeton de vérification requis'),
  newEmail: z.string().email('Adresse email invalide'),
  currentPassword: z.string().min(1, 'Mot de passe actuel requis'),
});
export type ConfirmEmailChangeInput = z.infer<typeof ConfirmEmailChangeSchema>;

export interface ServerInviteInfo {
  code: string;
  serverName: string;
  serverDescription: string | null;
  serverIconUrl: string | null;
  inviterName: string;
  membersCount: number;
  expiresAt: string | null;
  isExpired: boolean;
}

export const LoginInputSchema = z.object({
  email: z.string().email('Adresse email invalide'),
  password: z.string().min(1, 'Mot de passe requis'),
  captchaToken: z.string().max(2048).optional(),
});
export type LoginInput = z.infer<typeof LoginInputSchema>;

export type UserStatusType = 'ONLINE' | 'IDLE' | 'DND' | 'OFFLINE';

export interface AuthUser {
  id: string;
  username: string;
  discriminator: string;
  email: string;
  avatarUrl: string | null;
  isAdmin?: boolean;
  status?: UserStatusType;
  createdAt: string;
  hasStealthKey?: boolean;
  stealthKeyHash?: string | null;
  /** Two-factor authentication enabled */
  twoFactorEnabled?: boolean;
  /** Accepted version of the legal documents (null = never accepted) */
  legalAcceptedVersion?: string | null;
  /** Who can start a private message with this account */
  dmPolicy?: DmPolicy;
}

/** 'servers': friends and members of a shared server; 'friends': friends only */
export const DmPolicySchema = z.enum(['servers', 'friends']);
export type DmPolicy = z.infer<typeof DmPolicySchema>;

/**
 * Profile visible to other users (message authors, members, DMs).
 * Contains neither the email address nor the account security details.
 */
export type PublicUser = Pick<
  AuthUser,
  'id' | 'username' | 'discriminator' | 'avatarUrl' | 'createdAt' | 'status'
>;

export const UpdateProfileSchema = z.object({
  username: z
    .string()
    .min(3, 'Le pseudonyme doit comporter au moins 3 caractères')
    .max(32, 'Le pseudonyme ne peut pas dépasser 32 caractères')
    .regex(/^[a-zA-Z0-9_.]+$/, "Seuls les chiffres, les lettres, les '_' et les '.' sont autorisés")
    .optional(),
  discriminator: z
    .string()
    .length(4, 'Le tag doit comporter exactement 4 chiffres')
    .regex(/^\d{4}$/, 'Chiffres uniquement (ex: 4022)')
    .optional(),
  avatarUrl: z.string().max(500).nullable().optional(),
});
export type UpdateProfileInput = z.infer<typeof UpdateProfileSchema>;

export interface AuthResponse {
  user: AuthUser;
  accessToken: string;
}

// ==========================================
// 2. Servers & Channels
// ==========================================
export const ChannelTypeEnum = z.enum(['TEXT', 'VOICE']);
export type ChannelType = z.infer<typeof ChannelTypeEnum>;

export interface Channel {
  id: string;
  serverId: string;
  name: string;
  type: ChannelType;
  position: number;
  // Shared music enabled by an admin (text channels only)
  musicEnabled?: boolean;
  // Slow mode: seconds a member waits between two messages (0 = off)
  slowmodeSeconds?: number;
  createdAt: string;
}

export interface ServerMember {
  id: string;
  serverId: string;
  userId: string;
  role: 'OWNER' | 'ADMIN' | 'MEMBER';
  user: PublicUser;
  joinedAt: string;
}

export interface Server {
  id: string;
  name: string;
  description: string | null;
  iconUrl: string | null;
  ownerId: string;
  channels: Channel[];
  membersCount: number;
  members?: ServerMember[];
  createdAt: string;
}

export const CreateServerSchema = z.object({
  name: z.string().min(2, 'Le nom du serveur doit faire au moins 2 caractères').max(64),
  description: z.string().max(255).optional(),
  iconUrl: z.string().max(500).nullable().optional(),
});
export type CreateServerInput = z.infer<typeof CreateServerSchema>;

export const UpdateServerSchema = z.object({
  name: z.string().min(2, 'Le nom du serveur doit faire au moins 2 caractères').max(64).optional(),
  description: z.string().max(255).nullable().optional(),
  iconUrl: z.string().max(500).nullable().optional(),
});
export type UpdateServerInput = z.infer<typeof UpdateServerSchema>;

export function formatChannelName(input: string): string {
  return input
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’`\s_]+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-+/, '');
}

export const CreateChannelSchema = z
  .object({
    name: z.string().min(2, 'Le nom doit comporter au moins 2 caractères').max(64),
    type: ChannelTypeEnum.default('TEXT'),
  })
  .superRefine((data, ctx) => {
    if (data.type === 'TEXT' && !/^[a-z0-9-]+$/.test(data.name)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Caractères minuscules, chiffres et tirets uniquement pour les salons textuels',
        path: ['name'],
      });
    }
  });
export type CreateChannelInput = z.infer<typeof CreateChannelSchema>;

// Slow mode delays offered in the channel settings (seconds, 0 = off)
export const SLOWMODE_OPTIONS = [0, 5, 10, 15, 30, 60, 300] as const;

export const UpdateChannelSchema = z
  .object({
    name: z.string().min(2, 'Le nom doit comporter au moins 2 caractères').max(64).optional(),
    type: ChannelTypeEnum.optional(),
    musicEnabled: z.boolean().optional(),
    slowmodeSeconds: z
      .number()
      .int()
      .refine((s) => (SLOWMODE_OPTIONS as readonly number[]).includes(s), 'Délai invalide')
      .optional(),
  })
  .superRefine((data, ctx) => {
    if (data.type === 'TEXT' && data.name && !/^[a-z0-9-]+$/.test(data.name)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Caractères minuscules, chiffres et tirets uniquement pour les salons textuels',
        path: ['name'],
      });
    }
  });
export type UpdateChannelInput = z.infer<typeof UpdateChannelSchema>;

// ==========================================
// 3. Messages & Real-time events
// ==========================================
export interface MessageAttachment {
  id: string;
  url: string;
  filename: string;
  fileSize: number;
  mimeType: string;
}

export interface PollOption {
  id: string;
  text: string;
  emoji?: string;
  votes: string[]; // userIds that voted for this option
}

export interface PollData {
  question: string;
  options: PollOption[];
  allowMultiple: boolean;
  durationHours: number;
  expiresAt: string; // ISO expiry date
  closedAt?: string | null;
}

export interface MessageReaction {
  emoji: string;
  count: number;
  users: string[]; // userIds
}

export interface MessageReplyTo {
  id: string;
  authorName: string;
  content: string;
}

/**
 * Self-destructing message. In the database: `reads` (reader → end of their read). Sent to the app: a
 * single person's view (see viewSelfDestruct in the API), never `reads`.
 */
export interface SelfDestructData {
  duration: number; // Duration in seconds (5, 10, 30, 60, 300)
  reads?: Record<string, string>; // Database only: reader id → end of their read (ISO)
  revealedAt?: string | null; // Reader's view: start of their read
  expiresAt?: string | null; // Reader's view: end of their read
  readCount?: number; // Author's view: number of people who opened it
}

export interface ChatMessage {
  id: string;
  channelId: string;
  serverId: string;
  authorId: string;
  author: PublicUser;
  content: string;
  attachments: MessageAttachment[];
  replyTo?: MessageReplyTo | null;
  reactions?: MessageReaction[];
  poll?: PollData | null;
  selfDestruct?: SelfDestructData | null;
  /** Arena challenge (channels only) */
  arena?: ArenaMatch | null;
  /** Mentioned members (@name), ids checked by the server */
  mentions?: string[];
  /** Pin date (null: not pinned) */
  pinnedAt?: string | null;
  createdAt: string;
  /** Last text edit by the author (null: never edited) */
  updatedAt: string | null;
}

/** Pinned message, with the name of whoever pinned it. */
export interface PinnedMessage extends ChatMessage {
  pinnedByName: string | null;
}

/** Search result: the message and its channel name. */
export interface SearchResultMessage extends ChatMessage {
  channelName: string;
}

/** Maximum pinned messages per channel. */
export const MAX_PINS_PER_CHANNEL = 50;

/**
 * Mentions (@name): stored in the text as <@id> (a name can change
 * or be shared), shown as "@NAME" by the app.
 */
export const MENTION_TOKEN_REGEX =
  /<@([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})>/g;

/** Ids mentioned in a text (deduplicated). */
export function mentionIdsIn(content: string): string[] {
  return [...new Set([...content.matchAll(MENTION_TOKEN_REGEX)].map((m) => m[1]!))];
}

/** Readable text: each <@id> becomes @NAME (or @inconnu). */
export function mentionsToText(
  content: string,
  nameOf: (userId: string) => string | undefined,
): string {
  return content.replace(MENTION_TOKEN_REGEX, (_, id: string) => `@${nameOf(id) ?? 'inconnu'}`);
}

export interface MessageAttachmentInput {
  url: string;
  filename: string;
  fileSize: number;
  mimeType: string;
}

export const MAX_MESSAGE_LENGTH = 3000;

export const SendMessageSchema = z.object({
  channelId: z.string().uuid(),
  content: z.string().max(MAX_MESSAGE_LENGTH, `Message trop long (max ${MAX_MESSAGE_LENGTH} car.)`),
  attachments: z
    .array(
      z.object({
        url: z.string().url(),
        filename: z.string().max(255),
        fileSize: z.number().int().positive(),
        mimeType: z.string().max(128),
      }),
    )
    .optional(),
});
export type SendMessageInput = z.infer<typeof SendMessageSchema>;

/**
 * "While you were away": notable moments in a channel since the last visit, picked without reading
 * the text (replies to your messages, reactions received, heavily reacted messages, bursts of activity).
 */
export interface WhileAwayItem {
  kind: 'mention' | 'reply' | 'reactions' | 'hot' | 'peak';
  /** Message to jump to on click (null: reactions grouped across several messages) */
  messageId: string | null;
  authorName: string | null;
  /** Start of the message (empty for a file or a GIF, null for a self-destructing message) */
  excerpt: string | null;
  /** Reactions (reactions, hot) or messages (peak) */
  count: number;
  /** People who took part in the burst */
  people: number;
  at: string;
}

export interface WhileAwaySummary {
  /** Previous visit before this one (null: first visit to the channel) */
  since: string | null;
  items: WhileAwayItem[];
}

// ==========================================
// 4. Voice Channels & Real-Time Presence
// ==========================================
export interface VoiceParticipant {
  userId: string;
  username: string;
  discriminator: string;
  avatarUrl: string | null;
  channelId: string;
  serverId: string;
  isMuted: boolean;
  isDeafened: boolean;
  isVideoEnabled?: boolean;
  isScreenSharing?: boolean;
  joinedAt: string;
}

// Private calls between two people (VOICE CALL / VIDEO CALL buttons in a private conversation).
// Once answered, the call uses the channel voice engine with a virtual channel "call:<id>"
// (empty serverId) restricted to the two participants.
export const DM_CALL_CHANNEL_PREFIX = 'call:';

export interface DmCallPeer {
  id: string;
  username: string;
  discriminator: string;
  avatarUrl: string | null;
}

export type DmCallEndReason =
  | 'declined' // the callee declined
  | 'cancelled' // the caller cancelled before anyone answered
  | 'missed' // nobody answered in time
  | 'hangup' // one of them hung up
  | 'connection_lost'; // one of them did not come back after a disconnection

// Record of a private call in the conversation (message saved by the server when the call ends;
// the sender is always the caller). "missed": nobody answered (or the caller cancelled).
export interface DmCallEvent {
  outcome: 'missed' | 'declined' | 'ended';
  video: boolean;
  /** Conversation length, in seconds (answered calls only) */
  durationSec?: number;
}

/** Human-readable call duration: "45 s", "12 min", "1 h 05". */
export function formatCallDuration(totalSec: number): string {
  const sec = Math.max(0, Math.round(totalSec));
  if (sec < 60) return `${sec} s`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`;
}

/** Call text in previews (conversation list, notifications). */
export function callEventText(event: DmCallEvent): string {
  const kind = event.video ? 'Appel vidéo' : 'Appel vocal';
  if (event.outcome === 'missed') return `📞 ${kind} manqué`;
  if (event.outcome === 'declined') return `📞 ${kind} refusé`;
  return `📞 ${kind} · ${formatCallDuration(event.durationSec ?? 0)}`;
}

// Socket Events Definition
export interface ClientToServerEvents {
  // Interface language changed (en/fr): the server's messages follow it
  'session:locale': (locale: string) => void;
  'server:join': (data: { serverId: string }) => void;
  'server:leave': (data: { serverId: string }) => void;
  'channel:join': (data: { channelId: string }) => void;
  'channel:leave': (data: { channelId: string }) => void;
  // Shared music in a text channel (see MusicState)
  'music:get': (
    data: { channelId: string },
    ack: (res: MusicState | MusicAckError) => void,
  ) => void;
  // Server channels where a track is playing (icon in the channel list)
  'music:server_activity': (
    data: { serverId: string },
    ack: (res: MusicActivity[]) => void,
  ) => void;
  'music:listen': (data: { channelId: string }, ack?: MusicAck) => void;
  'music:unlisten': (data: { channelId: string }) => void;
  'music:add': (data: { channelId: string; url: string }, ack?: MusicAck) => void;
  'music:remove': (data: { channelId: string; trackId: string }, ack?: MusicAck) => void;
  'music:move': (
    data: { channelId: string; trackId: string; toIndex: number },
    ack?: MusicAck,
  ) => void;
  'music:play_now': (data: { channelId: string; trackId: string }, ack?: MusicAck) => void;
  'music:skip': (data: { channelId: string; trackId: string }, ack?: MusicAck) => void;
  'music:play': (data: { channelId: string }, ack?: MusicAck) => void;
  'music:pause': (data: { channelId: string }, ack?: MusicAck) => void;
  'music:seek': (
    data: { channelId: string; trackId: string; positionMs: number },
    ack?: MusicAck,
  ) => void;
  // Reports from the YouTube player: track ended, unplayable video, known duration
  'music:report': (data: {
    channelId: string;
    trackId: string;
    event: 'ended' | 'unavailable' | 'duration';
    durationSec?: number;
  }) => void;
  'message:send': (data: {
    channelId: string;
    content: string;
    attachments?: MessageAttachmentInput[];
    replyTo?: MessageReplyTo | null;
    poll?: PollData | null;
    selfDestruct?: { duration: number } | null;
    token?: string;
  }) => void;
  'message:delete': (data: { channelId: string; messageId: string }) => void;
  'message:edit': (data: { channelId: string; messageId: string; content: string }) => void;
  'message:pin': (data: { channelId: string; messageId: string; pinned: boolean }) => void;
  'message:reveal': (data: { channelId: string; messageId: string }) => void;
  'message:reaction': (data: { channelId: string; messageId: string; emoji: string }) => void;
  'message:poll_vote': (data: {
    messageId: string;
    channelId?: string;
    recipientId?: string;
    optionId?: string;
    optionIds?: string[];
    clear?: boolean;
  }) => void;
  // Arena: start a challenge in a channel, then join / leave / cancel / launch / pick a perk
  'arena:create': (data: { channelId: string }, ack?: ArenaAck) => void;
  'arena:action': (
    data: {
      messageId: string;
      action: ArenaMatchAction;
      format?: ArenaMatchFormat;
      perk?: ArenaPerkId;
    },
    ack?: ArenaAck,
  ) => void;
  'typing:start': (data: { channelId: string }) => void;
  'typing:stop': (data: { channelId: string }) => void;
  'auth:authenticate': (data: {
    token: string;
    initialStatus?: 'ONLINE' | 'OFFLINE' | 'IDLE' | 'DND';
  }) => void;
  // Voice & media events (webcam / screen sharing)
  'voice:join': (data: {
    serverId: string;
    channelId: string;
    isMuted: boolean;
    isDeafened: boolean;
    isVideoEnabled?: boolean;
    isScreenSharing?: boolean;
  }) => void;
  'voice:leave': (data: { serverId: string; channelId: string }) => void;
  'voice:state_update': (data: {
    serverId: string;
    channelId: string;
    isMuted: boolean;
    isDeafened: boolean;
    isVideoEnabled?: boolean;
    isScreenSharing?: boolean;
  }) => void;
  'voice:get_server_state': (data: { serverId: string }) => void;
  'call:invite': (data: { friendId: string; video: boolean }) => void;
  'call:accept': (data: { callId: string }) => void;
  'call:decline': (data: { callId: string }) => void;
  'call:cancel': (data: { callId: string }) => void;
  'call:hangup': (data: { callId: string }) => void;
  'voice:signal': (data: {
    channelId: string;
    targetUserId: string;
    signal: any;
    type: 'offer' | 'answer' | 'candidate';
    /** Id of the outgoing screen-share MediaStream (other streams are mic or camera) */
    streams?: { screen?: string };
  }) => void;
  // Direct message (DM) events
  'dm:send': (data: {
    recipientId: string;
    content: string;
    attachments?: MessageAttachmentInput[];
    replyTo?: MessageReplyTo | null;
    poll?: PollData | null;
    selfDestruct?: { duration: number } | null;
  }) => void;
  'dm:typing': (data: { recipientId: string; isTyping: boolean }) => void;
  'dm:reaction': (data: { messageId: string; recipientId: string; emoji: string }) => void;
  'dm:delete': (data: { messageId: string; recipientId: string }) => void;
  'dm:edit': (data: { messageId: string; recipientId: string; content: string }) => void;
  'dm:reveal': (data: { recipientId: string; messageId: string }) => void;
  'friend:invite_response': (data: {
    serverId: string;
    inviterId: string;
    status: 'ACCEPTED' | 'DECLINED';
  }) => void;
  'user:status_change': (data: { status: 'ONLINE' | 'OFFLINE' | 'IDLE' | 'DND' }) => void;
  'system:ping': (callback?: () => void) => void;
  // Latency measured by the app (ms), shared with contacts (at most once every 30 s)
  'system:latency': (data: { ms: number }) => void;
}

export interface DirectMessage {
  id: string;
  senderId: string;
  recipientId: string;
  content: string;
  attachments?: MessageAttachment[];
  sender: PublicUser;
  replyTo?: MessageReplyTo | null;
  reactions?: MessageReaction[];
  poll?: PollData | null;
  selfDestruct?: SelfDestructData | null;
  /** Private call row (not a written message) */
  callEvent?: DmCallEvent | null;
  createdAt: string;
  /** Last text edit by the sender (null: never edited) */
  updatedAt?: string | null;
}

export interface ServerToClientEvents {
  // Full music state of a channel (sent to people viewing the channel and to listeners)
  'music:state': (state: MusicState) => void;
  // Light summary for the whole server ("music playing" icon in the channel list)
  'music:activity': (data: MusicActivity) => void;
  // Listening to this channel stops for this client (music disabled, channel deleted, access removed)
  'music:listen_stopped': (data: {
    channelId: string;
    reason: 'disabled' | 'deleted' | 'removed';
  }) => void;
  'server:member_joined': (data: { serverId: string; member: ServerMember }) => void;
  // newOwnerId: present when the departing member was the owner (account deletion) and the server was transferred
  'server:member_left': (data: {
    serverId: string;
    userId: string;
    username?: string;
    newOwnerId?: string;
    serverName?: string;
  }) => void;
  'server:deleted': (data: { serverId: string; serverName: string }) => void;
  // Member kicked or banned by server moderation (received by that person)
  'server:removed': (data: {
    serverId: string;
    serverName: string;
    reason: 'KICKED' | 'BANNED';
  }) => void;
  // A member's role changed by the owner
  // Number of open reports (sent to platform admins only)
  'admin:reports_open': (data: { count: number }) => void;
  // Team reply to a feedback item (dot on the help button): number of unread replies
  'feedback:replies': (data: { unread: number }) => void;
  'server:member_role_updated': (data: {
    serverId: string;
    serverName: string;
    userId: string;
    role: 'ADMIN' | 'MEMBER';
  }) => void;
  // A channel's name or settings changed (sent to every member of its server)
  'channel:updated': (channel: Channel) => void;
  'message:new': (message: ChatMessage) => void;
  // New message in a channel of one of your servers, without its content (unread channels)
  'channel:activity': (data: {
    serverId: string;
    channelId: string;
    authorId: string;
    mentions: string[];
  }) => void;
  'message:deleted': (data: { channelId: string; messageId: string }) => void;
  'message:edited': (data: {
    channelId: string;
    messageId: string;
    content: string;
    mentions: string[];
    updatedAt: string;
  }) => void;
  'message:pinned': (data: {
    channelId: string;
    messageId: string;
    pinnedAt: string | null;
    pinnedByName: string | null;
  }) => void;
  // Content only present for the person who just decrypted it (the author gets their reader count)
  'message:revealed': (data: {
    channelId: string;
    messageId: string;
    selfDestruct: SelfDestructData;
    content?: string;
    attachments?: MessageAttachment[];
  }) => void;
  'message:reaction': (data: {
    channelId: string;
    messageId: string;
    reactions: MessageReaction[];
  }) => void;
  'message:poll_update': (data: {
    messageId: string;
    channelId?: string;
    recipientId?: string;
    senderId?: string;
    poll: PollData;
  }) => void;
  'message:arena_update': (data: {
    messageId: string;
    channelId: string;
    arena: ArenaMatch;
  }) => void;
  'typing:update': (data: {
    channelId: string;
    userId: string;
    username: string;
    isTyping: boolean;
  }) => void;
  'presence:update': (data: {
    userId: string;
    status: 'ONLINE' | 'OFFLINE' | 'IDLE' | 'DND';
  }) => void;
  'presence:sync': (data: {
    presences: Record<string, 'ONLINE' | 'OFFLINE' | 'IDLE' | 'DND'>;
  }) => void;
  'presence:latency': (data: { userId: string; ms: number | null }) => void;
  'presence:latency_sync': (data: { latencies: Record<string, number> }) => void;
  // Steam: contacts' current game (null = no longer playing) and Steam account linked or changed
  'steam:playing': (data: { userId: string; game: SteamNowPlaying | null }) => void;
  'steam:playing_sync': (data: { playing: Record<string, SteamNowPlaying> }) => void;
  'steam:account_changed': () => void;
  'auth:success': (data: { user: AuthUser }) => void;
  // retryAfter: seconds left before the next message (slow mode)
  error: (data: { code: string; message: string; retryAfter?: number }) => void;
  // Voice & media events (webcam / screen sharing)
  'voice:user_joined': (data: { participant: VoiceParticipant }) => void;
  'voice:user_left': (data: { channelId: string; userId: string }) => void;
  'voice:state_changed': (data: {
    channelId: string;
    userId: string;
    isMuted: boolean;
    isDeafened: boolean;
    isVideoEnabled?: boolean;
    isScreenSharing?: boolean;
  }) => void;
  'voice:server_state': (data: { participants: VoiceParticipant[] }) => void;
  /** To the caller: the call is ringing on the friend's side (ownerSocketId: the window that called) */
  'call:ringing': (data: {
    callId: string;
    channelId: string;
    peer: DmCallPeer;
    video: boolean;
    ownerSocketId: string;
  }) => void;
  /** To the callee (all their windows): incoming call */
  'call:incoming': (data: {
    callId: string;
    channelId: string;
    peer: DmCallPeer;
    video: boolean;
  }) => void;
  /** To both: the call is answered (acceptedBySocketId: the callee window that answered) */
  'call:accepted': (data: {
    callId: string;
    acceptedBySocketId: string;
    callerSocketId: string;
  }) => void;
  'call:ended': (data: { callId: string; reason: DmCallEndReason; byUserId?: string }) => void;
  /** To the caller: the friend cannot be reached */
  'call:unavailable': (data: {
    friendId: string;
    reason: 'busy' | 'offline' | 'forbidden' | 'already_in_call';
  }) => void;
  'voice:signal': (data: {
    channelId: string;
    senderUserId: string;
    signal: any;
    type: 'offer' | 'answer' | 'candidate';
    streams?: { screen?: string };
  }) => void;
  // Friends & direct message events
  'friend:update': (data: {
    type: 'REQUEST_RECEIVED' | 'REQUEST_ACCEPTED' | 'REMOVED' | 'BLOCKS_CHANGED';
    isRequester?: boolean;
    newFriend?: FriendUser;
    targetUserId?: string;
    username?: string;
  }) => void;
  'friend:invite': (data: {
    serverId: string;
    serverName: string;
    channelId: string;
    channelName: string;
    invitedBy: string;
    inviterId: string;
    inviteCode: string;
  }) => void;
  'friend:invite_response': (data: {
    serverId: string;
    friendId: string;
    status: 'ACCEPTED' | 'DECLINED';
  }) => void;
  'dm:new': (message: DirectMessage) => void;
  'dm:deleted': (data: { messageId: string }) => void;
  'dm:edited': (data: { messageId: string; content: string; updatedAt: string }) => void;
  'dm:revealed': (data: {
    messageId: string;
    selfDestruct: SelfDestructData;
    content?: string;
    attachments?: MessageAttachment[];
  }) => void;
  'dm:reaction': (data: { messageId: string; reactions: MessageReaction[] }) => void;
  'dm:typing': (data: { senderId: string; isTyping: boolean }) => void;
  'user:deleted': (data: { userId: string; username: string }) => void;
  'user:updated': (data: {
    id: string;
    username: string;
    discriminator: string;
    avatarUrl: string | null;
  }) => void;
  'user:cosmetics': (data: { userId: string; cosmetics: ProfileCosmetics | null }) => void;
  'system:update_available': (data: {
    version: string;
    releaseNotes?: string;
    pubDate?: string;
    mandatory?: boolean;
  }) => void;
}

// ==========================================
// Friends system (relationships)
// ==========================================
export type FriendshipStatus = 'PENDING' | 'ACCEPTED' | 'BLOCKED';

export interface FriendUser {
  id: string;
  username: string;
  discriminator: string;
  avatarUrl: string | null;
  status: 'ONLINE' | 'OFFLINE' | 'IDLE' | 'DND';
  isDeleted?: boolean;
}

// ===================== Signalements =====================
export const REPORT_REASONS = [
  'SPAM',
  'HARASSMENT',
  'HATE',
  'SEXUAL',
  'VIOLENCE',
  'ILLEGAL',
  'OTHER',
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
export const REPORT_REASON_LABELS: Record<ReportReason, string> = {
  SPAM: 'Spam ou publicité',
  HARASSMENT: 'Harcèlement ou intimidation',
  HATE: 'Discours haineux',
  SEXUAL: 'Contenu sexuel non désiré',
  VIOLENCE: 'Violence ou menaces',
  ILLEGAL: 'Contenu illégal',
  OTHER: 'Autre',
};

/** Maximum length of the details in a report */
export const REPORT_DETAILS_MAX_LENGTH = 300;

export const CreateReportSchema = z
  .object({
    targetType: z.enum(['MESSAGE', 'DM', 'USER']),
    messageId: z.string().uuid().optional(),
    userId: z.string().uuid().optional(),
    reason: z.enum(REPORT_REASONS),
    details: z.string().trim().max(REPORT_DETAILS_MAX_LENGTH).optional(),
  })
  .refine((v) => (v.targetType === 'USER' ? Boolean(v.userId) : Boolean(v.messageId)), {
    message: 'Cible du signalement manquante',
  });
export type CreateReportInput = z.infer<typeof CreateReportSchema>;

// ===================== App feedback (bug, idea…) sent from the help panel =====================
export const FEEDBACK_TYPES = ['BUG', 'IDEA', 'OTHER'] as const;
export type FeedbackType = (typeof FEEDBACK_TYPES)[number];
export const FEEDBACK_TYPE_LABELS: Record<FeedbackType, string> = {
  BUG: 'Bug',
  IDEA: 'Idée',
  OTHER: 'Autre',
};
export const FEEDBACK_MESSAGE_MAX_LENGTH = 2000;
/** Maximum feedback items per account over 24 h */
export const FEEDBACK_PER_DAY = 5;
export const FEEDBACK_REPLY_MAX_LENGTH = 1000;
export type FeedbackStatus = 'OPEN' | 'DONE';

/** Added automatically to the feedback, to reproduce the problem (stated under the form) */
export interface FeedbackContext {
  version: string;
  platform: string;
  screen: string;
}

export const CreateFeedbackSchema = z.object({
  type: z.enum(FEEDBACK_TYPES),
  message: z
    .string()
    .trim()
    .min(5, 'Décrivez-le en quelques mots.')
    .max(FEEDBACK_MESSAGE_MAX_LENGTH),
  context: z.object({
    version: z.string().max(32),
    platform: z.string().max(80),
    screen: z.string().max(160),
  }),
});
export type CreateFeedbackInput = z.infer<typeof CreateFeedbackSchema>;

export interface AdminFeedbackItem {
  id: string;
  type: FeedbackType;
  message: string;
  context: FeedbackContext;
  status: FeedbackStatus;
  createdAt: string;
  author: { id: string; username: string; discriminator: string } | null;
  /** Reply signed "Équipe KZZT", visible to the author in the help panel */
  reply: string | null;
  repliedAt: string | null;
}

/** Feedback as seen by its author (help › Report a problem › My feedback) */
export interface MyFeedbackItem {
  id: string;
  type: FeedbackType;
  message: string;
  status: FeedbackStatus;
  createdAt: string;
  reply: string | null;
  repliedAt: string | null;
}

export type ReportStatus = 'OPEN' | 'RESOLVED' | 'DISMISSED';

/** Report as shown in the admin panel. */
export interface AdminReportItem {
  id: string;
  targetType: 'MESSAGE' | 'DM' | 'USER';
  reason: ReportReason;
  details: string | null;
  status: ReportStatus;
  context: string | null;
  contentSnapshot: string | null;
  attachmentsSnapshot: Array<{ url: string; filename?: string }>;
  messageId: string | null;
  contentStillExists: boolean;
  reporter: { id: string; username: string; discriminator: string } | null;
  reportedUser: {
    id: string;
    username: string;
    discriminator: string;
    isDeleted: boolean;
    isSuspended: boolean;
  } | null;
  resolutionNote: string | null;
  resolvedAt: string | null;
  createdAt: string;
}

// ===================== Admin log =====================
/** Labels of logged actions (key = "METHOD /route"). */
export const ADMIN_ACTION_LABELS: Record<string, string> = {
  'POST /keyboard-sounds': 'Son de frappe créé',
  'PATCH /keyboard-sounds/:soundId': 'Son de frappe modifié',
  'DELETE /keyboard-sounds/:soundId': 'Son de frappe supprimé',
  'PATCH /users/:userId/verify': 'Statut e-mail modifié (ancienne action)',
  'DELETE /users/:userId': 'Compte supprimé',
  'GET /users/:userId/email': 'Adresse e-mail consultée',
  'POST /users/:userId/suspend': 'Compte suspendu',
  'POST /users/:userId/unsuspend': 'Suspension levée',
  'DELETE /servers/:serverId': 'Serveur supprimé',
  'DELETE /channels/:channelId': 'Salon supprimé',
  'POST /channels/:channelId/purge': 'Salon purgé',
  'PATCH /reports/:reportId': 'Signalement mis à jour',
  'POST /reports/:reportId/remove-content': 'Contenu signalé supprimé',
  'POST /cleanup-unverified': 'Nettoyage des comptes non vérifiés',
  'DELETE /files/:attachmentId': 'Fichier supprimé',
  'POST /users/:userId/reset-2fa': 'Double authentification réinitialisée',
  'POST /users/:userId/reset-invite-quota': "Limite d'invitations remise à zéro",
  'PUT /settings/registrations': 'Réglage des inscriptions modifié',
  'PATCH /feedback/:feedbackId': 'Retour mis à jour ou répondu',
  'POST /users/:userId/purge-messages': 'Messages du compte effacés',
};

export interface AdminAuditEntry {
  id: string;
  admin: { id: string; username: string; discriminator: string } | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  targetLabel: string | null;
  details: Record<string, unknown> | null;
  createdAt: string;
}

// ===================== Console: recent activity and files =====================
export type AdminActivityType =
  | 'USER_REGISTERED'
  | 'ACCOUNT_DELETED'
  | 'ACCOUNT_SUSPENDED'
  | 'SERVER_CREATED'
  | 'FILE_UPLOADED'
  | 'REPORT_CREATED'
  | 'SERVER_BAN';

export interface AdminActivityItem {
  type: AdminActivityType;
  at: string;
  /** Person behind the event (name#tag) */
  actor: string | null;
  /** Subject of the event (server, file, targeted person…) */
  subject: string | null;
}

export interface AdminFileItem {
  /** Attachment id (channel files) or private message id */
  id: string;
  scope: 'CHANNEL' | 'DM';
  /** Name, link and location: channel files only (private message content is never exposed) */
  filename: string | null;
  url: string | null;
  location: string | null;
  mimeType: string | null;
  fileSize: number | null;
  uploader: string | null;
  createdAt: string;
}

/** Server ban (list visible to the owner and admins). */
// ===================== Server moderation log =====================
export type ServerAuditAction =
  | 'CHANNEL_CREATED'
  | 'CHANNEL_UPDATED'
  | 'CHANNEL_DELETED'
  | 'MESSAGE_DELETED'
  | 'MEMBER_KICKED'
  | 'MEMBER_BANNED'
  | 'MEMBER_UNBANNED'
  | 'ROLE_UPDATED'
  | 'SERVER_UPDATED';

export const SERVER_AUDIT_LABELS: Record<ServerAuditAction, string> = {
  CHANNEL_CREATED: 'Salon créé',
  CHANNEL_UPDATED: 'Salon modifié',
  CHANNEL_DELETED: 'Salon supprimé',
  MESSAGE_DELETED: "Message d'un membre supprimé",
  MEMBER_KICKED: 'Membre exclu',
  MEMBER_BANNED: 'Membre banni',
  MEMBER_UNBANNED: 'Bannissement levé',
  ROLE_UPDATED: 'Rôle modifié',
  SERVER_UPDATED: 'Serveur modifié',
};

/** Server log entry (visible to the owner and admins). Never the text of a message. */
export interface ServerAuditEntry {
  id: string;
  actor: { id: string; username: string; discriminator: string } | null;
  action: ServerAuditAction;
  targetLabel: string | null;
  details: Record<string, string> | null;
  createdAt: string;
}

export interface ServerBan {
  userId: string;
  username: string;
  discriminator: string;
  avatarUrl: string | null;
  reason: string | null;
  bannedAt: string;
}

/** User blocked by the current user ("Bloqués" tab). */
export interface BlockedUser {
  id: string;
  username: string;
  discriminator: string;
  avatarUrl: string | null;
  blockedAt: string;
}

export interface Friendship {
  id: string;
  requesterId: string;
  addresseeId: string;
  status: FriendshipStatus;
  friend: FriendUser;
  isRequester: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Contact card: what you share with them (servers, friends), nothing more. */
export interface UserProfileSummary {
  user: Pick<PublicUser, 'id' | 'username' | 'discriminator' | 'avatarUrl' | 'createdAt'>;
  friendsSince: string | null;
  mutualServers: Array<Pick<Server, 'id' | 'name' | 'iconUrl'>>;
  mutualFriends: Array<Pick<PublicUser, 'id' | 'username' | 'discriminator' | 'avatarUrl'>>;
}

export interface DmConversationSummary {
  friend: FriendUser;
  unreadCount: number;
  lastMessage: {
    id: string;
    content: string;
    senderId: string;
    createdAt: string;
  } | null;
}

export const SendFriendRequestSchema = z.object({
  username: z.string().min(2, 'Le pseudo doit contenir au moins 2 caractères').max(37),
});
export type SendFriendRequestInput = z.infer<typeof SendFriendRequestSchema>;

export const InviteFriendToChannelSchema = z.object({
  friendId: z.string().uuid(),
  channelId: z.string().uuid(),
  serverId: z.string().uuid(),
});
export type InviteFriendToChannelInput = z.infer<typeof InviteFriendToChannelSchema>;

export interface AdminTelemetry {
  users: {
    total: number;
    verified: number;
    unverified: number;
    new24h: number;
    new7d: number;
    suspended: number;
    online: number;
  };
  servers: {
    total: number;
    new7d: number;
  };
  channels: {
    total: number;
    text: number;
    voice: number;
  };
  messages: {
    total: number;
    last24h: number;
  };
  directMessages: {
    total: number;
    last24h: number;
  };
  files: {
    count: number;
    diskMB: number;
  };
  invites: {
    total: number;
    active: number;
  };
  reports: {
    open: number;
  };
  system: {
    uptimeSeconds: number;
    connectedSockets: number;
    memoryHeapUsedMB: number;
    memoryRssMB: number;
    dbStatus: string;
    dbLatencyMs: number | null;
    redisStatus: string;
  };
}

// ===================== Invitations: sign-up limits =====================
/** Maximum number of new accounts a member can bring in over the rolling period */
export const INVITE_QUOTA_LIMIT = 5;
/** Rolling period of the invitation quota, in days */
export const INVITE_QUOTA_WINDOW_DAYS = 7;
/** Default platform-wide cap on new accounts over a rolling 24 h (adjustable in the console) */
export const DEFAULT_DAILY_REGISTRATION_CAP = 100;
/** Maximum new accounts per IP address over 24 h */
export const REGISTRATIONS_PER_IP_PER_DAY = 3;

/** open: everyone; invite: a member's link is required; closed: master code only */
export type RegistrationMode = 'open' | 'invite' | 'closed';
export const REGISTRATION_MODES = [
  'open',
  'invite',
  'closed',
] as const satisfies readonly RegistrationMode[];
/** How long a friend invitation link stays valid, in days */
export const FRIEND_INVITE_TTL_DAYS = 7;

/** A member's sign-up quota (unlimited = network administrator) */
export interface InviteQuota {
  used: number;
  limit: number;
  unlimited: boolean;
  windowDays: number;
}

/** Where an account came from: server link, friend link or master code (null = account older than tracking) */
export type InviteOrigin = 'SERVER' | 'FRIEND' | 'MASTER';

export interface AdminRegistrationSettings {
  mode: RegistrationMode;
  dailyCap: number;
  /** Accounts created in the last 24 h */
  last24h: number;
}

export interface AdminUserItem {
  id: string;
  username: string;
  discriminator: string;
  /** Masked address (e.g. lu•••@gm•••.com); the full address is fetched on demand, and that is logged */
  emailMasked: string;
  avatarUrl: string | null;
  emailVerified: boolean;
  isAdmin: boolean;
  twoFactorEnabled: boolean;
  createdAt: string;
  serverCount: number;
  messageCount: number;
  /** Current suspension (null if the account is active); suspendedUntil null = indefinite */
  suspension: { suspendedAt: string; suspendedUntil: string | null; reason: string | null } | null;
  /** Who brought this account in (null = master code or account older than tracking) */
  invitedBy: { id: string; username: string; discriminator: string } | null;
  invitedVia: InviteOrigin | null;
  /** Sign-ups this member brought in over the rolling period */
  inviteQuota: InviteQuota;
}

/** Detailed account card in the console (never the content of private messages). */
export interface AdminUserDetail {
  user: AdminUserItem;
  servers: { id: string; name: string; role: 'OWNER' | 'ADMIN' | 'MEMBER' }[];
  invitedUsers: {
    id: string;
    username: string;
    discriminator: string;
    via: InviteOrigin | null;
    createdAt: string;
  }[];
  reportsAgainst: {
    id: string;
    reason: ReportReason;
    status: ReportStatus;
    targetType: string;
    createdAt: string;
  }[];
  reportsFiled: number;
  directMessagesSent: number;
}

export interface AdminServerItem {
  id: string;
  name: string;
  description: string | null;
  iconUrl: string | null;
  owner: {
    id: string;
    username: string;
    emailMasked: string;
  };
  memberCount: number;
  channelCount: number;
  messageCount: number;
  createdAt: string;
}

export interface AdminChannelItem {
  id: string;
  serverId: string;
  serverName: string;
  name: string;
  type: 'TEXT' | 'VOICE';
  messageCount: number;
  createdAt: string;
}

// ==========================================
// Link preview & rich embed metadata
// ==========================================
// GIF search result (returned by the API's GIPHY proxy)
export interface GifSearchResult {
  id: string;
  title: string;
  previewUrl: string;
  originalUrl: string;
}

export interface LinkPreviewMetadata {
  url: string;
  originalUrl: string;
  title?: string;
  description?: string;
  siteName?: string;
  author?: string;
  imageUrl?: string;
  themeColor?: string;
  mediaType?: 'video' | 'audio' | 'photo' | 'article' | 'website';
  provider?: 'youtube' | 'spotify' | 'twitch' | 'twitter' | 'github' | 'generic';
  videoId?: string;
  iframeUrl?: string;
}

// ==========================================
// Shared music in a text channel
// ==========================================

/** Maximum number of tracks (current + queue) per channel. */
export const MUSIC_QUEUE_LIMIT = 500;

export interface MusicTrack {
  id: string;
  videoId: string;
  title: string;
  author: string | null;
  durationSec: number | null;
  addedBy: { id: string; username: string } | null;
}

export type MusicLogAction =
  | 'ADD'
  | 'REMOVE'
  | 'MOVE'
  | 'PLAY_NOW'
  | 'SKIP'
  | 'PLAY'
  | 'PAUSE'
  | 'SEEK'
  | 'UNAVAILABLE'
  | 'ENABLED'
  | 'DISABLED';

export interface MusicLogEntry {
  id: string;
  at: string;
  actor: { id: string; username: string } | null;
  action: MusicLogAction;
  title: string | null;
  detail: string | null;
}

/**
 * A channel's music state. The server is authoritative: the position is computed from
 * positionMs, measured at serverTime (server clock, in ms), and only advances while playing.
 */
export interface MusicState {
  channelId: string;
  serverId: string;
  enabled: boolean;
  version: number;
  current: MusicTrack | null;
  playing: boolean;
  // Paused because nobody is listening any more: resumes as soon as a listener comes back
  autoPaused: boolean;
  positionMs: number;
  serverTime: number;
  queue: MusicTrack[];
  listeners: { id: string; username: string }[];
  log: MusicLogEntry[];
}

export interface MusicActivity {
  channelId: string;
  serverId: string;
  hasTrack: boolean;
  playing: boolean;
  listenerCount: number;
}

export type MusicAckError = { ok: false; error: string };
export type MusicAck = (res: { ok: true; message?: string } | MusicAckError) => void;

// ==========================================
// Typing sounds created in the sound studio (platform owner only)
// ==========================================

/** Bounds for each setting, checked by the server: no profile can produce an extreme sound. */
export const KEYBOARD_SYNTH_LIMITS = {
  contact: [0, 100],
  brightness: [1000, 5000],
  pitch: [120, 320],
  body: [0, 100],
  resonance: [25, 160],
  thud: [0, 100],
  release: [0, 100],
  softness: [0, 100],
  variation: [0, 100],
  spacePitch: [50, 100],
} as const;

const synthNumber = (k: keyof typeof KEYBOARD_SYNTH_LIMITS) =>
  z.number().finite().min(KEYBOARD_SYNTH_LIMITS[k][0]).max(KEYBOARD_SYNTH_LIMITS[k][1]);

export const KeyboardSynthParamsSchema = z
  .object({
    contact: synthNumber('contact'),
    brightness: synthNumber('brightness'),
    pitch: synthNumber('pitch'),
    body: synthNumber('body'),
    resonance: synthNumber('resonance'),
    thud: synthNumber('thud'),
    release: synthNumber('release'),
    softness: synthNumber('softness'),
    variation: synthNumber('variation'),
    spacePitch: synthNumber('spacePitch'),
    stabilizers: z.boolean(),
  })
  .strict();
export type KeyboardSynthParamsInput = z.infer<typeof KeyboardSynthParamsSchema>;

export const KeyboardSoundProfileInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Le nom doit faire au moins 2 caractères')
    .max(32, '32 caractères au maximum'),
  params: KeyboardSynthParamsSchema,
});

export interface KeyboardSoundProfile {
  id: string;
  name: string;
  params: KeyboardSynthParamsInput;
  updatedAt: string;
}

// Bot arena: combat engine (shared between the server that computes and the app that replays)
export * from './arena.js';
import type { ProfileCosmetics } from './cosmetics.js';
export * from './cosmetics.js';

// ==========================================
// Steam (linked account, current game, games in common)
// ==========================================
export interface SteamNowPlaying {
  appId: number;
  name: string;
  /** Game start as seen by KZZT (ISO) */
  since: string;
}

export interface SteamAccountInfo {
  steamId: string;
  personaName: string;
  avatarUrl: string | null;
  shareLibrary: boolean;
  sharePlaying: boolean;
  /** 'private': Steam hides the games (private profile or game details) */
  libraryStatus: 'ok' | 'private' | 'pending';
  gameCount: number;
  gamesSyncedAt: string | null;
}

export interface SteamMe {
  enabled: boolean;
  account: SteamAccountInfo | null;
}

export interface SteamCommonGame {
  appId: number;
  name: string;
  iconUrl: string | null;
  owners: { userId: string; playtimeMinutes: number }[];
}

export interface SteamCommonGames {
  /** Server members who share their library */
  sharingCount: number;
  games: SteamCommonGame[];
}
