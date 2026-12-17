/** Drawing helpers shared by skins (frames and plates). */
export type Rgb = [number, number, number];
export type Point = [number, number];
export type Ctx = CanvasRenderingContext2D;
/** Draws a skin at time t (in seconds). */
export type DrawSkin = (ctx: Ctx, t: number) => void;
export type SkinColors = readonly [string, string];

export const rgb = (hex: string): Rgb =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
export const rgba = (c: Rgb, a: number) => `rgba(${c.map(Math.round).join()},${a.toFixed(3)})`;
export const mix = (a: Rgb, b: Rgb, t: number) => a.map((v, i) => v + (b[i]! - v) * t) as Rgb;

/** Same color, hue shifted by `deg` degrees. */
export function shiftHue(c: Rgb, deg: number): Rgb {
  const [r, g, b] = c.map((v) => v / 255) as Rgb;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  const base = !d ? 0 : max === r ? (g - b) / d + 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  const h = (base * 60 + deg + 360) % 360;
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return 255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
  };
  return [f(0), f(8), f(4)];
}

/** Reproducible randomness: a given skin always draws the same way. */
export function seeded(seed: number): () => number {
  let s = seed;
  return () => {
    s = Math.imul(s ^ (s >>> 15), s | 1);
    s ^= s + Math.imul(s ^ (s >>> 7), s | 61);
    return ((s ^ (s >>> 14)) >>> 0) / 4294967296;
  };
}

const smooth = (t: number) => t * t * (3 - 2 * t);
export const step = (a: number, b: number, v: number) =>
  smooth(Math.max(0, Math.min(1, (v - a) / (b - a))));
const wrap = (v: number, n: number) => ((v % n) + n) % n;

export type Noise = (x: number, y: number, octaves?: number) => number;

/** Fractal noise from 0 to 1, tiling horizontally every 8. */
export function createNoise(seed: number): Noise {
  const r = seeded(seed);
  const table = Float32Array.from({ length: 64 * 64 }, r);
  const value = (x: number, y: number, period: number) =>
    table[(wrap(x, period) & 63) + ((y & 63) << 6)]!;
  const sample = (x: number, y: number, period: number) => {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const u = smooth(x - x0);
    const v = smooth(y - y0);
    const top = value(x0, y0, period) * (1 - u) + value(x0 + 1, y0, period) * u;
    const bottom = value(x0, y0 + 1, period) * (1 - u) + value(x0 + 1, y0 + 1, period) * u;
    return top * (1 - v) + bottom * v;
  };
  return (x, y, octaves = 4) => {
    let sum = 0;
    let amp = 0.5;
    let freq = 1;
    for (let i = 0; i < octaves; i++) {
      sum += amp * sample(x * freq, y * freq + i * 9, 8 * freq);
      amp *= 0.5;
      freq *= 2;
    }
    return sum / (1 - Math.pow(0.5, octaves));
  };
}

export function createCanvas(
  width: number,
  height: number,
): { canvas: HTMLCanvasElement; ctx: Ctx } {
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  return { canvas, ctx: canvas.getContext('2d')! };
}

export function glowSprite(c: Rgb): HTMLCanvasElement {
  const { canvas, ctx } = createCanvas(64, 64);
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, rgba(c, 1));
  g.addColorStop(0.25, rgba(c, 0.55));
  g.addColorStop(1, rgba(c, 0));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return canvas;
}

/** Texture computed pixel by pixel (u and v from 0 to 1), doubled in width to scroll seamlessly. */
export function scrollTexture(
  width: number,
  height: number,
  color: (u: number, v: number) => [...Rgb, number],
): HTMLCanvasElement {
  const single = createCanvas(width, height);
  const data = single.ctx.createImageData(width, height);
  for (let j = 0; j < height; j++)
    for (let i = 0; i < width; i++)
      data.data.set(color(i / width, j / height), (j * width + i) * 4);
  single.ctx.putImageData(data, 0, 0);
  const double = createCanvas(width * 2, height);
  double.ctx.drawImage(single.canvas, 0, 0);
  double.ctx.drawImage(single.canvas, width, 0);
  return double.canvas;
}

/** Draws a looping, scrolling texture: `width` = width of one pattern on screen. */
export function drawScroll(
  ctx: Ctx,
  texture: HTMLCanvasElement,
  offset: number,
  height: number,
  width: number,
) {
  const unit = texture.width / 2 / width;
  ctx.drawImage(
    texture,
    wrap(offset, width) * unit,
    0,
    480 * unit,
    texture.height,
    0,
    0,
    480,
    height,
  );
}

export function verticalGradient(
  ctx: Ctx,
  from: number,
  to: number,
  top: string,
  bottom: string,
): CanvasGradient {
  const g = ctx.createLinearGradient(0, from, 0, to);
  g.addColorStop(0, top);
  g.addColorStop(1, bottom);
  return g;
}

/** Animated SVG element (see .skin-anim in index.css). */
export const anim = (name: string, seconds: number, delay = 0, easing = 'linear', extra = '') =>
  `class="skin-anim" style="--n:skin-${name};--d:${seconds.toFixed(2)}s;--w:${delay.toFixed(2)}s;--f:${easing};${extra}"`;
