import type { CSSProperties } from 'react';
import {
  ARENA_DEFAULT_LOOK,
  ARENA_LOOK_COLORS,
  type ArenaLook,
  type ArenaLookColor,
  type ArenaPerkId,
} from '@kzzt/shared';
import type { ArenaExpression } from '../lib/arenaPlayer';
import {
  ArenaAura,
  ArenaFace,
  ArenaHat,
  ArenaHeadSide,
  ArenaLegs,
  ArenaPet,
} from './ArenaRobotLook';
import { useTranslation } from 'react-i18next';

// The robot's default color, derived from its name (always the same for a given bot). Frozen list:
// growing it would change the color of bots that never picked one.
const NAME_COLORS = [
  'green',
  'blue',
  'pink',
  'yellow',
  'purple',
  'cyan',
  'orange',
  'lime',
] as const satisfies readonly ArenaLookColor[];
function nameHash(name: string) {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return h;
}
/** Robot color: the one picked by the player, otherwise the one derived from the name. */
/** Palette color derived from the name (for bots that never picked one). */
export function arenaNameColor(name: string): ArenaLookColor {
  return NAME_COLORS[nameHash(name) % NAME_COLORS.length]!;
}

/** Robot color: the one picked by the player (palette or custom), otherwise the one derived from the name. */
export function arenaBotColor(name: string, look?: ArenaLook | null) {
  const c = look?.color ?? arenaNameColor(name);
  return c.startsWith('#') ? c : ARENA_LOOK_COLORS[c as ArenaLookColor];
}

/** Glow color of each perk when it triggers */
export const ARENA_PERK_COLORS: Record<ArenaPerkId, string> = {
  armor: '#6aa8ff',
  counter: '#ff8a50',
  precision: '#ffc857',
  siphon: '#b388ff',
  cooling: '#4dd0e1',
  berserk: '#ff5c8a',
};

/** Eyebrows: left / right tilt depending on the mood (none at rest) */
const BROWS: Partial<Record<ArenaExpression, [number, number, number]>> = {
  focus: [12, -12, 1],
  angry: [24, -24, 2],
  worried: [-18, 18, 0],
  sad: [-14, 14, 1],
  hurt: [16, -16, 1],
};

function Eye({
  expression,
  color,
  delay,
}: {
  expression: ArenaExpression;
  color: string;
  delay: number;
}) {
  const glow = { background: color, boxShadow: `0 0 6px ${color}` };
  switch (expression) {
    case 'ko':
      return (
        <span className="font-mono text-xs font-bold leading-none" style={{ color }}>
          ×
        </span>
      );
    case 'dizzy':
      // Spiraling eyes
      return (
        <span
          className="block w-3 h-3 rounded-full border-2 border-t-transparent animate-spin"
          style={{ borderColor: color, borderTopColor: 'transparent' }}
        />
      );
    case 'hurt':
      return <span className="block w-3 h-[3px]" style={glow} />;
    case 'happy':
      return (
        <span
          className="block w-3 h-1.5 border-t-2 rounded-t-full"
          style={{ borderColor: color }}
        />
      );
    case 'focus':
    case 'angry':
      return <span className="block w-2.5 h-[7px]" style={glow} />;
    case 'worried':
      return <span className="block w-2 h-2" style={glow} />;
    case 'sad':
      // Lowered eyes
      return <span className="block w-2.5 h-1.5 mt-1" style={{ background: color }} />;
    default:
      return (
        <span
          className="arena-blink block w-2.5 h-2.5"
          style={{ ...glow, animationDelay: `${delay}ms` }}
        />
      );
  }
}

function Mouth({ expression, color }: { expression: ArenaExpression; color: string }) {
  switch (expression) {
    case 'happy':
      return (
        <span className="block w-5 h-2 border-b-2 rounded-b-full" style={{ borderColor: color }} />
      );
    case 'worried':
      return (
        <span className="block w-2 h-2 rounded-full border-2" style={{ borderColor: color }} />
      );
    case 'angry':
      return <span className="block w-5 h-[2px]" style={{ background: color }} />;
    case 'dizzy':
      return <span className="block w-3 h-[2px] rotate-[-14deg]" style={{ background: color }} />;
    case 'hurt':
      return (
        <span
          className="block w-4 h-1.5 border-t-2 rounded-t-full"
          style={{ borderColor: color }}
        />
      );
    case 'sad':
      // Upside-down mouth (the opposite of a smile)
      return (
        <span
          className="block w-5 h-2 mt-1 border-t-2 rounded-t-full"
          style={{ borderColor: color }}
        />
      );
    case 'ko':
      return <span className="block w-3 h-[2px] opacity-60" style={{ background: color }} />;
    default:
      return <span className="block w-3 h-[2px]" style={{ background: color }} />;
  }
}

/** Robot head: antenna, eyebrows, eyes and mouth depending on the expression. */
export function ArenaRobotHead({
  name,
  expression,
  look = ARENA_DEFAULT_LOOK,
  className = '',
}: {
  name: string;
  expression: ArenaExpression;
  look?: ArenaLook;
  className?: string;
}) {
  const color = arenaBotColor(name, look);
  const brows = BROWS[expression];
  const blinkDelay = nameHash(name) % 3000;
  return (
    <div className={`flex flex-col items-center ${className}`}>
      <div
        className="w-2.5 h-2.5 rounded-full"
        style={{ background: color, boxShadow: `0 0 8px ${color}` }}
      />
      <div className="w-1 h-2.5 -mt-0.5" style={{ background: color }} />
      <ArenaHat look={look} color={color} />
      <div
        className="relative w-14 h-11 border-2 bg-[#141622] flex flex-col items-center justify-center"
        style={{ borderColor: color }}
      >
        <ArenaHeadSide look={look} color={color} />
        {brows && (
          <div
            className="absolute top-1 inset-x-0 flex justify-center gap-4"
            style={{ transform: `translateY(${brows[2]}px)` }}
          >
            <span
              className="block w-3.5 h-[3px]"
              style={{ background: color, transform: `rotate(${brows[0]}deg)` }}
            />
            <span
              className="block w-3.5 h-[3px]"
              style={{ background: color, transform: `rotate(${brows[1]}deg)` }}
            />
          </div>
        )}
        <div className="flex items-center justify-center gap-3 h-3 mt-1">
          <Eye expression={expression} color={color} delay={blinkDelay} />
          <Eye expression={expression} color={color} delay={blinkDelay} />
        </div>
        <div className="h-2 mt-1 flex items-center justify-center">
          <Mouth expression={expression} color={color} />
        </div>
        {expression === 'worried' && (
          <span
            className="absolute -right-2 top-1 w-1.5 h-2.5 rounded-b-full bg-[#6aa8ff] arena-sweat"
            aria-hidden="true"
          />
        )}
        <ArenaFace look={look} color={color} />
      </div>
    </div>
  );
}

interface ArenaRobotProps {
  name: string;
  look?: ArenaLook;
  expression: ArenaExpression;
  alive: boolean;
  charging?: boolean;
  glowColor?: string | null;
  shield?: boolean;
  cornered?: boolean;
  /** Key of the last hit taken (restarts the shake) */
  hitKey?: string | number | null;
  hitCrit?: boolean;
  style?: CSSProperties;
}

/** Destroyed robot: the head (crossed-out eyes) and a few parts lying on the floor, level with the robot. */
function ArenaRobotWreck({ name, look }: { name: string; look?: ArenaLook }) {
  const { t } = useTranslation();
  const color = arenaBotColor(name, look);
  return (
    <div
      className="relative w-[96px] h-[104px] mb-1.5 arena-wreck"
      aria-label={t('arenaRobot.destroyed', { name })}
      style={{ filter: 'saturate(0.55)', opacity: 0.75 }}
    >
      {/* Knocked-over body */}
      <div
        className="absolute bottom-0 left-0 w-14 h-8 border-2 rotate-[-8deg] origin-bottom-left arena-debris"
        style={{ borderColor: color, background: `${color}1a` }}
      >
        <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-[#2e3449]" />
      </div>
      {/* Torn-off arm */}
      <div
        className="absolute bottom-0 right-1 w-5 h-1.5 rotate-[14deg] arena-debris"
        style={{ background: color, animationDelay: '60ms' }}
      />
      {/* Antenna ball */}
      <div
        className="absolute bottom-0 right-7 w-2.5 h-2.5 rounded-full arena-debris"
        style={{ background: color, animationDelay: '120ms' }}
      />
      {/* Head on the floor, crossed-out eyes */}
      <div
        className="absolute bottom-0 left-9 rotate-[10deg] origin-bottom arena-debris"
        style={{ animationDelay: '40ms' }}
      >
        <div
          className="relative w-12 h-9 border-2 bg-[#141622] flex flex-col items-center justify-center"
          style={{ borderColor: color }}
        >
          <div className="flex gap-2.5">
            <span className="font-mono text-xs font-bold leading-none" style={{ color }}>
              ×
            </span>
            <span className="font-mono text-xs font-bold leading-none" style={{ color }}>
              ×
            </span>
          </div>
          <span className="block w-3 h-[2px] mt-1 opacity-60" style={{ background: color }} />
        </div>
      </div>
    </div>
  );
}

/** Full robot (fight banner). */
export function ArenaRobot({
  name,
  look = ARENA_DEFAULT_LOOK,
  expression,
  alive,
  charging,
  glowColor,
  shield,
  cornered,
  hitKey,
  hitCrit,
  style,
}: ArenaRobotProps) {
  const color = arenaBotColor(name, look);
  const glow = charging ? color : glowColor;
  if (!alive) return <ArenaRobotWreck name={name} look={look} />;
  return (
    <div
      className="arena-idle"
      style={{
        animationDelay: `${-(nameHash(name) % 1600)}ms`,
        ...style,
      }}
    >
      <div
        key={hitKey ?? 'calme'}
        className={`${hitKey != null ? (hitCrit ? 'arena-hit-crit' : 'arena-hit') : ''} ${charging ? 'arena-charge' : ''} relative flex flex-col items-center p-1.5 ${
          cornered && alive
            ? 'outline outline-2 outline-rose-500/70 shadow-[0_0_14px_rgba(244,63,94,0.5)]'
            : ''
        } ${shield && alive ? 'ring-2 ring-[#6aa8ff]/70 ring-offset-2 ring-offset-[#151821]' : ''}`}
        style={
          glow
            ? ({
                '--arena-glow': glow,
                filter: `drop-shadow(0 0 10px ${glow}) drop-shadow(0 0 4px ${glow})`,
              } as CSSProperties)
            : undefined
        }
      >
        <ArenaAura look={look} color={color} />
        <ArenaPet look={look} color={color} />
        <ArenaRobotHead name={name} expression={expression} look={look} />
        {/* Body, arms and indicator light */}
        <div
          className="relative w-16 h-9 mt-1 border-2 flex items-center justify-center"
          style={{ borderColor: color, background: `${color}26` }}
        >
          <span className="absolute -left-2.5 top-1 w-1.5 h-5" style={{ background: color }} />
          <span className="absolute -right-2.5 top-1 w-1.5 h-5" style={{ background: color }} />
          <span
            className={`w-2 h-2 rounded-full ${charging ? 'animate-ping' : ''}`}
            style={{ background: glow ?? color, boxShadow: `0 0 6px ${glow ?? color}` }}
          />
        </div>
        <ArenaLegs look={look} color={color} />
      </div>
    </div>
  );
}
