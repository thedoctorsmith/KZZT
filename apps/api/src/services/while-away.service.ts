import { db, schema } from '../db/index.js';
import { and, asc, eq, gt, inArray, ne, sql } from 'drizzle-orm';
import type {
  MessageReaction,
  MessageReplyTo,
  WhileAwayItem,
  WhileAwaySummary,
} from '@kzzt/shared';
import { mentionIdsIn, mentionsToText } from '@kzzt/shared';
import { MessageService, messageTextOrFallback } from './message.service.js';
import { translate } from '../i18n/index.js';

/** Minimum absence and number of new messages (from others) to offer a summary */
const MIN_ABSENCE_MS = 60 * 60 * 1000;
const MIN_NEW_MESSAGES = 15;
const MAX_ITEMS = 5;
const MAX_MENTIONS = 3;
const MAX_REPLIES = 3;
const MAX_HOT = 2;
const MAX_PEAKS = 2;
/** At most this many messages examined (the oldest of the absence) */
const SCAN_LIMIT = 3000;
/** Activity burst: 10-minute windows, compared with the 30 days before the absence */
const PEAK_WINDOW_MS = 10 * 60 * 1000;
const BASELINE_DAYS = 30;
const EXCERPT_LENGTH = 90;
/** Start of unread channel tracking: older messages do not count */
const UNREAD_TRACKING_START = '2026-11-09T00:00:00Z';

const reactionTotal = (reactions: MessageReaction[] | null) =>
  (reactions ?? []).reduce((sum, r) => sum + (r.count || 0), 0);

/**
 * "While you were away": a few notable moments in a channel since the last visit.
 * The selection never reads the text: it only looks at replies, reactions and the channel's pace.
 */
export class WhileAwayService {
  /** Reactions from others on the user's messages in this channel. */
  private static async reactionsReceived(channelId: string, userId: string): Promise<number> {
    const [row] = await db.execute<{ total: number }>(sql`
      select coalesce(sum(
        (r->>'count')::int - case when (r->'users') @> jsonb_build_array(${userId}::text) then 1 else 0 end
      ), 0)::int as total
      from messages m, jsonb_array_elements(coalesce(m.reactions, '[]'::jsonb)) r
      where m.channel_id = ${channelId} and m.author_id = ${userId}
    `);
    return Number(row?.total ?? 0);
  }

  /** Records the visit: the next absence will count from now. */
  static async markVisit(channelId: string, userId: string, reactions?: number): Promise<void> {
    const received = reactions ?? (await this.reactionsReceived(channelId, userId));
    const now = new Date();
    await db
      .insert(schema.channelVisits)
      .values({ userId, channelId, lastSeenAt: now, reactionsReceived: received })
      .onConflictDoUpdate({
        target: [schema.channelVisits.userId, schema.channelVisits.channelId],
        set: { lastSeenAt: now, reactionsReceived: received },
      });
  }

  /** Regular visit while the channel is displayed (checks access). */
  static async recordVisit(channelId: string, userId: string): Promise<void> {
    await MessageService.assertChannelMember(channelId, userId);
    await this.markVisit(channelId, userId);
  }

  /**
   * The user's unread channels (all their servers): a message from another member since their
   * last visit. With no recorded visit, start from when they joined the server or when tracking
   * started, so everything is not marked unread at once.
   */
  static async unreadChannels(
    userId: string,
  ): Promise<{ channelId: string; serverId: string; mentions: number }[]> {
    const rows = await db.execute<{ channel_id: string; server_id: string; mentions: number }>(sql`
      select c.id as channel_id, c.server_id,
        count(*) filter (where m.mentions @> jsonb_build_array(${userId}::text))::int as mentions
      from channels c
      join server_members sm on sm.server_id = c.server_id and sm.user_id = ${userId}
      left join channel_visits v on v.channel_id = c.id and v.user_id = ${userId}
      join messages m on m.channel_id = c.id
        and m.author_id <> ${userId}
        and m.author_id not in (select blocked_id from user_blocks where blocker_id = ${userId})
        and m.created_at > coalesce(v.last_seen_at, greatest(sm.joined_at, ${UNREAD_TRACKING_START}::timestamptz))
      group by c.id, c.server_id
    `);
    return rows.map((r) => ({
      channelId: r.channel_id,
      serverId: r.server_id,
      mentions: Number(r.mentions),
    }));
  }

  /** Summary of the absence, then records the visit. */
  static async summarize(channelId: string, userId: string): Promise<WhileAwaySummary> {
    await MessageService.assertChannelMember(channelId, userId);
    const visit = await db.query.channelVisits.findFirst({
      where: and(
        eq(schema.channelVisits.userId, userId),
        eq(schema.channelVisits.channelId, channelId),
      ),
    });
    const reactionsNow = await this.reactionsReceived(channelId, userId);
    const since = visit?.lastSeenAt ?? null;

    let items: WhileAwayItem[] = [];
    if (visit && since && Date.now() - since.getTime() >= MIN_ABSENCE_MS) {
      items = await this.buildItems(
        channelId,
        userId,
        since,
        reactionsNow - visit.reactionsReceived,
      );
    }
    await this.markVisit(channelId, userId, reactionsNow);
    return { since: since?.toISOString() ?? null, items };
  }

  private static async buildItems(
    channelId: string,
    userId: string,
    since: Date,
    newReactions: number,
  ): Promise<WhileAwayItem[]> {
    const blocked = await db.query.userBlocks.findMany({
      where: eq(schema.userBlocks.blockerId, userId),
      columns: { blockedId: true },
    });
    const blockedIds = new Set(blocked.map((b) => b.blockedId));

    const rows = (
      await db
        .select({
          id: schema.messages.id,
          authorId: schema.messages.authorId,
          authorName: schema.users.username,
          authorDeleted: schema.users.deletedAt,
          content: schema.messages.content,
          poll: schema.messages.poll,
          selfDestruct: schema.messages.selfDestruct,
          arena: schema.messages.arena,
          mentions: schema.messages.mentions,
          replyTo: schema.messages.replyTo,
          reactions: schema.messages.reactions,
          createdAt: schema.messages.createdAt,
        })
        .from(schema.messages)
        .innerJoin(schema.users, eq(schema.users.id, schema.messages.authorId))
        .where(
          and(
            eq(schema.messages.channelId, channelId),
            gt(schema.messages.createdAt, since),
            ne(schema.messages.authorId, userId),
          ),
        )
        .orderBy(asc(schema.messages.createdAt))
        .limit(SCAN_LIMIT)
    ).filter((m) => !blockedIds.has(m.authorId));

    if (rows.length < MIN_NEW_MESSAGES) return [];

    // Names of the mentioned people, to show @NAME in the excerpts
    const mentionedIds = [...new Set(rows.flatMap((m) => mentionIdsIn(m.content)))];
    const mentionedUsers = mentionedIds.length
      ? await db.query.users.findMany({
          where: inArray(schema.users.id, mentionedIds),
          columns: { id: true, username: true, deletedAt: true },
        })
      : [];
    const nameOf = new Map(
      mentionedUsers.map((u) => [
        u.id,
        u.deletedAt ? translate('UTILISATEUR SUPPRIMÉ') : u.username,
      ]),
    );

    const describe = (
      m: (typeof rows)[number],
    ): Pick<WhileAwayItem, 'messageId' | 'authorName' | 'excerpt' | 'at'> => {
      let excerpt: string | null = null;
      if (!m.selfDestruct) {
        const raw = m.arena ? "Défi d'arène" : messageTextOrFallback(m.content, m.poll);
        const text = mentionsToText(raw, (id) => nameOf.get(id));
        excerpt = text.length > EXCERPT_LENGTH ? `${text.slice(0, EXCERPT_LENGTH - 1)}…` : text;
      }
      return {
        messageId: m.id,
        authorName: m.authorDeleted ? translate('UTILISATEUR SUPPRIMÉ') : m.authorName,
        excerpt,
        at: m.createdAt.toISOString(),
      };
    };

    // Messages that mention you (most recent first)
    const mentionItems = rows
      .filter((m) => ((m.mentions as string[] | null) ?? []).includes(userId))
      .reverse()
      .slice(0, MAX_MENTIONS)
      .map((m): WhileAwayItem => ({ kind: 'mention', ...describe(m), count: 0, people: 0 }));
    const mentionIds = new Set(mentionItems.map((i) => i.messageId));

    // Replies to your messages (most recent first)
    const repliedIds = [
      ...new Set(
        rows
          .map((m) => (m.replyTo as MessageReplyTo | null)?.id)
          .filter((id): id is string => !!id),
      ),
    ];
    const mine = repliedIds.length
      ? await db.query.messages.findMany({
          where: and(eq(schema.messages.authorId, userId), inArray(schema.messages.id, repliedIds)),
          columns: { id: true },
        })
      : [];
    const mineIds = new Set(mine.map((m) => m.id));
    const replies = rows
      .filter(
        (m) => mineIds.has((m.replyTo as MessageReplyTo | null)?.id ?? '') && !mentionIds.has(m.id),
      )
      .reverse()
      .slice(0, MAX_REPLIES)
      .map((m): WhileAwayItem => ({ kind: 'reply', ...describe(m), count: 0, people: 0 }));

    // Reactions received on your messages, grouped
    const reactionItems: WhileAwayItem[] =
      newReactions > 0
        ? [
            {
              kind: 'reactions',
              messageId: null,
              authorName: null,
              excerpt: null,
              count: newReactions,
              people: 0,
              at: new Date().toISOString(),
            },
          ]
        : [];

    // Messages with unusually many reactions, compared with the channel average
    const baselineStart = new Date(since.getTime() - BASELINE_DAYS * 24 * 3600 * 1000);
    const [reactBase] = await db.execute<{ avg: number | null }>(sql`
      select avg(t.total)::float as avg from (
        select (select coalesce(sum((r->>'count')::int), 0) from jsonb_array_elements(coalesce(m.reactions, '[]'::jsonb)) r) as total
        from messages m
        where m.channel_id = ${channelId} and m.created_at between ${baselineStart.toISOString()}::timestamptz and ${since.toISOString()}::timestamptz
      ) t where t.total > 0
    `);
    const hotThreshold = Math.max(3, Math.ceil(2 * Number(reactBase?.avg ?? 0)));
    const replyIds = new Set([...replies, ...mentionItems].map((r) => r.messageId));
    const hot = rows
      .map((m) => ({ m, total: reactionTotal(m.reactions as MessageReaction[] | null) }))
      .filter(({ m, total }) => total >= hotThreshold && !replyIds.has(m.id))
      .sort((a, b) => b.total - a.total)
      .slice(0, MAX_HOT)
      .map(({ m, total }): WhileAwayItem => ({
        kind: 'hot',
        ...describe(m),
        count: total,
        people: 0,
      }));

    // Activity bursts: 10-min windows clearly busier than usual
    const [peakBase] = await db.execute<{ avg: number | null }>(sql`
      select avg(t.c)::float as avg from (
        select count(*) as c from messages m
        where m.channel_id = ${channelId} and m.created_at between ${baselineStart.toISOString()}::timestamptz and ${since.toISOString()}::timestamptz
        group by floor(extract(epoch from m.created_at) / ${PEAK_WINDOW_MS / 1000})
      ) t
    `);
    const peakThreshold = Math.max(8, Math.ceil(3 * Number(peakBase?.avg ?? 0)));
    const buckets = new Map<number, (typeof rows)[number][]>();
    for (const m of rows) {
      const key = Math.floor(m.createdAt.getTime() / PEAK_WINDOW_MS);
      buckets.set(key, [...(buckets.get(key) ?? []), m]);
    }
    // Neighboring active windows merged into a single burst
    const peaks: (typeof rows)[number][][] = [];
    let previousKey = Number.NaN;
    for (const key of [...buckets.keys()].sort((a, b) => a - b)) {
      const bucket = buckets.get(key)!;
      if (bucket.length < peakThreshold) continue;
      if (key === previousKey + 1) peaks[peaks.length - 1]!.push(...bucket);
      else peaks.push([...bucket]);
      previousKey = key;
    }
    const peakItems = peaks
      .sort((a, b) => b.length - a.length)
      .slice(0, MAX_PEAKS)
      .map((group): WhileAwayItem => ({
        kind: 'peak',
        ...describe(group[0]!),
        count: group.length,
        people: new Set(group.map((m) => m.authorId)).size,
      }));

    return [...mentionItems, ...replies, ...reactionItems, ...hot, ...peakItems].slice(
      0,
      MAX_ITEMS,
    );
  }
}
