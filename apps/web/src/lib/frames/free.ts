import {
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
import {
  INK,
  TAU,
  WHITE,
  arc,
  at,
  band,
  clipPhoto,
  facing,
  frac,
  glow,
  halo,
  ring,
  still,
  trace,
} from './shapes';

/** Contours gratuits (Sonar a son propre fichier). */

/** CIRCUIT: a circuit board, angled traces, chips that light up as packets pass. */
export function createCircuit(colors: SkinColors, sq: boolean): DrawSkin {
  const main = rgb(colors[0]),
    light = rgb(colors[1]);
  const gMain = glowSprite(main),
    gLight = glowSprite(mix(light, WHITE, 0.4));
  const r = seeded(305);
  const chips = [0.125, 0.375, 0.625, 0.875].map((t) => ({ t: sq ? t : t + 0.02 }));
  const LANES = [4.2, 7.6, 11, 14.4];
  // A trace: offset as a function of t, with steps between the chips
  const tracks = LANES.map((lane, k) => {
    const jogs = Array.from({ length: 8 }, (_, i) => ({
      t: i / 8,
      o: lane + (r() < 0.45 ? (r() < 0.5 ? -1 : 1) * 1.1 : 0),
    }));
    return {
      out: (t: number) => {
        const i = Math.floor(frac(t) * 8),
          u = frac(t) * 8 - i;
        const a = jogs[i]!.o,
          b = jogs[(i + 1) % 8]!.o;
        return a + (b - a) * Math.max(0, Math.min(1, (u - 0.3) / 0.12));
      },
      w: k % 2 ? 1 : 1.4,
    };
  });
  const vias = Array.from({ length: 26 }, () => {
    const k = Math.floor(r() * 4),
      t = r();
    return { t, k };
  });
  const board = still((x) => {
    band(x, sq, 1, 17.6, rgba(mix(main, INK, 0.84), 0.95));
    halo(x, sq, main, 1.6, [
      [6, 0.16],
      [2, 0.95],
    ]);
    halo(x, sq, main, 17.4, [[0.9, 0.7]]);
    for (const tr of tracks) {
      x.lineWidth = tr.w;
      x.strokeStyle = rgba(main, 0.5);
      trace(x, sq, 320, (t) => tr.out(t));
      x.stroke();
    }
    for (const v of vias) {
      const p = at(sq, v.t, tracks[v.k]!.out(v.t));
      x.beginPath();
      x.arc(p[0], p[1], 1.7, 0, TAU);
      x.fillStyle = rgba(mix(main, light, 0.4), 1);
      x.fill();
      x.beginPath();
      x.arc(p[0], p[1], 0.7, 0, TAU);
      x.fillStyle = rgba(INK, 1);
      x.fill();
    }
    for (const c of chips) {
      const p = at(sq, c.t, 9.5);
      x.save();
      x.translate(...p);
      x.rotate(facing(sq, c.t) + Math.PI / 2);
      x.fillStyle = rgba(mix(main, light, 0.3), 0.95);
      for (let i = -2; i <= 2; i++) {
        x.fillRect(i * 2.6 - 0.6, -7.6, 1.2, 15.2);
        x.fillRect(-9.2, i * 2.2 - 0.5, 18.4, 1);
      }
      x.fillStyle = rgba(INK, 1);
      x.strokeStyle = rgba(main, 0.9);
      x.lineWidth = 0.8;
      x.fillRect(-7.2, -5.8, 14.4, 11.6);
      x.strokeRect(-7.2, -5.8, 14.4, 11.6);
      x.restore();
    }
  });
  const packets = Array.from({ length: 13 }, (_, i) => ({
    k: i % 4,
    t: r(),
    speed: (0.07 + r() * 0.11) * ((i % 4) % 2 ? -1 : 1),
    len: 0.05 + r() * 0.06,
  }));

  return (x, t) => {
    x.save();
    clipPhoto(x, sq);
    x.drawImage(board, 0, 0, 140, 140);
    x.globalCompositeOperation = 'lighter';
    x.lineCap = 'round';
    const heads = packets.map((p) => frac(p.t + t * p.speed));
    packets.forEach((p, i) => {
      const h = heads[i]!,
        tr = tracks[p.k]!,
        dir = Math.sign(p.speed);
      for (let j = 0; j < 12; j++) {
        const u = 1 - j / 12,
          a = h - (dir * (p.len * j)) / 12,
          b = h - (dir * (p.len * (j + 1))) / 12;
        x.lineWidth = 0.6 + 1.6 * u;
        x.strokeStyle = rgba(mix(main, light, u), u * u);
        x.beginPath();
        x.moveTo(...at(sq, a, tr.out(a)));
        x.lineTo(...at(sq, b, tr.out(b)));
        x.stroke();
      }
      const q = at(sq, h, tr.out(h));
      glow(x, gMain, q, 6.5, 0.6);
      glow(x, gLight, q, 3, 1);
    });
    for (const c of chips) {
      const hit = Math.min(
        1,
        heads.reduce((s, h) => s + Math.max(0, 1 - Math.abs(frac(h - c.t + 0.5) - 0.5) / 0.04), 0),
      );
      const p = at(sq, c.t, 9.5);
      glow(x, gMain, p, 16, 0.12 + hit * 0.6);
      x.save();
      x.translate(...p);
      x.rotate(facing(sq, c.t) + Math.PI / 2);
      x.lineWidth = 1;
      x.strokeStyle = rgba(light, 0.25 + hit * 0.75);
      x.strokeRect(-4, -2.8, 8, 5.6);
      for (let i = 0; i < 3; i++) {
        x.fillStyle = rgba(light, frac(t * 1.6 + i * 0.37 + c.t * 5) < 0.5 ? 0.95 : 0.15);
        x.fillRect(-2.7 + i * 2, -0.6, 1.3, 1.3);
      }
      x.restore();
    }
    x.restore();
  };
}

/** VISÉE: a holographic sight that searches, tightens, locks on, then releases. */
export function createVisor(colors: SkinColors, sq: boolean): DrawSkin {
  const main = rgb(colors[0]),
    light = rgb(colors[1]),
    hot = mix(light, WHITE, 0.5);
  const gMain = glowSprite(main),
    gHot = glowSprite(hot);
  const dial = still((x) => {
    halo(x, sq, main, 2, [
      [9, 0.09],
      [5, 0.16],
      [1.6, 0.95],
    ]);
    halo(x, sq, main, 18, [[0.7, 0.35]]);
    for (let i = 0; i < 96; i++) {
      const big = i % 8 === 0,
        mid = i % 4 === 0;
      x.lineWidth = big ? 1.2 : 0.6;
      x.strokeStyle = rgba(big ? light : main, big ? 0.9 : 0.42);
      x.beginPath();
      x.moveTo(...at(sq, i / 96, 18));
      x.lineTo(...at(sq, i / 96, big ? 14.5 : mid ? 16 : 16.8));
      x.stroke();
    }
  });
  return (x, t) => {
    const c = frac(t / 3.6);
    // 0-0.35 searching, 0.35-0.5 tightening, 0.5-0.85 locked, then release
    const ease = (a: number, b: number) => {
      const u = Math.max(0, Math.min(1, (c - a) / (b - a)));
      return u * u * (3 - 2 * u);
    };
    const lock = ease(0.35, 0.48) - ease(0.86, 0.97);
    const flash = c > 0.48 ? Math.exp(-(c - 0.48) * 22) : 0;
    const spin = t * 0.09 + (1 - lock) * 0.06 * Math.sin(t * 2.3);
    x.save();
    clipPhoto(x, sq);
    x.drawImage(dial, 0, 0, 140, 140);
    x.globalCompositeOperation = 'lighter';
    x.lineCap = 'butt';
    // Segmented arcs spinning in opposite directions
    for (let k = 0; k < 3; k++) {
      x.lineWidth = 2;
      x.strokeStyle = rgba(main, 0.5);
      arc(x, sq, spin + k / 3, spin + k / 3 + 0.17, 12.4);
      x.stroke();
      x.lineWidth = 0.9;
      x.strokeStyle = rgba(light, 0.7);
      arc(x, sq, -spin * 1.6 + k / 3, -spin * 1.6 + k / 3 + 0.1, 5.4);
      x.stroke();
      for (let j = 0; j < 5; j++) {
        x.lineWidth = 2.6;
        x.strokeStyle = rgba(main, 0.75);
        arc(
          x,
          sq,
          -spin * 1.6 + k / 3 + 0.14 + j * 0.018,
          -spin * 1.6 + k / 3 + 0.15 + j * 0.018,
          5.4,
        );
        x.stroke();
      }
    }
    // Brackets: tighten on the photo when locking on
    const out = 13.5 - lock * 7 + (1 - lock) * 1.3 * Math.sin(t * 5);
    for (let i = 0; i < 4; i++) {
      const m = i / 4 + (sq ? 0 : 0.125),
        w = 0.045;
      for (const [lw, col, a] of [
        [8, main, 0.14 + flash * 0.3],
        [4, main, 0.6],
        [1.9, mix(light, hot, flash), 1],
      ] as [number, Rgb, number][]) {
        x.lineWidth = lw;
        x.strokeStyle = rgba(col, a);
        x.beginPath();
        x.moveTo(...at(sq, m - w, out - 3.2));
        for (let j = 0; j <= 12; j++) x.lineTo(...at(sq, m - w + (2 * w * j) / 12, out));
        x.lineTo(...at(sq, m + w, out - 3.2));
        x.stroke();
      }
      // Aiming arrow between two brackets
      const a = i / 4 + (sq ? 0.125 : 0),
        tip = 3.5 + (1 - lock) * 5 + Math.sin(t * 6) * 0.6;
      x.fillStyle = rgba(mix(light, WHITE, flash), 0.95);
      x.beginPath();
      x.moveTo(...at(sq, a, tip));
      x.lineTo(...at(sq, a - 0.017, tip + 7));
      x.lineTo(...at(sq, a, tip + 5));
      x.lineTo(...at(sq, a + 0.017, tip + 7));
      x.fill();
      glow(x, gMain, at(sq, a, tip + 3), 9, 0.3 + lock * 0.35 + flash * 0.4);
    }
    // Search sweep, then the lock-on ripple
    const s = frac(t * 0.42);
    for (let j = 0; j < 22; j++) {
      const u = 1 - j / 22;
      x.lineWidth = 2.4;
      x.strokeStyle = rgba(main, 0.4 * u * u * (1 - lock * 0.8));
      x.beginPath();
      x.moveTo(...at(sq, s - j * 0.0045, 3));
      x.lineTo(...at(sq, s - j * 0.0045, 18));
      x.stroke();
    }
    glow(x, gHot, at(sq, s, 10), 7, 0.8 * (1 - lock));
    if (c > 0.48 && c < 0.75) {
      const u = (c - 0.48) / 0.27;
      x.lineWidth = 3 * (1 - u) + 0.4;
      x.strokeStyle = rgba(hot, (1 - u) ** 2);
      ring(x, sq, 2 + 17 * (1 - (1 - u) ** 2));
      x.stroke();
    }
    halo(x, sq, hot, 2, [
      [6 + flash * 5, flash * 0.45],
      [2, 0.15 + lock * 0.55],
    ]);
    x.restore();
  };
}

/** GIVRE: faceted crystals, a running glint, cold mist and snowflakes. */
export function createFrost(colors: SkinColors, sq: boolean): DrawSkin {
  const main = rgb(colors[0]),
    light = rgb(colors[1]);
  const cold: Rgb = mix(main, [96, 165, 250], 0.45),
    deep = mix(cold, INK, 0.55);
  const gCold = glowSprite(cold),
    gWhite = glowSprite(mix(light, WHITE, 0.6));
  const noise = createNoise(77);
  const r = seeded(770);
  const n = sq ? 46 : 40;
  const shards = Array.from({ length: n }, (_, i) => ({
    t: (i + r() * 0.7) / n,
    h: i % 3 === 0 ? 13 + r() * 5 : 5 + r() * 7,
    w: 0.009 + r() * 0.007,
    lean: (r() - 0.5) * 0.022,
    phase: r(),
  })).sort((a, b) => b.h - a.h);
  const flakes = Array.from({ length: 18 }, () => ({
    t: r(),
    phase: r(),
    speed: 0.1 + r() * 0.14,
    size: 0.9 + r() * 1.9,
    drift: 0.03 + r() * 0.05,
    spin: r() * TAU,
  }));
  return (x, t) => {
    const sweep = frac(t * 0.2);
    x.save();
    clipPhoto(x, sq);
    x.globalCompositeOperation = 'lighter';
    for (const [b, a, al] of [
      [6, 20, 0.07],
      [4, 17, 0.08],
      [2, 13, 0.1],
    ] as const) {
      trace(x, sq, 110, (u) =>
        Math.min(19.5, b + a * Math.max(0, noise(u * 8 + t * 0.14, b + t * 0.16, 2) - 0.2)),
      );
      if (sq) x.rect(20, 20, 100, 100);
      else x.arc(70, 70, 50, 0, TAU);
      x.fillStyle = rgba(cold, al);
      x.fill('evenodd');
    }
    x.globalCompositeOperation = 'source-over';
    for (const s of shards) {
      const d = frac(sweep - s.t + 0.5) - 0.5,
        shine = Math.exp(-d * d * 420);
      const h = Math.min(
        19.2,
        s.h * (0.86 + 0.14 * Math.sin(t * 1.1 + s.phase * TAU)) + shine * 2.5,
      );
      const a = at(sq, s.t - s.w, 0.5),
        b = at(sq, s.t + s.w, 0.5),
        c = at(sq, s.t + s.lean, h);
      const l = at(sq, s.t - s.w * 1.15 + s.lean * 0.4, h * 0.45),
        m = at(sq, s.t + s.lean * 0.5, h * 0.4),
        q = at(sq, s.t + s.w * 1.15 + s.lean * 0.4, h * 0.45),
        o = at(sq, s.t, 0.5);
      const face = (pts: Point[], col: Rgb, al: number) => {
        x.beginPath();
        for (const p of pts) x.lineTo(...p);
        x.closePath();
        x.fillStyle = rgba(col, al);
        x.fill();
      };
      face([a, l, c, m, o], mix(mix(main, cold, 0.35), WHITE, shine * 0.8), 0.92);
      face([o, m, c, q, b], mix(mix(cold, deep, 0.55), light, shine * 0.8), 0.92);
      x.lineWidth = 0.55;
      x.lineJoin = 'round';
      x.strokeStyle = rgba(mix(light, WHITE, 0.5), 0.55 + shine * 0.45);
      x.beginPath();
      x.moveTo(...a);
      x.lineTo(...l);
      x.lineTo(...c);
      x.lineTo(...q);
      x.lineTo(...b);
      x.stroke();
      x.beginPath();
      x.moveTo(...o);
      x.lineTo(...m);
      x.lineTo(...c);
      x.stroke();
      if (shine > 0.35 && s.h > 12) {
        x.globalCompositeOperation = 'lighter';
        glow(x, gWhite, c, 6 * shine, shine);
        x.globalCompositeOperation = 'source-over';
      }
    }
    x.globalCompositeOperation = 'lighter';
    halo(x, sq, cold, 1.2, [
      [7, 0.2],
      [3.4, 0.45],
    ]);
    halo(x, sq, mix(light, WHITE, 0.5), 1, [[1.5, 1]]);
    for (let j = 0; j < 22; j++) {
      const u = 1 - j / 22;
      x.lineWidth = 1 + 2.4 * u;
      x.strokeStyle = rgba(WHITE, u * u * 0.9);
      arc(x, sq, sweep - j * 0.006, sweep - (j + 1) * 0.006, 1.2);
      x.stroke();
    }
    glow(x, gCold, at(sq, sweep, 4), 14, 0.65);
    for (const f of flakes) {
      const u = frac(t * f.speed + f.phase),
        p = at(sq, f.t + f.drift * u, 18.5 - 16 * u),
        al = Math.sin(u * Math.PI);
      x.save();
      x.translate(...p);
      x.rotate(f.spin + t * 0.8);
      x.lineWidth = 0.45;
      x.strokeStyle = rgba(WHITE, al);
      x.beginPath();
      for (let k = 0; k < 3; k++) {
        const q = (k * Math.PI) / 3;
        x.moveTo(-Math.cos(q) * f.size, -Math.sin(q) * f.size);
        x.lineTo(Math.cos(q) * f.size, Math.sin(q) * f.size);
      }
      x.stroke();
      x.restore();
      glow(x, gWhite, p, f.size * 1.2, al * 0.5);
    }
    x.restore();
  };
}

/** SPECTRE: LED equalizer, falling peaks and a bass pulse. */
export function createSpectrum(colors: SkinColors, sq: boolean): DrawSkin {
  const main = rgb(colors[0]),
    light = rgb(colors[1]);
  const high = shiftHue(main, -45),
    hot = mix(light, WHITE, 0.45);
  const noise = createNoise(909);
  const gMain = glowSprite(main),
    gHot = glowSprite(hot);
  const n = sq ? 48 : 40,
    LED = 5;
  const level = (i: number, t: number) => {
    const m = Math.min(i, n - i) / (n / 2); // symmetrical: lows at the top, highs at the bottom
    const beat = Math.exp(-frac(t * 1.9) * 4.5),
      snare = Math.exp(-frac(t * 0.95 + 0.5) * 6);
    const v =
      -0.22 +
      1.5 * noise((m * 31) % 8, t * 2.8 + m * 5, 2) +
      beat * 0.5 * Math.exp(-m * 3.2) +
      snare * 0.36 * Math.exp(-(((m - 0.6) / 0.2) ** 2)) -
      0.14 * m;
    return Math.max(0.08, Math.min(1, v));
  };
  const r = seeded(19);
  const notes = Array.from({ length: 10 }, () => ({ t: r(), phase: r(), speed: 0.35 + r() * 0.4 }));
  return (x, t) => {
    const beat = Math.exp(-frac(t * 1.9) * 4.5);
    x.save();
    clipPhoto(x, sq);
    band(x, sq, 1, 19, rgba(mix(main, INK, 0.9), 0.5));
    x.globalCompositeOperation = 'lighter';
    halo(x, sq, main, 2, [
      [10 + beat * 8, 0.07 + beat * 0.12],
      [5, 0.2 + beat * 0.2],
    ]);
    x.lineCap = 'butt';
    const slot = 1 / n,
      half = slot * 0.34;
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) * slot,
        v = level(i, t);
      let peak = 0;
      for (let k = 0; k < 7; k++) peak = Math.max(peak, level(i, t - k * 0.07) - k * 0.045);
      for (let k = 0; k < LED; k++) {
        const on = v * LED - k;
        const o = 4.4 + k * 2.9,
          c = mix(main, k > 2 ? high : light, k > 2 ? 0.75 : k / 8);
        x.lineWidth = 2.1;
        x.strokeStyle = rgba(on > 0 ? c : main, on > 0 ? Math.min(1, 0.5 + on * 0.6) : 0.1);
        x.beginPath();
        x.moveTo(...at(sq, u - half, o));
        x.lineTo(...at(sq, u + half, o));
        x.stroke();
      }
      const o = Math.min(18.6, 4.6 + peak * LED * 2.9);
      x.lineWidth = 1.2;
      x.strokeStyle = rgba(hot, 0.95);
      x.beginPath();
      x.moveTo(...at(sq, u - half, o));
      x.lineTo(...at(sq, u + half, o));
      x.stroke();
      if (v > 0.72) glow(x, gMain, at(sq, u, 4 + v * 13), 5.5, (v - 0.72) * 2.4);
    }
    for (const p of notes) {
      const u = frac(t * p.speed + p.phase);
      glow(x, gHot, at(sq, p.t + u * 0.03, 3 + 16 * u), 1.6 * (1.3 - u), Math.sin(u * Math.PI));
    }
    halo(x, sq, hot, 1.5, [[1.5 + beat * 1.6, 0.9]]);
    x.restore();
  };
}

/** ORBITE: a ringed planet, moons, a comet and an asteroid belt. */
export function createOrbit(colors: SkinColors, sq: boolean): DrawSkin {
  const main = rgb(colors[0]),
    light = rgb(colors[1]),
    hot = mix(light, WHITE, 0.6),
    alt = mix(shiftHue(main, 75), WHITE, 0.3);
  const gMain = glowSprite(main),
    gHot = glowSprite(hot),
    gAlt = glowSprite(alt);
  const r = seeded(420);
  const rocks = Array.from({ length: 150 }, () => ({
    t: r(),
    o: 8 + r() * 5 + (r() - 0.5) * 2,
    s: 0.35 + r() * r() * 1.5,
    a: 0.35 + r() * 0.65,
    k: r(),
  }));
  const stars = Array.from({ length: 42 }, () => ({
    t: r(),
    o: 3 + r() * 16,
    s: 0.35 + r() * 0.7,
    p: r(),
    w: 1 + r() * 2.4,
  }));
  const noise = createNoise(31);
  const base = still((x) => {
    for (let i = 0; i < 90; i++) {
      const u = i / 90;
      glow(
        x,
        i % 3 ? gMain : gAlt,
        at(sq, u, 10),
        9 + 10 * noise(u * 8, 2, 2),
        0.05 + 0.42 * noise(u * 8, 5, 3) ** 2,
      );
    }
    halo(x, sq, main, 1.8, [
      [7, 0.14],
      [1.8, 0.95],
    ]);
    x.setLineDash([0.8, 2.2]);
    halo(x, sq, light, 5.4, [[0.7, 0.55]]);
    x.setLineDash([]);
    halo(x, sq, main, 16, [[0.6, 0.5]]);
  });
  const ball = (x: Ctx, p: Point, size: number, c: Rgb, stripes: boolean) => {
    const g = x.createRadialGradient(
      p[0] - size * 0.4,
      p[1] - size * 0.45,
      size * 0.1,
      p[0],
      p[1],
      size,
    );
    g.addColorStop(0, rgba(mix(c, WHITE, 0.75), 1));
    g.addColorStop(0.45, rgba(c, 1));
    g.addColorStop(1, rgba(mix(c, INK, 0.82), 1));
    x.save();
    x.beginPath();
    x.arc(p[0], p[1], size, 0, TAU);
    x.fillStyle = g;
    x.fill();
    x.clip();
    if (stripes)
      for (let k = -2; k <= 2; k++) {
        x.fillStyle = rgba(k % 2 ? INK : light, 0.16);
        x.fillRect(p[0] - size, p[1] + k * size * 0.4, size * 2, size * 0.2);
      }
    x.restore();
  };
  return (x, t) => {
    x.save();
    clipPhoto(x, sq);
    x.drawImage(base, 0, 0, 140, 140);
    x.globalCompositeOperation = 'lighter';
    for (const s of stars)
      glow(
        x,
        gHot,
        at(sq, s.t, s.o),
        s.s * 1.7,
        0.15 + 0.6 * (0.5 + 0.5 * Math.sin(t * s.w + s.p * TAU)),
      );
    x.globalCompositeOperation = 'source-over';
    for (const k of rocks) {
      const p = at(sq, k.t + t * (0.018 + k.k * 0.012), k.o);
      x.beginPath();
      x.arc(p[0], p[1], k.s, 0, TAU);
      x.fillStyle = rgba(mix(main, k.k > 0.5 ? light : INK, 0.4), k.a);
      x.fill();
    }
    // Comet
    x.globalCompositeOperation = 'lighter';
    const c = frac(-t * 0.21);
    for (let j = 26; j >= 0; j--) {
      const u = 1 - j / 27;
      glow(
        x,
        j > 5 ? gMain : gHot,
        at(sq, c + j * 0.0068, 16 + Math.sin(j * 0.8 - t * 9) * 0.35 * (1 - u)),
        1.4 + 5.6 * u,
        0.18 + 0.55 * u * u,
      );
    }
    glow(x, gHot, at(sq, c, 16), 7, 1);
    // Small planet on the inner orbit
    const s = frac(t * 0.16 + 0.45),
      q = at(sq, s, 5.8);
    glow(x, gAlt, q, 9, 0.6);
    x.globalCompositeOperation = 'source-over';
    ball(x, q, 3.6, alt, false);
    // Large ringed planet and its moon
    const h = frac(t * 0.075),
      p = at(sq, h, 10.2);
    x.globalCompositeOperation = 'lighter';
    glow(x, gMain, p, 19, 0.8);
    x.globalCompositeOperation = 'source-over';
    const tilt = -0.5,
      half = (from: number, to: number) => {
        for (const [k, w, a] of [
          [11.4, 1.7, 0.95],
          [9.4, 0.9, 0.65],
        ] as const) {
          x.lineWidth = w;
          x.strokeStyle = rgba(mix(light, main, 0.25), a);
          x.beginPath();
          x.ellipse(p[0], p[1], k, k * 0.3, tilt, from, to);
          x.stroke();
        }
      };
    const ma = t * 1.7,
      moon: Point = [p[0] + Math.cos(ma) * 10.5, p[1] + Math.sin(ma) * 5.5];
    if (Math.sin(ma) < 0) ball(x, moon, 1.3, light, false);
    half(Math.PI, TAU);
    ball(x, p, 7, main, true);
    half(0, Math.PI);
    if (Math.sin(ma) >= 0) ball(x, moon, 1.3, light, false);
    x.restore();
  };
}

/** ENGRENAGE: a machined rack, gears turning with it, rivets, glints and sparks. */
export function createGear(colors: SkinColors, sq: boolean): DrawSkin {
  const main = rgb(colors[0]),
    light = rgb(colors[1]),
    hot = mix(light, WHITE, 0.5);
  const dark = mix(main, INK, 0.78),
    mid = mix(main, INK, 0.45);
  const gMain = glowSprite(main),
    gHot = glowSprite(hot);
  const TEETH = sq ? 48 : 40;
  const cogs = [0.125, 0.375, 0.625, 0.875].map((t) => ({ t: sq ? t - 0.125 : t }));
  const cogTeeth = 9;
  const cog = still((x) => {
    x.translate(70, 70);
    x.scale(7, 7);
    const path = (R: number, d: number) => {
      x.beginPath();
      for (let i = 0; i < cogTeeth; i++)
        for (const [f, h] of [
          [-0.3, 0],
          [-0.17, 1],
          [0.17, 1],
          [0.3, 0],
        ] as const) {
          const a = ((i + f) / cogTeeth) * TAU;
          x.lineTo(Math.cos(a) * (R + d * h), Math.sin(a) * (R + d * h));
        }
      x.closePath();
    };
    path(6.2, 2.2);
    x.lineWidth = 1;
    x.strokeStyle = rgba(INK, 1);
    x.stroke();
    const g = x.createLinearGradient(-6, -8, 6, 8);
    g.addColorStop(0, rgba(mix(main, light, 0.65), 1));
    g.addColorStop(0.45, rgba(main, 1));
    g.addColorStop(1, rgba(dark, 1));
    x.fillStyle = g;
    x.fill();
    x.beginPath();
    x.arc(0, 0, 4.7, 0, TAU);
    x.fillStyle = rgba(dark, 1);
    x.fill();
    x.strokeStyle = rgba(main, 1);
    x.lineWidth = 1.5;
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU;
      x.beginPath();
      x.moveTo(0, 0);
      x.lineTo(Math.cos(a) * 4.8, Math.sin(a) * 4.8);
      x.stroke();
    }
    x.beginPath();
    x.arc(0, 0, 1.9, 0, TAU);
    x.fillStyle = rgba(mix(main, light, 0.5), 1);
    x.fill();
    x.beginPath();
    x.arc(0, 0, 0.8, 0, TAU);
    x.fillStyle = rgba(INK, 1);
    x.fill();
  });
  const rail = still((x) => {
    halo(x, sq, main, 8, [
      [22, 0.05],
      [15, 0.07],
    ]);
    band(x, sq, 0.6, 4.8, rgba(INK, 1));
    band(x, sq, 1, 4.8, rgba(mid, 1));
    band(x, sq, 1.4, 2.4, rgba(mix(main, light, 0.4), 0.9));

    for (let i = 0; i < 32; i++) {
      const p = at(sq, (i + 0.5) / 32, 3);
      x.beginPath();
      x.arc(p[0], p[1], 0.85, 0, TAU);
      x.fillStyle = rgba(INK, 0.9);
      x.fill();
      x.beginPath();
      x.arc(p[0] - 0.2, p[1] - 0.25, 0.4, 0, TAU);
      x.fillStyle = rgba(light, 0.9);
      x.fill();
    }
  });
  return (x, t) => {
    const move = t * 0.016;
    x.save();
    clipPhoto(x, sq);
    // Rack teeth, lit by the rotating glint
    const shineAt = frac(t * 0.14);
    for (let i = 0; i < TEETH; i++) {
      const u = i / TEETH + move,
        w = 0.31 / TEETH;
      const d = frac(shineAt - u + 0.5) - 0.5,
        s = Math.exp(-d * d * 160);
      const side = Math.floor(frac(u) * 4),
        a = sq ? (side - 1) * (Math.PI / 2) : u * TAU - Math.PI / 2;
      const foot = at(sq, u, 4.4),
        half = sq ? w * 436 : w * TAU * 54.4;
      const pt = (along: number, up: number): Point => [
        foot[0] + Math.cos(a) * up - Math.sin(a) * along,
        foot[1] + Math.sin(a) * up + Math.cos(a) * along,
      ];
      x.beginPath();
      x.moveTo(...pt(-half, -0.6));
      x.lineTo(...pt(-half * 0.55, 6.6));
      x.lineTo(...pt(half * 0.55, 6.6));
      x.lineTo(...pt(half, -0.6));
      x.closePath();
      x.lineWidth = 1;
      x.strokeStyle = rgba(INK, 1);
      x.stroke();
      x.fillStyle = rgba(mix(mix(main, mid, 0.35), hot, s * 0.85), 1);
      x.fill();
      x.lineWidth = 0.7;
      x.strokeStyle = rgba(mix(main, light, 0.5 + s * 0.5), 0.9);
      x.beginPath();
      x.moveTo(...pt(-half * 0.55, 6.4));
      x.lineTo(...pt(half * 0.55, 6.4));
      x.stroke();
    }
    x.drawImage(rail, 0, 0, 140, 140);
    x.globalCompositeOperation = 'lighter';
    for (let j = 0; j < 22; j++) {
      const f = 1 - Math.abs(j - 11) / 11;
      x.lineWidth = 2.4;
      x.strokeStyle = rgba(hot, 0.6 * f * f);
      arc(x, sq, shineAt + (j - 11) * 0.006, shineAt + (j - 10) * 0.006, 2.6);
      x.stroke();
    }
    // Sparks at the contact point
    cogs.forEach((c, k) => {
      for (let i = 0; i < 9; i++) {
        const u = frac(t * 1.5 + i / 9 + k * 0.23),
          r = seeded(Math.floor(t * 1.5 + i / 9 + k * 0.23) * 57 + i * 13 + k);
        r();
        r();
        glow(
          x,
          gHot,
          at(sq, c.t + 0.016 + u * (0.02 + r() * 0.05), 6 + u * (3 + r() * 10)),
          1.3 * (1.2 - u),
          (1 - u) * 1.1,
        );
      }
    });
    x.restore();
    // Pignons
    for (const c of cogs) {
      const p = at(sq, c.t, sq ? 9 : 9.8);
      x.globalCompositeOperation = 'lighter';
      glow(x, gMain, p, 13, 0.4);
      x.globalCompositeOperation = 'source-over';
      x.save();
      x.translate(...p);
      x.rotate(facing(sq, c.t) - (move * TEETH * TAU) / cogTeeth);
      x.drawImage(cog, -10, -10, 20, 20);
      x.restore();
    }
    x.save();
    clipPhoto(x, sq);
    x.globalCompositeOperation = 'lighter';
    halo(x, sq, main, 0.8, [
      [3.5, 0.3],
      [1.2, 0.9],
    ]);
    x.restore();
  };
}

/** PIXELS: 8-bit fire in a grid, with power-ups and pixels flying off. */
export function createPixels(colors: SkinColors, sq: boolean): DrawSkin {
  const main = rgb(colors[0]),
    light = rgb(colors[1]);
  const ramp: Rgb[] = [
    mix(main, INK, 0.72),
    mix(main, INK, 0.42),
    shiftHue(main, -14),
    main,
    mix(main, light, 0.6),
    light,
    WHITE,
  ];
  const noise = createNoise(808);
  const S = 3.5,
    cells: { x: number; y: number; t: number; o: number; j: number }[] = [];
  const r = seeded(88);
  for (let gy = 0; gy < 40; gy++)
    for (let gx = 0; gx < 40; gx++) {
      const cx = (gx + 0.5) * S - 70,
        cy = (gy + 0.5) * S - 70;
      const o = (sq ? Math.max(Math.abs(cx), Math.abs(cy)) : Math.hypot(cx, cy)) - 50;
      if (o < (sq ? 0.5 : 1.2) || o > 19.8) continue;
      cells.push({ x: gx * S, y: gy * S, t: frac(Math.atan2(cy, cx) / TAU + 0.25), o, j: r() });
    }
  const gMain = glowSprite(main);
  const embers = Array.from({ length: 16 }, () => ({
    t: r(),
    phase: r(),
    speed: 0.3 + r() * 0.45,
    drift: (r() - 0.5) * 0.06,
  }));
  const ICONS = ['0110111111110110', '0100111001001110', '1111100110011111', '0110100110010110'];
  const snap = (v: number) => Math.round(v / S) * S;
  return (x, time) => {
    const t = Math.floor(time * 14) / 14; // cadence 8 bits
    x.save();
    clipPhoto(x, sq);
    x.globalCompositeOperation = 'lighter';
    halo(x, sq, main, 3, [
      [20, 0.06],
      [10, 0.1],
    ]);
    x.globalCompositeOperation = 'source-over';
    for (const c of cells) {
      const v =
        noise(c.t * 8, c.o * 0.09 - t * 1.25, 2) * 1.9 +
        0.02 -
        c.o / 18 -
        Math.max(0, c.o - 13) / 12 +
        (c.j - 0.5) * 0.16;
      const k = Math.max(Math.floor(v * 7.4), c.o < 4.5 ? 4 : 0); // steady embers against the photo
      if (k < 1) continue;
      x.fillStyle = rgba(ramp[Math.min(6, k - 1)]!, 1);
      x.fillRect(c.x + 0.25, c.y + 0.25, S - 0.5, S - 0.5);
    }
    for (const e of embers) {
      const u = frac(t * e.speed + e.phase),
        p = at(sq, e.t + e.drift * u, 6 + 13 * u);
      x.fillStyle = rgba(ramp[Math.max(1, 6 - Math.floor(u * 5))]!, u > 0.85 ? 0.4 : 1);
      x.fillRect(snap(p[0] - 1) + 0.4, snap(p[1] - 1) + 0.4, S - 0.8, S - 0.8);
    }
    // Power-ups going around
    for (let k = 0; k < 3; k++) {
      const p = at(sq, frac(time * 0.06 + k / 3), 12),
        ox = Math.round(p[0] / 1.75) * 1.75 - 5,
        oy = Math.round(p[1] / 1.75) * 1.75 - 5;
      x.globalCompositeOperation = 'lighter';
      glow(x, gMain, p, 14, 0.7);
      x.globalCompositeOperation = 'source-over';
      const blink = frac(t * 1.5 + k / 3) < 0.5,
        icon = ICONS[k]!;
      for (let i = 0; i < 16; i++) {
        const px = ox + (i % 4) * 2.5,
          py = oy + Math.floor(i / 4) * 2.5;
        if (icon[i] === '1') {
          x.fillStyle = rgba(INK, 1);
          x.fillRect(px - 0.9, py - 0.9, 4.3, 4.3);
        }
      }
      for (let i = 0; i < 16; i++)
        if (icon[i] === '1') {
          x.fillStyle = rgba(blink ? WHITE : light, 1);
          x.fillRect(ox + (i % 4) * 2.5, oy + Math.floor(i / 4) * 2.5, 2.5, 2.5);
        }
    }
    x.restore();
  };
}

/** DANGER: a worn industrial barrier, sweeping beacons and alarm lights. */
export function createHazard(colors: SkinColors, sq: boolean): DrawSkin {
  const main = rgb(colors[0]),
    light = rgb(colors[1]),
    hot = mix(light, WHITE, 0.5);
  const gMain = glowSprite(main),
    gHot = glowSprite(hot);
  const r = seeded(112);
  const N = sq ? 28 : 24;
  const wear = still((x) => {
    for (let i = 0; i < 230; i++) {
      const p = at(sq, r(), 3.5 + r() * 11),
        s = r() * r() * 1.3;
      x.fillStyle = rgba(INK, 0.25 + r() * 0.5);
      x.fillRect(p[0], p[1], s * (1 + r() * 2), s);
    }
    for (let i = 0; i < 26; i++) {
      const t = r(),
        o = 4 + r() * 10;
      x.lineWidth = 0.35;
      x.strokeStyle = rgba(light, 0.45);
      x.beginPath();
      x.moveTo(...at(sq, t, o));
      x.lineTo(...at(sq, t + 0.006 + r() * 0.015, o + (r() - 0.5) * 3));
      x.stroke();
    }
    // Shading: light toward the photo, dark toward the outside
    for (const [o, w, c, a] of [
      [4, 1.6, WHITE, 0.16],
      [13.6, 2.4, INK, 0.5],
      [11.6, 2, INK, 0.2],
    ] as [number, number, Rgb, number][]) {
      x.lineWidth = w;
      x.strokeStyle = rgba(c, a);
      ring(x, sq, o);
      x.stroke();
    }
    band(x, sq, 0.8, 3, rgba(mix(main, INK, 0.82), 1));
    band(x, sq, 14.6, 17.2, rgba(mix(main, INK, 0.82), 1));
    halo(x, sq, mix(main, light, 0.3), 3, [[0.8, 0.95]]);
    halo(x, sq, main, 14.6, [[0.8, 0.8]]);
    halo(x, sq, main, 17.2, [[0.6, 0.5]]);
    for (let i = 0; i < 24; i++) {
      const p = at(sq, (i + 0.5) / 24, 15.9);
      x.beginPath();
      x.arc(p[0], p[1], 0.9, 0, TAU);
      x.fillStyle = rgba(mix(main, light, 0.3), 0.9);
      x.fill();
      x.beginPath();
      x.arc(p[0] + 0.15, p[1] + 0.2, 0.5, 0, TAU);
      x.fillStyle = rgba(INK, 0.8);
      x.fill();
    }
  });
  const lamps = [0.125, 0.375, 0.625, 0.875];
  return (x, t) => {
    const beams = [frac(t * 0.34), frac(t * 0.34 + 0.5)];
    x.save();
    clipPhoto(x, sq);
    x.globalCompositeOperation = 'lighter';
    halo(x, sq, main, 9, [[21, 0.07]]);
    x.globalCompositeOperation = 'source-over';
    band(x, sq, 2, 15, rgba(INK, 1));
    for (let i = 0; i < N; i++) {
      const u = i / N + t * 0.012,
        w = 0.25 / N,
        lean = 0.42 / N;
      const near = Math.max(
        ...beams.map((b) => {
          const d = frac(b - u + 0.5) - 0.5;
          return Math.exp(-d * d * 260);
        }),
      );
      x.beginPath();
      for (const [a, o] of [
        [-w - lean, 3],
        [w - lean, 3],
      ] as const)
        x.lineTo(...at(sq, u + a, o));
      for (let k = 0; k <= 4; k++)
        x.lineTo(...at(sq, u + w - lean + (2 * lean * k) / 4, 3 + (11.6 * k) / 4));
      for (let k = 4; k >= 0; k--)
        x.lineTo(...at(sq, u - w - lean + (2 * lean * k) / 4, 3 + (11.6 * k) / 4));
      x.fillStyle = rgba(mix(mix(main, INK, 0.16), hot, near * 0.75), 1);
      x.fill();
    }
    x.drawImage(wear, 0, 0, 140, 140);
    x.globalCompositeOperation = 'lighter';
    for (const b of beams) {
      for (let j = -14; j <= 14; j++) {
        const f = 1 - Math.abs(j) / 15;
        x.lineWidth = 2.6;
        x.strokeStyle = rgba(mix(main, light, f), 0.26 * f * f);
        x.beginPath();
        x.moveTo(...at(sq, b + j * 0.0052, 1.5));
        x.lineTo(...at(sq, b + j * 0.0052, 19));
        x.stroke();
      }
      glow(x, gMain, at(sq, b, 9), 17, 0.65);
      glow(x, gHot, at(sq, b, 9), 7, 0.7);
    }
    halo(x, sq, main, 1.2, [
      [4, 0.3],
      [1.3, 1],
    ]);
    x.restore();
    // Warning lights: two by two, alternating
    lamps.forEach((u, k) => {
      const p = at(sq, u, 9),
        c = frac(t * 1.1 + (k % 2) * 0.5),
        on = c < 0.12 ? c / 0.12 : c < 0.42 ? 1 : Math.max(0, 1 - (c - 0.42) / 0.2);
      x.beginPath();
      x.arc(p[0], p[1], 6, 0, TAU);
      x.fillStyle = rgba(INK, 1);
      x.fill();
      x.lineWidth = 1.1;
      x.strokeStyle = rgba(mix(main, light, 0.3), 1);
      x.stroke();
      x.beginPath();
      x.arc(p[0], p[1], 3.8, 0, TAU);
      x.fillStyle = rgba(mix(mix(main, INK, 0.65), light, on), 1);
      x.fill();
      x.beginPath();
      x.arc(p[0] - 1.2, p[1] - 1.3, 1, 0, TAU);
      x.fillStyle = rgba(WHITE, 0.35 + on * 0.5);
      x.fill();
      x.globalCompositeOperation = 'lighter';
      glow(x, gMain, p, 17, on * 0.85);
      glow(x, gHot, p, 6.5, on * 0.85);
      x.globalCompositeOperation = 'source-over';
    });
  };
}
