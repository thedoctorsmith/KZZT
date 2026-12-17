import type { ArenaLook } from '@kzzt/shared';

// Arena robot accessories, drawn in CSS like the robot.
// Reference points: the head is 56 × 44 px (2 px border), the eyes are centered at x = 15 and 37,
// y = 16 inside the border; the body is 64 × 36 px.

const GOLD = '#ffc857';

/** Hat sitting on the head, under the antenna (which sticks out of the top). */
export function ArenaHat({ look, color }: { look: ArenaLook; color: string }) {
  switch (look.head) {
    case 'cap':
      return (
        <div className="relative w-14 h-2.5 -mb-0.5 flex justify-center" aria-hidden="true">
          <div
            className="w-11 h-2.5 rounded-t-full border-2 border-b-0"
            style={{ borderColor: color, background: `${color}40` }}
          />
          <div
            className="absolute bottom-0 right-[-6px] w-5 h-1 rounded-r-full"
            style={{ background: color }}
          />
        </div>
      );
    case 'propeller':
      return (
        <div className="relative w-14 h-2.5 -mb-0.5 flex justify-center" aria-hidden="true">
          {/* Propeller halfway up the antenna mast */}
          <span
            className="absolute bottom-[15px] left-1/2 -ml-4 w-8 h-[3px] rounded-full arena-rotor"
            style={{ background: GOLD }}
          />
          <div
            className="w-11 h-2.5 rounded-t-full border-2 border-b-0"
            style={{
              borderColor: color,
              background: `linear-gradient(90deg, ${color}40 0 33%, ${GOLD}55 33% 66%, ${color}40 66%)`,
            }}
          />
        </div>
      );
    case 'beanie':
      return (
        <div className="flex flex-col items-center -mb-0.5" aria-hidden="true">
          <div
            className="w-12 h-3 rounded-t-xl border-2 border-b-0"
            style={{ borderColor: color, background: `${color}40` }}
          />
          <div
            className="w-14 h-1.5"
            style={{
              background: `repeating-linear-gradient(90deg, ${color} 0 3px, ${color}88 3px 5px)`,
            }}
          />
        </div>
      );
    case 'top-hat':
      return (
        <div className="relative flex flex-col items-center -mb-0.5" aria-hidden="true">
          <div
            className="w-8 h-4 border-2 border-b-0"
            style={{ borderColor: color, background: '#0b0d14' }}
          >
            <div className="mt-1.5 h-1" style={{ background: color }} />
          </div>
          <div className="w-14 h-1" style={{ background: color }} />
        </div>
      );
    case 'samurai':
      return (
        <div className="relative w-14 flex flex-col items-center -mb-0.5" aria-hidden="true">
          {/* Golden horns in a V around the antenna */}
          <span
            className="absolute bottom-2 left-1/2 w-1 h-5 origin-bottom -translate-x-[5px] rotate-[-28deg]"
            style={{ background: GOLD, boxShadow: `0 0 4px ${GOLD}` }}
          />
          <span
            className="absolute bottom-2 left-1/2 w-1 h-5 origin-bottom translate-x-[1px] rotate-[28deg]"
            style={{ background: GOLD, boxShadow: `0 0 4px ${GOLD}` }}
          />
          <div
            className="w-12 h-2.5 rounded-t-full border-2 border-b-0"
            style={{ borderColor: color, background: `${color}40` }}
          />
          <div
            className="w-[68px] h-1.5 border-x-2 border-t-2"
            style={{ borderColor: color, background: '#141622' }}
          />
        </div>
      );
    default:
      return null;
  }
}

/** Accessories on the sides and top of the head (placed inside the head, absolutely positioned). */
export function ArenaHeadSide({ look, color }: { look: ArenaLook; color: string }) {
  switch (look.head) {
    case 'horns':
      return (
        <>
          <span
            className="absolute -top-[13px] left-0.5 w-0 h-0 border-x-[5px] border-x-transparent border-b-[12px] rotate-[-18deg]"
            style={{ borderBottomColor: color }}
          />
          <span
            className="absolute -top-[13px] right-0.5 w-0 h-0 border-x-[5px] border-x-transparent border-b-[12px] rotate-[18deg]"
            style={{ borderBottomColor: color }}
          />
        </>
      );
    case 'cat-ears':
      return (
        <>
          <span
            className="absolute -top-[9px] left-0.5 w-3.5 h-3.5 rotate-45 border-2"
            style={{
              borderColor: color,
              background: '#141622',
              clipPath: 'polygon(0 0, 100% 0, 0 100%)',
            }}
          />
          <span
            className="absolute -top-[9px] right-0.5 w-3.5 h-3.5 rotate-45 border-2"
            style={{
              borderColor: color,
              background: '#141622',
              clipPath: 'polygon(0 0, 100% 0, 0 100%)',
            }}
          />
        </>
      );
    case 'bow':
      return (
        <span
          className="absolute -top-[8px] -right-[7px] flex items-center rotate-[18deg]"
          aria-hidden="true"
        >
          <span
            className="w-0 h-0 border-y-[6px] border-y-transparent border-r-[9px]"
            style={{ borderRightColor: color }}
          />
          <span className="w-2 h-2 rounded-sm bg-white" />
          <span
            className="w-0 h-0 border-y-[6px] border-y-transparent border-l-[9px]"
            style={{ borderLeftColor: color }}
          />
        </span>
      );
    case 'bunny-ears':
      return (
        <>
          <span
            className="absolute -top-[22px] left-1.5 w-3 h-6 rounded-t-full border-2 border-b-0 rotate-[-10deg] flex justify-center pt-1"
            style={{ borderColor: color, background: '#141622' }}
          >
            <span className="w-1 h-3 rounded-full" style={{ background: `${color}88` }} />
          </span>
          <span
            className="absolute -top-[22px] right-1.5 w-3 h-6 rounded-t-full border-2 border-b-0 rotate-[10deg] flex justify-center pt-1"
            style={{ borderColor: color, background: '#141622' }}
          >
            <span className="w-1 h-3 rounded-full" style={{ background: `${color}88` }} />
          </span>
        </>
      );
    case 'headphones':
      return (
        <>
          <span
            className="absolute -top-[9px] -left-[7px] -right-[7px] h-7 rounded-t-full border-[3px] border-b-0"
            style={{ borderColor: color }}
          />
          <span
            className="absolute top-3 -left-[9px] w-2.5 h-5 rounded-sm"
            style={{ background: color }}
          />
          <span
            className="absolute top-3 -right-[9px] w-2.5 h-5 rounded-sm"
            style={{ background: color }}
          />
        </>
      );
    default:
      return null;
  }
}

/** Face accessories (inside the head, absolutely positioned, above the eyes). */
export function ArenaFace({ look, color }: { look: ArenaLook; color: string }) {
  switch (look.face) {
    case 'visor':
      return (
        <span
          className="absolute left-0.5 right-0.5 top-[8px] h-4 border-2 overflow-hidden"
          style={{ borderColor: color, background: `${color}26` }}
          aria-hidden="true"
        >
          <span className="absolute top-0 left-1 w-5 h-[2px] bg-white/40" />
        </span>
      );
    case 'round-glasses':
      return (
        <span
          className="absolute inset-x-0 top-[7px] flex justify-center items-center"
          aria-hidden="true"
        >
          <span
            className="w-[18px] h-[18px] rounded-full border-2"
            style={{ borderColor: color }}
          />
          <span className="w-1 h-[2px]" style={{ background: color }} />
          <span
            className="w-[18px] h-[18px] rounded-full border-2"
            style={{ borderColor: color }}
          />
        </span>
      );
    case 'ninja':
      return (
        <span
          className="absolute -left-[2px] -right-[2px] top-0 h-[5px]"
          style={{ background: color }}
          aria-hidden="true"
        >
          <span
            className="absolute -right-[11px] top-0 w-3 h-1 arena-flutter"
            style={{ background: color }}
          />
          <span
            className="absolute -right-[9px] top-[3px] w-2.5 h-1 arena-flutter"
            style={{ background: color, animationDelay: '-0.3s' }}
          />
        </span>
      );
    case 'mustache':
      return (
        <span className="absolute inset-x-0 top-[24px] flex justify-center" aria-hidden="true">
          <span className="w-3 h-1 rounded-full -rotate-[20deg]" style={{ background: color }} />
          <span
            className="w-3 h-1 rounded-full rotate-[20deg] -ml-px"
            style={{ background: color }}
          />
        </span>
      );
    case 'eyepatch':
      return (
        <span aria-hidden="true">
          <span
            className="absolute -left-[2px] -right-[2px] top-[13px] h-[2px] -rotate-[18deg]"
            style={{ background: color }}
          />
          <span
            className="absolute left-[7px] top-[9px] w-4 h-3 rounded-b-full border-2 bg-[#0b0d14]"
            style={{ borderColor: color }}
          />
        </span>
      );
    case 'bandit':
      return (
        <span
          className="absolute -left-[5px] -right-[5px] top-[9px] flex justify-center items-center"
          aria-hidden="true"
        >
          <span className="w-1.5 h-[3px] bg-[#0b0d14] rotate-[20deg]" />
          <span className="w-[20px] h-[14px] rounded-full border-[4px] border-[#0b0d14]" />
          <span className="w-0.5 h-[4px] bg-[#0b0d14]" />
          <span className="w-[20px] h-[14px] rounded-full border-[4px] border-[#0b0d14]" />
          <span className="w-1.5 h-[3px] bg-[#0b0d14] -rotate-[20deg]" />
        </span>
      );
    case 'blush':
      return (
        <span aria-hidden="true">
          <span className="absolute left-[3px] top-[22px] w-2.5 h-1.5 rounded-full bg-[#ff5c8a]/70" />
          <span className="absolute right-[3px] top-[22px] w-2.5 h-1.5 rounded-full bg-[#ff5c8a]/70" />
        </span>
      );
    case 'monocle':
      return (
        <span aria-hidden="true">
          <span
            className="absolute left-[28px] top-[7px] w-[18px] h-[18px] rounded-full border-2"
            style={{ borderColor: GOLD, background: `${GOLD}1a` }}
          />
          <span
            className="absolute left-[44px] top-[22px] w-[2px] h-5 rotate-[-20deg] origin-top"
            style={{ background: GOLD }}
          />
        </span>
      );
    case 'shades':
      return (
        <span
          className="absolute inset-x-0 top-[10px] flex justify-center items-center"
          aria-hidden="true"
        >
          <span
            className="relative w-[18px] h-[11px] rounded-b-md border-2 bg-[#0b0d14]"
            style={{ borderColor: color }}
          >
            <span className="absolute top-0.5 left-0.5 w-1.5 h-[2px] bg-white/50 rotate-[-20deg]" />
          </span>
          <span className="w-1 h-[2px]" style={{ background: color }} />
          <span
            className="relative w-[18px] h-[11px] rounded-b-md border-2 bg-[#0b0d14]"
            style={{ borderColor: color }}
          >
            <span className="absolute top-0.5 left-0.5 w-1.5 h-[2px] bg-white/50 rotate-[-20deg]" />
          </span>
        </span>
      );
    default:
      return null;
  }
}

/** Bottom of the robot, under the body (the robot stays on the floor). */
export function ArenaLegs({ look, color }: { look: ArenaLook; color: string }) {
  switch (look.legs) {
    case 'legs':
      return (
        <div className="flex gap-5" aria-hidden="true">
          {[0, 1].map((i) => (
            <div key={i} className="flex flex-col items-center">
              <span className="w-1.5 h-2.5" style={{ background: color }} />
              <span className="w-4 h-1.5" style={{ background: color }} />
            </div>
          ))}
        </div>
      );
    case 'tracks':
      return (
        <div
          className="w-[72px] h-3.5 rounded-full border-2 flex items-center justify-around px-1"
          style={{ borderColor: color, background: '#141622' }}
          aria-hidden="true"
        >
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className="w-1.5 h-1.5 rounded-full" style={{ background: color }} />
          ))}
        </div>
      );
    case 'wheel':
      return (
        <div className="flex flex-col items-center" aria-hidden="true">
          <span className="w-6 h-1" style={{ background: color }} />
          <span
            className="w-5 h-5 rounded-full border-[3px] flex items-center justify-center bg-[#141622]"
            style={{ borderColor: color }}
          >
            <span className="w-1.5 h-1.5 rounded-full" style={{ background: color }} />
          </span>
        </div>
      );
    case 'boots':
      return (
        <div className="flex gap-4" aria-hidden="true">
          {[0, 1].map((i) => (
            <div key={i} className="flex flex-col items-center">
              <span className="w-1.5 h-1.5" style={{ background: color }} />
              <span
                className="w-5 h-3 rounded-tr-md border-2"
                style={{ borderColor: color, background: `${color}40`, marginLeft: i ? 4 : -4 }}
              />
            </div>
          ))}
        </div>
      );
    case 'hover':
      return (
        <div className="flex flex-col items-center pt-1.5" aria-hidden="true">
          <span
            className="w-16 h-1.5 rounded-full"
            style={{ background: color, boxShadow: `0 0 10px ${color}, 0 4px 12px ${color}` }}
          />
          <span
            className="w-10 h-1 mt-1 rounded-full opacity-40"
            style={{ background: color, filter: 'blur(1px)' }}
          />
        </div>
      );
    case 'skates':
      return (
        <div className="flex gap-4" aria-hidden="true">
          {[0, 1].map((i) => (
            <div key={i} className="flex flex-col items-center">
              <span
                className="w-4 h-2 rounded-t-sm border-2 border-b-0"
                style={{ borderColor: color, background: `${color}40` }}
              />
              <span className="w-5 h-[2px]" style={{ background: color }} />
              <span className="flex gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full" style={{ background: GOLD }} />
                <span className="w-1.5 h-1.5 rounded-full" style={{ background: GOLD }} />
              </span>
            </div>
          ))}
        </div>
      );
    case 'spring':
      return (
        <div className="flex flex-col items-center" aria-hidden="true">
          <span
            className="w-5 h-4"
            style={{
              background: `repeating-linear-gradient(170deg, ${color} 0 2px, transparent 2px 5px)`,
            }}
          />
          <span className="w-7 h-1.5" style={{ background: color }} />
        </div>
      );
    case 'jets':
      return (
        <div className="flex gap-4" aria-hidden="true">
          {[0, 1].map((i) => (
            <div key={i} className="flex flex-col items-center">
              <span
                className="w-4 h-2.5 border-2"
                style={{
                  borderColor: color,
                  background: '#141622',
                  clipPath: 'polygon(0 0, 100% 0, 85% 100%, 15% 100%)',
                }}
              />
              <span
                className="w-2 h-2.5 rounded-b-full arena-flame"
                style={{
                  background: `linear-gradient(${GOLD}, #ff8a50 60%, transparent)`,
                  animationDelay: `${i * -0.2}s`,
                }}
              />
            </div>
          ))}
        </div>
      );
    default:
      return null;
  }
}

/** Aura behind and around the robot (inside the robot's container, absolutely positioned). */
export function ArenaAura({ look, color }: { look: ArenaLook; color: string }) {
  switch (look.aura) {
    case 'halo':
      return (
        <span
          className="absolute -top-2.5 left-1/2 w-10 h-2.5 rounded-[50%] border-2 arena-halo z-10"
          style={{ borderColor: GOLD, boxShadow: `0 0 8px ${GOLD}, inset 0 0 4px ${GOLD}` }}
          aria-hidden="true"
        />
      );
    case 'sparkles':
      return (
        <span className="absolute inset-0 pointer-events-none" aria-hidden="true">
          {[
            ['-8px', '18%', 0],
            ['calc(100% + 2px)', '30%', 0.5],
            ['-4px', '62%', 0.9],
            ['calc(100% - 2px)', '74%', 1.3],
          ].map(([left, top, delay], i) => (
            <span
              key={i}
              className="absolute w-1.5 h-1.5 arena-twinkle"
              style={{
                left: left as string,
                top: top as string,
                background: color,
                boxShadow: `0 0 6px ${color}`,
                animationDelay: `${delay}s`,
              }}
            />
          ))}
        </span>
      );
    case 'bubbles':
    case 'notes':
    case 'hearts':
    case 'binary': {
      const glyphs = {
        bubbles: [],
        notes: ['♪', '♫', '♪', '♬'],
        hearts: ['♥', '♥', '♥', '♥'],
        binary: ['0', '1', '1', '0'],
      }[look.aura];
      const tint = look.aura === 'hearts' ? '#ff5c8a' : look.aura === 'binary' ? '#00f59b' : color;
      return (
        <span className="absolute inset-0 pointer-events-none" aria-hidden="true">
          {[
            ['-12px', '58%', 0],
            ['calc(100% + 2px)', '44%', 0.7],
            ['-6px', '30%', 1.4],
            ['calc(100% - 4px)', '70%', 2.1],
          ].map(([left, top, delay], i) => (
            <span
              key={i}
              className="absolute arena-rise font-mono font-bold text-xs leading-none"
              style={{
                left: left as string,
                top: top as string,
                color: tint,
                textShadow: `0 0 6px ${tint}`,
                animationDelay: `${delay}s`,
              }}
            >
              {glyphs[i] ?? (
                <span
                  className="block w-2 h-2 rounded-full border"
                  style={{ borderColor: tint, background: `${tint}22` }}
                />
              )}
            </span>
          ))}
        </span>
      );
    }
    case 'orbit':
      return (
        <span
          className="absolute left-1/2 top-[58%] w-[104px] h-[104px] pointer-events-none z-10"
          style={{
            transform: 'translate(-50%, -50%) rotateX(72deg)',
            transformStyle: 'preserve-3d',
          }}
          aria-hidden="true"
        >
          <span
            className="absolute inset-0 rounded-full border-2 opacity-50"
            style={{ borderColor: color }}
          />
          <span className="absolute inset-0 arena-orbit">
            <span
              className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-3 h-3 rounded-full"
              style={{ background: color, boxShadow: `0 0 8px ${color}` }}
            />
          </span>
        </span>
      );
    case 'flames':
      return (
        // Flames mostly on the sides: the semi-transparent body would show them in the middle
        <span
          className="absolute -inset-x-4 bottom-1 flex justify-between items-end pointer-events-none"
          aria-hidden="true"
        >
          {[34, 50, 26, 0, 0, 0, 26, 50, 34].map((h, i) => (
            <span
              key={i}
              className="w-2.5 rounded-t-full arena-flame opacity-80"
              style={{
                height: h,
                background: `linear-gradient(to top, #ff5c8a, #ff8a50 45%, ${GOLD}aa 75%, transparent)`,
                animationDelay: `${i * -0.13}s`,
              }}
            />
          ))}
        </span>
      );
    default:
      return null;
  }
}

/** Companion floating next to the robot (absolutely positioned, left side). */
export function ArenaPet({ look, color }: { look: ArenaLook; color: string }) {
  if (look.pet === 'none') return null;
  return (
    <span className="absolute -left-7 top-6 arena-pet pointer-events-none" aria-hidden="true">
      {look.pet === 'drone' && (
        <span className="flex flex-col items-center">
          <span className="w-6 h-[2px] arena-rotor" style={{ background: color }} />
          <span className="w-[2px] h-1" style={{ background: color }} />
          <span
            className="w-4 h-3 border-2 flex items-center justify-center bg-[#141622]"
            style={{ borderColor: color }}
          >
            <span
              className="w-1 h-1 rounded-full"
              style={{ background: color, boxShadow: `0 0 4px ${color}` }}
            />
          </span>
        </span>
      )}
      {look.pet === 'satellite' && (
        <span className="flex items-center">
          <span
            className="w-2.5 h-2 border"
            style={{
              borderColor: color,
              background: `repeating-linear-gradient(90deg, ${color}66 0 1px, transparent 1px 3px)`,
            }}
          />
          <span className="w-0.5 h-[2px]" style={{ background: color }} />
          <span
            className="relative w-3 h-3 rounded-sm border-2 bg-[#141622]"
            style={{ borderColor: color }}
          >
            <span
              className="absolute -top-2 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full"
              style={{ background: color }}
            />
          </span>
          <span className="w-0.5 h-[2px]" style={{ background: color }} />
          <span
            className="w-2.5 h-2 border"
            style={{
              borderColor: color,
              background: `repeating-linear-gradient(90deg, ${color}66 0 1px, transparent 1px 3px)`,
            }}
          />
        </span>
      )}
      {look.pet === 'orb' && (
        <span
          className="relative block w-4 h-4 rounded-full mt-1"
          style={{
            background: `radial-gradient(circle at 35% 35%, #fff, ${color} 55%, ${color}44)`,
            boxShadow: `0 0 10px ${color}`,
          }}
        >
          <span
            className="absolute -inset-1 rounded-full border opacity-50"
            style={{ borderColor: color }}
          />
        </span>
      )}
      {look.pet === 'bird' && (
        <span className="relative flex items-center mt-1">
          <span
            className="relative w-4 h-3 rounded-full border-2 bg-[#141622]"
            style={{ borderColor: color }}
          >
            <span
              className="absolute top-0.5 right-0.5 w-1 h-1 rounded-full"
              style={{ background: color }}
            />
            {/* Flapping wing */}
            <span
              className="absolute -top-2 left-0.5 w-2.5 h-2 rounded-t-full arena-flap"
              style={{ background: color }}
            />
          </span>
          <span
            className="w-0 h-0 border-y-[3px] border-y-transparent border-l-[5px]"
            style={{ borderLeftColor: GOLD }}
          />
        </span>
      )}
      {look.pet === 'ghost' && (
        <span
          className="relative block w-4 h-5 rounded-t-full"
          style={{
            background: `${color}cc`,
            boxShadow: `0 0 8px ${color}88`,
            clipPath: 'polygon(0 0, 100% 0, 100% 100%, 75% 85%, 50% 100%, 25% 85%, 0 100%)',
          }}
        >
          <span className="absolute top-1.5 left-[3px] w-1 h-1.5 rounded-full bg-[#0b0d14]" />
          <span className="absolute top-1.5 right-[3px] w-1 h-1.5 rounded-full bg-[#0b0d14]" />
        </span>
      )}
      {look.pet === 'ufo' && (
        <span className="flex flex-col items-center mt-1">
          <span
            className="w-3 h-2 rounded-t-full border border-b-0"
            style={{ borderColor: color, background: '#4dd0e155' }}
          />
          <span
            className="w-6 h-2 rounded-full border-2 flex items-center justify-center gap-0.5 bg-[#141622]"
            style={{ borderColor: color }}
          >
            <span className="w-0.5 h-0.5 rounded-full bg-[#ffc857]" />
            <span className="w-0.5 h-0.5 rounded-full bg-[#ffc857]" />
            <span className="w-0.5 h-0.5 rounded-full bg-[#ffc857]" />
          </span>
          <span
            className="w-4 h-3 opacity-30"
            style={{
              background: `linear-gradient(${color}, transparent)`,
              clipPath: 'polygon(30% 0, 70% 0, 100% 100%, 0 100%)',
            }}
          />
        </span>
      )}
      {look.pet === 'cat-bot' && (
        <span
          className="relative block w-5 h-4 border-2 bg-[#141622] mt-1.5"
          style={{ borderColor: color }}
        >
          <span
            className="absolute -top-[7px] left-0 w-2 h-2 rotate-45 border-l-2 border-t-2"
            style={{ borderColor: color }}
          />
          <span
            className="absolute -top-[7px] right-0 w-2 h-2 rotate-45 border-l-2 border-t-2"
            style={{ borderColor: color }}
          />
          <span className="absolute top-1 left-[3px] w-1 h-1" style={{ background: color }} />
          <span className="absolute top-1 right-[3px] w-1 h-1" style={{ background: color }} />
        </span>
      )}
      {look.pet === 'mini-bot' && (
        <span className="flex flex-col items-center">
          <span
            className="w-1.5 h-1.5 rounded-full"
            style={{ background: color, boxShadow: `0 0 4px ${color}` }}
          />
          <span className="w-[2px] h-1" style={{ background: color }} />
          <span
            className="w-5 h-4 border-2 flex items-center justify-center gap-1 bg-[#141622]"
            style={{ borderColor: color }}
          >
            <span className="w-1 h-1" style={{ background: color }} />
            <span className="w-1 h-1" style={{ background: color }} />
          </span>
          <span
            className="w-1.5 h-2 rounded-b-full arena-flame"
            style={{ background: `linear-gradient(${GOLD}, #ff8a50 60%, transparent)` }}
          />
        </span>
      )}
    </span>
  );
}
