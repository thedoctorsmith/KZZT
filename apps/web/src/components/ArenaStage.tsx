import { memo, useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Swords, X, Zap } from 'lucide-react';
import { type ArenaLook } from '@kzzt/shared';
import {
  ARENA_INTRO_MS,
  ARENA_MATCH_GAP_MS,
  arenaPlayer,
  arenaSceneAt,
  useArenaPlayer,
  type ArenaFighterView,
  type ArenaFloat,
  type ArenaPlaying,
} from '../lib/arenaPlayer';
import { ARENA_PERK_COLORS, ArenaRobot, arenaBotColor } from './ArenaRobot';
import { ArenaRematchControls } from './ArenaChallengeCard';
import { useAuth } from '../context/AuthContext';
import { label } from '../i18n';
import { useTranslation } from 'react-i18next';

const GHOST_BTN =
  'flex items-center justify-center shrink-0 w-8 h-8 border border-[#262a39] rounded text-[#8e92a4] hover:text-[#00f59b] hover:bg-[#1a1d29] transition cursor-pointer touch-manipulation';

const FLOAT_COLORS: Record<ArenaFloat['kind'], string> = {
  damage: 'text-rose-300 text-sm font-bold',
  crit: 'text-[#ffc857] text-base font-bold',
  counter: 'text-[#ff8a50] font-bold',
  dot: 'text-[#c6ff00]',
  heal: 'text-[#00f59b] text-sm font-bold',
  info: 'text-[#6aa8ff] font-bold',
  dodge: 'text-white font-bold',
  perk: 'text-[#b388ff] text-sm font-bold',
};

// Characters of the Matrix "rain": half-width katakana (mirrored, as in the film) and digits
const RAIN_GLYPHS =
  Array.from({ length: 56 }, (_, i) => String.fromCharCode(0xff66 + i)).join('') + '012345789Z';
const RAIN_FONT = 14;

/**
 * Very light "Matrix" background, the classic canvas technique: each column drops a bright
 * character (the head); a veil in the background color, redrawn on every frame, gradually erases the
 * previous characters and creates the fading green trail.
 */
export const ArenaRain = memo(function ArenaRain() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let drops: number[] = [];
    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      const { width, height } = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const cols = Math.ceil(width / RAIN_FONT);
      drops = Array.from({ length: cols }, (_, i) => drops[i] ?? -Math.floor(Math.random() * 30));
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    const glyph = () => RAIN_GLYPHS[Math.floor(Math.random() * RAIN_GLYPHS.length)]!;
    const draw = (char: string, x: number, y: number) => {
      // Mirrored character
      ctx.save();
      ctx.translate(x + RAIN_FONT, y);
      ctx.scale(-1, 1);
      ctx.fillText(char, 0, 0);
      ctx.restore();
    };
    const timer = setInterval(() => {
      const { width, height } = canvas.getBoundingClientRect();
      ctx.fillStyle = 'rgba(21, 24, 33, 0.07)';
      ctx.fillRect(0, 0, width, height);
      ctx.font = `${RAIN_FONT}px ui-monospace, monospace`;
      drops.forEach((d, i) => {
        const x = i * RAIN_FONT;
        if (d >= 0) {
          // The previous position turns green again, the head is almost white
          ctx.fillStyle = '#00f59b';
          draw(glyph(), x, d * RAIN_FONT);
          ctx.fillStyle = '#d9ffee';
          draw(glyph(), x, (d + 1) * RAIN_FONT);
        }
        drops[i] =
          d * RAIN_FONT > height && Math.random() > 0.975 ? -Math.floor(Math.random() * 20) : d + 1;
      });
    }, 150);
    return () => {
      clearInterval(timer);
      ro.disconnect();
    };
  }, []);
  return (
    <div className="arena-rain" aria-hidden="true">
      <canvas ref={ref} className="w-full h-full opacity-[0.16]" />
    </div>
  );
});

/** Time elapsed in the timeline, refreshed on every frame while the fight plays. */
function useElapsed(playing: ArenaPlaying | null) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => {
      const t = Date.now() - playing.startAt;
      setElapsed(t);
      // End of the timeline: the victory screen stays up (REJOUER button, closed by hand)
      if (t > playing.timeline.total) return;
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [playing]);
  return elapsed;
}

function Fighter({
  f,
  look,
  floats,
  winner,
}: {
  f: ArenaFighterView;
  look?: ArenaLook;
  floats: ArenaFloat[];
  winner: boolean;
}) {
  const { t } = useTranslation();
  const pct = f.maxHp > 0 ? Math.max(0, (f.hp / f.maxHp) * 100) : 0;
  const barColor = pct > 50 ? '#00f59b' : pct > 25 ? '#ffc857' : '#ff5c8a';
  const move =
    f.lunge !== 0
      ? `translateX(${f.lunge * 30}px)`
      : f.evade !== 0
        ? `translateX(${f.evade * 16}px) rotate(${f.evade * 6}deg)`
        : f.jump
          ? 'translateY(-14px)'
          : winner
            ? 'translateY(-6px)'
            : 'none';
  const glow = f.perkGlow ? ARENA_PERK_COLORS[f.perkGlow.perk] : null;

  return (
    <div
      className={`relative flex flex-col items-center w-[110px] @max-[640px]:w-[76px] shrink min-w-0 ${f.charging ? 'z-30' : ''}`}
    >
      <div className="h-5 flex items-center gap-1 text-[#ffc857]">
        {f.stunned && f.alive && (
          <Zap className="w-4 h-4 animate-pulse" aria-label={t('arenaStage.stunned')} />
        )}
        {f.cornered > 0 && f.alive && (
          <span
            className="font-mono text-[9px] uppercase px-1 border border-rose-500/60 text-rose-300 bg-rose-500/10"
            title={t('arenaStage.backToTheWall')}
          >
            {t('arenaLog.cornered')}
          </span>
        )}
      </div>

      {/* The robot; smaller on small screens */}
      <div
        className="relative @max-[640px]:scale-75 origin-bottom"
        style={{ transform: move, transition: 'transform 140ms ease-out' }}
      >
        {/* Text floating up from the head */}
        <div className="absolute inset-x-0 top-0 h-0 z-10">
          {floats.map((fl, i) => (
            <span
              key={fl.key}
              style={{
                // Simultaneous texts: offset left and right rather than stacked
                marginLeft: i === 0 ? 0 : i % 2 === 1 ? 34 : -34,
                marginTop: -Math.floor((i + 1) / 2) * 6,
                animationDuration: `${fl.duration}ms`,
              }}
              className={`arena-float font-mono ${FLOAT_COLORS[fl.kind]}`}
            >
              {fl.text}
            </span>
          ))}
        </div>
        {/* Impact spark on the robot that was hit */}
        {f.sparkT !== null && f.alive && (
          <svg
            key={f.sparkT}
            className="arena-spark absolute left-1/2 top-[46%] z-20 w-16 h-16 pointer-events-none"
            viewBox="-32 -32 64 64"
            aria-hidden="true"
          >
            {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
              <line
                key={a}
                x1="0"
                y1="-8"
                x2="0"
                y2={a % 90 === 0 ? -28 : -18}
                stroke="#fff7d6"
                strokeWidth="3"
                strokeLinecap="round"
                transform={`rotate(${a})`}
              />
            ))}
            <circle r="7" fill="#ffc857" />
          </svg>
        )}
        <ArenaRobot
          name={f.name}
          look={look}
          expression={f.expression}
          alive={f.alive}
          charging={f.charging}
          glowColor={glow}
          shield={f.shield > 0}
          cornered={f.cornered > 0}
          hitKey={f.lastHitT}
          hitCrit={f.lastHitCrit}
        />
      </div>

      {/* Health bar with the robot's name inside (cut with "…" if too long) */}
      <div
        className={`relative mt-3 w-full h-4 bg-[#1e2232] overflow-hidden border ${winner ? 'border-[#00f59b]/70' : 'border-[#2e3449]'}`}
        aria-label={t('arenaStage.hitPointsOf', { name: f.name, hp: f.hp, maxHp: f.maxHp })}
      >
        <div
          className="absolute inset-y-0 left-0 transition-[width] duration-300"
          style={{ width: `${pct}%`, background: `${barColor}cc` }}
        />
        <span className="relative z-10 block px-1.5 font-mono text-[9px] leading-[14px] font-bold uppercase tracking-wider text-white truncate [text-shadow:0_1px_2px_#000,0_0_3px_#000]">
          {f.name}
        </span>
      </div>
    </div>
  );
}

/** The timeline's fight at time `elapsed` (the last one started) and the scene state. */
function currentScene(playing: ArenaPlaying, elapsed: number) {
  const { timeline } = playing;
  let segIndex = 0;
  timeline.segments.forEach((s, i) => {
    if (elapsed >= s.start - (s.label ? ARENA_MATCH_GAP_MS : ARENA_INTRO_MS)) segIndex = i;
  });
  const seg = timeline.segments[segIndex]!;
  const tau = elapsed - seg.start;
  return { seg, tau, scene: arenaSceneAt(seg, Math.max(-1, tau), segIndex) };
}

/** Fight banner above the channel chat (shown during a replay). */
export function ArenaStage({ channelId }: { channelId: string }) {
  const { t } = useTranslation();
  const { playing, collapsed } = useArenaPlayer();
  const { user } = useAuth();
  const current = playing?.channelId === channelId ? playing : null;
  const elapsed = useElapsed(current);
  const groundRef = useRef<HTMLDivElement>(null);

  // Banner shake (crit, knockout) played by the browser's animation: nothing is
  // rebuilt, so running animations (a robot being destroyed…) do not restart from zero
  const scenePeek = current ? currentScene(current, elapsed) : null;
  const quakeKey = scenePeek?.scene.quakeKey ?? null;
  useEffect(() => {
    if (!quakeKey || !groundRef.current?.animate) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    groundRef.current.animate(
      [
        { transform: 'translate(0, 0)' },
        { transform: 'translate(-5px, 2px)' },
        { transform: 'translate(5px, -2px)' },
        { transform: 'translate(-3px, 1px)' },
        { transform: 'translate(3px, 0)' },
        { transform: 'translate(0, 0)' },
      ],
      { duration: 350, easing: 'ease-in-out' },
    );
  }, [quakeKey]);

  if (!current || !scenePeek) return null;

  const { timeline, arena } = current;
  const { seg, tau, scene } = scenePeek;
  const isPlayer = arena.players.some((p) => p.userId === user?.id);
  const last = timeline.segments[timeline.segments.length - 1]!;
  const finished = elapsed >= last.start + last.duration;
  // First showing, winner not known yet: the banner can be collapsed, not closed
  const live = (arenaPlayer.revealTime(current.messageId) ?? 0) > current.startAt + elapsed;
  const winnerName = arena.players.find((p) => p.userId === timeline.winnerId)?.bot.name;
  // Each robot's appearance (missing from challenges from before skins)
  const lookOf = (userId: string) => arena.players.find((p) => p.userId === userId)?.bot.look;

  let overlay: string | null = null;
  if (tau < 0) {
    if (seg.label) overlay = seg.label;
    else {
      const left = Math.ceil(-tau / 700);
      overlay = left > 3 ? t('arenaStage.ready') : String(left);
    }
  } else if (tau < 600 && !seg.label) overlay = 'COMBAT !';
  else if (finished)
    overlay = winnerName ? t('arenaStage.wins', { winnerName }) : t('arenaStage.draw');

  const title = t('arenaStage.arena', {
    v1: arena.format ? label('arenaFormat', arena.format) : '',
  });

  if (collapsed) {
    return (
      <div
        className="flex items-center gap-3 min-h-[44px] pl-6 pr-3 py-1.5 border-b border-[#262a39] bg-[#151821] shrink-0 @max-[640px]:pl-4"
        aria-label={t('arenaStage.arenaFightCollapsed')}
      >
        <Swords className="w-4 h-4 text-[#00f59b] shrink-0" />
        <div className="flex-1 min-w-0 flex items-center gap-3 overflow-hidden">
          {scene.fighters.map((f) => (
            <div key={f.id} className={`min-w-0 w-24 ${f.alive ? '' : 'opacity-40'}`}>
              <div className="font-mono text-[9px] uppercase text-[#d3d5de] truncate">{f.name}</div>
              <div className="h-1 bg-[#1e2232]">
                <div
                  className="h-full bg-[#00f59b]"
                  style={{ width: `${f.maxHp ? (f.hp / f.maxHp) * 100 : 0}%` }}
                />
              </div>
            </div>
          ))}
        </div>
        <button
          type="button"
          onClick={() => arenaPlayer.toggleCollapsed()}
          aria-label={t('arenaStage.expandTheFight')}
          className={GHOST_BTN}
        >
          <ChevronDown className="w-4 h-4" />
        </button>
        {!live && (
          <button
            type="button"
            onClick={() => arenaPlayer.close()}
            aria-label={t('arenaStage.closeTheFight')}
            className={GHOST_BTN}
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
    );
  }

  const cutIn = !overlay ? scene.cutIn : null;
  const cutInColor = cutIn ? arenaBotColor(cutIn.actorName, lookOf(cutIn.actorId)) : '#ffc857';

  return (
    <div
      className="relative border-b border-[#262a39] bg-[#151821] shrink-0 overflow-hidden"
      aria-label={t('arenaStage.arenaFight')}
    >
      <div className="absolute top-0 inset-x-0 h-[2px] bg-gradient-to-r from-transparent via-[#00f59b]/60 to-transparent" />
      <div className="relative z-40 flex items-center gap-2 pl-6 pr-3 pt-2 @max-[640px]:pl-4">
        <span className="w-1.5 h-1.5 rounded-full bg-[#00f59b] shadow-[0_0_6px_#00f59b]" />
        <span className="font-mono text-[9px] tracking-widest uppercase text-[#00f59b] flex-1 min-w-0 truncate">
          {title}
          {seg.label && tau >= 0 && !finished ? ` // ${seg.label}` : ''}
        </span>
        <button
          type="button"
          onClick={() => arenaPlayer.toggleCollapsed()}
          aria-label={t('arenaStage.collapseTheFight')}
          className={GHOST_BTN}
        >
          <ChevronUp className="w-4 h-4" />
        </button>
        {!live && (
          <button
            type="button"
            onClick={() => arenaPlayer.close()}
            aria-label={t('arenaStage.closeTheFight')}
            className={GHOST_BTN}
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Arena floor (shakes on critical hits and knockouts) */}
      <div ref={groundRef}>
        <div className="relative h-[230px] @max-[640px]:h-[185px] flex items-end justify-around gap-1 px-4 pb-3">
          <ArenaRain />
          {/* Floor: right under the robots' feet (banner bottom 12 px + health bar 16 px + gap 12 px) */}
          <div className="absolute inset-x-6 bottom-[42px] h-px bg-gradient-to-r from-transparent via-[#2e3449] to-transparent pointer-events-none" />

          {scene.fighters.map((f) => (
            <Fighter
              key={f.id}
              f={f}
              look={lookOf(f.id)}
              floats={scene.floats.filter((fl) => fl.fighterId === f.id)}
              winner={finished && f.id === scene.winnerId}
            />
          ))}

          {/* Special attack wind-up: the screen dims, the name slides in */}
          {cutIn && (
            <>
              <div className="absolute inset-0 z-20 bg-black/60 arena-dim pointer-events-none" />
              <div
                key={cutIn.key}
                className="absolute top-3 inset-x-0 z-[25] pointer-events-none arena-cutin"
              >
                <div
                  className="relative mx-auto max-w-[520px] px-5 py-2 border-y-2 overflow-hidden"
                  style={{
                    borderColor: cutInColor,
                    background: `linear-gradient(90deg, transparent, ${cutInColor}33 20%, ${cutInColor}33 80%, transparent)`,
                  }}
                >
                  <div className="absolute inset-0 arena-speedlines opacity-40" />
                  <div className="relative text-center">
                    <div
                      className="font-mono text-[10px] uppercase tracking-[0.3em]"
                      style={{ color: cutInColor }}
                    >
                      {cutIn.actorName} {t('arenaStage.specialAttack')}
                    </div>
                    <div
                      className="font-['Space_Grotesk'] font-bold text-2xl @max-[640px]:text-xl uppercase tracking-wider text-white"
                      style={{ textShadow: `0 0 14px ${cutInColor}, 0 0 4px ${cutInColor}` }}
                    >
                      {cutIn.skillName}
                    </div>
                    <div className="font-mono text-[10px] text-[#c4c7d4] @max-[640px]:hidden">
                      {cutIn.skillDescription}
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* Countdown, match title, winner */}
          {overlay && (
            <div className="absolute inset-0 z-40 flex flex-col items-center justify-center gap-3 bg-[#151821]/70 pointer-events-none">
              <span
                key={overlay}
                className={`arena-pop font-['Space_Grotesk'] font-bold uppercase tracking-wider text-center px-4 ${
                  finished
                    ? 'text-2xl text-[#00f59b] [text-shadow:0_0_12px_rgba(var(--theme-color-rgb,0,245,155),0.6)]'
                    : 'text-2xl text-white'
                }`}
              >
                {finished ? '🏆 ' : ''}
                {overlay}
              </span>
              {finished && isPlayer && (
                <div className="pointer-events-auto px-4">
                  <ArenaRematchControls
                    messageId={current.messageId}
                    arena={arena}
                    currentUserId={user?.id}
                    canPropose
                    primaryClass="clip-chamfer-sm bg-[#00f59b] hover:bg-white text-black font-['Space_Grotesk'] font-bold text-xs uppercase tracking-wider px-5 py-2 transition-all neon-glow disabled:opacity-40 cursor-pointer"
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
