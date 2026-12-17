import { InvitePolicyService } from './invite-policy.service.js';
import { FRIEND_INVITE_TTL_DAYS } from '@kzzt/shared';
import crypto from 'crypto';
import { db } from '../db/index.js';
import {
  friendships,
  users,
  serverMembers,
  servers,
  channels,
  friendInvites,
  directMessages,
  userBlocks,
  hiddenDmConversations,
} from '../db/schema.js';
import { eq, or, and, sql, desc, isNull, isNotNull, gt } from 'drizzle-orm';
import type {
  UserProfileSummary,
  BlockedUser,
  Friendship,
  FriendUser,
  DirectMessage,
  MessageReaction,
  MessageReplyTo,
  DmConversationSummary,
  PollData,
  SelfDestructData,
  DmCallEvent,
  MessageAttachment,
} from '@kzzt/shared';
import { viewSelfDestruct } from './message-payload.js';
import { ServerService } from './server.service.js';
import { getUserPresence, getIO, getContactIds } from '../socket/index.js';
import { UserError } from '../config/publicError.js';

/** Expiry date of a new friend invitation link */
function friendInviteExpiry() {
  return new Date(Date.now() + FRIEND_INVITE_TTL_DAYS * 24 * 60 * 60 * 1000);
}

/** Anti-spam cap: sent requests still unanswered. */
const MAX_PENDING_REQUESTS = 50;

export class FriendService {
  /**
   * Fetches all of a user's friends and requests
   */
  static async getFriends(userId: string): Promise<Friendship[]> {
    const rows = await db.query.friendships.findMany({
      where: or(eq(friendships.requesterId, userId), eq(friendships.addresseeId, userId)),
      with: {
        requester: true,
        addressee: true,
      },
    });

    return rows.map((row) => {
      const isRequester = row.requesterId === userId;
      const targetUser = isRequester ? row.addressee : row.requester;

      const friendUser: FriendUser = {
        id: targetUser.id,
        username: targetUser.username,
        discriminator: targetUser.discriminator,
        avatarUrl: targetUser.avatarUrl,
        status: getUserPresence(targetUser.id),
      };

      return {
        id: row.id,
        requesterId: row.requesterId,
        addresseeId: row.addresseeId,
        status: row.status as 'PENDING' | 'ACCEPTED' | 'BLOCKED',
        friend: friendUser,
        isRequester,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
      };
    });
  }

  /**
   * Sends a friend request by name or name#0001
   */
  static async sendFriendRequest(requesterId: string, usernameOrTag: string): Promise<Friendship> {
    const trimmed = usernameOrTag.trim();
    let targetUsername = trimmed;
    let targetDiscriminator: string | undefined = undefined;

    if (trimmed.includes('#')) {
      const parts = trimmed.split('#');
      targetUsername = parts[0]?.trim() || '';
      targetDiscriminator = parts[1]?.trim();
    }

    // Look up the target user (case-insensitive)
    const conditions = [
      sql`LOWER(${users.username}) = ${targetUsername.toLowerCase()}`,
      isNull(users.deletedAt),
    ];
    if (targetDiscriminator) {
      conditions.push(eq(users.discriminator, targetDiscriminator));
    }

    const targetUser = await db.query.users.findFirst({
      where: and(...conditions),
    });

    if (!targetUser) {
      throw new UserError(`Utilisateur introuvable avec l'identifiant "${usernameOrTag}"`);
    }

    if (targetUser.id === requesterId) {
      throw new UserError('Vous ne pouvez pas vous ajouter vous-même en ami.');
    }

    // Block in either direction: no request possible (without revealing who blocked)
    if (await this.isBlockedEitherWay(requesterId, targetUser.id)) {
      throw new UserError("Impossible d'envoyer une demande d'ami à cet utilisateur.");
    }

    // Check whether a relationship already exists
    const existing = await db.query.friendships.findFirst({
      where: or(
        and(eq(friendships.requesterId, requesterId), eq(friendships.addresseeId, targetUser.id)),
        and(eq(friendships.requesterId, targetUser.id), eq(friendships.addresseeId, requesterId)),
      ),
    });

    if (existing) {
      if (existing.status === 'ACCEPTED') {
        throw new UserError(`Vous êtes déjà ami avec ${targetUser.username}.`);
      }
      if (existing.status === 'PENDING') {
        if (existing.requesterId === requesterId) {
          throw new UserError("Une demande d'ami est déjà en attente.");
        } else {
          // The other person had already sent us a request: accept it automatically
          const [updated] = await db
            .update(friendships)
            .set({ status: 'ACCEPTED', updatedAt: new Date() })
            .where(eq(friendships.id, existing.id))
            .returning();

          return {
            id: updated!.id,
            requesterId: updated!.requesterId,
            addresseeId: updated!.addresseeId,
            status: 'ACCEPTED',
            friend: {
              id: targetUser.id,
              username: targetUser.username,
              discriminator: targetUser.discriminator,
              avatarUrl: targetUser.avatarUrl,
              status: getUserPresence(targetUser.id),
            },
            isRequester: false,
            createdAt: updated!.createdAt.toISOString(),
            updatedAt: updated!.updatedAt.toISOString(),
          };
        }
      }
    }

    const pending = await db.$count(
      friendships,
      and(eq(friendships.requesterId, requesterId), eq(friendships.status, 'PENDING')),
    );
    if (pending >= MAX_PENDING_REQUESTS) {
      throw new UserError(
        `Trop de demandes d'ami en attente (${MAX_PENDING_REQUESTS} au maximum) : attendez des réponses ou annulez-en.`,
      );
    }

    // Create the new request
    const [created] = await db
      .insert(friendships)
      .values({
        requesterId,
        addresseeId: targetUser.id,
        status: 'PENDING',
      })
      .returning();

    return {
      id: created!.id,
      requesterId: created!.requesterId,
      addresseeId: created!.addresseeId,
      status: 'PENDING',
      friend: {
        id: targetUser.id,
        username: targetUser.username,
        discriminator: targetUser.discriminator,
        avatarUrl: targetUser.avatarUrl,
        status: getUserPresence(targetUser.id),
      },
      isRequester: true,
      createdAt: created!.createdAt.toISOString(),
      updatedAt: created!.updatedAt.toISOString(),
    };
  }

  /**
   * Accepts a friend request
   */
  static async acceptFriendRequest(
    userId: string,
    friendshipId: string,
  ): Promise<Friendship & { requesterUser?: any; addresseeUser?: any }> {
    const existing = await db.query.friendships.findFirst({
      where: and(
        eq(friendships.id, friendshipId),
        eq(friendships.addresseeId, userId),
        eq(friendships.status, 'PENDING'),
      ),
      with: {
        requester: true,
        addressee: true,
      },
    });

    if (!existing) {
      throw new UserError("Demande d'ami introuvable ou déjà traitée.");
    }

    const [updated] = await db
      .update(friendships)
      .set({ status: 'ACCEPTED', updatedAt: new Date() })
      .where(eq(friendships.id, friendshipId))
      .returning();

    return {
      id: updated!.id,
      requesterId: updated!.requesterId,
      addresseeId: updated!.addresseeId,
      status: 'ACCEPTED',
      friend: {
        id: existing.requester.id,
        username: existing.requester.username,
        discriminator: existing.requester.discriminator,
        avatarUrl: existing.requester.avatarUrl,
        status: getUserPresence(existing.requester.id),
      },
      isRequester: false,
      createdAt: updated!.createdAt.toISOString(),
      updatedAt: updated!.updatedAt.toISOString(),
      requesterUser: existing.requester,
      addresseeUser: existing.addressee,
    };
  }

  /**
   * Declines a request or removes a friend
   */
  static async removeFriendship(
    userId: string,
    friendshipIdOrUserId: string,
  ): Promise<{ otherUserId: string; otherUsername?: string; currentUsername?: string }> {
    const existing = await db.query.friendships.findFirst({
      where: or(
        and(
          eq(friendships.id, friendshipIdOrUserId),
          or(eq(friendships.requesterId, userId), eq(friendships.addresseeId, userId)),
        ),
        and(eq(friendships.requesterId, userId), eq(friendships.addresseeId, friendshipIdOrUserId)),
        and(eq(friendships.requesterId, friendshipIdOrUserId), eq(friendships.addresseeId, userId)),
      ),
      with: {
        requester: true,
        addressee: true,
      },
    });

    if (!existing) {
      return { otherUserId: friendshipIdOrUserId };
    }

    const isRequester = existing.requesterId === userId;
    const otherUserId = isRequester ? existing.addresseeId : existing.requesterId;
    const otherUsername = isRequester ? existing.addressee?.username : existing.requester?.username;
    const currentUsername = isRequester
      ? existing.requester?.username
      : existing.addressee?.username;

    await db.delete(friendships).where(eq(friendships.id, existing.id));
    return { otherUserId, otherUsername, currentUsername };
  }

  /**
   * Invites a friend straight into a server / voice channel
   */
  static async inviteFriendToChannel(
    userId: string,
    friendId: string,
    channelId: string,
    serverId: string,
  ) {
    // Check that the server and the channel exist
    const targetServer = await db.query.servers.findFirst({
      where: eq(servers.id, serverId),
    });
    if (!targetServer) throw new UserError('Serveur introuvable.');

    const targetChannel = await db.query.channels.findFirst({
      where: and(eq(channels.id, channelId), eq(channels.serverId, serverId)),
    });
    if (!targetChannel) throw new UserError('Salon introuvable.');

    // Check whether the friend is already a member of the server
    const existingMembership = await db.query.serverMembers.findFirst({
      where: and(eq(serverMembers.serverId, serverId), eq(serverMembers.userId, friendId)),
    });

    if (existingMembership) {
      throw new UserError('Cet ami est déjà membre de ce serveur.');
    }

    // The inviter's still-valid invitation code (reused, or recreated after 24 h)
    const { code: inviteCode } = await ServerService.createInvite(userId, serverId);

    const currentUser = await db.query.users.findFirst({
      where: eq(users.id, userId),
    });

    const friendUser = await db.query.users.findFirst({
      where: eq(users.id, friendId),
    });

    return {
      success: true,
      serverId: targetServer.id,
      serverName: targetServer.name,
      channelId: targetChannel.id,
      channelName: targetChannel.name,
      invitedBy: currentUser?.username || 'Un ami',
      inviteCode,
      friendUsername: friendUser?.username || 'Ami',
    };
  }

  /**
   * Permission to talk privately: confirmed friends or members of at least one shared server,
   * never when blocked. Also returns the relationship status for the UI.
   */
  /**
   * A user's card as seen by another: only for a contact (shared server, friend or request,
   * DM partner), otherwise null. The lists only show what both already share.
   */
  static async getProfileSummary(
    viewerId: string,
    targetId: string,
  ): Promise<UserProfileSummary | null> {
    if (viewerId === targetId || !(await getContactIds(viewerId)).includes(targetId)) return null;
    const target = await db.query.users.findFirst({
      where: and(eq(users.id, targetId), isNull(users.deletedAt)),
    });
    if (!target) return null;

    const [friendship, mutualServers, mutualFriends] = await Promise.all([
      db.query.friendships.findFirst({
        where: and(
          eq(friendships.status, 'ACCEPTED'),
          or(
            and(eq(friendships.requesterId, viewerId), eq(friendships.addresseeId, targetId)),
            and(eq(friendships.requesterId, targetId), eq(friendships.addresseeId, viewerId)),
          ),
        ),
      }),
      db.execute<{ id: string; name: string; icon_url: string | null }>(sql`
        SELECT s.id, s.name, s.icon_url FROM servers s
        JOIN server_members a ON a.server_id = s.id AND a.user_id = ${viewerId}
        JOIN server_members b ON b.server_id = s.id AND b.user_id = ${targetId}
        ORDER BY lower(s.name)
      `),
      db.execute<{
        id: string;
        username: string;
        discriminator: string;
        avatar_url: string | null;
      }>(sql`
        WITH mine AS (
          SELECT CASE WHEN requester_id = ${viewerId} THEN addressee_id ELSE requester_id END AS id
          FROM friendships WHERE status = 'ACCEPTED' AND (requester_id = ${viewerId} OR addressee_id = ${viewerId})
        ), theirs AS (
          SELECT CASE WHEN requester_id = ${targetId} THEN addressee_id ELSE requester_id END AS id
          FROM friendships WHERE status = 'ACCEPTED' AND (requester_id = ${targetId} OR addressee_id = ${targetId})
        )
        SELECT u.id, u.username, u.discriminator, u.avatar_url FROM users u
        WHERE u.id IN (SELECT id FROM mine) AND u.id IN (SELECT id FROM theirs) AND u.deleted_at IS NULL
        ORDER BY lower(u.username)
      `),
    ]);

    return {
      user: {
        id: target.id,
        username: target.username,
        discriminator: target.discriminator,
        avatarUrl: target.avatarUrl,
        createdAt: target.createdAt.toISOString(),
      },
      friendsSince: friendship ? friendship.updatedAt.toISOString() : null,
      mutualServers: (
        mutualServers as unknown as { id: string; name: string; icon_url: string | null }[]
      ).map((s) => ({ id: s.id, name: s.name, iconUrl: s.icon_url })),
      mutualFriends: (
        mutualFriends as unknown as {
          id: string;
          username: string;
          discriminator: string;
          avatar_url: string | null;
        }[]
      ).map((f) => ({
        id: f.id,
        username: f.username,
        discriminator: f.discriminator,
        avatarUrl: f.avatar_url,
      })),
    };
  }

  static async getDmPermission(
    userId: string,
    targetId: unknown,
  ): Promise<{
    canMessage: boolean;
    friendshipStatus: 'PENDING' | 'ACCEPTED' | 'BLOCKED' | null;
    blockedByMe?: boolean;
    /** Not friends and one side accepts friends only: who set it */
    friendsOnly?: 'me' | 'them';
  }> {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (typeof targetId !== 'string' || !uuidRegex.test(targetId)) {
      return { canMessage: false, friendshipStatus: null };
    }
    if (targetId === userId) return { canMessage: true, friendshipStatus: null };

    try {
      const blocks = await this.getBlocksBetween(userId, targetId);
      if (blocks.blockedByMe || blocks.blockedByThem) {
        return { canMessage: false, friendshipStatus: 'BLOCKED', blockedByMe: blocks.blockedByMe };
      }

      const friendship = await db.query.friendships.findFirst({
        where: or(
          and(eq(friendships.requesterId, userId), eq(friendships.addresseeId, targetId)),
          and(eq(friendships.requesterId, targetId), eq(friendships.addresseeId, userId)),
        ),
        columns: { status: true },
      });
      const friendshipStatus =
        (friendship?.status as 'PENDING' | 'ACCEPTED' | 'BLOCKED' | undefined) ?? null;
      if (friendshipStatus === 'BLOCKED') return { canMessage: false, friendshipStatus };
      if (friendshipStatus === 'ACCEPTED') return { canMessage: true, friendshipStatus };

      // "Friends only" on either side: a shared server is not enough
      const policies = await db
        .select({ id: users.id, dmPolicy: users.dmPolicy })
        .from(users)
        .where(or(eq(users.id, userId), eq(users.id, targetId)));
      const friendsOnly = (id: string) =>
        policies.some((p) => p.id === id && p.dmPolicy === 'friends');
      if (friendsOnly(targetId))
        return { canMessage: false, friendshipStatus, friendsOnly: 'them' };
      if (friendsOnly(userId)) return { canMessage: false, friendshipStatus, friendsOnly: 'me' };

      const shared = await db.execute(sql`
        SELECT 1 FROM server_members a
        JOIN server_members b ON a.server_id = b.server_id
        WHERE a.user_id = ${userId} AND b.user_id = ${targetId}
        LIMIT 1
      `);
      return { canMessage: shared.length > 0, friendshipStatus };
    } catch {
      return { canMessage: false, friendshipStatus: null };
    }
  }

  static async canDirectMessage(userId: string, targetId: unknown): Promise<boolean> {
    return (await this.getDmPermission(userId, targetId)).canMessage;
  }

  // ===================== Blocks between users =====================

  /** Blocks between two users, in each direction. */
  static async getBlocksBetween(
    userId: string,
    otherId: string,
  ): Promise<{ blockedByMe: boolean; blockedByThem: boolean }> {
    const rows = await db
      .select({ blockerId: userBlocks.blockerId })
      .from(userBlocks)
      .where(
        or(
          and(eq(userBlocks.blockerId, userId), eq(userBlocks.blockedId, otherId)),
          and(eq(userBlocks.blockerId, otherId), eq(userBlocks.blockedId, userId)),
        ),
      );
    return {
      blockedByMe: rows.some((r) => r.blockerId === userId),
      blockedByThem: rows.some((r) => r.blockerId === otherId),
    };
  }

  static async isBlockedEitherWay(userId: string, otherId: string): Promise<boolean> {
    const { blockedByMe, blockedByThem } = await this.getBlocksBetween(userId, otherId);
    return blockedByMe || blockedByThem;
  }

  /** Users blocked by userId (most recent first). */
  static async getBlockedUsers(userId: string): Promise<BlockedUser[]> {
    const rows = await db
      .select({
        id: users.id,
        username: users.username,
        discriminator: users.discriminator,
        avatarUrl: users.avatarUrl,
        blockedAt: userBlocks.createdAt,
      })
      .from(userBlocks)
      .innerJoin(users, eq(userBlocks.blockedId, users.id))
      .where(and(eq(userBlocks.blockerId, userId), isNull(users.deletedAt)))
      .orderBy(desc(userBlocks.createdAt));
    return rows.map((r) => ({ ...r, blockedAt: r.blockedAt.toISOString() }));
  }

  /**
   * Blocks a user: any friendship (accepted or pending) between the two is deleted,
   * DMs and friend requests become impossible in both directions.
   */
  static async blockUser(userId: string, targetId: string): Promise<{ hadFriendship: boolean }> {
    if (targetId === userId) {
      throw new UserError('Vous ne pouvez pas vous bloquer vous-même.');
    }
    const target = await db.query.users.findFirst({
      where: and(eq(users.id, targetId), isNull(users.deletedAt)),
      columns: { id: true },
    });
    if (!target) {
      throw new UserError('Utilisateur introuvable.');
    }

    return db.transaction(async (tx) => {
      const removed = await tx
        .delete(friendships)
        .where(
          or(
            and(eq(friendships.requesterId, userId), eq(friendships.addresseeId, targetId)),
            and(eq(friendships.requesterId, targetId), eq(friendships.addresseeId, userId)),
          ),
        )
        .returning({ id: friendships.id });
      await tx
        .insert(userBlocks)
        .values({ blockerId: userId, blockedId: targetId })
        .onConflictDoNothing();
      return { hadFriendship: removed.length > 0 };
    });
  }

  static async unblockUser(userId: string, targetId: string): Promise<void> {
    await db
      .delete(userBlocks)
      .where(and(eq(userBlocks.blockerId, userId), eq(userBlocks.blockedId, targetId)));
  }

  private static schemaInitialized = false;

  /**
   * Idempotently creates the direct message table and indexes
   */
  static async ensureTableExists(): Promise<void> {
    if (this.schemaInitialized) return;
    try {
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS direct_messages (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          sender_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          recipient_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          content TEXT NOT NULL,
          attachments JSONB DEFAULT '[]'::jsonb,
          reply_to JSONB,
          reactions JSONB DEFAULT '[]'::jsonb,
          created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
        )
      `);
      await db.execute(sql`
        ALTER TABLE direct_messages ADD COLUMN IF NOT EXISTS reply_to JSONB
      `);
      await db.execute(sql`
        ALTER TABLE direct_messages ADD COLUMN IF NOT EXISTS reactions JSONB DEFAULT '[]'::jsonb
      `);
      await db.execute(sql`
        ALTER TABLE direct_messages ADD COLUMN IF NOT EXISTS is_read BOOLEAN DEFAULT false NOT NULL
      `);
      await db.execute(sql`
        ALTER TABLE direct_messages ADD COLUMN IF NOT EXISTS poll JSONB
      `);
      await db.execute(sql`
        ALTER TABLE direct_messages ADD COLUMN IF NOT EXISTS self_destruct JSONB
      `);
      await db.execute(sql`
        ALTER TABLE direct_messages ADD COLUMN IF NOT EXISTS call_event JSONB
      `);
      await db.execute(sql`
        ALTER TABLE direct_messages ADD COLUMN IF NOT EXISTS updated_at timestamp with time zone
      `);
      await db.execute(sql`
        CREATE INDEX IF NOT EXISTS direct_messages_sender_idx ON direct_messages(sender_id)
      `);
      await db.execute(sql`
        CREATE INDEX IF NOT EXISTS direct_messages_recipient_idx ON direct_messages(recipient_id)
      `);
      await db.execute(sql`
        CREATE INDEX IF NOT EXISTS direct_messages_created_idx ON direct_messages(created_at)
      `);
      await db.execute(sql`
        CREATE INDEX IF NOT EXISTS direct_messages_recipient_read_idx ON direct_messages(recipient_id, is_read)
      `);
      await db.execute(sql`
        CREATE TABLE IF NOT EXISTS hidden_dm_conversations (
          user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          contact_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          hidden_at TIMESTAMPTZ DEFAULT NOW() NOT NULL
        )
      `);
      await db.execute(sql`
        CREATE UNIQUE INDEX IF NOT EXISTS hidden_dm_conversations_pair_idx ON hidden_dm_conversations(user_id, contact_id)
      `);
      this.schemaInitialized = true;
    } catch (err) {
      console.warn('Erreur vérification table direct_messages :', err);
    }
  }

  /**
   * Saves a direct message. isRead: already read by the recipient
   * (call rows that should not light up the unread dot).
   */
  static async saveDirectMessage(dm: DirectMessage, isRead = false): Promise<void> {
    await this.ensureTableExists();
    try {
      await db
        .insert(directMessages)
        .values({
          id: dm.id,
          senderId: dm.senderId,
          recipientId: dm.recipientId,
          content: dm.content,
          attachments: dm.attachments || [],
          replyTo: dm.replyTo || null,
          reactions: dm.reactions || [],
          poll: dm.poll || null,
          selfDestruct: dm.selfDestruct || null,
          callEvent: dm.callEvent || null,
          isRead,
          createdAt: dm.createdAt ? new Date(dm.createdAt) : new Date(),
        })
        .onConflictDoNothing();
    } catch (err) {
      console.error('Erreur persistance direct message :', err);
      throw err;
    }
  }

  /**
   * Fetches the private message history between two users
   */
  static async getDirectMessages(
    userId: string,
    friendId: string,
    limit = 50,
    before?: string,
  ): Promise<{ messages: DirectMessage[]; hasMore: boolean }> {
    await this.ensureTableExists();
    try {
      const hiddenAt = await this.getConversationHiddenAt(userId, friendId);
      const rows = await db
        .select({
          id: directMessages.id,
          senderId: directMessages.senderId,
          recipientId: directMessages.recipientId,
          content: directMessages.content,
          attachments: directMessages.attachments,
          replyTo: directMessages.replyTo,
          reactions: directMessages.reactions,
          poll: directMessages.poll,
          selfDestruct: directMessages.selfDestruct,
          callEvent: directMessages.callEvent,
          createdAt: directMessages.createdAt,
          updatedAt: directMessages.updatedAt,
          authorId: users.id,
          username: users.username,
          discriminator: users.discriminator,
          avatarUrl: users.avatarUrl,
          userCreatedAt: users.createdAt,
        })
        .from(directMessages)
        .leftJoin(users, eq(directMessages.senderId, users.id))
        .where(
          and(
            or(
              and(eq(directMessages.senderId, userId), eq(directMessages.recipientId, friendId)),
              and(eq(directMessages.senderId, friendId), eq(directMessages.recipientId, userId)),
            ),
            hiddenAt ? gt(directMessages.createdAt, hiddenAt) : undefined,
            // Older page: messages before the given one (same approach as channels)
            before
              ? sql`(${directMessages.createdAt}, ${directMessages.id}) < (select d2.created_at, d2.id from direct_messages d2 where d2.id = ${before})`
              : undefined,
          ),
        )
        .orderBy(desc(directMessages.createdAt), desc(directMessages.id))
        .limit(limit + 1);

      const hasMore = rows.length > limit;
      if (hasMore) rows.pop();

      // Self-destructing message read to the end by its recipient: deleted for both
      const nowMs = Date.now();
      const activeRows = rows.filter((r) => {
        const readEnd = (r.selfDestruct as SelfDestructData | null)?.reads?.[r.recipientId];
        if (readEnd && Date.parse(readEnd) <= nowMs) {
          db.delete(directMessages)
            .where(eq(directMessages.id, r.id))
            .catch(() => {});
          return false;
        }
        return true;
      });

      const list: DirectMessage[] = activeRows
        .map((r): DirectMessage => ({
          id: r.id,
          senderId: r.senderId,
          recipientId: r.recipientId,
          content: r.content,
          attachments: (r.attachments as any[]) || [],
          replyTo: (r.replyTo as MessageReplyTo) || null,
          reactions: (r.reactions as MessageReaction[]) || [],
          poll: (r.poll as PollData) || null,
          selfDestruct: (r.selfDestruct as SelfDestructData) || null,
          callEvent: (r.callEvent as DmCallEvent) || null,
          sender: {
            id: r.authorId || r.senderId,
            username: r.username || 'Utilisateur supprimé',
            discriminator: r.discriminator || '0000',
            avatarUrl: r.avatarUrl || null,
            createdAt: r.userCreatedAt ? r.userCreatedAt.toISOString() : new Date().toISOString(),
          },
          createdAt: r.createdAt ? r.createdAt.toISOString() : new Date().toISOString(),
          updatedAt: r.updatedAt ? r.updatedAt.toISOString() : null,
        }))
        .flatMap((dm) => viewSelfDestruct(dm, dm.senderId, userId, nowMs) ?? [])
        .reverse();

      return { messages: list, hasMore };
    } catch (err) {
      console.error('Erreur lecture direct messages :', err);
      return { messages: [], hasMore: false };
    }
  }

  /**
   * Purges every private message exchanged between two users
   */
  static async purgeDirectMessages(userId: string, targetUserId: string): Promise<void> {
    await this.ensureTableExists();
    try {
      await db
        .delete(directMessages)
        .where(
          or(
            and(eq(directMessages.senderId, userId), eq(directMessages.recipientId, targetUserId)),
            and(eq(directMessages.senderId, targetUserId), eq(directMessages.recipientId, userId)),
          ),
        );
    } catch (err) {
      console.error('Erreur purge direct messages :', err);
      throw err;
    }
  }

  /**
   * Date from which the user hid their conversation with this contact (null if never hidden)
   */
  private static async getConversationHiddenAt(
    userId: string,
    contactId: string,
  ): Promise<Date | null> {
    const [row] = await db
      .select({ hiddenAt: hiddenDmConversations.hiddenAt })
      .from(hiddenDmConversations)
      .where(
        and(
          eq(hiddenDmConversations.userId, userId),
          eq(hiddenDmConversations.contactId, contactId),
        ),
      )
      .limit(1);
    return row?.hiddenAt ?? null;
  }

  /**
   * Hides a conversation for this user only: the other person keeps their history.
   * Messages already exchanged are no longer shown to them; a new message brings the conversation back.
   */
  static async hideConversation(userId: string, contactId: string): Promise<void> {
    await this.ensureTableExists();
    const now = new Date();
    await db
      .insert(hiddenDmConversations)
      .values({ userId, contactId, hiddenAt: now })
      .onConflictDoUpdate({
        target: [hiddenDmConversations.userId, hiddenDmConversations.contactId],
        set: { hiddenAt: now },
      });
    // Hidden messages must no longer count as unread
    await this.markDirectMessagesAsRead(userId, contactId);
  }

  /**
   * Marks the messages received from a contact as read by the signed-in user
   */
  static async markDirectMessagesAsRead(userId: string, senderId: string): Promise<void> {
    await this.ensureTableExists();
    try {
      await db
        .update(directMessages)
        .set({ isRead: true })
        .where(
          and(
            eq(directMessages.recipientId, userId),
            eq(directMessages.senderId, senderId),
            eq(directMessages.isRead, false),
          ),
        );
    } catch (err) {
      console.warn('Erreur markDirectMessagesAsRead :', err);
    }
  }

  /**
   * Lists all of the user's active private conversations with unread counts
   */
  static async getConversations(userId: string): Promise<DmConversationSummary[]> {
    await this.ensureTableExists();
    try {
      // Messages older than when a conversation was hidden are ignored (conversation hidden for this user)
      const distinctUsers = await db.execute(sql`
        SELECT
          dm.contact_id,
          MAX(dm.created_at) AS last_activity,
          MAX(h.hidden_at) AS hidden_at,
          COUNT(CASE WHEN dm.recipient_id = ${userId}::uuid AND dm.is_read = false THEN 1 END) AS unread_count
        FROM (
          SELECT
            CASE WHEN sender_id = ${userId}::uuid THEN recipient_id ELSE sender_id END AS contact_id,
            recipient_id, is_read, created_at
          FROM direct_messages
          WHERE sender_id = ${userId}::uuid OR recipient_id = ${userId}::uuid
        ) dm
        LEFT JOIN hidden_dm_conversations h
          ON h.user_id = ${userId}::uuid AND h.contact_id = dm.contact_id
        WHERE h.hidden_at IS NULL OR dm.created_at > h.hidden_at
        GROUP BY dm.contact_id
        ORDER BY last_activity DESC
      `);

      const rows = (
        Array.isArray(distinctUsers) ? distinctUsers : (distinctUsers as any)?.rows || []
      ) as Array<{
        contact_id: string;
        last_activity: string;
        hidden_at: string | Date | null;
        unread_count: string | number;
      }>;

      if (rows.length === 0) return [];

      const contactIds = rows.map((r) => r.contact_id);

      const userRows = await db
        .select({
          id: users.id,
          username: users.username,
          discriminator: users.discriminator,
          avatarUrl: users.avatarUrl,
        })
        .from(users)
        .where(sql`${users.id} IN ${contactIds}`);

      const userMap = new Map(userRows.map((u) => [u.id, u]));
      const conversations: DmConversationSummary[] = [];

      for (const row of rows) {
        const contact = userMap.get(row.contact_id);
        if (!contact) continue;

        const [lastMsg] = await db
          .select({
            id: directMessages.id,
            content: directMessages.content,
            selfDestruct: directMessages.selfDestruct,
            senderId: directMessages.senderId,
            createdAt: directMessages.createdAt,
          })
          .from(directMessages)
          .where(
            and(
              or(
                and(
                  eq(directMessages.senderId, userId),
                  eq(directMessages.recipientId, row.contact_id),
                ),
                and(
                  eq(directMessages.senderId, row.contact_id),
                  eq(directMessages.recipientId, userId),
                ),
              ),
              row.hidden_at ? gt(directMessages.createdAt, new Date(row.hidden_at)) : undefined,
            ),
          )
          .orderBy(desc(directMessages.createdAt))
          .limit(1);

        conversations.push({
          friend: {
            id: contact.id,
            username: contact.username,
            discriminator: contact.discriminator,
            avatarUrl: contact.avatarUrl,
            status: getUserPresence(contact.id),
          },
          unreadCount: parseInt(String(row.unread_count || 0), 10),
          lastMessage: lastMsg
            ? {
                id: lastMsg.id,
                // Never the text of a self-destructing message in a preview
                content: lastMsg.selfDestruct ? '' : lastMsg.content,
                senderId: lastMsg.senderId,
                createdAt: lastMsg.createdAt.toISOString(),
              }
            : null,
        });
      }

      return conversations;
    } catch (err) {
      console.error('Erreur getConversations :', err);
      return [];
    }
  }

  /**
   * Toggles a reaction (emoji) on a private message
   */
  static async toggleReaction(
    messageId: string,
    userId: string,
    emoji: string,
  ): Promise<MessageReaction[]> {
    await this.ensureTableExists();
    const [msg] = await db
      .select({
        reactions: directMessages.reactions,
        senderId: directMessages.senderId,
        recipientId: directMessages.recipientId,
      })
      .from(directMessages)
      .where(eq(directMessages.id, messageId))
      .limit(1);

    // Only the two participants of the conversation can react
    if (!msg || (msg.senderId !== userId && msg.recipientId !== userId)) {
      throw new UserError('Message direct introuvable');
    }

    const currentReactions: MessageReaction[] = Array.isArray(msg.reactions)
      ? [...(msg.reactions as MessageReaction[])]
      : [];

    // Rule: a single emoji reaction per user per private message.
    // Clicking the same emoji -> removes the reaction.
    // Clicking another emoji -> the old emoji is replaced by the new one.
    const alreadyReactedEmoji = currentReactions.find((r) => r.users.includes(userId))?.emoji;

    if (alreadyReactedEmoji === emoji) {
      // Toggle off: remove the current reaction
      const existingIndex = currentReactions.findIndex((r) => r.emoji === emoji);
      if (existingIndex >= 0) {
        const existing = {
          ...currentReactions[existingIndex]!,
          users: currentReactions[existingIndex]!.users.filter((u) => u !== userId),
        };
        existing.count = existing.users.length;
        if (existing.count === 0) {
          currentReactions.splice(existingIndex, 1);
        } else {
          currentReactions[existingIndex] = existing;
        }
      }
    } else {
      // If the user already had another emoji, remove it first
      if (alreadyReactedEmoji) {
        const oldIndex = currentReactions.findIndex((r) => r.emoji === alreadyReactedEmoji);
        if (oldIndex >= 0) {
          const old = {
            ...currentReactions[oldIndex]!,
            users: currentReactions[oldIndex]!.users.filter((u) => u !== userId),
          };
          old.count = old.users.length;
          if (old.count === 0) {
            currentReactions.splice(oldIndex, 1);
          } else {
            currentReactions[oldIndex] = old;
          }
        }
      }

      // Add the new emoji
      const targetIndex = currentReactions.findIndex((r) => r.emoji === emoji);
      if (targetIndex >= 0) {
        const target = {
          ...currentReactions[targetIndex]!,
          users: [...currentReactions[targetIndex]!.users, userId],
        };
        target.count = target.users.length;
        currentReactions[targetIndex] = target;
      } else {
        currentReactions.push({
          emoji,
          count: 1,
          users: [userId],
        });
      }
    }

    await db
      .update(directMessages)
      .set({ reactions: currentReactions })
      .where(eq(directMessages.id, messageId));

    return currentReactions;
  }

  /**
   * Deletes a private message (your own, or a call row of the conversation)
   */
  static async deleteDirectMessage(messageId: string, userId: string): Promise<void> {
    await this.ensureTableExists();
    await db.delete(directMessages).where(
      and(
        eq(directMessages.id, messageId),
        or(
          eq(directMessages.senderId, userId),
          // Call row: the recipient can delete it too
          and(isNotNull(directMessages.callEvent), eq(directMessages.recipientId, userId)),
        ),
      ),
    );
  }

  /** Edits the text of a private message (sender only, ordinary text messages). */
  static async editDirectMessage(
    messageId: string,
    userId: string,
    content: string,
  ): Promise<{ senderId: string; recipientId: string; content: string; updatedAt: string } | null> {
    const text = content.trim();
    if (!text || text.length > 3000)
      throw new UserError('Le message doit contenir entre 1 et 3000 caractères.');
    await this.ensureTableExists();
    const [dm] = await db
      .select()
      .from(directMessages)
      .where(eq(directMessages.id, messageId))
      .limit(1);
    if (!dm || dm.senderId !== userId)
      throw new UserError('Seul l’expéditeur peut modifier ce message');
    if (dm.poll || dm.selfDestruct || dm.callEvent)
      throw new UserError('Ce type de message ne peut pas être modifié');
    if (dm.content === text) return null;
    const updatedAt = new Date();
    await db
      .update(directMessages)
      .set({ content: text, updatedAt })
      .where(eq(directMessages.id, messageId));
    return {
      senderId: dm.senderId,
      recipientId: dm.recipientId,
      content: text,
      updatedAt: updatedAt.toISOString(),
    };
  }

  /**
   * Decrypts a self-destructing private message for its recipient (once only): returns the
   * full message, to be masked by viewSelfDestruct before sending. The sender triggers nothing.
   */
  static async revealDirectMessage(
    messageId: string,
    userId: string,
  ): Promise<
    | (Pick<DirectMessage, 'senderId' | 'recipientId' | 'content' | 'selfDestruct'> & {
        attachments: MessageAttachment[];
      })
    | null
  > {
    await this.ensureTableExists();
    const [existing] = await db
      .select()
      .from(directMessages)
      .where(eq(directMessages.id, messageId))
      .limit(1);
    if (!existing?.selfDestruct || existing.recipientId !== userId) return null;

    const sd = existing.selfDestruct as SelfDestructData;
    const expiresAt = new Date(Date.now() + sd.duration * 1000).toISOString();
    // A read that has started never restarts (single query, no read-then-write)
    await db
      .update(directMessages)
      .set({
        selfDestruct: sql`jsonb_set(${directMessages.selfDestruct}, '{reads}', coalesce(${directMessages.selfDestruct}->'reads', '{}'::jsonb) || jsonb_build_object(${userId}::text, ${expiresAt}::text))`,
      })
      .where(
        and(
          eq(directMessages.id, messageId),
          sql`${directMessages.selfDestruct}->'reads'->>${userId}::text is null`,
        ),
      );

    const [dm] = await db
      .select()
      .from(directMessages)
      .where(eq(directMessages.id, messageId))
      .limit(1);
    if (!dm) return null;
    return {
      senderId: dm.senderId,
      recipientId: dm.recipientId,
      content: dm.content,
      attachments: (dm.attachments as MessageAttachment[]) || [],
      selfDestruct: dm.selfDestruct as SelfDestructData,
    };
  }

  /**
   * Automatic permanent destruction of a private message (system / end of countdown)
   */
  static async destroyDirectMessage(
    messageId: string,
  ): Promise<{ senderId: string; recipientId: string } | null> {
    await this.ensureTableExists();
    const [dm] = await db
      .select({ senderId: directMessages.senderId, recipientId: directMessages.recipientId })
      .from(directMessages)
      .where(eq(directMessages.id, messageId))
      .limit(1);

    if (!dm) return null;

    await db.delete(directMessages).where(eq(directMessages.id, messageId));
    return { senderId: dm.senderId, recipientId: dm.recipientId };
  }

  /**
   * Casts or withdraws a vote on a poll in a private message
   */
  static async voteDmPoll(
    messageId: string,
    userId: string,
    optionIds: string | string[],
    clear?: boolean,
  ): Promise<PollData> {
    await this.ensureTableExists();

    const [dm] = await db
      .select()
      .from(directMessages)
      .where(eq(directMessages.id, messageId))
      .limit(1);

    if (!dm || (dm.senderId !== userId && dm.recipientId !== userId)) {
      throw new UserError('Message privé introuvable');
    }

    if (!dm.poll) {
      throw new UserError('Aucun sondage sur ce message privé');
    }

    const poll = { ...(dm.poll as PollData) };

    if (new Date(poll.expiresAt).getTime() <= Date.now()) {
      throw new UserError('Ce sondage est terminé');
    }

    if (clear) {
      poll.options = poll.options.map((opt) => ({
        ...opt,
        votes: opt.votes.filter((uid) => uid !== userId),
      }));
    } else {
      const rawIds = Array.isArray(optionIds) ? optionIds : [optionIds];
      const targetIds = rawIds.filter(Boolean);

      if (targetIds.length === 0) {
        throw new UserError('Aucune option spécifiée');
      }

      if (poll.allowMultiple) {
        poll.options = poll.options.map((opt) => {
          const isSelected = targetIds.includes(opt.id);
          const withoutUser = opt.votes.filter((uid) => uid !== userId);
          return {
            ...opt,
            votes: isSelected ? [...withoutUser, userId] : withoutUser,
          };
        });
      } else {
        const selectedId = targetIds[0];
        poll.options = poll.options.map((opt) => {
          const withoutUser = opt.votes.filter((uid) => uid !== userId);
          return {
            ...opt,
            votes: opt.id === selectedId ? [...withoutUser, userId] : withoutUser,
          };
        });
      }
    }

    await db.update(directMessages).set({ poll }).where(eq(directMessages.id, messageId));

    return poll;
  }

  /**
   * Gets or generates the user's personal friend invitation link
   */
  static async getOrCreateFriendInvite(userId: string) {
    const existing = await db.query.friendInvites.findFirst({
      where: eq(friendInvites.userId, userId),
      orderBy: [desc(friendInvites.createdAt)],
    });

    if (
      existing &&
      (!existing.expiresAt || existing.expiresAt > new Date()) &&
      (!existing.maxUses || existing.maxUses === 0 || existing.uses < existing.maxUses)
    ) {
      return {
        code: existing.code,
        uses: existing.uses,
        createdAt: existing.createdAt.toISOString(),
        expiresAt: existing.expiresAt ? existing.expiresAt.toISOString() : null,
        quota: await InvitePolicyService.getQuota(userId),
      };
    }

    const code = crypto.randomBytes(5).toString('base64url').slice(0, 7);
    const [created] = await db
      .insert(friendInvites)
      .values({
        code,
        userId,
        maxUses: 0, // the limit applies to the member (InvitePolicyService), not to the link
        expiresAt: friendInviteExpiry(),
      })
      .returning();

    if (!created) {
      throw new UserError("Impossible de créer l'invitation d'ami");
    }

    return {
      code: created.code,
      uses: created.uses,
      createdAt: created.createdAt.toISOString(),
      expiresAt: created.expiresAt ? created.expiresAt.toISOString() : null,
      quota: await InvitePolicyService.getQuota(userId),
    };
  }

  /**
   * Generates a new friend invitation code for the user
   */
  static async regenerateFriendInvite(userId: string) {
    // Delete this user's old invitations
    await db.delete(friendInvites).where(eq(friendInvites.userId, userId));

    const code = crypto.randomBytes(5).toString('base64url').slice(0, 7);
    const [created] = await db
      .insert(friendInvites)
      .values({
        code,
        userId,
        maxUses: 0,
        expiresAt: friendInviteExpiry(),
      })
      .returning();

    if (!created) {
      throw new UserError("Impossible de régénérer l'invitation d'ami");
    }

    return {
      code: created.code,
      uses: created.uses,
      createdAt: created.createdAt.toISOString(),
      expiresAt: created.expiresAt ? created.expiresAt.toISOString() : null,
      quota: await InvitePolicyService.getQuota(userId),
    };
  }

  /**
   * Accepts a friend invitation link (for an already signed-in user)
   */
  static async acceptFriendInvite(currentUserId: string, rawCode: string) {
    const cleanCode = rawCode
      .trim()
      .replace(/^https?:\/\/[^/]+\/(?:invite\/)?/, '')
      .replace(/^https?:\/\/discord\.gg\//, '');

    const invite = await db.query.friendInvites.findFirst({
      where: eq(friendInvites.code, cleanCode),
      with: {
        user: true,
      },
    });

    if (!invite) {
      throw new UserError("Lien d'invitation d'ami introuvable ou expiré");
    }

    if (invite.expiresAt && invite.expiresAt < new Date()) {
      throw new UserError("Ce lien d'invitation d'ami a expiré");
    }

    if (invite.maxUses && invite.maxUses > 0 && invite.uses >= invite.maxUses) {
      throw new UserError("Ce lien d'invitation d'ami a atteint sa limite d'utilisations");
    }

    if (invite.userId === currentUserId) {
      throw new UserError("Vous ne pouvez pas accepter votre propre invitation d'ami");
    }

    if (await this.isBlockedEitherWay(currentUserId, invite.userId)) {
      throw new UserError("Impossible d'accepter cette invitation d'ami.");
    }

    // Check for an existing friendship
    const existing = await db.query.friendships.findFirst({
      where: or(
        and(eq(friendships.requesterId, currentUserId), eq(friendships.addresseeId, invite.userId)),
        and(eq(friendships.requesterId, invite.userId), eq(friendships.addresseeId, currentUserId)),
      ),
    });

    let isNewFriendship = false;
    if (!existing) {
      await db.insert(friendships).values({
        requesterId: invite.userId,
        addresseeId: currentUserId,
        status: 'ACCEPTED',
      });
      isNewFriendship = true;
    } else if (existing.status === 'PENDING') {
      await db
        .update(friendships)
        .set({ status: 'ACCEPTED' })
        .where(eq(friendships.id, existing.id));
      isNewFriendship = true;
    }

    // Increment the use count
    await db
      .update(friendInvites)
      .set({ uses: sql`${friendInvites.uses} + 1` })
      .where(eq(friendInvites.id, invite.id));

    // Notify in real time through Socket.IO
    const io = getIO();
    if (io) {
      io.to(`user:${invite.userId}`).emit('friend:update', { type: 'REQUEST_ACCEPTED' });
      io.to(`user:${currentUserId}`).emit('friend:update', { type: 'REQUEST_ACCEPTED' });
    }

    return {
      success: true,
      alreadyFriends: !isNewFriendship && existing?.status === 'ACCEPTED',
      friend: {
        id: invite.user.id,
        username: invite.user.username,
        discriminator: invite.user.discriminator,
        avatarUrl: invite.user.avatarUrl,
        status: getUserPresence(invite.user.id),
      },
    };
  }
}
