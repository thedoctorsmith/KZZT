import { createCanvas, rgba, type Ctx, type Point, type Rgb } from '../skinDraw';

/** Shapes shared by the frames: 140 x 140 frame of reference, avatar in the center (radius 50), 20 of overflow. */
export const TAU = 2 * Math.PI;
export const WHITE: Rgb = [255, 255, 255];
export const frac = (v: number) => ((v % 1) + 1) % 1;

/** Point on the frame: t from 0 to 1 along the perimeter, `out` toward the outside (20 at most). */
export function at(square: boolean, t: number, out: number): Point {
  const r = 50 + out;
  if (!square) {
    const a = t * TAU - Math.PI / 2;
    return [70 + r * Math.cos(a), 70 + r * Math.sin(a)];
  }
  const k = frac(t) * 4;
  const side = Math.floor(k);
  const u = (k - side) * 2 * r - r;
  if (side === 0) return [70 + u, 70 - r];
  if (side === 1) return [70 + r, 70 + u];
  if (side === 2) return [70 - u, 70 + r];
  return [70 - r, 70 - u];
}

export function ring(x: Ctx, sq: boolean, out: number) {
  x.beginPath();
  if (sq) x.rect(20 - out, 20 - out, 100 + 2 * out, 100 + 2 * out);
  else x.arc(70, 70, 50 + out, 0, TAU);
}
/** Nothing spills onto the photo. */
export function clipPhoto(x: Ctx, sq: boolean) {
  x.beginPath();
  x.rect(-9, -9, 158, 158);
  if (sq) x.rect(20, 20, 100, 100);
  else x.arc(70, 70, 50, 0, TAU);
  x.clip('evenodd');
}
/** Closed ring whose width varies along the perimeter. */
export function trace(x: Ctx, sq: boolean, n: number, out: (t: number, i: number) => number) {
  x.beginPath();
  for (let i = 0; i < n; i++) x.lineTo(...at(sq, i / n, out(i / n, i)));
  x.closePath();
}
export function glow(x: Ctx, sprite: HTMLCanvasElement, p: Point, size: number, alpha: number) {
  x.globalAlpha = Math.max(0, Math.min(1, alpha));
  x.drawImage(sprite, p[0] - size, p[1] - size, size * 2, size * 2);
  x.globalAlpha = 1;
}
export function halo(x: Ctx, sq: boolean, c: Rgb, out: number, layers: [number, number][]) {
  for (const [w, a] of layers) {
    x.lineWidth = w;
    x.strokeStyle = rgba(c, a);
    ring(x, sq, out);
    x.stroke();
  }
}

export const INK: Rgb = [9, 11, 18];
/** Outward direction of the edge, in radians. */
export function facing(sq: boolean, t: number): number {
  const a = at(sq, t, 2),
    b = at(sq, t, 14);
  return Math.atan2(b[1] - a[1], b[0] - a[0]);
}
/** Piece of ring between two positions. */
export function arc(x: Ctx, sq: boolean, from: number, to: number, out: number) {
  const n = Math.max(2, Math.ceil(Math.abs(to - from) * 130));
  x.beginPath();
  for (let i = 0; i <= n; i++) x.lineTo(...at(sq, from + ((to - from) * i) / n, out));
}
/** Solid band between two offsets. */
export function band(x: Ctx, sq: boolean, inner: number, outer: number, fill: string) {
  x.beginPath();
  if (sq) {
    x.rect(20 - outer, 20 - outer, 100 + 2 * outer, 100 + 2 * outer);
    x.rect(20 - inner, 20 - inner, 100 + 2 * inner, 100 + 2 * inner);
  } else {
    x.arc(70, 70, 50 + outer, 0, TAU);
    x.closePath();
    x.moveTo(120 + inner, 70);
    x.arc(70, 70, 50 + inner, 0, TAU);
  }
  x.fillStyle = fill;
  x.fill('evenodd');
}
export function still(draw: (x: Ctx) => void): HTMLCanvasElement {
  const { canvas, ctx } = createCanvas(420, 420);
  ctx.scale(3, 3);
  draw(ctx);
  return canvas;
}
