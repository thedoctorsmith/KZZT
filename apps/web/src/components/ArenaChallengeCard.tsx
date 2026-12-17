import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Crown, Loader2, Swords } from 'lucide-react';
import {
  ARENA_MAX_FIGHTERS,
  ARENA_ENGINE_VERSION,
  isArenaMatchExpired,
  isArenaRematchPending,
  playArenaMatch,
  type ArenaEvent,
  type ArenaMatch,
  type ArenaMatchAction,
  type ArenaMatchFormat,
  type ArenaMatchOutcome,
  type ArenaPerkId,
} from '@kzzt/shared';
import { socket } from '../lib/socket';
import { useToast } from '../context/ToastContext';
import {
  arenaPlayer,
  arenaRevealOffset,
  arenaMatchLabel,
  buildArenaTimeline,
  useArenaPlayer,
  type ArenaExpression,
} from '../lib/arenaPlayer';
import { ArenaRobotHead } from './ArenaRobot';
import i18n, { label } from '../i18n';
import { useTranslation } from 'react-i18next';

interface ArenaChallengeCardProps {
  messageId: string;
  channelId: string;
  arena: ArenaMatch;
  currentUserId: string;
}

// Same size as the primary button, in red
const DANGER_BTN =
  "clip-chamfer-sm font-['Space_Grotesk'] font-bold text-xs uppercase tracking-wider px-4 py-1.5 text-rose-300 hover:text-white bg-rose-500/15 hover:bg-rose-500/30 ring-1 ring-inset ring-rose-500/40 transition-all cursor-pointer disabled:opacity-40 disabled:pointer-events-none";
// Same size as the primary button, with a green outline
const SECONDARY_BTN =
  "clip-chamfer-sm font-['Space_Grotesk'] font-bold text-xs uppercase tracking-wider px-4 py-1.5 text-[#00f59b] hover:text-white bg-[#00f59b]/10 hover:bg-[#00f59b]/20 ring-1 ring-inset ring-[#00f59b]/40 transition-all cursor-pointer";
const PRIMARY_BTN =
  "clip-chamfer-sm bg-[#00f59b] hover:bg-white text-black font-['Space_Grotesk'] font-bold text-xs uppercase tracking-wider px-4 py-1.5 transition-all neon-glow disabled:opacity-40 disabled:pointer-events-none cursor-pointer";

/** Current second, refreshed while the card is waiting for something. */
function useNow(active: boolean, everyMs: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(t);
  }, [active, everyMs]);
  return now;
}

/**
 * True once the moment `target` is reached. A timer set to that exact moment re-renders
 * (a periodic refresh could stop just before it and stay frozen).
 */
function useReached(target: number) {
  const [, setTick] = useState(0);
  useEffect(() => {
    const ms = target - Date.now();
    if (ms <= 0) return;
    const t = setTimeout(() => setTick((n) => n + 1), ms + 20);
    return () => clearTimeout(t);
  }, [target]);
  return Date.now() >= target;
}

/**
 * Rematch of a finished fight: REJOUER offers it (if `canPropose`), the other participants
 * accept or refuse it; it starts once everyone has accepted. Running out of time cancels it;
 * a refusal closes it for good (no more rematch for this fight).
 */
export function ArenaRematchControls({
  messageId,
  arena,
  currentUserId,
  canPropose,
  primaryClass = PRIMARY_BTN,
  className = 'justify-center text-center',
}: {
  messageId: string;
  arena: ArenaMatch;
  currentUserId: string | undefined;
  canPropose: boolean;
  primaryClass?: string;
  /** Row alignment (centered in the scene, right-aligned in the card) */
  className?: string;
}) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const [busy, setBusy] = useState<ArenaMatchAction | null>(null);
  const r = arena.rematch;
  const deadline = r ? new Date(r.deadline).getTime() : 0;
  const now = useNow(Date.now() < deadline, 1000);
  if (!currentUserId || !arena.players.some((p) => p.userId === currentUserId)) return null;

  const nameOf = (id: string) => arena.players.find((p) => p.userId === id)?.username ?? '?';
  const secondsLeft = Math.max(0, Math.ceil((deadline - now) / 1000));
  const act = (action: ArenaMatchAction) => {
    if (busy) return;
    setBusy(action);
    socket.emit('arena:action', { messageId, action }, (res) => {
      setBusy(null);
      if (!res?.ok) toast.error(res?.error || t('qr.actionFailed'), t('arenaChallengeCard.arena'));
    });
  };

  if (r && isArenaRematchPending(arena, now)) {
    if (r.accepted.includes(currentUserId)) {
      return (
        <div className={`flex flex-wrap items-center gap-2 ${className}`}>
          <span className="font-mono text-[11px] text-[#00f59b] font-bold">
            {t('arenaChallengeCard.rematchWaitingForTheOthers')}
            {r.accepted.length}/{arena.players.length}) // {secondsLeft} S
          </span>
        </div>
      );
    }
    return (
      <div className={`flex flex-wrap items-center gap-2 ${className}`}>
        <span className="basis-full font-mono text-[11px] text-[#00f59b] font-bold">
          @{nameOf(r.requestedBy).toUpperCase()} {t('arenaChallengeCard.offersARematch')}{' '}
          {secondsLeft} S
        </span>
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => act('rematch_decline')}
          className={DANGER_BTN}
        >
          {t('arenaChallengeCard.decline')}
        </button>
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => act('rematch')}
          className={primaryClass}
        >
          {busy === 'rematch' ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            t('arenaChallengeCard.accept')
          )}
        </button>
      </div>
    );
  }

  // Final refusal for this fight: no more REJOUER button (the server refuses too)
  const declinedBy = r?.declinedBy ?? null;
  if (!canPropose && !declinedBy) return null;
  return (
    <div className={`flex flex-wrap items-center gap-2 ${className}`}>
      {declinedBy && (
        <span className="font-mono text-[11px] text-rose-400 font-bold">
          {t('arenaChallengeCard.rematchDeclinedBy')}
          {nameOf(declinedBy).toUpperCase()}
        </span>
      )}
      {canPropose && !declinedBy && (
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => act('rematch')}
          className={primaryClass}
        >
          {busy === 'rematch' ? t('arenaChallengeCard.sending') : t('arenaChallengeCard.playAgain')}
        </button>
      )}
    </div>
  );
}

/** Piece of a log line: plain text, bot name (green) or attack / perk (amber). */
type LogPart = string | { bot: string } | { move: string };
type LogLine = LogPart[];

/** Highlight lines of a fight log (special attacks, perks, crits, counters, knockouts). */
function describeFight(events: ArenaEvent[], name: (id: string | null) => string): LogLine[] {
  const lines: LogLine[] = [];
  const bot = (id: string | null) => ({ bot: name(id) });
  for (const e of events) {
    switch (e.type) {
      case 'attack':
        if (e.skill)
          lines.push([
            bot(e.actor),
            i18n.t('arenaLog.uses'),
            { move: label('arenaSkillName', e.skill) },
            ...(e.target ? [i18n.t('arenaLog.on'), bot(e.target)] : []),
          ]);
        break;
      case 'perk':
        lines.push([
          bot(e.actor),
          i18n.t('arenaLog.triggers'),
          { move: label('arenaPerkName', e.perk) },
        ]);
        break;
      case 'damage':
        if (e.crit)
          lines.push([
            i18n.t('arenaLog.critFrom'),
            bot(e.actor),
            i18n.t('arenaLog.damageFor', { amount: e.amount }),
            bot(e.target),
          ]);
        else if (e.counter)
          lines.push([
            bot(e.actor),
            i18n.t('arenaLog.counter', { amount: e.amount }),
            bot(e.target),
          ]);
        break;
      case 'stun':
        lines.push([bot(e.target), i18n.t('arenaLog.stunned')]);
        break;
      case 'cornered':
        if (e.level > 0)
          lines.push([bot(e.actor), i18n.t('arenaLog.is'), { move: i18n.t('arenaLog.cornered') }]);
        break;
      case 'ko':
        lines.push([
          '✖ ',
          bot(e.actor),
          i18n.t('arenaLog.destroyed'),
          ...(e.by ? [i18n.t('arenaLog.by'), bot(e.by)] : []),
        ]);
        break;
      case 'end':
        if (e.reason === 'timeout') lines.push([i18n.t('arenaLog.timeout')]);
        break;
    }
  }
  return lines;
}

function outcomeLog(outcome: ArenaMatchOutcome, name: (id: string | null) => string): LogLine[] {
  if (outcome.kind === 'fight') return describeFight(outcome.fight.events, name);
  const lines: LogLine[] = [];
  outcome.tournament.rounds.forEach((round, r) => {
    const prefix = i18n.t('arenaLog.roundPrefix', {
      round:
        r === outcome.tournament.rounds.length - 1
          ? i18n.t('arena.final')
          : i18n.t('arena.round', { n: r + 1 }),
    });
    for (const m of round) {
      const [a, b] = m.fighterIds;
      if (!b) lines.push([prefix, { bot: name(a) }, i18n.t('arenaLog.byeNext')]);
      else
        lines.push([
          prefix,
          { bot: name(m.winnerId) },
          i18n.t('arenaLog.beats'),
          { bot: name(m.winnerId === a ? b : a) },
        ]);
    }
  });
  return lines;
}

function LogLineView({ line }: { line: LogLine }) {
  return (
    <div>
      {line.map((part, i) =>
        typeof part === 'string' ? (
          <span key={i}>{part}</span>
        ) : 'bot' in part ? (
          <span key={i} className="text-[#00f59b] font-semibold">
            {part.bot}
          </span>
        ) : (
          <span key={i} className="text-[#ffc857] font-semibold">
            {part.move}
          </span>
        ),
      )}
    </div>
  );
}

/** Card of an arena challenge in a channel: sign-ups, perk picks, then the result. */
export const ArenaChallengeCard: React.FC<ArenaChallengeCardProps> = ({
  messageId,
  channelId,
  arena,
  currentUserId,
}) => {
  const { t } = useTranslation();
  const { toast } = useToast();
  const [busy, setBusy] = useState<ArenaMatchAction | null>(null);
  const [format, setFormat] = useState<ArenaMatchFormat>('melee');
  const [showLog, setShowLog] = useState(false);
  const { playing } = useArenaPlayer();

  // Replay in the banner: starts on its own at the end of the perk pick (or when arriving mid-fight)
  const timeline = useMemo(
    () => (arena.status === 'done' ? buildArenaTimeline(arena, arenaMatchLabel) : null),
    [arena],
  );
  const resolvedAt = arena.resolvedAt ? new Date(arena.resolvedAt).getTime() : 0;
  const prevStatus = useRef(arena.status);
  const prevResolvedAt = useRef(arena.resolvedAt ?? null);
  useEffect(() => {
    // Live: end of the perk pick, or a rematch (fight computed again)
    const rematch =
      prevResolvedAt.current !== null &&
      arena.resolvedAt != null &&
      arena.resolvedAt !== prevResolvedAt.current;
    const live = (prevStatus.current === 'picking' && arena.status === 'done') || rematch;
    prevStatus.current = arena.status;
    prevResolvedAt.current = arena.resolvedAt ?? null;
    if (!timeline) return;
    if (live) {
      arenaPlayer.play(messageId, channelId, arena, timeline, Date.now());
    } else if (
      resolvedAt &&
      Date.now() < resolvedAt + timeline.total &&
      !arenaPlayer.isDismissed(messageId) &&
      arenaPlayer.current()?.messageId !== messageId
    ) {
      arenaPlayer.play(messageId, channelId, arena, timeline, resolvedAt);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arena.status, arena.resolvedAt, timeline]);

  useEffect(() => {
    arenaPlayer.sync(messageId, arena);
  }, [messageId, arena]);

  // The winner stays hidden while the fight is playing
  const revealAt =
    arenaPlayer.revealTime(messageId) ??
    (timeline && resolvedAt ? resolvedAt + arenaRevealOffset(timeline) : 0);
  const revealed = useReached(revealAt);
  const fighting = arena.status === 'done' && !revealed;
  const watching = playing?.messageId === messageId;

  const now = useNow(
    arena.status === 'open' || arena.status === 'picking',
    arena.status === 'picking' ? 250 : 15_000,
  );
  const expired = isArenaMatchExpired(arena, now);
  const isHost = arena.hostId === currentUserId;
  const me = arena.players.find((p) => p.userId === currentUserId);
  const host = arena.players.find((p) => p.userId === arena.hostId);
  const count = arena.players.length;

  const nameOf = useMemo(() => {
    const names = new Map(arena.players.map((p) => [p.userId, p.bot.name]));
    return (id: string | null) => (id ? (names.get(id) ?? '???') : '???');
  }, [arena.players]);

  // Local replay of the fight (same seed = same fight) for the log
  const outcome = useMemo(() => {
    if (arena.status !== 'done' || arena.engineVersion !== ARENA_ENGINE_VERSION) return null;
    try {
      return playArenaMatch(arena);
    } catch {
      return null;
    }
  }, [arena]);
  const log = useMemo(
    () => (outcome && showLog ? outcomeLog(outcome, nameOf) : []),
    [outcome, showLog, nameOf],
  );

  const act = (
    action: ArenaMatchAction,
    extra: { format?: ArenaMatchFormat; perk?: ArenaPerkId } = {},
  ) => {
    if (busy) return;
    setBusy(action);
    socket.emit('arena:action', { messageId, action, ...extra }, (res) => {
      setBusy(null);
      if (!res?.ok) toast.error(res?.error || t('qr.actionFailed'), t('arenaChallengeCard.arena'));
    });
  };

  const secondsLeft = arena.pickDeadline
    ? Math.max(0, Math.ceil((new Date(arena.pickDeadline).getTime() - now) / 1000))
    : 0;
  const minutesLeft = Math.max(1, Math.ceil((new Date(arena.expiresAt).getTime() - now) / 60_000));
  const placeOf = (id: string) =>
    arena.result && !fighting ? arena.result.ranking.indexOf(id) : -1;
  const players =
    arena.status === 'done' && arena.result && !fighting
      ? [...arena.players].sort((a, b) => placeOf(a.userId) - placeOf(b.userId))
      : arena.players;

  const statusText = (() => {
    if (arena.status === 'cancelled') return t('arenaChallengeCard.challengeCanceled');
    if (expired) return t('arenaChallengeCard.challengeExpired');
    if (arena.status === 'open')
      return t('arenaChallengeCard.openBotsExpiresInMin', {
        count,
        ARENA_MAX_FIGHTERS,
        minutesLeft,
      });
    if (arena.status === 'picking') return t('arenaChallengeCard.pickingBonusesS', { secondsLeft });
    if (fighting) return t('arenaChallengeCard.fightInProgress');
    return t('arenaChallengeCard.fightOver');
  })();
  const formatTag = arena.format
    ? label('arenaFormat', arena.format)
    : count >= 2
      ? label('arenaFormat', count === 2 ? 'duel' : count === 3 ? 'melee' : format)
      : null;

  // "Lively" card while the challenge is waiting or playing; calmer once finished or cancelled
  const live = !expired && (arena.status === 'open' || arena.status === 'picking' || fighting);
  const quiet = arena.status === 'cancelled' || expired;
  // Finished challenge: tighter layout to take less room in the chat
  const compact = arena.status === 'done' && !fighting;
  const faceOf = (place: number): ArenaExpression => {
    if (arena.status === 'done' && !fighting) return place === 0 ? 'happy' : 'sad';
    if (fighting) return 'angry';
    if (arena.status === 'picking') return 'focus';
    return 'idle';
  };

  return (
    <div
      className={`arena-card-frame ${live ? '' : 'is-quiet'} w-full max-w-md my-2 p-[1.5px] relative select-none`}
    >
      <div
        className={`relative overflow-hidden bg-[#161925] arena-card-grid text-white ${compact ? 'p-3 sm:p-3.5' : 'p-4 sm:p-5'} ${quiet ? 'opacity-70' : ''}`}
      >
        {live && <div className="arena-sheen" />}

        {/* Header */}
        <div className={`relative flex items-start gap-3 ${compact ? 'mb-2.5' : 'mb-3.5'}`}>
          <div
            className={`${compact ? 'w-8 h-8' : 'w-10 h-10'} shrink-0 flex items-center justify-center border border-[#00f59b]/50 bg-[#00f59b]/10 text-[#00f59b] ${
              live
                ? 'shadow-[0_0_14px_rgba(var(--theme-color-rgb,0,245,155),0.45)] animate-pulse'
                : ''
            }`}
          >
            <Swords className={compact ? 'w-4 h-4' : 'w-5 h-5'} />
          </div>
          <div className="min-w-0">
            <div className={`flex items-center gap-2 ${compact ? 'mb-0.5' : 'mb-1'}`}>
              <span className="font-mono text-[9px] tracking-widest uppercase text-[#00f59b]">
                {t('arenaChallengeCard.arenaChallenge')}
                {formatTag ? t('arenaChallengeCard.text', { formatTag }) : ''}
              </span>
            </div>
            <h3
              className={`${compact ? 'text-sm sm:text-base' : 'text-base sm:text-lg'} font-bold text-white tracking-wide font-['Space_Grotesk'] leading-snug uppercase [text-shadow:0_0_10px_rgba(var(--theme-color-rgb,0,245,155),0.35)]`}
            >
              {fighting
                ? t('arenaChallengeCard.fightInProgress2')
                : arena.status === 'done' && arena.result?.winnerId
                  ? t('arenaChallengeCard.wins', { v1: nameOf(arena.result.winnerId) })
                  : t('arenaChallengeCard.throwsDownAChallenge', {
                      v1: host?.username ?? t('arenaChallengeCard.aPlayer'),
                    })}
            </h3>
          </div>
        </div>

        {/* Perk pick (for the player concerned) */}
        {arena.status === 'picking' && me && !me.picked && !me.perk && (
          <div className="mb-3">
            <div className="font-mono text-[10px] uppercase tracking-wider text-[#85899c] mb-2">
              {t('arenaChallengeCard.pickYourBonus')}
            </div>
            <div className="space-y-2">
              {me.perkChoices.map((id) => (
                <button
                  key={id}
                  type="button"
                  disabled={busy !== null}
                  onClick={() => act('pick', { perk: id })}
                  className="w-full text-left border p-3 transition-all cursor-pointer font-mono border-[#2c3144] bg-[#1a1d29] hover:border-[#00f59b]/60 hover:bg-[#1f2331] disabled:opacity-40"
                >
                  <div className="text-xs font-semibold uppercase tracking-wider text-white">
                    {label('arenaPerkName', id)}
                  </div>
                  <div className="text-[11px] text-[#85899c] mt-0.5">
                    {label('arenaPerkDesc', id)}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Bots inscrits */}
        <div className={`relative ${compact ? 'space-y-1.5' : 'space-y-2'}`}>
          {players.map((p, index) => {
            const place = placeOf(p.userId);
            const winner = arena.status === 'done' && !fighting && place === 0;
            const mine = p.userId === currentUserId;
            return (
              <React.Fragment key={p.userId}>
                {index === 1 && count === 2 && arena.status !== 'done' && (
                  <div className="flex items-center gap-3 py-1.5" aria-hidden="true">
                    <span className="flex-1 h-px bg-gradient-to-r from-transparent to-[#00f59b]/50" />
                    <span className="font-['Space_Grotesk'] font-bold text-sm leading-none text-[#00f59b] [text-shadow:0_0_8px_rgba(var(--theme-color-rgb,0,245,155),0.6)]">
                      {t('arenaChallengeCard.vs')}
                    </span>
                    <span className="flex-1 h-px bg-gradient-to-l from-transparent to-[#00f59b]/50" />
                  </div>
                )}
                <div
                  className={`border ${compact ? 'px-2.5 py-1.5' : 'p-2.5'} flex items-center justify-between gap-3 font-mono text-xs ${
                    winner
                      ? 'border-[#00f59b]/60 bg-[#1a2230] shadow-[0_0_14px_rgba(var(--theme-color-rgb,0,245,155),0.2)]'
                      : mine
                        ? 'border-[#00f59b]/40 bg-[#1a1d29]/90'
                        : 'border-[#2c3144] bg-[#1a1d29]/90'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`relative shrink-0 overflow-hidden ${compact ? 'w-7 h-7' : 'w-9 h-9'}`}
                      aria-hidden="true"
                    >
                      <ArenaRobotHead
                        name={p.bot.name}
                        look={p.bot.look}
                        expression={faceOf(place)}
                        className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 ${compact ? 'scale-[0.42]' : 'scale-[0.55]'}`}
                      />
                    </div>
                    {arena.status === 'done' && place >= 0 && (
                      <span
                        className={`shrink-0 w-5 text-right font-bold ${winner ? 'text-[#00f59b]' : 'text-[#5c6074]'}`}
                      >
                        {place + 1}.
                      </span>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`truncate font-semibold uppercase tracking-wider ${mine ? 'text-white' : 'text-[#c4c7d4]'}`}
                        >
                          {p.bot.name}
                        </span>
                        {p.userId === arena.hostId && arena.status === 'open' && (
                          <span className="text-[9px] px-1.5 py-0.5 border border-[#2c3144] text-[#848796] shrink-0">
                            {t('arenaChallengeCard.host')}
                          </span>
                        )}
                      </div>
                      <div
                        className={`text-[10px] text-[#5c6074] truncate ${compact ? 'leading-tight' : ''}`}
                      >
                        {p.username} · {label('arenaSkillName', p.bot.skill) ?? '—'}
                        {p.perk && arena.status !== 'open'
                          ? ` · ${label('arenaPerkName', p.perk)}`
                          : ''}
                      </div>
                    </div>
                  </div>
                  {winner && (
                    <Crown
                      className="w-5 h-5 shrink-0 text-[#ffc532] fill-[#ffc532]/25 drop-shadow-[0_0_6px_rgba(255,197,50,0.65)]"
                      aria-label={t('arenaChallengeCard.winner')}
                    />
                  )}
                  {arena.status === 'picking' && (
                    <span
                      className={`shrink-0 text-[10px] uppercase ${p.picked || p.perk ? 'text-[#00f59b]' : 'text-[#5c6074]'}`}
                    >
                      {p.picked || p.perk ? (
                        <span className="flex items-center gap-1">
                          <Check className="w-3 h-3" /> {t('arenaChallengeCard.ready')}
                        </span>
                      ) : (
                        t('arenaChallengeCard.picking')
                      )}
                    </span>
                  )}
                </div>
              </React.Fragment>
            );
          })}
          {/* Free slot: waiting for opponents */}
          {arena.status === 'open' && !expired && count < ARENA_MAX_FIGHTERS && (
            <div className="border border-dashed border-[#2e3449] p-2.5 flex items-center gap-2.5 font-mono text-[11px] uppercase tracking-wider text-[#5c6074]">
              <span className="w-9 h-9 shrink-0 flex items-center justify-center border border-dashed border-[#2e3449] text-base">
                ?
              </span>
              <span className={count === 1 ? 'animate-pulse text-[#85899c]' : ''}>
                {count === 1
                  ? t('arenaChallengeCard.waitingForAnOpponent')
                  : t('arenaChallengeCard.freeSlot')}
              </span>
            </div>
          )}
        </div>

        {/* Fight log */}
        {showLog && !fighting && (
          <div className="mt-3 max-h-48 overflow-y-auto border border-[#2c3144] bg-[#131520] p-2.5 font-mono text-[11px] text-[#9ea1b2] space-y-1">
            {log.length > 0 ? (
              log.map((line, i) => <LogLineView key={i} line={line} />)
            ) : (
              <div>{t('arenaChallengeCard.noHighlights')}</div>
            )}
          </div>
        )}

        {/* Format chosen by the host (4 bots or more) */}
        {arena.status === 'open' && !expired && isHost && count >= 4 && (
          <div className="mt-3 flex items-center gap-2 font-mono text-[11px]">
            <span className="text-[#848796] uppercase">{t('arenaChallengeCard.format')}</span>
            {(['melee', 'tournament'] as const).map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={format === f}
                onClick={() => setFormat(f)}
                className={`px-2 py-1 border uppercase tracking-wider transition cursor-pointer ${
                  format === f
                    ? 'border-[#00f59b] bg-[#00f59b]/15 text-[#00f59b]'
                    : 'border-[#2c3144] text-[#848796] hover:text-white'
                }`}
              >
                {label('arenaFormat', f)}
              </button>
            ))}
          </div>
        )}

        {/* Pied */}
        <div
          className={`${compact ? 'mt-2.5 pt-2' : 'mt-4 pt-3'} border-t border-[#2c3144] flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-[#848796]`}
        >
          <span
            className={
              arena.status === 'cancelled' || expired
                ? 'text-rose-400 font-bold'
                : arena.status === 'picking'
                  ? 'text-[#00f59b] font-bold'
                  : ''
            }
          >
            {statusText}
          </span>

          <div className="flex items-center gap-2">
            {arena.status === 'done' && outcome && !fighting && (
              <button type="button" onClick={() => setShowLog(!showLog)} className={SECONDARY_BTN}>
                {showLog ? t('common.hide') : t('serverSettingsModal.log')}
              </button>
            )}
            {timeline && !watching && (
              <button
                type="button"
                onClick={() =>
                  fighting
                    ? arenaPlayer.play(
                        messageId,
                        channelId,
                        arena,
                        timeline,
                        revealAt - arenaRevealOffset(timeline),
                      )
                    : arenaPlayer.play(messageId, channelId, arena, timeline, Date.now(), true)
                }
                className={PRIMARY_BTN}
              >
                {fighting ? t('arenaChallengeCard.watch') : t('arenaChallengeCard.replay')}
              </button>
            )}
            {arena.status === 'open' && !expired && (
              <>
                {isHost && (
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => act('cancel')}
                    className={DANGER_BTN}
                  >
                    {t('common.cancel')}
                  </button>
                )}
                {!isHost && me && (
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => act('leave')}
                    className={DANGER_BTN}
                  >
                    {t('arenaChallengeCard.leave')}
                  </button>
                )}
                {!me && (
                  <button
                    type="button"
                    disabled={busy !== null || count >= ARENA_MAX_FIGHTERS}
                    onClick={() => act('join')}
                    className={`${PRIMARY_BTN} arena-join-pulse`}
                  >
                    {busy === 'join' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      t('arenaChallengeCard.join')
                    )}
                  </button>
                )}
                {isHost && (
                  <button
                    type="button"
                    disabled={busy !== null || count < 2}
                    onClick={() => act('launch', count >= 4 ? { format } : {})}
                    className={PRIMARY_BTN}
                    title={count < 2 ? t('arenaChallengeCard.atLeastOneOpponentIs') : undefined}
                  >
                    {busy === 'launch' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      t('arenaChallengeCard.start')
                    )}
                  </button>
                )}
              </>
            )}
          </div>
          {arena.status === 'done' && !fighting && (
            <ArenaRematchControls
              messageId={messageId}
              arena={arena}
              currentUserId={currentUserId}
              canPropose={false}
              className="basis-full justify-end text-right"
            />
          )}
        </div>
      </div>
    </div>
  );
};
