import React, { useEffect, useRef, useState } from 'react';
import { ARENA_CUSTOM_COLOR_MIN_LUMA, arenaColorLuma } from '@kzzt/shared';
import { useTranslation } from 'react-i18next';

// Custom color picker: saturation / lightness square, hue bar and hex code.
// Hand-made to match the app's style (square corners, green edge, mono font).

interface Hsv {
  h: number; // 0-360
  s: number; // 0-1
  v: number; // 0-1
}

function hsvToHex({ h, s, v }: Hsv): string {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return Math.round((v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255);
  };
  return `#${[f(5), f(3), f(1)].map((x) => x.toString(16).padStart(2, '0')).join('')}`;
}

function hexToHsv(hex: string): Hsv {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
  }
  return { h: (h * 60 + 360) % 360, s: max ? d / max : 0, v: max };
}

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const HEX = /^#[0-9a-f]{6}$/i;

/** Follows the pointer (mouse, finger) over an area and returns its relative position from 0 to 1. */
function useDrag(onMove: (x: number, y: number) => void) {
  const ref = useRef<HTMLDivElement>(null);
  const move = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    onMove(clamp((e.clientX - r.left) / r.width), clamp((e.clientY - r.top) / r.height));
  };
  return {
    ref,
    onPointerDown: (e: React.PointerEvent) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      move(e);
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) move(e);
    },
  };
}

export function ArenaColorPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (hex: string) => void;
}) {
  const { t } = useTranslation();
  const [hsv, setHsv] = useState<Hsv>(() => hexToHsv(value));
  const [text, setText] = useState(value);
  const hex = hsvToHex(hsv);
  const tooDark = arenaColorLuma(hex) < ARENA_CUSTOM_COLOR_MIN_LUMA;

  // Valid color: applied right away to the robot (live preview)
  useEffect(() => {
    setText(hex);
    if (!tooDark && hex.toLowerCase() !== value.toLowerCase()) onChange(hex);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hex]);

  const update = (patch: Partial<Hsv>) => setHsv((prev) => ({ ...prev, ...patch }));
  const area = useDrag((x, y) => update({ s: x, v: 1 - y }));
  const hue = useDrag((x) => update({ h: x * 360 }));

  const areaKeys = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 0.1 : 0.02;
    const moves: Record<string, Partial<Hsv>> = {
      ArrowLeft: { s: clamp(hsv.s - step) },
      ArrowRight: { s: clamp(hsv.s + step) },
      ArrowUp: { v: clamp(hsv.v + step) },
      ArrowDown: { v: clamp(hsv.v - step) },
    };
    if (moves[e.key]) {
      e.preventDefault();
      update(moves[e.key]!);
    }
  };
  const hueKeys = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 30 : 5;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      update({ h: (hsv.h + (e.key === 'ArrowRight' ? step : -step) + 360) % 360 });
    }
  };

  return (
    <div className="mt-3 p-2.5 bg-[#1a1d29] border border-[#2c3144] space-y-2.5">
      {/* Saturation (horizontal) and lightness (vertical) */}
      <div
        {...area}
        role="slider"
        tabIndex={0}
        aria-label={t('arenaColorPicker.saturationAndBrightness')}
        aria-valuetext={hex}
        onKeyDown={areaKeys}
        className="relative h-28 cursor-crosshair touch-none outline-none border border-[#2c3144] focus-visible:border-[#00f59b]"
        style={{
          background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, hsl(${hsv.h} 100% 50%))`,
        }}
      >
        <span
          className="absolute w-3.5 h-3.5 -ml-[7px] -mt-[7px] border-2 border-white shadow-[0_0_0_1px_#000] pointer-events-none"
          style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, background: hex }}
        />
      </div>

      {/* Teinte */}
      <div
        {...hue}
        role="slider"
        tabIndex={0}
        aria-label={t('arenaColorPicker.hue')}
        aria-valuemin={0}
        aria-valuemax={360}
        aria-valuenow={Math.round(hsv.h)}
        onKeyDown={hueKeys}
        className="relative h-3 cursor-pointer touch-none outline-none border border-[#2c3144] focus-visible:border-[#00f59b]"
        style={{
          background: 'linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)',
        }}
      >
        <span
          className="absolute -top-[3px] w-1.5 h-[calc(100%+6px)] -ml-[3px] bg-white shadow-[0_0_0_1px_#000] pointer-events-none"
          style={{ left: `${(hsv.h / 360) * 100}%` }}
        />
      </div>

      {/* Hex code */}
      <div className="flex items-center gap-2">
        <span className="w-7 h-7 shrink-0 border border-[#2c3144]" style={{ background: hex }} />
        <input
          type="text"
          value={text}
          onChange={(e) => {
            const v = e.target.value.trim();
            setText(v);
            if (HEX.test(v)) setHsv(hexToHsv(v));
          }}
          maxLength={7}
          spellCheck={false}
          aria-label={t('arenaColorPicker.hexColorCode')}
          className="flex-1 min-w-0 bg-[#1f2331] border border-[#2c3144] focus:border-[#00f59b] px-2 py-1.5 text-xs text-white font-mono uppercase outline-none transition"
        />
      </div>
      {tooDark && (
        <p className="font-mono text-[10px] text-[#ffc857]">
          {t('arenaColorPicker.tooDarkTheRobotWould')}
        </p>
      )}
    </div>
  );
}
