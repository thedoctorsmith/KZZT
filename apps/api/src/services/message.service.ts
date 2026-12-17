import { ServerAuditService, userLabel } from './server-audit.service.js';
import { db, schema } from '../db/index.js';
import { eq, and, desc, sql, inArray, isNotNull } from 'drizzle-orm';
import type {
  ChatMessage,
  MessageReaction,
  MessageReplyTo,
  PollData,
  SelfDestructData,
  ArenaMatch,
  PinnedMessage,
  SearchResultMessage,
} from '@kzzt/shared';
import { publicArenaMatch } from '@kzzt/shared';
import { mentionIdsIn, MAX_PINS_PER_CHANNEL } from '@kzzt/shared';
import {
  resolveChannelReply,
  viewSelfDestruct,
  CHANNEL_SELF_DESTRUCT_TTL_MS,
} from './message-payload.js';
import { UserError } from '../config/publicError.js';
import { redis } from '../redis/index.js';

/** Refused by a channel's slow mode; retryAfter = seconds left. */
export class SlowmodeError extends UserError {
  constructor(readonly retryAfter: number) {
    super(`Mode lent : vous pourrez écrire à nouveau dans ${retryAfter} s.`);
  }
}

/**
 * Text saved for a message: the typed text, otherwise the poll question. A message without text (GIF or file only) stays without text.
 */
export function messageTextOrFallback(
  content: string | null | undefined,
  poll: PollData | null | undefined,
): string {
  if (content && content.trim()) return content.trim();
  if (poll) return poll.question;
  return '';
}

type MessageRow = typeof schema.messages.$inferSelect & {
  author: {
    id: string;
    username: string;
    discriminator: string;
    avatarUrl: string | null;
    createdAt: Date;
  };
  attachments: Array<typeof schema.messageAttachments.$inferSelect>;
};

const AUTHOR_COLUMNS = {
  id: true,
  username: true,
  discriminator: true,
  avatarUrl: true,
  createdAt: true,
} as const;

/** Database row (with author and attachments) in the format sent to the app. */
function toChatMessage(msg: MessageRow, serverId: string): ChatMessage {
  return {
    id: msg.id,
    channelId: msg.channelId,
    serverId,
    authorId: msg.authorId,
    author: { ...msg.author, createdAt: msg.author.createdAt.toISOString() },
    content: msg.content,
    attachments: msg.attachments.map((att) => ({
      id: att.id,
      url: att.url,
      filename: att.filename,
      fileSize: att.fileSize,
      mimeType: att.mimeType,
    })),
    replyTo: (msg.replyTo as MessageReplyTo) || null,
    reactions: (msg.reactions as MessageReaction[]) || [],
    poll: (msg.poll as PollData) || null,
    selfDestruct: (msg.selfDestruct as SelfDestructData) || null,
    arena: msg.arena ? publicArenaMatch(msg.arena) : null,
    mentions: (msg.mentions as string[] | null) ?? [],
    pinnedAt: msg.pinnedAt ? msg.pinnedAt.toISOString() : null,
    createdAt: msg.createdAt.toISOString(),
    updatedAt: msg.updatedAt ? msg.updatedAt.toISOString() : null,
  };
}

/** Lowercase without accents, identical in SQL (foldSql) and in JS (foldText). */
const ACCENTS = 'àáâäãåçèéêëìíîïñòóôöõùúûüýÿ';
const PLAIN = 'aaaaaaceeeeiiiinooooouuuuyy';
const foldText = (text: string) =>
  [...text.toLowerCase()]
    .map((c) => {
      const i = ACCENTS.indexOf(c);
      return i >= 0 ? PLAIN[i] : c;
    })
    .join('');
// Message text without the <@uuid> mention tokens (otherwise a 2-letter word would match ids)
const foldedContentSql = sql`translate(lower(regexp_replace(${schema.messages.content}, '<@[0-9a-f-]{36}>', ' ', 'g')), ${ACCENTS}, ${PLAIN})`;
const escapeLike = (text: string) => text.replace(/[\\%_]/g, (c) => `\\${c}`);

const MAX_SEARCH_TERMS = 5;
const HAS_FILTERS: Record<string, 'lien' | 'fichier' | 'image'> = {
  lien: 'lien',
  link: 'lien',
  fichier: 'fichier',
  file: 'fichier',
  image: 'image',
};

/** Search filters, in French or English: "de:/from:name", "dans:/in:#channel",
 * "a:/has:lien|link, fichier|file, image", the rest = search words. */
export function parseSearchQuery(raw: string): {
  terms: string[];
  from?: string;
  inChannel?: string;
  has?: 'lien' | 'fichier' | 'image';
} {
  const result: ReturnType<typeof parseSearchQuery> = { terms: [] };
  for (const word of raw.trim().split(/\s+/).filter(Boolean)) {
    const [, key, value] = word.match(/^(de|dans|a|à|from|in|has):(.+)$/i) ?? [];
    if (key && value) {
      const k = key.toLowerCase();
      const has = HAS_FILTERS[foldText(value)];
      if (k === 'de' || k === 'from') result.from = value.replace(/^@/, '');
      else if (k === 'dans' || k === 'in') result.inChannel = value.replace(/^#/, '');
      else if (has) result.has = has;
      else result.terms.push(word);
    } else result.terms.push(word);
  }
  // Each word costs one pass over the messages: past 5, the rest are ignored
  result.terms = result.terms.slice(0, MAX_SEARCH_TERMS);
  return result;
}

export class MessageService {
  private static schemaInitialized = false;

  /** Checks that the user is a member of the channel's server. */
  static async assertChannelMember(channelId: string, userId: string): Promise<void> {
    const channel = await db.query.channels.findFirst({
      where: eq(schema.channels.id, channelId),
      columns: { serverId: true },
    });
    const member = channel
      ? await db.query.serverMembers.findFirst({
          where: and(
            eq(schema.serverMembers.serverId, channel.serverId),
            eq(schema.serverMembers.userId, userId),
          ),
          columns: { id: true },
        })
      : null;
    if (!member) {
      throw new UserError('Accès refusé à ce canal');
    }
  }

  /** Mentions in a text: only server members (other than the author) count. */
  private static async resolveMentions(
    content: string,
    authorId: string,
    serverId: string,
  ): Promise<string[]> {
    const candidates = mentionIdsIn(content).filter((id) => id !== authorId);
    if (!candidates.length) return [];
    const rows = await db
      .select({ userId: schema.serverMembers.userId })
      .from(schema.serverMembers)
      .where(
        and(
          eq(schema.serverMembers.serverId, serverId),
          inArray(schema.serverMembers.userId, candidates),
        ),
      );
    return rows.map((m) => m.userId);
  }

  static async initTableSchema() {
    if (this.schemaInitialized) return;
    try {
      await db.execute(sql`
        ALTER TABLE messages ADD COLUMN IF NOT EXISTS reply_to JSONB;
        ALTER TABLE messages ADD COLUMN IF NOT EXISTS reactions JSONB DEFAULT '[]'::jsonb;
        ALTER TABLE messages ADD COLUMN IF NOT EXISTS poll JSONB;
        ALTER TABLE messages ADD COLUMN IF NOT EXISTS self_destruct JSONB;
        ALTER TABLE messages ADD COLUMN IF NOT EXISTS arena JSONB;
        ALTER TABLE messages ADD COLUMN IF NOT EXISTS mentions JSONB DEFAULT '[]'::jsonb;
        ALTER TABLE messages ADD COLUMN IF NOT EXISTS pinned_at timestamp with time zone;
        ALTER TABLE messages ADD COLUMN IF NOT EXISTS pinned_by uuid REFERENCES users(id) ON DELETE SET NULL;
      `);
      this.schemaInitialized = true;
    } catch (e) {
      console.warn('Erreur vérification colonnes messages:', e);
    }
  }

  /**
   * Saves a new message in PostgreSQL
   */
  static async createMessage(
    authorId: string,
    channelId: string,
    content: string,
    attachments?: Array<{ url: string; filename: string; fileSize: number; mimeType: string }>,
    replyTo?: MessageReplyTo | null,
    poll?: PollData | null,
    selfDestruct?: { duration: number } | null,
    arena?: ArenaMatch | null,
  ): Promise<ChatMessage> {
    await this.initTableSchema();

    const channel = await db.query.channels.findFirst({
      where: eq(schema.channels.id, channelId),
    });

    if (!channel) {
      throw new UserError('Canal introuvable');
    }

    // Check that the author is a member of the server
    const member = await db.query.serverMembers.findFirst({
      where: and(
        eq(schema.serverMembers.serverId, channel.serverId),
        eq(schema.serverMembers.userId, authorId),
      ),
    });

    if (!member) {
      throw new UserError("Vous n'êtes pas membre de ce serveur");
    }

    // Slow mode: one message per delay for members (owner and admins are exempt).
    // The key is taken before the insert: two quick sends cannot both pass.
    if (channel.slowmodeSeconds > 0 && member.role === 'MEMBER') {
      const key = `slowmode:${channelId}:${authorId}`;
      const taken = await redis.set(key, '1', 'EX', channel.slowmodeSeconds, 'NX');
      if (!taken) throw new SlowmodeError(Math.max(1, await redis.ttl(key)));
    }

    const selfDestructPayload: SelfDestructData | null =
      selfDestruct && !poll ? { duration: selfDestruct.duration, reads: {} } : null;

    const mentions = await this.resolveMentions(content, authorId, channel.serverId);

    // Insert the message
    const [newMessage] = await db
      .insert(schema.messages)
      .values({
        channelId,
        authorId,
        content: messageTextOrFallback(content, poll),
        // Quote re-read from the original message in the same channel (never the client's text)
        replyTo: await resolveChannelReply(replyTo?.id ?? null, channelId),
        reactions: [],
        poll: poll || null,
        selfDestruct: selfDestructPayload,
        arena: arena || null,
        mentions,
      })
      .returning();

    if (!newMessage) {
      throw new UserError("Échec de l'enregistrement du message");
    }

    // Insert the attachments, if any
    const savedAttachments: Array<{
      id: string;
      url: string;
      filename: string;
      fileSize: number;
      mimeType: string;
    }> = [];

    if (attachments && attachments.length > 0) {
      for (const att of attachments) {
        const [insertedAtt] = await db
          .insert(schema.messageAttachments)
          .values({
            messageId: newMessage.id,
            url: att.url,
            filename: att.filename,
            fileSize: att.fileSize,
            mimeType: att.mimeType,
          })
          .returning();

        if (insertedAtt) {
          savedAttachments.push({
            id: insertedAtt.id,
            url: insertedAtt.url,
            filename: insertedAtt.filename,
            fileSize: insertedAtt.fileSize,
            mimeType: insertedAtt.mimeType,
          });
        }
      }
    }

    // Load the author
    const author = await db.query.users.findFirst({
      where: eq(schema.users.id, authorId),
      columns: {
        id: true,
        username: true,
        discriminator: true,
        avatarUrl: true,
        createdAt: true,
      },
    });

    if (!author) {
      throw new UserError('Auteur introuvable');
    }

    return {
      id: newMessage.id,
      channelId: newMessage.channelId,
      serverId: channel.serverId,
      authorId: newMessage.authorId,
      author: {
        ...author,
        createdAt: author.createdAt.toISOString(),
      },
      content: newMessage.content,
      attachments: savedAttachments,
      replyTo: (newMessage.replyTo as MessageReplyTo) || null,
      reactions: (newMessage.reactions as MessageReaction[]) || [],
      poll: (newMessage.poll as PollData) || null,
      selfDestruct: (newMessage.selfDestruct as SelfDestructData) || null,
      arena: newMessage.arena ?? null,
      mentions,
      createdAt: newMessage.createdAt.toISOString(),
      updatedAt: newMessage.updatedAt ? newMessage.updatedAt.toISOString() : null,
    };
  }

  /**
   * Fetches the history, cursor-paginated with the (channelId, createdAt) index
   */
  static async getChannelMessages(
    channelId: string,
    userId: string,
    limit: number = 50,
    cursor?: string,
  ): Promise<{ messages: ChatMessage[]; nextCursor: string | null }> {
    const channel = await db.query.channels.findFirst({
      where: eq(schema.channels.id, channelId),
    });

    if (!channel) {
      throw new UserError('Canal introuvable');
    }

    // Check server membership
    const member = await db.query.serverMembers.findFirst({
      where: and(
        eq(schema.serverMembers.serverId, channel.serverId),
        eq(schema.serverMembers.userId, userId),
      ),
    });

    if (!member) {
      throw new UserError('Accès refusé à ce canal');
    }

    // The cursor is the id of the oldest message already shown. (date, id) is compared with the exact
    // date read from the database: comparing a date rounded to the millisecond would skip messages.
    const conditions = [eq(schema.messages.channelId, channelId)];
    if (cursor) {
      conditions.push(
        sql`(${schema.messages.createdAt}, ${schema.messages.id}) < (select m2.created_at, m2.id from messages m2 where m2.id = ${cursor} and m2.channel_id = ${channelId})`,
      );
    }

    const rawMessages = await db.query.messages.findMany({
      where: and(...conditions),
      orderBy: [desc(schema.messages.createdAt), desc(schema.messages.id)],
      limit: limit + 1,
      with: { author: { columns: AUTHOR_COLUMNS }, attachments: true },
    });

    const hasMore = rawMessages.length > limit;
    const items = hasMore ? rawMessages.slice(0, limit) : rawMessages;
    const nextCursor = hasMore && items.length > 0 ? items[items.length - 1]!.id : null;

    // Self-destructing messages: deleted 24 h after sending, and masked according to what this reader may see
    const nowMs = Date.now();
    const messages: ChatMessage[] = [];
    for (const msg of items) {
      if (msg.selfDestruct && msg.createdAt.getTime() + CHANNEL_SELF_DESTRUCT_TTL_MS <= nowMs) {
        db.delete(schema.messages)
          .where(eq(schema.messages.id, msg.id))
          .catch(() => {});
        continue;
      }
      const view = viewSelfDestruct(
        toChatMessage(msg, channel.serverId),
        msg.authorId,
        userId,
        nowMs,
      );
      if (view) messages.push(view);
    }
    // Format sent to the app, in chronological order
    messages.reverse();

    return { messages, nextCursor };
  }

  /**
   * Adds or removes a reaction on a message
   */
  static async toggleReaction(
    messageId: string,
    userId: string,
    emoji: string,
  ): Promise<MessageReaction[]> {
    await this.initTableSchema();
    const msg = await db.query.messages.findFirst({
      where: eq(schema.messages.id, messageId),
    });

    if (!msg) {
      throw new UserError('Message introuvable');
    }
    await this.assertChannelMember(msg.channelId, userId);

    const currentReactions: MessageReaction[] = Array.isArray(msg.reactions)
      ? [...(msg.reactions as MessageReaction[])]
      : [];

    // Rule: a single emoji reaction per user per message.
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
      .update(schema.messages)
      .set({ reactions: currentReactions })
      .where(eq(schema.messages.id, messageId));

    return currentReactions;
  }

  /**
   * Deletes a message
   */
  static async deleteMessage(
    messageId: string,
    userId: string,
  ): Promise<{ channelId: string; serverId: string }> {
    const message = await db.query.messages.findFirst({
      where: eq(schema.messages.id, messageId),
      with: {
        channel: true,
      },
    });

    if (!message) {
      throw new UserError('Message introuvable');
    }

    // Check whether the user is the author or OWNER/ADMIN
    const isAuthor = message.authorId === userId;

    if (!isAuthor) {
      const member = await db.query.serverMembers.findFirst({
        where: and(
          eq(schema.serverMembers.serverId, message.channel.serverId),
          eq(schema.serverMembers.userId, userId),
        ),
      });

      if (!member || (member.role !== 'OWNER' && member.role !== 'ADMIN')) {
        throw new UserError('Permissions insuffisantes pour supprimer ce message');
      }
    }

    await db.delete(schema.messages).where(eq(schema.messages.id, messageId));

    // Another member's message deleted by a moderator: author and channel only, never the text
    if (!isAuthor) {
      await ServerAuditService.log(
        message.channel.serverId,
        userId,
        'MESSAGE_DELETED',
        await userLabel(message.authorId),
        {
          salon:
            message.channel.type === 'VOICE'
              ? `🔊 ${message.channel.name}`
              : `#${message.channel.name}`,
        },
      );
    }

    return {
      channelId: message.channelId,
      serverId: message.channel.serverId,
    };
  }

  /**
   * Edits the text of a channel message (author only, ordinary text messages).
   * Also returns the members mentioned for the first time, to notify.
   */
  static async editMessage(
    messageId: string,
    userId: string,
    content: string,
  ): Promise<{
    channelId: string;
    serverId: string;
    content: string;
    mentions: string[];
    newMentions: string[];
    updatedAt: string;
  } | null> {
    const text = content.trim();
    if (!text || text.length > 3000)
      throw new UserError('Le message doit contenir entre 1 et 3000 caractères.');
    const message = await db.query.messages.findFirst({
      where: eq(schema.messages.id, messageId),
      with: { channel: true },
    });
    if (!message || message.authorId !== userId)
      throw new UserError('Seul l’auteur peut modifier ce message');
    if (message.poll || message.selfDestruct || message.arena) {
      throw new UserError('Ce type de message ne peut pas être modifié');
    }
    if (message.content === text) return null;
    await this.assertChannelMember(message.channelId, userId);

    const mentions = await this.resolveMentions(text, userId, message.channel.serverId);
    const previous = new Set((message.mentions as string[] | null) ?? []);
    const [updated] = await db
      .update(schema.messages)
      .set({ content: text, mentions, updatedAt: new Date() })
      .where(eq(schema.messages.id, messageId))
      .returning({ updatedAt: schema.messages.updatedAt });
    return {
      channelId: message.channelId,
      serverId: message.channel.serverId,
      content: text,
      mentions,
      newMentions: mentions.filter((id) => !previous.has(id)),
      updatedAt: (updated?.updatedAt ?? new Date()).toISOString(),
    };
  }

  /** Pins or unpins a message (any server member). */
  static async setPinned(
    messageId: string,
    userId: string,
    pinned: boolean,
  ): Promise<{ channelId: string; pinnedAt: string | null; pinnedByName: string | null }> {
    const message = await db.query.messages.findFirst({ where: eq(schema.messages.id, messageId) });
    if (!message) throw new UserError('Message introuvable');
    await this.assertChannelMember(message.channelId, userId);
    if (pinned && message.selfDestruct)
      throw new UserError('Un message éphémère ne peut pas être épinglé');

    if (pinned && !message.pinnedAt) {
      const [row] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(schema.messages)
        .where(
          and(
            eq(schema.messages.channelId, message.channelId),
            isNotNull(schema.messages.pinnedAt),
          ),
        );
      if ((row?.count ?? 0) >= MAX_PINS_PER_CHANNEL) {
        throw new UserError(
          `Ce salon a déjà ${MAX_PINS_PER_CHANNEL} messages épinglés : désépingles-en un d’abord.`,
        );
      }
    }
    const pinnedAt = pinned ? (message.pinnedAt ?? new Date()) : null;
    await db
      .update(schema.messages)
      .set({ pinnedAt, pinnedBy: pinned ? (message.pinnedBy ?? userId) : null })
      .where(eq(schema.messages.id, messageId));
    const pinner = pinned
      ? await db.query.users.findFirst({
          where: eq(schema.users.id, message.pinnedBy ?? userId),
          columns: { username: true },
        })
      : null;
    return {
      channelId: message.channelId,
      pinnedAt: pinnedAt?.toISOString() ?? null,
      pinnedByName: pinner?.username ?? null,
    };
  }

  /** A channel's pinned messages, most recently pinned first. */
  static async getPinnedMessages(channelId: string, userId: string): Promise<PinnedMessage[]> {
    await this.assertChannelMember(channelId, userId);
    const channel = await db.query.channels.findFirst({
      where: eq(schema.channels.id, channelId),
      columns: { serverId: true },
    });
    const rows = await db.query.messages.findMany({
      where: and(eq(schema.messages.channelId, channelId), isNotNull(schema.messages.pinnedAt)),
      orderBy: [desc(schema.messages.pinnedAt)],
      limit: MAX_PINS_PER_CHANNEL,
      with: { author: { columns: AUTHOR_COLUMNS }, attachments: true },
    });
    const pinnerIds = [...new Set(rows.map((r) => r.pinnedBy).filter((id): id is string => !!id))];
    const pinners = pinnerIds.length
      ? await db
          .select({ id: schema.users.id, username: schema.users.username })
          .from(schema.users)
          .where(inArray(schema.users.id, pinnerIds))
      : [];
    const nameOf = new Map(pinners.map((p) => [p.id, p.username]));
    return rows.map((r) => ({
      ...toChatMessage(r, channel!.serverId),
      pinnedByName: r.pinnedBy ? (nameOf.get(r.pinnedBy) ?? null) : null,
    }));
  }

  /**
   * Searches a server's text channels (members only), newest first.
   * Case and accents are ignored; self-destructing messages are excluded.
   */
  static async searchServerMessages(
    serverId: string,
    userId: string,
    query: string,
    cursor?: string,
    limit = 25,
  ): Promise<{ results: SearchResultMessage[]; nextCursor: string | null }> {
    const member = await db.query.serverMembers.findFirst({
      where: and(
        eq(schema.serverMembers.serverId, serverId),
        eq(schema.serverMembers.userId, userId),
      ),
      columns: { id: true },
    });
    if (!member) throw new UserError('Accès refusé à ce serveur');

    const { terms, from, inChannel, has } = parseSearchQuery(query);
    if (!terms.length && !from && !inChannel && !has) return { results: [], nextCursor: null };

    const m = schema.messages;
    const conditions = [
      sql`${m.channelId} in (select c.id from channels c where c.server_id = ${serverId} and c.type = 'TEXT'${inChannel ? sql` and lower(c.name) = ${inChannel.toLowerCase()}` : sql``})`,
      sql`${m.selfDestruct} is null`,
      ...terms.map((t) => sql`${foldedContentSql} like ${`%${escapeLike(foldText(t))}%`}`),
    ];
    if (from)
      conditions.push(
        sql`${m.authorId} in (select u.id from users u where lower(u.username) = ${from.toLowerCase()})`,
      );
    if (has === 'lien') conditions.push(sql`${m.content} ~* 'https?://'`);
    if (has === 'fichier')
      conditions.push(
        sql`exists (select 1 from message_attachments a where a.message_id = ${m.id})`,
      );
    if (has === 'image')
      conditions.push(
        sql`exists (select 1 from message_attachments a where a.message_id = ${m.id} and a.mime_type like 'image/%')`,
      );
    if (cursor)
      conditions.push(
        sql`(${m.createdAt}, ${m.id}) < (select m2.created_at, m2.id from messages m2 where m2.id = ${cursor})`,
      );

    // A search never holds the database for more than 3 s
    const rows = await db
      .transaction(async (tx) => {
        await tx.execute(sql`set local statement_timeout = 3000`);
        return tx.query.messages.findMany({
          where: and(...conditions),
          orderBy: [desc(m.createdAt), desc(m.id)],
          limit: limit + 1,
          with: {
            author: { columns: AUTHOR_COLUMNS },
            attachments: true,
            channel: { columns: { name: true } },
          },
        });
      })
      .catch((err) => {
        if (/statement timeout/i.test(`${err?.message} ${err?.cause?.message}`)) {
          throw new UserError('Recherche trop longue : précise ta recherche (de:, dans:, a:).');
        }
        throw err;
      });
    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    return {
      results: page.map((r) => ({ ...toChatMessage(r, serverId), channelName: r.channel.name })),
      nextCursor: hasMore ? page[page.length - 1]!.id : null,
    };
  }

  /**
   * Casts or withdraws a vote on a poll in a channel message
   */
  static async votePoll(
    messageId: string,
    userId: string,
    optionIds: string | string[],
    clear?: boolean,
  ): Promise<PollData> {
    await this.initTableSchema();

    const msg = await db.query.messages.findFirst({
      where: eq(schema.messages.id, messageId),
    });

    if (!msg) {
      throw new UserError('Message introuvable');
    }
    await this.assertChannelMember(msg.channelId, userId);

    if (!msg.poll) {
      throw new UserError('Aucun sondage sur ce message');
    }

    const poll = { ...(msg.poll as PollData) };

    // Check expiry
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

    await db.update(schema.messages).set({ poll }).where(eq(schema.messages.id, messageId));

    return poll;
  }

  /**
   * Fetches the voters per option for a poll (channel or private message)
   */
  static async getPollVoters(messageId: string, userId: string) {
    await this.initTableSchema();

    let poll: PollData | null = null;
    const msg = await db.query.messages.findFirst({
      where: eq(schema.messages.id, messageId),
    });

    if (msg?.poll) {
      await this.assertChannelMember(msg.channelId, userId);
      poll = msg.poll as PollData;
    } else {
      const [dm] = await db
        .select()
        .from(schema.directMessages)
        .where(eq(schema.directMessages.id, messageId))
        .limit(1);
      if (dm?.poll) {
        // Only the two participants of the conversation can see the voters
        if (dm.senderId !== userId && dm.recipientId !== userId) {
          throw new UserError('Sondage introuvable');
        }
        poll = dm.poll as PollData;
      }
    }

    if (!poll) {
      throw new UserError('Sondage introuvable');
    }

    const allUserIds = Array.from(new Set(poll.options.flatMap((o) => o.votes)));
    if (allUserIds.length === 0) {
      return { votersByOption: {} };
    }

    const usersList = await db
      .select({
        id: schema.users.id,
        username: schema.users.username,
        discriminator: schema.users.discriminator,
        avatarUrl: schema.users.avatarUrl,
      })
      .from(schema.users)
      .where(inArray(schema.users.id, allUserIds));

    const userMap = new Map(usersList.map((u) => [u.id, u]));

    const votersByOption: Record<
      string,
      Array<{ id: string; username: string; discriminator: string; avatarUrl: string | null }>
    > = {};

    for (const opt of poll.options) {
      votersByOption[opt.id] = opt.votes.map((uid) => userMap.get(uid)).filter(Boolean) as any[];
    }

    return { votersByOption };
  }

  /**
   * Decrypts a self-destructing channel message for a member: their own read starts
   * (once only). Returns the full message, to be masked by viewSelfDestruct before sending.
   * The author triggers nothing.
   */
  static async revealMessage(messageId: string, userId: string): Promise<ChatMessage | null> {
    await this.initTableSchema();
    const existing = await db.query.messages.findFirst({
      where: eq(schema.messages.id, messageId),
    });
    if (!existing?.selfDestruct || existing.authorId === userId) return null;
    if (existing.createdAt.getTime() + CHANNEL_SELF_DESTRUCT_TTL_MS <= Date.now()) return null;
    await this.assertChannelMember(existing.channelId, userId);

    const sd = existing.selfDestruct as SelfDestructData;
    const expiresAt = new Date(Date.now() + sd.duration * 1000).toISOString();
    // In a single query: two simultaneous readers do not overwrite each other, and a read never restarts
    await db
      .update(schema.messages)
      .set({
        selfDestruct: sql`jsonb_set(${schema.messages.selfDestruct}, '{reads}', coalesce(${schema.messages.selfDestruct}->'reads', '{}'::jsonb) || jsonb_build_object(${userId}::text, ${expiresAt}::text))`,
      })
      .where(
        and(
          eq(schema.messages.id, messageId),
          sql`${schema.messages.selfDestruct}->'reads'->>${userId}::text is null`,
        ),
      );

    const msg = await db.query.messages.findFirst({
      where: eq(schema.messages.id, messageId),
      with: {
        author: { columns: AUTHOR_COLUMNS },
        attachments: true,
        channel: { columns: { serverId: true } },
      },
    });
    return msg ? toChatMessage(msg, msg.channel.serverId) : null;
  }
}
