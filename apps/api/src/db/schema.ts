import {
  pgTable,
  uuid,
  varchar,
  text,
  timestamp,
  integer,
  boolean,
  pgEnum,
  index,
  uniqueIndex,
  jsonb,
  date,
  primaryKey,
} from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';
import type {
  FeedbackContext,
  MessageReaction,
  MessageReplyTo,
  PollData,
  SelfDestructData,
  ArenaStats,
  ArenaMatch,
  ArenaLook,
  DmCallEvent,
  DmPolicy,
  ProfileCosmetics,
} from '@kzzt/shared';

// Enums PostgreSQL
export const channelTypeEnum = pgEnum('channel_type', ['TEXT', 'VOICE']);
export const memberRoleEnum = pgEnum('member_role', ['OWNER', 'ADMIN', 'MEMBER']);

// Users
export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  username: varchar('username', { length: 32 }).notNull(),
  discriminator: varchar('discriminator', { length: 4 }).default('0001').notNull(),
  email: varchar('email', { length: 255 }).notNull().unique(),
  passwordHash: varchar('password_hash', { length: 255 }).notNull(),
  avatarUrl: text('avatar_url'),
  // Equipped skins (ids from the shared catalog), null = none
  cosmetics: jsonb('cosmetics').$type<ProfileCosmetics>(),
  // Device labels already used to sign in (« Mac · Chrome »): no new-sign-in alert for them
  knownDevices: jsonb('known_devices').$type<string[]>().default([]).notNull(),
  // Who can start a private message: 'servers' (friends and server members) or 'friends'
  dmPolicy: varchar('dm_policy', { length: 16 }).$type<DmPolicy>().default('servers').notNull(),
  emailVerified: boolean('email_verified').default(false).notNull(),
  isAdmin: boolean('is_admin').default(false).notNull(),
  stealthKeyEncrypted: text('stealth_key_encrypted'),
  stealthKeyHash: varchar('stealth_key_hash', { length: 64 }),
  // Account deleted by its owner (GDPR): the row is kept, emptied of all personal
  // data, so its channel messages still show under "UTILISATEUR SUPPRIMÉ".
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  // Suspended by the administration: sign-in impossible until suspendedUntil (null = permanent)
  suspendedAt: timestamp('suspended_at', { withTimezone: true }),
  suspendedUntil: timestamp('suspended_until', { withTimezone: true }),
  suspensionReason: varchar('suspension_reason', { length: 255 }),
  suspendedBy: uuid('suspended_by'),
  // Two-factor authentication (TOTP): encrypted secrets (AES-256-GCM), never stored in plain text
  twoFactorSecretEncrypted: text('two_factor_secret_encrypted'),
  twoFactorEnabledAt: timestamp('two_factor_enabled_at', { withTimezone: true }),
  twoFactorPendingSecretEncrypted: text('two_factor_pending_secret_encrypted'),
  twoFactorLastStep: integer('two_factor_last_step'),
  // Acceptance of the terms and privacy policy (version = accepted LEGAL_VERSION)
  legalAcceptedVersion: varchar('legal_accepted_version', { length: 32 }),
  legalAcceptedAt: timestamp('legal_accepted_at', { withTimezone: true }),
  // Where the account came from: member who brought it in and link type (null = older than tracking)
  invitedById: uuid('invited_by_id'),
  invitedVia: varchar('invited_via', { length: 16 }),
  // Invitation limit reset by the administration (only sign-ups after it count)
  inviteQuotaResetAt: timestamp('invite_quota_reset_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// Network settings editable from the console (e.g. registration open or closed)
export const platformSettings = pgTable('platform_settings', {
  key: varchar('key', { length: 64 }).primaryKey(),
  value: jsonb('value').notNull(),
  updatedBy: uuid('updated_by'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// Refresh tokens (sessions)
export const refreshTokens = pgTable(
  'refresh_tokens',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: varchar('token_hash', { length: 255 }).notNull(),
    // Same value across rotations: one row per renewal, one session per device
    sessionId: uuid('session_id').defaultRandom().notNull(),
    device: varchar('device', { length: 120 }).default('Appareil inconnu').notNull(),
    signedInAt: timestamp('signed_in_at', { withTimezone: true }).defaultNow().notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    // Rotation date: the newest row of a session gives its last use
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('refresh_tokens_user_session_idx').on(table.userId, table.sessionId)],
);

// QR code sign-in: the computer shows the code, an already signed-in phone approves it.
// Only the hashes (SHA-256) of the QR code and of the computer's secret are stored.
export const qrLoginRequests = pgTable('qr_login_requests', {
  id: uuid('id').defaultRandom().primaryKey(),
  codeHash: varchar('code_hash', { length: 64 }).notNull().unique(),
  pollHash: varchar('poll_hash', { length: 64 }).notNull().unique(),
  // pending → scanned → approved → consumed, or refused
  status: varchar('status', { length: 16 }).default('pending').notNull(),
  approvedBy: uuid('approved_by').references(() => users.id, { onDelete: 'cascade' }),
  device: varchar('device', { length: 120 }).notNull(),
  ip: varchar('ip', { length: 64 }).notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// Email verification tokens (sign-up confirmation)
export const emailVerificationTokens = pgTable(
  'email_verification_tokens',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: varchar('token_hash', { length: 255 }).notNull().unique(),
    pollTokenHash: varchar('poll_token_hash', { length: 255 }),
    verified: boolean('verified').default(false).notNull(),
    inviteServerId: uuid('invite_server_id'),
    inviteUserId: uuid('invite_user_id'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('email_verification_user_idx').on(table.userId),
    index('email_verification_token_idx').on(table.tokenHash),
    index('email_verification_poll_token_idx').on(table.pollTokenHash),
  ],
);

// Password reset tokens
export const passwordResetTokens = pgTable(
  'password_reset_tokens',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: varchar('token_hash', { length: 255 }).notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('password_reset_user_idx').on(table.userId),
    index('password_reset_token_idx').on(table.tokenHash),
  ],
);

// Servers
export const servers = pgTable('servers', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: varchar('name', { length: 64 }).notNull(),
  description: text('description'),
  iconUrl: text('icon_url'),
  ownerId: uuid('owner_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// Server members (join table with role)
export const serverMembers = pgTable(
  'server_members',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    serverId: uuid('server_id')
      .notNull()
      .references(() => servers.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: memberRoleEnum('role').default('MEMBER').notNull(),
    joinedAt: timestamp('joined_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('member_server_user_idx').on(table.serverId, table.userId)],
);

// Channels
export const channels = pgTable('channels', {
  id: uuid('id').defaultRandom().primaryKey(),
  serverId: uuid('server_id')
    .notNull()
    .references(() => servers.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 64 }).notNull(),
  type: channelTypeEnum('type').default('TEXT').notNull(),
  position: integer('position').default(0).notNull(),
  // Shared music enabled by an admin (text channels only)
  musicEnabled: boolean('music_enabled').default(false).notNull(),
  // Slow mode: seconds a member waits between two messages (0 = off, text channels only)
  slowmodeSeconds: integer('slowmode_seconds').default(0).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// Messages (index on (channelId, createdAt) for cursor pagination)
export const messages = pgTable(
  'messages',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    channelId: uuid('channel_id')
      .notNull()
      .references(() => channels.id, { onDelete: 'cascade' }),
    authorId: uuid('author_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    content: text('content').notNull(),
    replyTo: jsonb('reply_to').$type<MessageReplyTo | null>(),
    reactions: jsonb('reactions').$type<MessageReaction[]>().default([]),
    poll: jsonb('poll').$type<PollData | null>(),
    selfDestruct: jsonb('self_destruct').$type<SelfDestructData | null>(),
    // Arena challenge (null for an ordinary message)
    arena: jsonb('arena').$type<ArenaMatch | null>(),
    // Mentioned members (@name), checked on send
    mentions: jsonb('mentions').$type<string[]>().default([]),
    // Pinned by a server member (null otherwise)
    pinnedAt: timestamp('pinned_at', { withTimezone: true }),
    pinnedBy: uuid('pinned_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    // Date of the author's last text edit
    updatedAt: timestamp('updated_at', { withTimezone: true }),
  },
  (table) => [index('messages_channel_created_idx').on(table.channelId, table.createdAt)],
);

// Attachments
export const messageAttachments = pgTable('message_attachments', {
  id: uuid('id').defaultRandom().primaryKey(),
  messageId: uuid('message_id')
    .notNull()
    .references(() => messages.id, { onDelete: 'cascade' }),
  url: text('url').notNull(),
  filename: varchar('filename', { length: 255 }).notNull(),
  fileSize: integer('file_size').notNull(),
  mimeType: varchar('mime_type', { length: 128 }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// Server invites (short invitation links)
export const serverInvites = pgTable(
  'server_invites',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    code: varchar('code', { length: 32 }).notNull().unique(),
    serverId: uuid('server_id')
      .notNull()
      .references(() => servers.id, { onDelete: 'cascade' }),
    creatorId: uuid('creator_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    maxUses: integer('max_uses').default(0), // 0 = unlimited
    uses: integer('uses').default(0).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('invite_code_idx').on(table.code),
    index('invite_server_idx').on(table.serverId),
  ],
);

// Friend invites (direct friend invitation links, no server)
export const friendInvites = pgTable(
  'friend_invites',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    code: varchar('code', { length: 32 }).notNull().unique(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    maxUses: integer('max_uses').default(0), // 0 = unlimited
    uses: integer('uses').default(0).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('friend_invite_code_idx').on(table.code),
    index('friend_invite_user_idx').on(table.userId),
  ],
);

// Friendships
export const friendshipStatusEnum = pgEnum('friendship_status', ['PENDING', 'ACCEPTED', 'BLOCKED']);

export const friendships = pgTable(
  'friendships',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    requesterId: uuid('requester_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    addresseeId: uuid('addressee_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    status: friendshipStatusEnum('status').default('PENDING').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('friendships_requester_idx').on(table.requesterId),
    index('friendships_addressee_idx').on(table.addresseeId),
  ],
);

// Server bans (prevent coming back through an invitation)
export const serverBans = pgTable(
  'server_bans',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    serverId: uuid('server_id')
      .notNull()
      .references(() => servers.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    bannedBy: uuid('banned_by').references(() => users.id, { onDelete: 'set null' }),
    reason: varchar('reason', { length: 255 }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('server_bans_pair_idx').on(table.serverId, table.userId)],
);

// Reports (handled by the platform administrator). The reported content is copied
// when reported: it stays viewable even if the message is deleted afterwards.
// App feedback (bug, idea…) sent from the help panel; deleted with the account
export const feedback = pgTable(
  'feedback',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'cascade' }),
    type: varchar('type', { length: 16 }).notNull(), // BUG | IDEA | OTHER
    message: text('message').notNull(),
    context: jsonb('context').$type<FeedbackContext>().notNull(),
    status: varchar('status', { length: 16 }).default('OPEN').notNull(), // OPEN | DONE
    // Team reply (signed "Équipe KZZT", never the admin's name); replySeenAt: read by the author
    reply: text('reply'),
    repliedAt: timestamp('replied_at', { withTimezone: true }),
    replySeenAt: timestamp('reply_seen_at', { withTimezone: true }),
    resolvedBy: uuid('resolved_by').references(() => users.id, { onDelete: 'set null' }),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('feedback_status_created_idx').on(table.status, table.createdAt),
    index('feedback_user_idx').on(table.userId),
  ],
);

export const reports = pgTable(
  'reports',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    reporterId: uuid('reporter_id').references(() => users.id, { onDelete: 'set null' }),
    targetType: varchar('target_type', { length: 16 }).notNull(), // MESSAGE | DM | USER
    reportedUserId: uuid('reported_user_id').references(() => users.id, { onDelete: 'set null' }),
    messageId: uuid('message_id'),
    serverId: uuid('server_id'),
    context: varchar('context', { length: 200 }),
    contentSnapshot: text('content_snapshot'),
    attachmentsSnapshot: jsonb('attachments_snapshot')
      .$type<Array<{ url: string; filename?: string }>>()
      .default([]),
    reason: varchar('reason', { length: 32 }).notNull(),
    details: text('details'),
    status: varchar('status', { length: 16 }).default('OPEN').notNull(), // OPEN | RESOLVED | DISMISSED
    resolutionNote: text('resolution_note'),
    resolvedBy: uuid('resolved_by').references(() => users.id, { onDelete: 'set null' }),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('reports_status_created_idx').on(table.status, table.createdAt),
    index('reports_message_idx').on(table.messageId),
  ],
);

// Administration action log (GDPR accountability: who did what, when)
// Server moderation log: who did what (channels, members, messages deleted by a
// moderator, without their text). Visible to the server owner and admins, purged after 1 year.
export const serverAuditLog = pgTable(
  'server_audit_log',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    serverId: uuid('server_id')
      .notNull()
      .references(() => servers.id, { onDelete: 'cascade' }),
    actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
    action: varchar('action', { length: 32 }).notNull(),
    targetLabel: varchar('target_label', { length: 255 }),
    details: jsonb('details').$type<Record<string, string>>(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('server_audit_server_created_idx').on(table.serverId, table.createdAt)],
);

export const adminAuditLog = pgTable(
  'admin_audit_log',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    adminId: uuid('admin_id').references(() => users.id, { onDelete: 'set null' }),
    action: varchar('action', { length: 80 }).notNull(), // ex. « POST /users/:userId/suspend »
    targetType: varchar('target_type', { length: 32 }),
    targetId: uuid('target_id'),
    targetLabel: varchar('target_label', { length: 255 }),
    details: jsonb('details').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('admin_audit_created_idx').on(table.createdAt)],
);

// Two-factor backup codes (SHA-256 hashes, single use)
export const twoFactorBackupCodes = pgTable(
  'two_factor_backup_codes',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    codeHash: varchar('code_hash', { length: 64 }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('two_factor_backup_user_idx').on(table.userId)],
);

// Blocks between users (one-way: blocker_id no longer wants any contact with blocked_id)
export const userBlocks = pgTable(
  'user_blocks',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    blockerId: uuid('blocker_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    blockedId: uuid('blocked_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('user_blocks_pair_idx').on(table.blockerId, table.blockedId),
    index('user_blocks_blocked_idx').on(table.blockedId),
  ],
);

// Direct Messages
export const directMessages = pgTable(
  'direct_messages',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    senderId: uuid('sender_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    recipientId: uuid('recipient_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    content: text('content').notNull(),
    attachments: jsonb('attachments').$type<any[]>().default([]),
    replyTo: jsonb('reply_to').$type<MessageReplyTo | null>(),
    reactions: jsonb('reactions').$type<MessageReaction[]>().default([]),
    poll: jsonb('poll').$type<PollData | null>(),
    selfDestruct: jsonb('self_destruct').$type<SelfDestructData | null>(),
    callEvent: jsonb('call_event').$type<DmCallEvent | null>(),
    isRead: boolean('is_read').default(false).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    // Date of the author's last text edit
    updatedAt: timestamp('updated_at', { withTimezone: true }),
  },
  (table) => [
    index('direct_messages_sender_idx').on(table.senderId),
    index('direct_messages_recipient_idx').on(table.recipientId),
    index('direct_messages_created_idx').on(table.createdAt),
    index('direct_messages_recipient_read_idx').on(table.recipientId, table.isRead),
  ],
);

// Private conversations hidden by a user (for them only).
// Messages older than hidden_at are no longer shown to them; a new message brings the conversation back.
export const hiddenDmConversations = pgTable(
  'hidden_dm_conversations',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    contactId: uuid('contact_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    hiddenAt: timestamp('hidden_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('hidden_dm_conversations_pair_idx').on(table.userId, table.contactId)],
);

// Relations
export const usersRelations = relations(users, ({ many }) => ({
  memberships: many(serverMembers),
  ownedServers: many(servers),
  messages: many(messages),
  sentFriendRequests: many(friendships, { relationName: 'sentFriendRequests' }),
  receivedFriendRequests: many(friendships, { relationName: 'receivedFriendRequests' }),
  sentDirectMessages: many(directMessages, { relationName: 'sentDirectMessages' }),
  receivedDirectMessages: many(directMessages, { relationName: 'receivedDirectMessages' }),
  friendInvites: many(friendInvites),
}));

export const serversRelations = relations(servers, ({ one, many }) => ({
  owner: one(users, {
    fields: [servers.ownerId],
    references: [users.id],
  }),
  channels: many(channels),
  members: many(serverMembers),
  invites: many(serverInvites),
}));

export const serverInvitesRelations = relations(serverInvites, ({ one }) => ({
  server: one(servers, {
    fields: [serverInvites.serverId],
    references: [servers.id],
  }),
  creator: one(users, {
    fields: [serverInvites.creatorId],
    references: [users.id],
  }),
}));

export const friendInvitesRelations = relations(friendInvites, ({ one }) => ({
  user: one(users, {
    fields: [friendInvites.userId],
    references: [users.id],
  }),
}));

export const serverMembersRelations = relations(serverMembers, ({ one }) => ({
  server: one(servers, {
    fields: [serverMembers.serverId],
    references: [servers.id],
  }),
  user: one(users, {
    fields: [serverMembers.userId],
    references: [users.id],
  }),
}));

export const channelsRelations = relations(channels, ({ one, many }) => ({
  server: one(servers, {
    fields: [channels.serverId],
    references: [servers.id],
  }),
  messages: many(messages),
}));

export const messagesRelations = relations(messages, ({ one, many }) => ({
  channel: one(channels, {
    fields: [messages.channelId],
    references: [channels.id],
  }),
  author: one(users, {
    fields: [messages.authorId],
    references: [users.id],
  }),
  attachments: many(messageAttachments),
}));

export const messageAttachmentsRelations = relations(messageAttachments, ({ one }) => ({
  message: one(messages, {
    fields: [messageAttachments.messageId],
    references: [messages.id],
  }),
}));

export const friendshipsRelations = relations(friendships, ({ one }) => ({
  requester: one(users, {
    fields: [friendships.requesterId],
    references: [users.id],
    relationName: 'sentFriendRequests',
  }),
  addressee: one(users, {
    fields: [friendships.addresseeId],
    references: [users.id],
    relationName: 'receivedFriendRequests',
  }),
}));

export const directMessagesRelations = relations(directMessages, ({ one }) => ({
  sender: one(users, {
    fields: [directMessages.senderId],
    references: [users.id],
    relationName: 'sentDirectMessages',
  }),
  recipient: one(users, {
    fields: [directMessages.recipientId],
    references: [users.id],
    relationName: 'receivedDirectMessages',
  }),
}));

// Shared music in a text channel: tracks (current + queue), playback state, log.
// The current track stays in the tracks table; it is deleted when moving on to the next one.
export const channelMusicTracks = pgTable(
  'channel_music_tracks',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    channelId: uuid('channel_id')
      .notNull()
      .references(() => channels.id, { onDelete: 'cascade' }),
    videoId: varchar('video_id', { length: 11 }).notNull(),
    title: varchar('title', { length: 200 }).notNull(),
    author: varchar('author', { length: 120 }),
    durationSec: integer('duration_sec'),
    addedBy: uuid('added_by').references(() => users.id, { onDelete: 'set null' }),
    position: integer('position').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('channel_music_tracks_channel_pos_idx').on(table.channelId, table.position)],
);

// One row per channel; locked (FOR UPDATE) during each action so they apply one at a time.
export const channelMusicState = pgTable('channel_music_state', {
  channelId: uuid('channel_id')
    .primaryKey()
    .references(() => channels.id, { onDelete: 'cascade' }),
  currentTrackId: uuid('current_track_id'),
  playing: boolean('playing').default(false).notNull(),
  autoPaused: boolean('auto_paused').default(false).notNull(),
  // Playing: position = now - startedAt. Paused: position = pausedPositionMs.
  startedAt: timestamp('started_at', { withTimezone: true, mode: 'date' }),
  pausedPositionMs: integer('paused_position_ms').default(0).notNull(),
  version: integer('version').default(0).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// Log visible to channel members: only the last 50 actions are kept.
export const channelMusicLog = pgTable(
  'channel_music_log',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    channelId: uuid('channel_id')
      .notNull()
      .references(() => channels.id, { onDelete: 'cascade' }),
    actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
    action: varchar('action', { length: 16 }).notNull(),
    trackTitle: varchar('track_title', { length: 200 }),
    detail: varchar('detail', { length: 64 }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('channel_music_log_channel_created_idx').on(table.channelId, table.createdAt)],
);

// Typing sounds created in the sound studio (platform owner), offered to every member
export const keyboardSoundProfiles = pgTable('keyboard_sound_profiles', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: varchar('name', { length: 32 }).notNull(),
  params: jsonb('params').notNull(),
  createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// Arena: each player's bot (only one, valid on every server). Equal weapons: wins
// and fights are kept for fun, they do not make the bot stronger.
// A member's last visit to a channel ("Pendant ton absence" summary)
export const channelVisits = pgTable(
  'channel_visits',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    channelId: uuid('channel_id')
      .notNull()
      .references(() => channels.id, { onDelete: 'cascade' }),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull(),
    // Reactions received on their channel messages at that visit: the difference gives the new ones
    reactionsReceived: integer('reactions_received').default(0).notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.channelId] })],
);

export const arenaBots = pgTable('arena_bots', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  name: varchar('name', { length: 16 }).notNull(),
  stats: jsonb('stats').$type<ArenaStats>().notNull(),
  skill: varchar('skill', { length: 16 }).notNull(),
  // Appearance (skins), null = default
  look: jsonb('look').$type<ArenaLook>(),
  wins: integer('wins').default(0).notNull(),
  fights: integer('fights').default(0).notNull(),
  // Wins that unlock skins (capped per day against the same opponent)
  skinWins: integer('skin_wins').default(0).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// Arena: today's wins against each opponent (cap on skin unlocks)
export const arenaDailyWins = pgTable(
  'arena_daily_wins',
  {
    winnerId: uuid('winner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    opponentId: uuid('opponent_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    day: date('day').notNull(),
    count: integer('count').default(1).notNull(),
  },
  (t) => [primaryKey({ columns: [t.winnerId, t.opponentId, t.day] })],
);

// Steam: linked account (OpenID sign-in) and sharing settings
export const steamAccounts = pgTable('steam_accounts', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  steamId: varchar('steam_id', { length: 20 }).notNull().unique(),
  personaName: varchar('persona_name', { length: 64 }).notNull(),
  avatarUrl: text('avatar_url'),
  shareLibrary: boolean('share_library').default(false).notNull(),
  sharePlaying: boolean('share_playing').default(false).notNull(),
  // 'pending' before the first read, 'private' if Steam hides the games
  libraryStatus: varchar('library_status', { length: 16 }).default('pending').notNull(),
  gamesSyncedAt: timestamp('games_synced_at', { withTimezone: true }),
  linkedAt: timestamp('linked_at', { withTimezone: true }).defaultNow().notNull(),
});

// Steam: owned games (copy of the library, replaced on every refresh)
export const userSteamGames = pgTable(
  'user_steam_games',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    appId: integer('app_id').notNull(),
    name: varchar('name', { length: 255 }).notNull(),
    iconHash: varchar('icon_hash', { length: 64 }),
    playtimeMinutes: integer('playtime_minutes').default(0).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.appId] }),
    index('user_steam_games_app_idx').on(t.appId),
  ],
);
