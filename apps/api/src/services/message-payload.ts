import { z } from 'zod';
import { and, eq, inArray, or } from 'drizzle-orm';
import {
  mentionIdsIn,
  mentionsToText,
  type MessageReplyTo,
  type PollData,
  type SelfDestructData,
} from '@kzzt/shared';
import { db, schema } from '../db/index.js';
import { UserError } from '../config/publicError.js';

/**
 * Data attached to a message (channel or private message), received from the client: everything is validated again here,
 * because a modified client can send anything (fake quote, external image that tracks
 * readers, poll with rigged votes, huge content).
 */

const UPLOAD_URL = /^\/uploads\/[0-9a-f-]{36}\.(jpg|png|webp|gif|pdf|txt)$/;
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ATTACHMENT_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
  'text/plain',
] as const;
const SELF_DESTRUCT_SECONDS = [5, 10, 30, 60, 300];
const POLL_DURATION_HOURS = [1, 4, 8, 24, 72, 168, 336];
const REPLY_EXCERPT_LENGTH = 300;

/** File uploaded to KZZT (path produced by /api/upload). */
export function isOwnUploadUrl(url: string): boolean {
  return UPLOAD_URL.test(url);
}

/** GIF picked in the picker (images served by GIPHY over https). */
function isGiphyUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return (
      u.protocol === 'https:' && (u.hostname === 'giphy.com' || u.hostname.endsWith('.giphy.com'))
    );
  } catch {
    return false;
  }
}

const attachmentSchema = z.object({
  url: z
    .string()
    .max(500)
    .refine((u) => isOwnUploadUrl(u) || isGiphyUrl(u)),
  filename: z.string().trim().min(1).max(255),
  fileSize: z.number().int().min(0).max(MAX_FILE_SIZE),
  mimeType: z.enum(ATTACHMENT_MIME_TYPES),
});

const pollSchema = z.object({
  question: z.string().trim().min(1).max(300),
  options: z
    .array(
      z.object({
        id: z.string().min(1).max(64),
        text: z.string().trim().min(1).max(100),
        emoji: z.string().max(16).optional(),
      }),
    )
    .min(2)
    .max(10),
  allowMultiple: z.boolean(),
  durationHours: z.number().refine((h) => POLL_DURATION_HOURS.includes(h)),
});

const extrasSchema = z.object({
  attachments: z.array(attachmentSchema).max(10).nullish(),
  replyTo: z.object({ id: z.string().uuid() }).passthrough().nullish(),
  poll: pollSchema.nullish(),
  selfDestruct: z
    .object({ duration: z.number().refine((d) => SELF_DESTRUCT_SECONDS.includes(d)) })
    .nullish(),
});

export interface MessageExtras {
  attachments: Array<{ url: string; filename: string; fileSize: number; mimeType: string }>;
  replyToId: string | null;
  poll: PollData | null;
  selfDestruct: SelfDestructData | null;
}

/** Validates and normalizes the attached data; throws a readable error if it is invalid. */
export function parseMessageExtras(input: unknown): MessageExtras {
  const parsed = extrasSchema.safeParse(input);
  if (!parsed.success) throw new UserError('Contenu du message invalide.');
  const { attachments, replyTo, poll, selfDestruct } = parsed.data;
  return {
    attachments: attachments ?? [],
    replyToId: replyTo?.id ?? null,
    // Votes always empty and expiry computed here: a poll cannot be born rigged
    poll: poll
      ? {
          question: poll.question,
          options: poll.options.map((o) => ({
            id: o.id,
            text: o.text,
            ...(o.emoji ? { emoji: o.emoji } : {}),
            votes: [],
          })),
          allowMultiple: poll.allowMultiple,
          durationHours: poll.durationHours,
          expiresAt: new Date(Date.now() + poll.durationHours * 3_600_000).toISOString(),
          closedAt: null,
        }
      : null,
    selfDestruct: selfDestruct && !poll ? { duration: selfDestruct.duration, reads: {} } : null,
  };
}

/** A self-destructing channel message is deleted 24 h after sending (everyone has had time to open it). */
export const CHANNEL_SELF_DESTRUCT_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * What a person is allowed to see of a self-destructing message:
 * - the author: their text and the reader count (they never trigger the destruction);
 * - a reader in the middle of reading: the content and their own countdown;
 * - a reader who has not opened it: only the duration (no text, no attachment);
 * - a reader whose read is over: null, the message no longer exists for them.
 */
export function viewSelfDestruct<
  T extends { content: string; attachments?: unknown[]; selfDestruct?: SelfDestructData | null },
>(msg: T, authorId: string, viewerId: string, now = Date.now()): T | null {
  const sd = msg.selfDestruct;
  if (!sd) return msg;
  const reads = sd.reads ?? {};
  if (viewerId === authorId)
    return {
      ...msg,
      selfDestruct: { duration: sd.duration, readCount: Object.keys(reads).length },
    };
  const expiresAt = reads[viewerId];
  if (!expiresAt)
    return { ...msg, content: '', attachments: [], selfDestruct: { duration: sd.duration } };
  const end = Date.parse(expiresAt);
  if (end <= now) return null;
  return {
    ...msg,
    selfDestruct: {
      duration: sd.duration,
      revealedAt: new Date(end - sd.duration * 1000).toISOString(),
      expiresAt,
    },
  };
}

/** Quote rebuilt from the original message (never the text sent by the client). */
async function buildReply(
  id: string,
  authorId: string,
  content: string,
  firstFilename: string | undefined,
  selfDestruct: unknown,
): Promise<MessageReplyTo> {
  const ids = [authorId, ...mentionIdsIn(content)];
  const users = await db
    .select({ id: schema.users.id, username: schema.users.username })
    .from(schema.users)
    .where(inArray(schema.users.id, ids));
  const nameOf = (userId: string) => users.find((u) => u.id === userId)?.username;
  // A self-destructing message must not stay readable in the quote
  const text = selfDestruct
    ? '[Message auto-destructible]'
    : mentionsToText(content, nameOf).trim() ||
      (firstFilename ? `[Fichier] ${firstFilename}` : 'Message');
  return {
    id,
    authorName: nameOf(authorId) ?? 'inconnu',
    content: text.slice(0, REPLY_EXCERPT_LENGTH),
  };
}

/** Quote of a message from the same channel, or null if it does not (or no longer) exist. */
export async function resolveChannelReply(
  replyToId: string | null,
  channelId: string,
): Promise<MessageReplyTo | null> {
  if (!replyToId) return null;
  const original = await db.query.messages.findFirst({
    where: and(eq(schema.messages.id, replyToId), eq(schema.messages.channelId, channelId)),
    with: { attachments: true },
  });
  if (!original) return null;
  return buildReply(
    original.id,
    original.authorId,
    original.content,
    original.attachments?.[0]?.filename,
    original.selfDestruct,
  );
}

/** Quote of a message from the same private conversation, or null. */
export async function resolveDmReply(
  replyToId: string | null,
  userA: string,
  userB: string,
): Promise<MessageReplyTo | null> {
  if (!replyToId) return null;
  const dm = schema.directMessages;
  const [original] = await db
    .select()
    .from(dm)
    .where(
      and(
        eq(dm.id, replyToId),
        or(
          and(eq(dm.senderId, userA), eq(dm.recipientId, userB)),
          and(eq(dm.senderId, userB), eq(dm.recipientId, userA)),
        ),
      ),
    )
    .limit(1);
  if (!original) return null;
  return buildReply(
    original.id,
    original.senderId,
    original.content,
    original.attachments?.[0]?.filename,
    original.selfDestruct,
  );
}
