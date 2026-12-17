import crypto from 'crypto';
import { and, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import {
  ARENA_CHALLENGE_OPEN_MS,
  ARENA_ENGINE_VERSION,
  ARENA_MAX_FIGHTERS,
  ARENA_PERK_IDS,
  ARENA_PICK_MS,
  arenaFightEndsAt,
  arenaFormatFor,
  isArenaMatchExpired,
  isArenaRematchPending,
  ARENA_REMATCH_MS,
  playArenaMatch,
  type ArenaMatch,
  type ArenaMatchAction,
  type ArenaMatchFormat,
  type ArenaPerkId,
  type ChatMessage,
  ARENA_BOT_NAME_MAX,
  ARENA_BOT_NAME_MIN,
  ARENA_DEFAULT_STATS,
  ARENA_SKILL_IDS,
  createArenaRng,
  type ArenaBot,
  type ArenaBotInput,
  type ArenaSkillId,
  normalizeArenaLook,
  SKIN_WINS_PER_OPPONENT_PER_DAY,
} from '@kzzt/shared';
import { db, schema } from '../db/index.js';
import { MessageService } from './message.service.js';
import { UserError } from '../config/publicError.js';

type BotRow = typeof schema.arenaBots.$inferSelect;

const toBot = (row: BotRow): ArenaBot => ({
  name: row.name,
  stats: row.stats,
  // Attack removed from the game in the meantime: fall back to the first one, the player can change it
  skill: (ARENA_SKILL_IDS as readonly string[]).includes(row.skill)
    ? (row.skill as ArenaSkillId)
    : ARENA_SKILL_IDS[0],
  look: normalizeArenaLook(row.look),
  wins: row.wins,
  fights: row.fights,
});

/** Default name: the username, stripped of characters not allowed in a bot name. */
function defaultName(username: string, discriminator: string): string {
  const cleaned = username
    .replace(/[^\p{L}\p{N} ._-]/gu, '')
    .replace(/^[^\p{L}\p{N}]+/u, '')
    .slice(0, ARENA_BOT_NAME_MAX)
    .trim();
  return cleaned.length >= ARENA_BOT_NAME_MIN ? cleaned : `BOT-${discriminator}`;
}

/** Day (YYYY-MM-DD, Paris time) a skin-unlocking win belongs to. */
export const skinWinDay = () =>
  new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });

/** Players' arena bots (one per player, created automatically the first time). */
export class ArenaService {
  static async getBot(userId: string): Promise<ArenaBot | null> {
    const row = await db.query.arenaBots.findFirst({ where: eq(schema.arenaBots.userId, userId) });
    if (row) return toBot(row);
    return this.createDefaultBot(userId);
  }

  /** Starting bot: player name, balanced points, random attack (stable for a given player). */
  static async createDefaultBot(userId: string): Promise<ArenaBot | null> {
    const user = await db.query.users.findFirst({
      where: eq(schema.users.id, userId),
      columns: { username: true, discriminator: true },
    });
    if (!user) return null;
    const skill =
      ARENA_SKILL_IDS[
        Math.floor(createArenaRng(`default-skill:${userId}`)() * ARENA_SKILL_IDS.length)
      ]!;
    await db
      .insert(schema.arenaBots)
      .values({
        userId,
        name: defaultName(user.username, user.discriminator),
        stats: ARENA_DEFAULT_STATS,
        skill,
      })
      .onConflictDoNothing();
    const row = await db.query.arenaBots.findFirst({ where: eq(schema.arenaBots.userId, userId) });
    return row ? toBot(row) : null;
  }

  /** Creates or edits the bot (wins and fights are kept). */
  static async saveBot(userId: string, input: ArenaBotInput): Promise<ArenaBot> {
    const values = {
      name: input.name,
      stats: input.stats,
      skill: input.skill,
      look: input.look,
      updatedAt: new Date(),
    };
    const [row] = await db
      .insert(schema.arenaBots)
      .values({ userId, ...values })
      .onConflictDoUpdate({ target: schema.arenaBots.userId, set: values })
      .returning();
    return toBot(row!);
  }
}

/** Error that can be shown to the player as is. */
export interface ArenaUpdate {
  messageId: string;
  channelId: string;
  arena: ArenaMatch;
}

/** Two distinct random perks. */
function drawPerks(): ArenaPerkId[] {
  const pool = [...ARENA_PERK_IDS];
  const first = pool.splice(crypto.randomInt(pool.length), 1)[0]!;
  const second = pool[crypto.randomInt(pool.length)]!;
  return [first, second];
}

/** Arena challenges started in channels. */
export class ArenaMatchService {
  private static async assertMember(channelId: string, userId: string) {
    const channel = await db.query.channels.findFirst({
      where: eq(schema.channels.id, channelId),
      columns: { serverId: true, type: true },
    });
    if (!channel) throw new UserError('Salon introuvable.');
    const member = await db.query.serverMembers.findFirst({
      where: and(
        eq(schema.serverMembers.serverId, channel.serverId),
        eq(schema.serverMembers.userId, userId),
      ),
      columns: { id: true },
    });
    if (!member) throw new UserError('Accès refusé à ce salon.');
    return channel;
  }

  private static async player(userId: string) {
    const [user, bot] = await Promise.all([
      db.query.users.findFirst({ where: eq(schema.users.id, userId), columns: { username: true } }),
      ArenaService.getBot(userId),
    ]);
    if (!user || !bot) throw new UserError('Bot introuvable.');
    return {
      userId,
      username: user.username,
      bot: { name: bot.name, stats: bot.stats, skill: bot.skill, look: bot.look },
      perkChoices: [] as ArenaPerkId[],
      perk: null,
    };
  }

  /**
   * Why the channel is busy (open challenge, perk pick, or a fight still on
   * screen until "VICTOIRE DE …"), or null if it is free.
   */
  private static async channelBusy(
    tx: Tx,
    channelId: string,
    exceptMessageId?: string,
  ): Promise<string | null> {
    const rows = await tx
      .select({ id: schema.messages.id, arena: schema.messages.arena })
      .from(schema.messages)
      .where(
        and(
          eq(schema.messages.channelId, channelId),
          sql`${schema.messages.arena}->>'status' in ('open', 'picking', 'done')`,
        ),
      )
      .orderBy(desc(schema.messages.createdAt))
      .limit(10);
    const now = Date.now();
    for (const { id, arena } of rows) {
      if (!arena || id === exceptMessageId) continue;
      if (
        arena.status === 'picking' ||
        (arena.status === 'open' && !isArenaMatchExpired(arena, now))
      ) {
        return 'Un défi est déjà en cours dans ce salon.';
      }
      // Recent fight: still on screen? (a fight lasts a few minutes at most)
      const resolved = arena.resolvedAt ? new Date(arena.resolvedAt).getTime() : 0;
      if (
        arena.status === 'done' &&
        now - resolved < 15 * 60_000 &&
        arenaFightEndsAt(arena) > now
      ) {
        return 'Un combat se joue encore dans ce salon : attendez la fin.';
      }
    }
    return null;
  }

  /** Starts a challenge in a text channel (only one challenge or fight at a time per channel). */
  static async create(userId: string, channelId: string): Promise<ChatMessage> {
    const channel = await this.assertMember(channelId, userId);
    if (channel.type !== 'TEXT') throw new UserError('Les défis se lancent dans un salon textuel.');

    // Per-channel lock: two challenges started at the same moment go one after the other, and the
    // second sees the first (otherwise both checks passed before the other was saved)
    return db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`arena:${channelId}`}))`);
      const busy = await this.channelBusy(tx, channelId);
      if (busy) throw new UserError(busy);

      const now = Date.now();
      const arena: ArenaMatch = {
        hostId: userId,
        status: 'open',
        format: null,
        players: [await this.player(userId)],
        createdAt: new Date(now).toISOString(),
        expiresAt: new Date(now + ARENA_CHALLENGE_OPEN_MS).toISOString(),
        pickDeadline: null,
        seed: null,
        engineVersion: ARENA_ENGINE_VERSION,
        result: null,
        resolvedAt: null,
      };
      // Saved (and validated) before the transaction ends, so before the lock is released
      return MessageService.createMessage(
        userId,
        channelId,
        '⚔ Défi d’arène',
        undefined,
        null,
        null,
        null,
        arena,
      );
    });
  }

  /**
   * Applies an action to a challenge. The message is locked for the duration of the action: two
   * simultaneous clicks go one after the other.
   */
  static async act(
    userId: string,
    messageId: string,
    action: ArenaMatchAction,
    opts: { format?: ArenaMatchFormat; perk?: ArenaPerkId } = {},
  ): Promise<ArenaUpdate> {
    const msg = await db.query.messages.findFirst({
      where: eq(schema.messages.id, messageId),
      columns: { channelId: true },
    });
    if (!msg) throw new UserError('Défi introuvable.');
    await this.assertMember(msg.channelId, userId);
    // Prepared outside the transaction (reading the bot, possibly creating the default bot)
    const joining = action === 'join' ? await this.player(userId) : null;

    const update = await db.transaction(async (tx) => {
      const [row] = await tx
        .select({ arena: schema.messages.arena, channelId: schema.messages.channelId })
        .from(schema.messages)
        .where(eq(schema.messages.id, messageId))
        .for('update');
      const arena = row?.arena ? structuredClone(row.arena) : null;
      if (!row || !arena) throw new UserError('Défi introuvable.');
      if (isArenaMatchExpired(arena)) throw new UserError('Ce défi a expiré.');
      const isHost = arena.hostId === userId;
      const me = arena.players.find((p) => p.userId === userId);

      switch (action) {
        case 'join':
          if (arena.status !== 'open') throw new UserError('Le combat a déjà commencé.');
          if (me) throw new UserError('Vous participez déjà.');
          if (arena.players.length >= ARENA_MAX_FIGHTERS)
            throw new UserError(`Le défi est complet (${ARENA_MAX_FIGHTERS} bots).`);
          arena.players.push(joining!);
          break;
        case 'leave':
          if (arena.status !== 'open') throw new UserError('Le combat a déjà commencé.');
          if (!me) throw new UserError('Vous ne participez pas.');
          if (isHost) throw new UserError('L’hôte annule le défi au lieu de le quitter.');
          arena.players = arena.players.filter((p) => p.userId !== userId);
          break;
        case 'cancel':
          if (!isHost) throw new UserError('Seul l’hôte peut annuler le défi.');
          if (arena.status !== 'open') throw new UserError('Le combat a déjà commencé.');
          arena.status = 'cancelled';
          break;
        case 'launch': {
          if (!isHost) throw new UserError('Seul l’hôte peut lancer le combat.');
          if (arena.status !== 'open') throw new UserError('Le combat a déjà commencé.');
          if (arena.players.length < 2) throw new UserError('Il faut au moins 2 bots.');
          // Bots refreshed: an edit made since joining counts
          const fresh = await tx
            .select()
            .from(schema.arenaBots)
            .where(
              inArray(
                schema.arenaBots.userId,
                arena.players.map((p) => p.userId),
              ),
            );
          for (const p of arena.players) {
            const bot = fresh.find((b) => b.userId === p.userId);
            if (bot) {
              const b = toBot(bot);
              p.bot = { name: b.name, stats: b.stats, skill: b.skill, look: b.look };
            }
            p.perkChoices = drawPerks();
            p.perk = null;
          }
          arena.format = arenaFormatFor(arena.players.length, opts.format);
          arena.status = 'picking';
          arena.seed = null;
          arena.engineVersion = ARENA_ENGINE_VERSION;
          arena.pickDeadline = new Date(Date.now() + ARENA_PICK_MS).toISOString();
          break;
        }
        case 'pick':
          if (arena.status !== 'picking')
            throw new UserError('Ce n’est pas le moment de choisir un bonus.');
          if (!me) throw new UserError('Vous ne participez pas.');
          if (me.perk) throw new UserError('Bonus déjà choisi.');
          if (!opts.perk || !me.perkChoices.includes(opts.perk))
            throw new UserError('Bonus invalide.');
          me.perk = opts.perk;
          if (arena.players.every((p) => p.perk)) await this.finish(tx, arena);
          break;
        case 'rematch': {
          // Rematch: offered by a participant, restarted once everyone has accepted (same bots and perks, new draw)
          if (arena.status !== 'done') throw new UserError('Le combat n’est pas terminé.');
          if (!me) throw new UserError('Seuls les participants peuvent rejouer ce combat.');
          if (arenaFightEndsAt(arena) > Date.now())
            throw new UserError('Le combat se joue encore : attendez la fin.');
          // A refusal counts as leaving: no more rematch for this fight (a new challenge is still possible)
          if (arena.rematch?.declinedBy)
            throw new UserError('Revanche refusée : lancez un nouveau défi.');
          if (!isArenaRematchPending(arena)) {
            arena.rematch = {
              requestedBy: userId,
              accepted: [userId],
              deadline: new Date(Date.now() + ARENA_REMATCH_MS).toISOString(),
            };
          } else if (arena.rematch!.accepted.includes(userId)) {
            throw new UserError('Revanche déjà acceptée : en attente des autres participants.');
          } else {
            arena.rematch!.accepted.push(userId);
          }
          if (!arena.players.every((p) => arena.rematch!.accepted.includes(p.userId))) break;
          // Same lock as creation: no rematch if another challenge already holds the channel
          await tx.execute(
            sql`select pg_advisory_xact_lock(hashtext(${`arena:${row.channelId}`}))`,
          );
          const busy = await this.channelBusy(tx, row.channelId, messageId);
          if (busy) throw new UserError(busy);
          arena.rematch = null;
          arena.engineVersion = ARENA_ENGINE_VERSION;
          await this.finish(tx, arena);
          break;
        }
        case 'rematch_decline':
          if (!me) throw new UserError('Vous ne participez pas.');
          if (!isArenaRematchPending(arena)) throw new UserError('Aucune revanche en attente.');
          arena.rematch = { ...arena.rematch!, declinedBy: userId };
          break;
      }

      await tx.update(schema.messages).set({ arena }).where(eq(schema.messages.id, messageId));
      return { messageId, channelId: row.channelId, arena };
    });
    return update;
  }

  /** Pick time is over: missing perks are drawn at random, then the fight. Null if nothing to do. */
  static async resolveIfDue(messageId: string): Promise<ArenaUpdate | null> {
    return db.transaction(async (tx) => {
      const [row] = await tx
        .select({ arena: schema.messages.arena, channelId: schema.messages.channelId })
        .from(schema.messages)
        .where(eq(schema.messages.id, messageId))
        .for('update');
      const arena = row?.arena ? structuredClone(row.arena) : null;
      if (!row || !arena || arena.status !== 'picking') return null;
      if (arena.pickDeadline && Date.now() < new Date(arena.pickDeadline).getTime()) return null;
      for (const p of arena.players) {
        if (!p.perk) p.perk = p.perkChoices[crypto.randomInt(p.perkChoices.length)] ?? null;
      }
      await this.finish(tx, arena);
      await tx.update(schema.messages).set({ arena }).where(eq(schema.messages.id, messageId));
      return { messageId, channelId: row.channelId, arena };
    });
  }

  /** Challenges waiting for perk picks (at server startup). */
  static async pendingPicks(): Promise<{ messageId: string; deadline: number }[]> {
    await MessageService.initTableSchema(); // the "arena" column must exist (first startup)
    const rows = await db
      .select({ id: schema.messages.id, arena: schema.messages.arena })
      .from(schema.messages)
      .where(sql`${schema.messages.arena}->>'status' = 'picking'`);
    return rows.map((r) => ({
      messageId: r.id,
      deadline: r.arena?.pickDeadline ? new Date(r.arena.pickDeadline).getTime() : 0,
    }));
  }

  /** Computes the fight and updates the bots' records. */
  private static async finish(tx: Tx, arena: ArenaMatch) {
    // Seed drawn here, once every perk is picked: known any earlier, it would let a player simulate
    // the fight to pick the winning perk
    arena.seed = crypto.randomBytes(12).toString('hex');
    const outcome = playArenaMatch(arena);
    arena.status = 'done';
    arena.pickDeadline = null;
    arena.result = { winnerId: outcome.winnerId, ranking: outcome.ranking };
    arena.resolvedAt = new Date().toISOString();
    const ids = arena.players.map((p) => p.userId);
    await tx
      .update(schema.arenaBots)
      .set({
        fights: sql`${schema.arenaBots.fights} + 1`,
        wins: outcome.winnerId
          ? sql`${schema.arenaBots.wins} + case when ${schema.arenaBots.userId} = ${outcome.winnerId} then 1 else 0 end`
          : sql`${schema.arenaBots.wins}`,
      })
      .where(inArray(schema.arenaBots.userId, ids));
    if (outcome.winnerId)
      await this.countSkinWin(
        tx,
        outcome.winnerId,
        ids.filter((id) => id !== outcome.winnerId),
      );
  }

  /**
   * Win counted toward skins if at least one opponent has not yet been beaten
   * SKIN_WINS_PER_OPPONENT_PER_DAY times today. The winner's bot is already locked by finish().
   */
  private static async countSkinWin(tx: Tx, winnerId: string, opponentIds: string[]) {
    if (opponentIds.length === 0) return;
    const day = skinWinDay();
    const wins = schema.arenaDailyWins;
    const exhausted = await tx
      .select({ id: wins.opponentId })
      .from(wins)
      .where(
        and(
          eq(wins.winnerId, winnerId),
          inArray(wins.opponentId, opponentIds),
          eq(wins.day, day),
          gte(wins.count, SKIN_WINS_PER_OPPONENT_PER_DAY),
        ),
      );
    if (exhausted.length === opponentIds.length) return;
    await tx
      .insert(wins)
      .values(opponentIds.map((opponentId) => ({ winnerId, opponentId, day })))
      .onConflictDoUpdate({
        target: [wins.winnerId, wins.opponentId, wins.day],
        set: { count: sql`${wins.count} + 1` },
      });
    await tx
      .update(schema.arenaBots)
      .set({ skinWins: sql`${schema.arenaBots.skinWins} + 1` })
      .where(eq(schema.arenaBots.userId, winnerId));
  }
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
