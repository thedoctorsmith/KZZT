import {
  createCanvas,
  createNoise,
  glowSprite,
  mix,
  rgb,
  rgba,
  seeded,
  shiftHue,
  type Ctx,
  type DrawSkin,
  type Point,
  type Rgb,
  type SkinColors,
} from '../skinDraw';
import { TAU, WHITE, at, clipPhoto, frac, glow, halo, trace } from './shapes';

/** Frames earned in the arena. */

/** RONCES: two braided stems, curved thorns, glowing sap that makes them grow, roses that open. */
export function createThorns(colors: SkinColors, sq: boolean): DrawSkin {
  const main = rgb(colors[0]),
    light = rgb(colors[1]);
  const dark = mix(main, [8, 6, 12], 0.72),
    mid = mix(main, [8, 6, 12], 0.32);
  const r = seeded(514);
  const N = sq ? 12 : 10;
  const sap = glowSprite(light),
    red = glowSprite(main);
  const strand = (t: number, s: number) => 5 + s * 2.7 * Math.sin(t * N * TAU);
  const thorns = Array.from({ length: sq ? 36 : 32 }, (_, i) => ({
    t: (i + r() * 0.5) / (sq ? 36 : 32),
    lean: (i % 2 ? 1 : -1) * (0.006 + r() * 0.008),
    len: 11 + r() * 3.5,
    s: i % 2 ? 1 : -1,
  }));
  const roses = (sq ? [0, 0.25, 0.5, 0.75] : [0.09, 0.38, 0.62, 0.9]).map((t, i) => ({
    t,
    phase: i * 0.27,
    size: i % 2 ? 11 : 12.5,
  }));
  const dust = Array.from({ length: 14 }, () => ({
    t: r(),
    speed: 0.16 + r() * 0.2,
    phase: r(),
    drift: (r() - 0.5) * 0.06,
    size: 1 + r() * 1.8,
  }));

  // Fixed stems: shadow, bark, highlight, alternating over and under
  const { canvas: vines, ctx: v } = createCanvas(420, 420);
  v.scale(3, 3);
  v.lineCap = 'round';
  v.lineJoin = 'round';
  halo(v, sq, main, 7, [
    [24, 0.06],
    [15, 0.09],
  ]);
  const piece = (s: number, half: number) => {
    const a = (half - 0.5) / (2 * N),
      pts: Point[] = [];
    for (let i = 0; i <= 14; i++)
      pts.push(at(sq, a + i / 14 / (2 * N), strand(a + i / 14 / (2 * N), s)));
    for (const [w, c, off] of [
      [4.8, [8, 7, 13] as Rgb, 0],
      [3.6, dark, 0],
      [2.4, mid, 0],
      [0.9, mix(main, light, 0.45), -0.7],
    ] as [number, Rgb, number][]) {
      v.lineWidth = w;
      v.strokeStyle = rgba(c, 1);
      v.beginPath();
      for (const p of pts) v.lineTo(p[0] + off, p[1] + off);
      v.stroke();
    }
  };
  for (let h = 0; h < 2 * N; h++) piece(h % 2 ? 1 : -1, h);
  for (let h = 0; h < 2 * N; h++) piece(h % 2 ? -1 : 1, h);

  const petal = (x: Ctx, p: Point, a: number, size: number, fill: string) => {
    x.save();
    x.translate(...p);
    x.rotate(a);
    x.beginPath();
    x.moveTo(0, 0);
    x.bezierCurveTo(size * 0.9, -size * 0.75, size * 1.25, size * 0.1, size * 0.3, size * 0.62);
    x.closePath();
    x.fillStyle = fill;
    x.fill();
    x.lineWidth = 0.45;
    x.strokeStyle = rgba([10, 6, 12], 0.75);
    x.stroke();
    x.restore();
  };

  return (x, t) => {
    const heads = [frac(t * 0.17), frac(t * 0.17 + 0.5)];
    x.save();
    clipPhoto(x, sq);
    // Thorns behind the stems
    for (const th of thorns) {
      const near = Math.max(...heads.map((h) => Math.exp(-frac(h - th.t) * 9)));
      const base = 5 + Math.abs(strand(th.t, th.s) - 5) * 0.6;
      const tip = Math.min(19.3, base + th.len * (0.8 + 0.4 * near));
      const w = sq ? 0.012 : 0.015;
      const a = at(sq, th.t - w, base),
        b = at(sq, th.t + w, base),
        c = at(sq, th.t + th.lean, tip),
        m = at(sq, th.t + th.lean * 0.1, (base + tip) / 2);
      x.beginPath();
      x.moveTo(...a);
      x.quadraticCurveTo(m[0], m[1], c[0], c[1]);
      x.quadraticCurveTo(m[0], m[1], b[0], b[1]);
      x.closePath();
      x.lineWidth = 1;
      x.strokeStyle = rgba([8, 7, 13], 0.5);
      x.stroke();
      x.fillStyle = rgba(mix(main, light, 0.12 + 0.88 * near), 1);
      x.fill();
    }
    x.drawImage(vines, 0, 0, 140, 140);

    // Sap: a glowing trail that follows a stem
    x.globalCompositeOperation = 'lighter';
    x.lineCap = 'round';
    heads.forEach((h, k) => {
      const s = k ? -1 : 1;
      for (let i = 0; i < 30; i++) {
        const u = 1 - i / 30,
          a = h - (i * 0.13) / 30;
        x.lineWidth = 0.6 + 1.9 * u;
        x.strokeStyle = rgba(mix(main, light, u), u * u);
        x.beginPath();
        x.moveTo(...at(sq, a, strand(a, s)));
        x.lineTo(...at(sq, a - 0.005, strand(a - 0.005, s)));
        x.stroke();
      }
      glow(x, red, at(sq, h, strand(h, s)), 13, 0.75);
      glow(x, sap, at(sq, h, strand(h, s)), 6, 1);
    });
    // Pollen drifting up
    for (const d of dust) {
      const u = frac(t * d.speed + d.phase);
      glow(
        x,
        sap,
        at(sq, d.t + d.drift * u, 6 + 13 * u),
        d.size * (1 - u * 0.5),
        Math.sin(u * Math.PI) * 0.85,
      );
    }
    x.restore();

    // Roses: drawn on top, they spill slightly over the edge of the photo
    for (const rose of roses) {
      const near = Math.max(...heads.map((h) => Math.exp(-frac(h - rose.t) * 5)));
      const open = 0.72 + 0.28 * near + 0.04 * Math.sin(t * 1.4 + rose.phase * 9);
      const p = at(sq, rose.t, sq ? 6 : 7.5);
      x.globalCompositeOperation = 'lighter';
      glow(x, red, p, rose.size * 1.9, 0.2 + 0.5 * near);
      x.globalCompositeOperation = 'source-over';
      const turn = rose.phase * 7;
      for (let layer = 0; layer < 3; layer++) {
        const n = 6 - layer,
          size = rose.size * [1, 0.72, 0.46][layer]! * open;
        for (let i = 0; i < n; i++)
          petal(
            x,
            p,
            turn + layer * 0.5 + (i / n) * TAU,
            size,
            rgba(mix(mix(dark, main, 0.3 + layer * 0.35), light, layer * 0.3 + near * 0.15), 1),
          );
      }
      x.fillStyle = rgba(mix(light, WHITE, near * 0.6), 1);
      x.beginPath();
      x.arc(p[0], p[1], rose.size * 0.14, 0, TAU);
      x.fill();
    }
    x.globalAlpha = 1;
  };
}

/** GLITCH: corrupted video signal. Offset layers, torn slices, blocks and scan lines. */
export function createGlitch(colors: SkinColors, sq: boolean): DrawSkin {
  const main = rgb(colors[0]),
    light = rgb(colors[1]);
  const cyan: Rgb = [0, 229, 255];
  const other =
    Math.hypot(main[0] - cyan[0], main[1] - cyan[1], main[2] - cyan[2]) < 140
      ? ([255, 45, 110] as Rgb)
      : cyan;
  const layer = (c: Rgb, core: Rgb) => {
    const { canvas, ctx } = createCanvas(420, 420);
    const r = seeded(77);
    ctx.scale(3, 3);
    halo(ctx, sq, c, 6, [
      [20, 0.06],
      [12, 0.12],
    ]);
    halo(ctx, sq, c, 6, [[4, 1]]);
    halo(ctx, sq, core, 6, [[0.8, 0.7]]);
    // Data track: segments of uneven length
    let t = 0;
    while (t < 1) {
      const len = 0.008 + r() * 0.035;
      const lane = r() < 0.5 ? 12.5 : 16;
      if (r() < 0.62) {
        ctx.lineWidth = lane === 16 ? 1.3 : 2.4;
        ctx.strokeStyle = rgba(c, 0.45 + r() * 0.55);
        ctx.beginPath();
        for (let i = 0; i <= 6; i++) ctx.lineTo(...at(sq, t + (len * i) / 6, lane));
        ctx.stroke();
      }
      t += len + 0.006;
    }
    return canvas;
  };
  const A = layer(main, light),
    B = layer(other, mix(other, WHITE, 0.5)),
    W = layer(mix(light, WHITE, 0.5), WHITE);
  const g1 = glowSprite(main),
    g2 = glowSprite(other);
  const scan = createCanvas(140, 140);
  scan.ctx.fillStyle = 'rgba(0,0,0,.25)';
  for (let y = 0; y < 140; y += 3) scan.ctx.fillRect(0, y, 140, 1);

  return (x, t) => {
    const tick = Math.floor(t * 14);
    const r = seeded(tick * 7919 + 13);
    for (let i = 0; i < 4; i++) r();
    const cycle = frac(t / 2.4);
    const burst = cycle < 0.3 ? 1 - cycle / 0.3 : cycle > 0.62 && cycle < 0.72 ? 0.6 : 0;
    x.save();
    clipPhoto(x, sq);
    x.globalCompositeOperation = 'lighter';
    const split = 2.2 + burst * 3;
    // Horizontal slices, each with its own offset
    let y = 0;
    while (y < 140) {
      const h = Math.min(140 - y, 3 + r() * 13);
      const torn = r() < 0.2 + burst * 0.5;
      const dx = torn ? (r() - 0.5) * (8 + burst * 16) : 0;
      const slice = (img: HTMLCanvasElement, ox: number, alpha: number) => {
        x.globalAlpha = alpha;
        x.drawImage(img, 0, y * 3, 420, h * 3, ox, y, 140, h);
      };
      slice(A, dx - split, 0.95);
      slice(B, dx + split, 0.8);
      slice(W, dx * 0.6, torn ? 0.8 : 0.1);
      y += h;
    }
    // Lost data blocks
    const blocks = 5 + Math.floor(burst * 13);
    for (let i = 0; i < blocks; i++) {
      const p = at(sq, r(), 4 + r() * 13);
      const w = 2 + r() * (6 + burst * 12),
        h = 1 + r() * 3.2;
      const c = r() < 0.45 ? main : r() < 0.7 ? other : WHITE;
      x.globalAlpha = 0.45 + r() * 0.55;
      x.fillStyle = rgba(c, 1);
      x.fillRect(p[0] - w / 2, p[1] - h / 2, w, h);
      if (i < 4) glow(x, c === other ? g2 : g1, p, 7 + burst * 8, 0.4);
    }
    // Bright band moving up the screen
    const band = 150 - frac(t / 1.7) * 170;
    x.globalAlpha = 0.5;
    x.drawImage(W, 0, Math.max(0, band) * 3, 420, 27, 0, Math.max(0, band), 140, 9);
    x.globalAlpha = 1;
    x.globalCompositeOperation = 'destination-out';
    x.drawImage(scan.canvas, 0, 0);
    x.restore();
  };
}

/** PLASMA: a crown of ionized gas, turbulent filaments and burning drops that spin. */
export function createPlasma(colors: SkinColors, sq: boolean): DrawSkin {
  const main = rgb(colors[0]),
    light = rgb(colors[1]);
  const cold = shiftHue(main, -38),
    warm = shiftHue(main, 42);
  const noise = createNoise(404);
  const gMain = glowSprite(main),
    gLight = glowSprite(mix(light, WHITE, 0.35)),
    gWarm = glowSprite(warm);
  const r = seeded(91);
  const sparks = Array.from({ length: 22 }, () => ({
    t: r(),
    speed: 0.25 + r() * 0.4,
    phase: r(),
    drift: (r() - 0.3) * 0.12,
    size: 0.8 + r() * 1.7,
  }));
  const N = 144;
  const filaments = Array.from({ length: 9 }, (_, i) => ({
    row: 3 + i * 5.3,
    dir: i % 2 ? -1 : 1,
    speed: 0.28 + (i % 3) * 0.13,
    mid: 3.5 + i * 1.3,
    amp: 13 + (i % 3) * 5,
    w: 0.5 + (i % 3) * 0.35,
    c: [main, warm, cold, light][i % 4]!,
  }));

  return (x, t) => {
    x.save();
    clipPhoto(x, sq);
    x.globalCompositeOperation = 'lighter';
    // Gas sheets: solid rings with a moving edge, from the widest to the hottest
    const sheets: [number, number, Rgb, number, number][] = [
      [3, 26, cold, 0.16, 0.5],
      [0, 26, main, 0.17, -0.7],
      [-1, 19, warm, 0.14, 0.9],
    ];
    sheets.forEach(([base, amp, c, alpha, speed], k) => {
      trace(x, sq, N, (u) =>
        Math.min(
          19.5,
          base + amp * Math.max(0, noise(u * 8 + t * speed, t * 0.75 + k * 11, 2) - 0.12),
        ),
      );
      if (sq) x.rect(20, 20, 100, 100);
      else x.arc(70, 70, 50, 0, TAU);
      x.fillStyle = rgba(c, alpha);
      x.fill('evenodd');
    });
    // Filaments: wide and pale, then thin and bright
    x.lineJoin = 'round';
    for (const f of filaments) {
      trace(x, sq, N, (u) =>
        Math.max(
          0.8,
          Math.min(
            18.8,
            f.mid + (noise(u * 8 + t * f.speed * f.dir * 2, f.row + t * 0.6, 3) - 0.5) * f.amp * 2,
          ),
        ),
      );
      x.lineWidth = f.w * 4.5;
      x.strokeStyle = rgba(f.c, 0.07);
      x.stroke();
      x.lineWidth = f.w;
      x.strokeStyle = rgba(f.c, 0.62);
      x.stroke();
    }
    // Bord incandescent
    halo(x, sq, main, 1.4, [[7, 0.22]]);
    halo(x, sq, light, 1.1, [[1.3, 0.8]]);
    // Burning drops, with their trail
    for (let k = 0; k < 3; k++) {
      const h = frac(t * (0.13 + k * 0.035) * (k === 1 ? -1 : 1) + k / 3);
      const dir = k === 1 ? 1 : -1;
      for (let i = 12; i >= 0; i--) {
        const u = h + dir * i * 0.0085;
        const o = 5 + k * 2.4 + 3 * Math.sin(t * 2 + k * 2 - i * 0.22);
        glow(
          x,
          i ? (k ? gMain : gWarm) : gLight,
          at(sq, u, o),
          (i ? 8 : 10) * (1 - i / 15),
          i ? 0.3 * (1 - i / 13) : 1,
        );
      }
    }
    for (const s of sparks) {
      const u = frac(t * s.speed + s.phase);
      glow(
        x,
        gLight,
        at(sq, s.t + s.drift * u + t * 0.02, 2 + 17 * u),
        s.size * (1.3 - u),
        (1 - u) * Math.min(1, u * 8),
      );
    }
    x.restore();
  };
}

/** FOUDRE: a storm cloud, branching lightning that strikes then fades, impact sparks. */
export function createLightning(colors: SkinColors, sq: boolean): DrawSkin {
  const main = rgb(colors[0]),
    light = rgb(colors[1]);
  const core = mix(light, WHITE, 0.75);
  const noise = createNoise(212);
  const gMain = glowSprite(main),
    gCore = glowSprite(core);
  const stroke = (x: Ctx, pts: Point[], w: number, power: number) => {
    x.beginPath();
    for (const p of pts) x.lineTo(...p);
    for (const [k, c, a] of [
      [9, main, 0.1],
      [4.6, main, 0.24],
      [2, light, 0.65],
      [0.85, core, 1],
    ] as [number, Rgb, number][]) {
      x.lineWidth = w * k;
      x.strokeStyle = rgba(c, a * power);
      x.stroke();
    }
  };
  /** Jagged line between two points of the perimeter. */
  const bolt = (
    r: () => number,
    from: number,
    span: number,
    outA: number,
    outB: number,
    rough: number,
  ): [number, number][] => {
    const n = Math.max(4, Math.round(Math.abs(span) * 64));
    let o = outA;
    return Array.from({ length: n + 1 }, (_, i) => {
      const u = i / n;
      o += (r() - 0.5) * rough;
      const goal = outA + (outB - outA) * u;
      o += (goal - o) * 0.3;
      return [
        from + span * u + (i && i < n ? (r() - 0.5) * 0.006 : 0),
        Math.max(1.5, Math.min(18.8, o)),
      ];
    });
  };
  const PERIODS = [0.8, 1.05, 1.3];

  return (x, t) => {
    // Storm lighting: sum of the strikes in progress
    const strikes = PERIODS.map((period, k) => {
      const n = Math.floor(t / period + k * 0.37);
      const age = (t / period + k * 0.37 - n) * period;
      const flick =
        age < 0.07
          ? 1
          : age < 0.11
            ? 0.35
            : age < 0.2
              ? 0.95
              : Math.max(0, 1 - (age - 0.2) / 0.5) ** 1.6;
      return { n, age, flick, k };
    });
    const sky = Math.min(
      1,
      strikes.reduce((s, b) => s + b.flick * 0.5, 0),
    );
    x.save();
    clipPhoto(x, sq);
    // Dark cloud, lit from below
    for (let k = 0; k < 4; k++) {
      trace(x, sq, 120, (u) =>
        Math.min(
          19.5,
          6 +
            (3 - k) * 2.4 +
            12 * (noise(u * 8 + t * (k % 2 ? 0.16 : -0.12), k * 9 + t * 0.2, 3) - 0.4),
        ),
      );
      if (sq) x.rect(20, 20, 100, 100);
      else x.arc(70, 70, 50, 0, TAU);
      x.fillStyle = rgba(
        mix(mix(main, [9, 11, 22], 0.86 - k * 0.07), light, sky * (0.06 + k * 0.05)),
        0.4,
      );
      x.fill('evenodd');
    }
    x.globalCompositeOperation = 'lighter';
    x.lineJoin = 'round';
    x.lineCap = 'round';
    halo(x, sq, main, 2, [
      [8, 0.08 + sky * 0.14],
      [4, 0.16 + sky * 0.18],
    ]);
    halo(x, sq, mix(main, light, 0.4 + sky * 0.6), 1.6, [[1.8, 1]]);
    // Short permanent arcs, redrawn several times per second
    for (let k = 0; k < 8; k++) {
      const tick = Math.floor(t * 11 + k * 0.5);
      const r = seeded(tick * 331 + k * 97 + 5);
      r();
      r();
      const from = frac(k / 8 + t * 0.05 + (r() - 0.5) * 0.05);
      stroke(
        x,
        bolt(r, from, 0.11 + r() * 0.08, 2, 4 + r() * 9, 15).map(([u, o]) => at(sq, u, o)),
        0.62,
        0.9,
      );
    }
    // Big branching strikes
    for (const s of strikes) {
      if (s.flick < 0.02) continue;
      const r = seeded(s.n * 613 + s.k * 211 + 3);
      for (let i = 0; i < 3; i++) r();
      const from = r(),
        span = (0.26 + r() * 0.2) * (r() < 0.5 ? -1 : 1);
      const grow = Math.min(1, s.age / 0.06);
      const path = bolt(r, from, span, 15, 4, 19);
      const shown = path.slice(0, Math.max(2, Math.ceil(path.length * grow)));
      const pts = shown.map(([u, o]) => at(sq, u, o));
      stroke(x, pts, 1.15, s.flick);
      shown.forEach(([u, o], i) => {
        if (i % 4 !== 2) return;
        const len = 0.035 + r() * 0.05,
          up = r() < 0.6;
        stroke(
          x,
          bolt(r, u, len * Math.sign(span), o, up ? 18 : 2, 10).map(([a, b]) => at(sq, a, b)),
          0.55,
          s.flick * 0.8,
        );
      });
      // Impact: flash, ripple and sparks
      const end = path[path.length - 1]!,
        hit = at(sq, end[0], end[1]);
      if (grow === 1) {
        glow(x, gMain, hit, 24, s.flick * 0.8);
        glow(x, gCore, hit, 9, s.flick);
        for (let i = 0; i < 12; i++) {
          const d = (r() - 0.5) * 0.16,
            h = 4 + r() * 15,
            u = Math.min(1, s.age / 0.55);
          glow(
            x,
            gCore,
            at(sq, end[0] + d * u, 2 + h * u * (1.4 - 0.4 * u)),
            1.9 * (1 - u * 0.6),
            (1 - u) * 1.2,
          );
        }
      }
      glow(x, gMain, pts[0]!, 12, s.flick * 0.5);
    }
    x.restore();
  };
}

/** ÉCLIPSE: solar corona, prominences, glowing rim and a traveling "diamond ring". */
export function createEclipse(colors: SkinColors, sq: boolean): DrawSkin {
  const main = rgb(colors[0]),
    light = rgb(colors[1]);
  const hot = mix(light, WHITE, 0.6),
    deep = shiftHue(main, -22);
  const noise = createNoise(808);
  const gMain = glowSprite(main),
    gHot = glowSprite(hot);
  const r = seeded(63);
  const RAYS = 180;
  const rays = Array.from({ length: RAYS }, (_, i) => ({
    t: (i + r() * 0.8) / RAYS,
    gain: 0.45 + r() * 0.75,
    lean: (r() - 0.5) * 0.012,
  }));
  const loops = Array.from({ length: 5 }, (_, i) => ({
    t: (i + 0.2 + r() * 0.5) / 5,
    span: 0.022 + r() * 0.025,
    high: 7 + r() * 5,
    phase: r(),
    speed: 0.1 + r() * 0.08,
  }));
  const embers = Array.from({ length: 16 }, () => ({
    t: r(),
    speed: 0.12 + r() * 0.2,
    phase: r(),
    drift: (r() - 0.5) * 0.08,
    size: 0.7 + r() * 1.3,
  }));

  return (x, t) => {
    const head = frac(t * 0.11);
    const near = (u: number) => {
      const d = Math.abs(frac(u - head + 0.5) - 0.5);
      return Math.exp(-d * d * 90);
    };
    x.save();
    clipPhoto(x, sq);
    x.globalCompositeOperation = 'lighter';
    // Couronne diffuse
    for (const [base, amp, c, a] of [
      [7, 17, deep, 0.035],
      [6, 15.5, deep, 0.04],
      [5, 14, deep, 0.045],
      [4.2, 12.5, main, 0.05],
      [3.4, 11, main, 0.055],
      [2.7, 9, main, 0.07],
      [2, 7, main, 0.1],
      [1.2, 5, light, 0.12],
    ] as [number, number, Rgb, number][]) {
      trace(x, sq, 120, (u) =>
        Math.min(
          19.6,
          base + amp * Math.max(0, noise(u * 8 - t * 0.09, 5 + t * 0.22, 2) - 0.22) + near(u) * 3,
        ),
      );
      if (sq) x.rect(20, 20, 100, 100);
      else x.arc(70, 70, 50, 0, TAU);
      x.fillStyle = rgba(c, a);
      x.fill('evenodd');
    }
    // Thin jets: triangles that stretch and retract
    for (const ray of rays) {
      const n = noise(ray.t * 8 + t * 0.12, 40 + t * 0.34, 3);
      const len = Math.min(19.6, 3 + 25 * Math.max(0, n - 0.25) * ray.gain + near(ray.t) * 6);
      const a = at(sq, ray.t - 0.0034, 1),
        b = at(sq, ray.t + 0.0034, 1),
        c = at(sq, ray.t + ray.lean, len);
      x.fillStyle = rgba(
        mix(main, hot, Math.min(1, ray.gain * 0.45 + near(ray.t))),
        0.16 + 0.3 * ray.gain * n + near(ray.t) * 0.25,
      );
      x.beginPath();
      x.moveTo(...a);
      x.lineTo(...c);
      x.lineTo(...b);
      x.fill();
    }
    // Prominences: arches of fire
    x.lineCap = 'round';
    for (const l of loops) {
      const u = frac(t * l.speed + l.phase),
        life = Math.sin(u * Math.PI);
      const p0 = at(sq, l.t - l.span, 0.5),
        p1 = at(sq, l.t - l.span * 1.3, l.high * life * 1.7),
        p2 = at(sq, l.t + l.span * 1.3, l.high * life * 1.7),
        p3 = at(sq, l.t + l.span, 0.5);
      for (const [w, c, a] of [
        [5, deep, 0.2],
        [2.4, main, 0.5],
        [0.9, hot, 0.95],
      ] as [number, Rgb, number][]) {
        x.lineWidth = w;
        x.strokeStyle = rgba(c, a * life);
        x.beginPath();
        x.moveTo(...p0);
        x.bezierCurveTo(p1[0], p1[1], p2[0], p2[1], p3[0], p3[1]);
        x.stroke();
      }
    }
    for (const e of embers) {
      const u = frac(t * e.speed + e.phase);
      glow(
        x,
        gHot,
        at(sq, e.t + e.drift * u, 3 + 16 * u),
        e.size * (1.2 - u * 0.6),
        Math.sin(u * Math.PI) * 0.9,
      );
    }
    // Bord incandescent
    halo(x, sq, main, 1.2, [
      [8, 0.2],
      [4, 0.4],
    ]);
    halo(x, sq, hot, 0.9, [[1.5, 1]]);
    x.restore();

    // Diamond ring: bright crescent, flash and light streaks
    x.save();
    x.globalCompositeOperation = 'lighter';
    x.lineCap = 'round';
    for (let i = -22; i <= 22; i++) {
      const f = 1 - Math.abs(i) / 23;
      x.lineWidth = 0.4 + 3.6 * f * f;
      x.strokeStyle = rgba(hot, 0.2 + 0.8 * f);
      x.beginPath();
      x.moveTo(...at(sq, head + i * 0.0052, 1.6));
      x.lineTo(...at(sq, head + (i + 1) * 0.0052, 1.6));
      x.stroke();
    }
    const p = at(sq, head, 2.5);
    const pulse = 1 + 0.12 * Math.sin(t * 5.3) + 0.06 * Math.sin(t * 13);
    glow(x, gMain, p, 25 * pulse, 0.85);
    glow(x, gHot, p, 10.5 * pulse, 1);
    x.translate(...p);
    for (const [a, len, w] of [
      [0.2, 21, 1.3],
      [0.2 + Math.PI / 2, 15, 1.1],
      [0.2 + Math.PI / 4, 8, 0.8],
      [0.2 - Math.PI / 4, 8, 0.8],
    ] as const) {
      x.save();
      x.rotate(a);
      x.fillStyle = rgba(hot, 0.85);
      x.beginPath();
      x.moveTo(-len * pulse, 0);
      x.lineTo(0, -w);
      x.lineTo(len * pulse, 0);
      x.lineTo(0, w);
      x.fill();
      x.restore();
    }
    x.restore();
  };
}
