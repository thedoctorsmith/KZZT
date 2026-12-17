import {
  createCanvas,
  createNoise,
  drawScroll,
  glowSprite,
  mix,
  rgba,
  scrollTexture,
  seeded,
  shiftHue,
  step,
  verticalGradient,
  type Ctx,
  type DrawSkin,
  type Point,
  type Rgb,
} from '../skinDraw';

// Scenes drawn frame by frame. Frame of reference: 480 wide, `h` high, the important motif is on the right.
type Scene = (main: Rgb, light: Rgb, h: number) => DrawSkin;
const WHITE: Rgb = [255, 255, 255];
const list = <T>(n: number, make: (i: number) => T) => Array.from({ length: n }, (_, i) => make(i));

/** A rippling network of connected dots. */
export const constellation: Scene = (main, light, h) => {
  const r = seeded(88);
  const glow = glowSprite(light);
  const rows = Math.max(3, Math.round(h / 17));
  const REACH = 56;
  const stars = list(15 * rows, (n) => {
    const i = Math.floor(n / rows);
    const j = n % rows;
    return {
      x: 70 + (i + 0.15 + r() * 0.7) * 29,
      y: ((j + 0.1 + r() * 0.8) * h) / rows,
      z: 0.3 + r() * r() * 0.7,
      a: r() * 6.3,
      b: r() * 6.3,
      u: 0.35 + r() * 0.5,
      w: 0.3 + r() * 0.5,
    };
  });
  return (x, t) => {
    const p = stars.map((s) => ({
      x: s.x + Math.sin(t * s.u + s.a) * 11 + Math.sin(t * 0.45 + s.y * 0.05) * 7 * s.z,
      y: s.y + Math.cos(t * s.w + s.b) * 8 + Math.sin(t * 0.7 + s.x * 0.028) * 6,
      z: s.z,
    }));
    x.lineWidth = 0.8;
    p.forEach((a, i) => {
      for (let j = i + 1; j < p.length; j++) {
        const b = p[j]!;
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d > REACH) continue;
        const k = 1 - d / REACH;
        x.strokeStyle = rgba(main, k * (0.25 + 0.3 * (a.z + b.z)));
        x.beginPath();
        x.moveTo(a.x, a.y);
        x.lineTo(b.x, b.y);
        x.stroke();
        // A pulse travels along some of the links
        if ((i * 7 + j * 13) % 17 === 0) {
          const u = (t * 0.45 + i * 0.37 + j * 0.61) % 1;
          x.globalAlpha = Math.sin(u * Math.PI) * k;
          x.drawImage(glow, a.x + (b.x - a.x) * u - 4, a.y + (b.y - a.y) * u - 4, 8, 8);
          x.globalAlpha = 1;
        }
      }
    });
    for (const s of p) {
      const R = 0.7 + s.z * 1.7;
      x.globalAlpha = 0.3 + s.z * 0.6;
      x.drawImage(glow, s.x - R * 3.4, s.y - R * 3.4, R * 6.8, R * 6.8);
      x.globalAlpha = 1;
      x.fillStyle = rgba(mix(main, light, s.z), 0.95);
      x.beginPath();
      x.arc(s.x, s.y, R, 0, 7);
      x.fill();
    }
  };
};

/** Storm on three planes: blurred lightning in the distance, clouds between the planes, rain in front. */
export const storm: Scene = (main, light, h) => {
  const n = createNoise(31);
  const dark = mix(main, [14, 18, 34], 0.72);
  const clouds = (scale: number, shift: number) =>
    scrollTexture(256, 64, (u, v) => {
      const density = step(0.34, 0.72, n(u * 8, v * scale + shift, 5) + (1 - v) * 0.22 - 0.1);
      const lit = step(0.45, 0.8, n(u * 8 + 0.12, v * scale + shift + 0.16, 4));
      return [...mix([13, 16, 28], dark, lit), 255 * density * (1 - v * 0.55)];
    });
  const far = clouds(2.2, 3);
  const near = clouds(3.4, 20);

  /** Fractal lightning: it thins out toward the bottom, its branches are thinner. */
  const bolt = (seed: number, width: number, blur: number, power: number): HTMLCanvasElement => {
    const { canvas, ctx } = createCanvas(400, h * 2);
    ctx.scale(2, 2);
    const r = seeded(seed);
    const segments: { a: Point; b: Point; w: number }[] = [];
    const trace = (from: Point, to: Point, w: number, level: number) => {
      let points: Point[] = [from, to];
      let amp = Math.hypot(to[0] - from[0], to[1] - from[1]) * 0.2;
      while (amp > 1.1) {
        const next: Point[] = [points[0]!];
        for (let i = 1; i < points.length; i++) {
          const a = points[i - 1]!;
          const b = points[i]!;
          next.push(
            [
              (a[0] + b[0]) / 2 + (r() - 0.5) * amp * 1.5,
              (a[1] + b[1]) / 2 + (r() - 0.5) * amp * 0.6,
            ],
            b,
          );
        }
        points = next;
        amp *= 0.54;
      }
      points.forEach((b, i) => {
        if (i === 0) return;
        const k = 1 - (i / points.length) * 0.72;
        segments.push({ a: points[i - 1]!, b, w: w * k });
        if (level < 2 && r() < 0.3 / (points.length / 14)) {
          const side = r() < 0.5 ? -1 : 1;
          const len = ((0.25 + r() * 0.45) * h * (1 - (i / points.length) * 0.6)) / (level + 1);
          trace(b, [b[0] + side * len * (0.4 + r() * 0.6), b[1] + len], w * k * 0.5, level + 1);
        }
      });
    };
    trace([100, -4], [100 + (r() - 0.5) * 50, h * (0.75 + r() * 0.35)], width, 0);
    const pass = (scale: number, alpha: number, color: Rgb, glow: number) => {
      ctx.strokeStyle = rgba(color, Math.min(1, alpha));
      ctx.shadowColor = rgba(main, 1);
      ctx.shadowBlur = glow * 2;
      ctx.lineCap = alpha < 0.6 ? 'butt' : 'round';
      for (const s of segments) {
        ctx.lineWidth = s.w * scale;
        ctx.beginPath();
        ctx.moveTo(...s.a);
        ctx.lineTo(...s.b);
        ctx.stroke();
      }
    };
    pass(5, 0.05 * power, main, 0);
    pass(2.4, 0.22 * power, main, blur * 2.2);
    pass(1, 0.95 * power, light, blur);
    if (blur < 5) return canvas;
    // Out of focus: scaled down, then enlarged when drawn
    const soft = createCanvas(90, Math.ceil(h * 0.45));
    soft.ctx.drawImage(canvas, 0, 0, soft.canvas.width, soft.canvas.height);
    return soft.canvas;
  };
  const bolts = [
    { img: bolt(5, 0.7, 5, 1.3), x: 150, z: 0.25, period: 1.9, delay: 0.1 },
    { img: bolt(12, 0.8, 5, 1.4), x: 262, z: 0.3, period: 2.3, delay: 1.4 },
    { img: bolt(23, 0.7, 5, 1.3), x: 435, z: 0.25, period: 1.7, delay: 0.9 },
    { img: bolt(37, 1.2, 3, 1), x: 205, z: 0.6, period: 2.7, delay: 0.6 },
    { img: bolt(41, 1.4, 3, 1), x: 395, z: 0.7, period: 3.1, delay: 2.4 },
    { img: bolt(58, 2.4, 4, 1), x: 320, z: 1, period: 3.7, delay: 0.35 },
  ];
  const r = seeded(6);
  const drops = list(70, () => ({ x: r() * 520, y: r() * (h + 30), z: r() }));
  const glow = glowSprite(main);
  /** Rise, rebound, then afterglow. */
  const power = (t: number) => {
    if (t > 1.5) return 0;
    if (t < 0.05) return t / 0.05;
    if (t < 0.14) return 1 - ((t - 0.05) / 0.09) * 0.65;
    if (t < 0.2) return 0.35 + ((t - 0.14) / 0.06) * 0.65;
    return Math.max(0, 1 - (t - 0.2) / 1.3) ** 1.5;
  };
  return (x, t) => {
    x.fillStyle = verticalGradient(
      x,
      0,
      h,
      rgba(mix(main, [9, 12, 24], 0.86), 0.9),
      rgba(mix(main, [14, 20, 36], 0.75), 0.5),
    );
    x.fillRect(0, 0, 480, h);
    const strike = (from: number, to: number) => {
      x.globalCompositeOperation = 'lighter';
      for (const b of bolts.slice(from, to)) {
        const f = power((t + b.delay) % b.period);
        if (!f) continue;
        const R = 60 + b.z * 130;
        x.globalAlpha = f * (0.25 + b.z * 0.4);
        x.drawImage(glow, b.x - R, -R * 0.8, R * 2, R * 1.6);
        x.globalAlpha = f;
        x.drawImage(b.img, b.x - 100, 0, 200, h);
      }
      x.globalCompositeOperation = 'source-over';
    };
    strike(0, 3);
    x.globalAlpha = 0.8;
    drawScroll(x, far, t * 5, h * 1.05, 480);
    strike(3, 5);
    x.globalAlpha = 0.85;
    drawScroll(x, near, t * 13, h * 0.8, 640);
    strike(5, 6);
    x.globalCompositeOperation = 'lighter';
    x.strokeStyle = rgba(light, 1);
    x.lineCap = 'butt';
    for (const d of drops) {
      const v = 90 + d.z * 190;
      const y = ((d.y + t * v) % (h + 30)) - 15;
      const raw = (d.x - t * v * 0.22) % 520;
      const px = raw < 0 ? raw + 520 : raw;
      const len = 4 + d.z * 13;
      x.globalAlpha = 0.07 + d.z * d.z * 0.3;
      x.lineWidth = 0.4 + d.z * 0.8;
      x.beginPath();
      x.moveTo(px, y);
      x.lineTo(px - len * 0.22, y + len);
      x.stroke();
    }
    x.globalAlpha = 1;
    x.globalCompositeOperation = 'source-over';
  };
};

/** Three-tone nebula, dust veins and stars. */
export const nebula: Scene = (main, light, h) => {
  const n = createNoise(9);
  const cool = mix(shiftHue(main, -48), [70, 110, 255], 0.25);
  const warm = shiftHue(main, 38);
  const layer = (scale: number, shift: number, threshold: number) =>
    scrollTexture(360, 90, (u, v) => {
      const bend = n(u * 8, v * scale + shift, 3);
      const body = n(u * 8 + bend * 0.9, v * scale + shift + bend * 1.4, 6);
      const tone = n(u * 8 + 3, v * scale * 0.7 + shift + 30, 3);
      const dust = 1 - 0.75 * step(0.5, 0.62, n(u * 8 + 1.5, v * scale * 1.3 + shift + 45, 5));
      const tint =
        tone < 0.5
          ? mix(cool, main, step(0.32, 0.5, tone))
          : mix(main, warm, step(0.5, 0.66, tone));
      const edge = step(0, 0.16, v) * step(0, 0.16, 1 - v);
      return [
        ...mix(tint, [255, 238, 248], step(0.62, 0.86, body) * 0.6),
        255 * step(threshold, 0.78, body) * dust * (0.45 + 0.55 * edge),
      ];
    });
  const back = layer(2, 2, 0.3);
  const front = layer(3.1, 14, 0.44);
  const r = seeded(61);
  const stars = list(80, () => ({
    x: r() * 480,
    y: r() * h,
    z: r() ** 4,
    a: r() * 6.3,
    c: r() < 0.25 ? warm : r() < 0.4 ? cool : WHITE,
  }));
  const starGlow = glowSprite(mix(light, WHITE, 0.7));
  const warmGlow = glowSprite(warm);
  const coolGlow = glowSprite(cool);
  return (x, t) => {
    x.fillStyle = rgba(mix(main, [8, 8, 20], 0.9), 0.75);
    x.fillRect(0, 0, 480, h);
    x.globalAlpha = 0.95;
    drawScroll(x, back, t * 6, h * 1.1, 520);
    x.globalCompositeOperation = 'lighter';
    x.globalAlpha = 0.5 + 0.2 * Math.sin(t * 0.8);
    x.drawImage(warmGlow, 220 + Math.sin(t * 0.3) * 20, h * 0.35 - 70, 220, 140);
    x.globalAlpha = 0.45 + 0.2 * Math.cos(t * 0.6);
    x.drawImage(coolGlow, 100 + Math.cos(t * 0.25) * 18, h * 0.65 - 65, 200, 130);
    x.globalAlpha = 0.55 + 0.15 * Math.sin(t * 0.5);
    drawScroll(x, front, -t * 9, h, 600);
    for (const s of stars) {
      const R = 0.4 + s.z * 1.8;
      x.globalAlpha = 0.35 + 0.6 * (0.5 + 0.5 * Math.sin(t * (1 + s.z * 2) + s.a));
      x.fillStyle = rgba(s.c, 1);
      x.beginPath();
      x.arc(s.x, s.y, R, 0, 7);
      x.fill();
      if (s.z > 0.5) {
        x.drawImage(starGlow, s.x - R * 5, s.y - R * 5, R * 10, R * 10);
        x.fillRect(s.x - R * 5, s.y - 0.25, R * 10, 0.5);
        x.fillRect(s.x - 0.25, s.y - R * 5, 0.5, R * 10);
      }
    }
    x.globalAlpha = 1;
    x.globalCompositeOperation = 'source-over';
  };
};

/** Blizzard: gusts, wind-stretched flakes, snowdrifts. */
export const blizzard: Scene = (main, light, h) => {
  const n = createNoise(50);
  const mist = scrollTexture(256, 64, (u, v) => {
    const b = n(u * 8 + v * 0.9, v * 5 + 3, 5);
    return [...mix(main, light, step(0.4, 0.7, b)), 255 * step(0.4, 0.85, b) * 0.75];
  });
  const r = seeded(19);
  const glow = glowSprite(light);
  const W = 540;
  const flakes = list(250, (i) => {
    const z = i < 130 ? r() * 0.4 : i < 236 ? 0.4 + r() * 0.35 : 0.8 + r() * 0.2;
    return { x: r() * W, y: r() * (h + 24), z, a: r() * 6.3, w: 1 + r() * 2.2 };
  }).sort((a, b) => a.z - b.z);
  const drift = (base: number, amp: number, phase: number) =>
    list(61, (k): Point => [
      k * 8,
      h - base - amp * Math.sin(k * 0.104 + phase) - amp * 0.5 * Math.sin(k * 0.248 + phase * 2),
    ]);
  const drifts: [Point[], number][] = [
    [drift(h * 0.1, h * 0.06, 1), 0.28],
    [drift(h * 0.04, h * 0.05, 3.4), 0.6],
  ];
  return (x, t) => {
    x.fillStyle = verticalGradient(
      x,
      0,
      h,
      rgba(mix(main, [10, 18, 38], 0.82), 0.85),
      rgba(mix(main, [30, 48, 78], 0.6), 0.75),
    );
    x.fillRect(0, 0, 480, h);
    const travel = t + 1.1 * Math.sin(t * 0.9) + 0.45 * Math.sin(t * 2.3 + 1);
    const wind = 1 + 0.99 * Math.cos(t * 0.9) + 1.03 * Math.cos(t * 2.3 + 1);
    x.globalAlpha = 0.26;
    drawScroll(x, mist, travel * 55, h * 1.1, 620);
    x.lineCap = 'round';
    for (const f of flakes) {
      const v = 30 + f.z * f.z * 210;
      const rawX = f.x - travel * v + Math.sin(t * f.w + f.a) * 5 * f.z;
      const px = (((rawX % W) + W) % W) - 30;
      const rawY = f.y + t * (7 + f.z * 26) + Math.sin(t * f.w * 0.8 + f.a) * (3 + f.z * 5);
      const py = (((rawY % (h + 24)) + (h + 24)) % (h + 24)) - 12;
      if (f.z > 0.8) {
        // Very close: foreground blur
        const R = 5 + (f.z - 0.8) * 26;
        x.globalAlpha = 0.3;
        x.drawImage(glow, px - R * 1.7, py - R * 0.8, R * 3.4, R * 1.6);
      } else if (f.z > 0.4) {
        const R = 0.7 + (f.z - 0.4) * 3;
        const len = R * 0.5 + Math.max(0, wind) * f.z * 7;
        const slope = (7 + f.z * 26) / (v * Math.max(0.4, wind) + 20);
        x.globalAlpha = 0.5 + f.z * 0.5;
        x.strokeStyle = rgba(light, 1);
        x.lineWidth = R;
        x.beginPath();
        x.moveTo(px, py);
        x.lineTo(px + len, py - len * slope);
        x.stroke();
      } else {
        x.globalAlpha = 0.25 + f.z;
        x.fillStyle = rgba(main, 1);
        x.fillRect(px, py, 0.8 + f.z * 1.6, 0.7 + f.z);
      }
    }
    x.globalAlpha = 0.2;
    drawScroll(x, mist, travel * 170 + 90, h * 1.2, 900);
    x.globalAlpha = 1;
    for (const [points, alpha] of drifts) {
      x.fillStyle = verticalGradient(x, h * 0.75, h, rgba(light, alpha), rgba(main, alpha * 0.5));
      x.beginPath();
      x.moveTo(0, h);
      points.forEach((p) => x.lineTo(...p));
      x.lineTo(480, h);
      x.fill();
    }
  };
};

let fireField: Float32Array | null = null;
/** 128 x 128 noise that tiles in both directions, read on every frame by the fire. */
function getFireField(): Float32Array {
  if (fireField) return fireField;
  const n = createNoise(70);
  fireField = new Float32Array(128 * 128);
  for (let j = 0; j < 128; j++) {
    for (let i = 0; i < 128; i++) {
      const k = j / 128;
      fireField[j * 128 + i] = n(i / 16, j / 16 + 8) * (1 - k) + n(i / 16, j / 16) * k;
    }
  }
  return fireField;
}

/** Fire, embers and sparks. */
export const embers: Scene = (main, _light, h) => {
  const W = 160;
  const H = Math.max(24, Math.round(h / 3));
  const fire = createCanvas(W, H);
  const pixels = fire.ctx.createImageData(W, H);
  const field = getFireField();
  const bright = mix(main, [255, 226, 120], 0.6);
  const white: Rgb = [255, 248, 220];
  const deep = mix(shiftHue(main, -18), [70, 6, 0], 0.45);
  const palette = list(256, (i) => {
    const k = i / 255;
    if (k < 0.35) return mix([24, 4, 2], deep, k / 0.35);
    if (k < 0.62) return mix(deep, main, (k - 0.35) / 0.27);
    if (k < 0.85) return mix(main, bright, (k - 0.62) / 0.23);
    return mix(bright, white, (k - 0.85) / 0.15);
  });
  const n = createNoise(44);
  const smoke = scrollTexture(192, 48, (u, v) => [
    ...mix([20, 14, 14], main, 0.16 + 0.14 * v),
    255 * step(0.42, 0.8, n(u * 8, v * 4 + 7, 5)) * 0.7,
  ]);
  const r = seeded(52);
  const sparks = list(64, (i) => {
    const z = i < 52 ? r() * 0.6 : 0.75 + r() * 0.25;
    return {
      x: 40 + r() * 450,
      v: 0.16 + r() * 0.3,
      o: r(),
      z,
      a: r() * 6.3,
      w: 0.8 + r() * 2,
      g: 14 + r() * 30,
    };
  });
  const coals = list(54, () => ({
    x: r() * 490,
    y: h - r() * h * 0.07,
    R: 3 + r() * 8,
    a: r() * 6.3,
    w: 0.6 + r() * 2,
  }));
  const glow = glowSprite(main);
  const brightGlow = glowSprite(bright);
  const sparkAt = (p: (typeof sparks)[number], u: number, t: number): Point => [
    p.x -
      u * 34 +
      Math.sin(u * 5 + p.a + t * 0.25 * p.w) * p.g * u +
      Math.sin(u * 13 + p.a * 2) * 5,
    h + 6 - u * (h + 22),
  ];
  const burn = (t: number) => {
    for (let j = 0; j < H; j++) {
      const v = 1 - j / (H - 1);
      for (let i = 0; i < W; i++) {
        // Two noises rising at different speeds, thinned out with height
        const a =
          field[
            (((j * 1.5 + t * 46) & 127) << 7) + ((i + Math.sin(t * 1.1 + j * 0.16) * 4 + 256) & 127)
          ]!;
        const b = field[(((j * 2.6 + t * 83) & 127) << 7) + ((i * 2.1 + 40) & 127)]!;
        const wide = field[((t * 5) & 127) * 128 + ((i * 0.8) & 127)]!;
        const heat = (a * 0.62 + b * 0.5) * 1.25 - 0.12 - v * (1.75 - wide * 1.5);
        const k = Math.min(1, Math.max(0, heat) * 1.25);
        const o = (j * W + i) * 4;
        const c = palette[(k * 255) | 0]!;
        pixels.data[o] = c[0];
        pixels.data[o + 1] = c[1];
        pixels.data[o + 2] = c[2];
        pixels.data[o + 3] = k < 0.06 ? 0 : Math.min(255, (k - 0.06) * 620);
      }
    }
    fire.ctx.putImageData(pixels, 0, 0);
  };
  return (x, t) => {
    x.fillStyle = verticalGradient(
      x,
      0,
      h,
      rgba([16, 10, 14], 0.8),
      rgba(mix(main, [30, 6, 2], 0.7), 0.85),
    );
    x.fillRect(0, 0, 480, h);
    x.globalAlpha = 0.55;
    drawScroll(x, smoke, t * 11, h, 620);
    burn(t);
    x.globalCompositeOperation = 'lighter';
    x.globalAlpha = 0.4 + 0.06 * Math.sin(t * 7) + 0.05 * Math.sin(t * 11.3);
    x.drawImage(glow, 60, h * 0.35, 460, h * 1.5);
    x.globalAlpha = 0.9;
    x.drawImage(fire.canvas, 0, 0, 480, h * 1.02);
    for (const c of coals) {
      x.globalAlpha = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(t * c.w + c.a));
      x.drawImage(brightGlow, c.x - c.R * 1.6, c.y - c.R * 0.7, c.R * 3.2, c.R * 1.5);
    }
    // Sparks: they cool as they rise, the closest ones are blurred
    x.lineCap = 'round';
    for (const p of sparks) {
      const u = (t * p.v * (0.6 + p.z * 0.6) + p.o) % 1;
      const k =
        Math.sin(Math.min(1, u * 1.15) * Math.PI) * (0.75 + 0.25 * Math.sin(t * 9 + p.a * 5));
      if (k <= 0) continue;
      const here = sparkAt(p, u, t);
      if (p.z > 0.7) {
        const R = 3 + (p.z - 0.7) * 22;
        x.globalAlpha = k * 0.3;
        x.drawImage(glow, here[0] - R, here[1] - R, R * 2, R * 2);
        continue;
      }
      const R = 0.5 + p.z * 1.5;
      x.globalAlpha = k;
      x.strokeStyle = rgba(
        u < 0.35 ? mix(white, bright, u / 0.35) : mix(bright, main, (u - 0.35) / 0.65),
        0.9,
      );
      x.lineWidth = R * 1.3;
      x.beginPath();
      x.moveTo(...sparkAt(p, Math.max(0, u - 0.025 - p.z * 0.02), t));
      x.lineTo(...here);
      x.stroke();
      x.globalAlpha = k * 0.75;
      x.drawImage(glow, here[0] - R * 4, here[1] - R * 4, R * 8, R * 8);
    }
    x.globalAlpha = 1;
    x.globalCompositeOperation = 'source-over';
  };
};

/** Circuit board: chips, bundles of traces and glowing packets. */
export const traces: Scene = (main, light, h) => {
  const k = h / 120;
  const gap = 5.2 * Math.max(0.7, k);
  const glow = glowSprite(light);
  const mainGlow = glowSprite(main);
  const big = { x: 300, y: h * 0.5, size: h * 0.46 };
  const small = { x: 424, y: h * 0.36, size: h * 0.34 };
  const chips = [big, small];
  const routes: Point[][] = [];
  const pads: Point[] = [];

  // Parallel bundles: each lane shifts its bend to keep a constant gap
  const bundle = (count: number, y0: number, bend: number, dy: number) => {
    for (let i = 0; i < count; i++) {
      const o = (i - (count - 1) / 2) * gap;
      const cx = bend - Math.sign(dy) * o * 0.414;
      routes.push([
        [-10, y0 + o],
        [cx, y0 + o],
        [cx + Math.abs(dy), y0 + o + dy],
        [big.x - big.size / 2, y0 + o + dy],
      ]);
    }
  };
  const left = Math.max(3, Math.floor(big.size / gap) - 1);
  const right = Math.max(2, Math.floor(small.size / gap) - 1);
  bundle(Math.ceil(left / 2), h * 0.2, 150, h * 0.3 - (left / 4) * gap);
  bundle(Math.floor(left / 2), h * 0.86, 175, -h * 0.36 + (left / 4) * gap + gap * 0.1);
  for (let i = 0; i < right; i++) {
    const o = (i - (right - 1) / 2) * gap;
    const bend = 352 + i * gap * 0.414;
    routes.push([
      [big.x + big.size / 2, big.y + o],
      [bend, big.y + o],
      [bend + Math.abs(small.y - big.y), small.y + o],
      [small.x - small.size / 2, small.y + o],
    ]);
    const spread = small.y + o + (i - (right - 1) / 2) * 6;
    routes.push([
      [small.x + small.size / 2, small.y + o],
      [462 - i * 2, small.y + o],
      [462 - i * 2 + 18 * k, spread],
      [500, spread],
    ]);
  }
  // Lanes leaving from the top and bottom of the chips, ending in a pad
  const r = seeded(14);
  for (const c of chips) {
    for (let i = 0; i < 4; i++) {
      for (const s of [-1, 1]) {
        const x0 = c.x + ((i - 1.5) * c.size) / 4.6;
        const y0 = c.y + (s * c.size) / 2;
        const len = (h / 2 - c.size / 2) * (0.25 + r() * 0.45);
        const d = (i < 2 ? -1 : 1) * (10 + r() * 22) * k;
        const end: Point = [
          x0 + d + Math.sign(d) * (10 + r() * 26),
          y0 + s * (len + Math.abs(d) * 0.6),
        ];
        routes.push([[x0, y0], [x0, y0 + s * len], [x0 + d, end[1]], end]);
        pads.push(end);
      }
    }
  }
  for (let i = 0; i < 9; i++) {
    const a: Point = [95 + r() * 330, r() * h];
    const b: Point = [a[0] + 18 + r() * 34, a[1]];
    const c: Point = [b[0] + 12 * k, b[1] + (r() < 0.5 ? -12 : 12) * k];
    routes.push([a, b, c]);
    pads.push(a, c);
  }
  const paths = routes.map((points) => {
    const lengths = points
      .slice(1)
      .map((b, i) => Math.hypot(b[0] - points[i]![0], b[1] - points[i]![1]));
    return { points, lengths, total: lengths.reduce((a, b) => a + b, 0) };
  });
  const along = (path: (typeof paths)[number], distance: number): Point => {
    let s = Math.max(0, Math.min(path.total, distance));
    let i = 0;
    while (i < path.lengths.length - 1 && s > path.lengths[i]!) s -= path.lengths[i++]!;
    const a = path.points[i]!;
    const b = path.points[i + 1]!;
    const u = path.lengths[i] ? s / path.lengths[i]! : 0;
    return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
  };
  const polyline = (x: Ctx, points: Point[], dx = 0, dy = 0) => {
    x.beginPath();
    points.forEach((p) => x.lineTo(p[0] + dx, p[1] + dy));
    x.stroke();
  };

  // Fixed board, drawn only once
  const board = createCanvas(960, h * 2);
  const c = board.ctx;
  c.scale(2, 2);
  c.lineJoin = 'round';
  const ground = c.createLinearGradient(0, 0, 480, h);
  ground.addColorStop(0, rgba(mix(main, [6, 14, 16], 0.93), 0.9));
  ground.addColorStop(1, rgba(mix(main, [6, 18, 20], 0.8), 0.95));
  c.fillStyle = ground;
  c.fillRect(0, 0, 480, h);
  // Back layer, blurred
  const back = createCanvas(240, Math.ceil(h / 2));
  back.ctx.scale(0.5, 0.5);
  back.ctx.strokeStyle = rgba(main, 0.22);
  back.ctx.lineWidth = 3;
  const rb = seeded(77);
  for (let i = 0; i < 14; i++) {
    const px = rb() * 440;
    const py = rb() * h;
    const s = rb() < 0.5 ? -1 : 1;
    polyline(back.ctx, [
      [px - 90, py],
      [px, py],
      [px + 26, py + 26 * s],
      [px + 120, py + 26 * s],
    ]);
  }
  const soft = createCanvas(120, Math.ceil(h / 4));
  soft.ctx.drawImage(back.canvas, 0, 0, 120, soft.canvas.height);
  c.drawImage(soft.canvas, 0, 0, 480, h);
  for (const { points } of paths) {
    c.strokeStyle = 'rgba(0,0,0,.45)';
    c.lineWidth = 2;
    polyline(c, points, 0.8, 1.2);
    c.strokeStyle = rgba(mix(main, [8, 30, 30], 0.5), 1);
    c.lineWidth = 1.7;
    polyline(c, points);
    c.strokeStyle = rgba(mix(main, light, 0.3), 0.35);
    c.lineWidth = 0.5;
    polyline(c, points, 0, -0.35);
  }
  for (const [px, py] of pads) {
    for (const [R, color] of [
      [2.6, rgba(mix(main, light, 0.25), 0.85)],
      [1.2, '#071013'],
    ] as const) {
      c.fillStyle = color;
      c.beginPath();
      c.arc(px, py, R, 0, 7);
      c.fill();
    }
  }
  for (const { x: cx, y: cy, size } of chips) {
    const half = size / 2;
    const pins = Math.max(4, Math.floor(size / gap));
    c.fillStyle = rgba(mix(light, [150, 160, 165], 0.5), 0.8);
    for (let i = 0; i < pins; i++) {
      const o = (i - (pins - 1) / 2) * gap;
      c.fillRect(cx - half - 3, cy + o - 1, size + 6, 2);
      c.fillRect(cx + o - 1, cy - half - 3, 2, size + 6);
    }
    const metal = c.createLinearGradient(cx - half, cy - half, cx + half, cy + half);
    metal.addColorStop(0, '#2b333b');
    metal.addColorStop(0.5, '#151a20');
    metal.addColorStop(1, '#0b0e12');
    c.save();
    c.shadowColor = '#000';
    c.shadowBlur = 12;
    c.shadowOffsetY = 5;
    c.fillStyle = metal;
    c.beginPath();
    c.roundRect(cx - half, cy - half, size, size, 2.5);
    c.fill();
    c.restore();
    c.strokeStyle = 'rgba(255,255,255,.13)';
    c.lineWidth = 0.7;
    c.stroke();
    c.strokeStyle = rgba(main, 0.4);
    c.strokeRect(cx - size * 0.28, cy - size * 0.28, size * 0.56, size * 0.56);
    c.fillStyle = 'rgba(255,255,255,.22)';
    c.beginPath();
    c.arc(cx - size * 0.39, cy - size * 0.39, size * 0.03, 0, 7);
    c.fill();
  }

  const packets = paths.flatMap((path, i) =>
    path.total < 30
      ? []
      : [{ path, v: 55 + r() * 75, o: r() * 9, period: 2 + r() * 3.2, back: i % 5 === 0 }],
  );
  return (x, t) => {
    x.drawImage(board.canvas, 0, 0, 480, h);
    x.globalCompositeOperation = 'lighter';
    x.lineCap = 'round';
    chips.forEach(({ x: cx, y: cy, size }, i) => {
      x.globalAlpha = 0.28 + 0.12 * Math.sin(t * 2.4 + i * 2);
      x.drawImage(mainGlow, cx - size * 1.5, cy - size * 1.5, size * 3, size * 3);
      // Core: cells that compute
      const w = (size * 0.46) / 5;
      for (let a = 0; a < 5; a++) {
        for (let b = 0; b < 5; b++) {
          const s =
            Math.sin(a * 12.9 + b * 78.2 + i * 37 + Math.floor(t * 5 + a * 0.7 + b * 0.3) * 4.1) *
            43758.5;
          const f = s - Math.floor(s);
          x.globalAlpha = f > 0.62 ? f * 0.9 : 0.1;
          x.fillStyle = rgba(f > 0.9 ? light : main, 1);
          x.fillRect(cx + (a - 2.35) * w, cy + (b - 2.35) * w, w * 0.7, w * 0.7);
        }
      }
    });
    for (const { path, v, o, period, back: reversed } of packets) {
      const u = (t + o) % period;
      const s = u * v;
      const point = (d: number) => along(path, reversed ? path.total - d : d);
      if (s < path.total + 34) {
        for (let i = 0; i < 9; i++) {
          const a = s - i * 3.6;
          const b = a - 3.6;
          if (b > path.total || a < 0) continue;
          const f = 1 - i / 9;
          x.globalAlpha = f * f * 0.95;
          x.strokeStyle = rgba(mix(main, light, f * f), 1);
          x.lineWidth = 0.7 + f * 1.5;
          x.beginPath();
          x.moveTo(...point(a));
          x.lineTo(...point(b));
          x.stroke();
        }
        if (s < path.total) {
          const p = point(s);
          x.globalAlpha = 0.85;
          x.drawImage(glow, p[0] - 5.5, p[1] - 5.5, 11, 11);
        }
      }
      // Flash on arrival
      const since = u - path.total / v;
      if (since > 0 && since < 0.7) {
        const p = point(path.total);
        const f = 1 - since / 0.7;
        const R = 4 + (1 - f) * 9;
        x.globalAlpha = f * 0.8;
        x.drawImage(mainGlow, p[0] - R * 1.4, p[1] - R * 1.4, R * 2.8, R * 2.8);
        x.lineWidth = 0.8;
        x.strokeStyle = rgba(light, 1);
        x.globalAlpha = f * 0.7;
        x.beginPath();
        x.arc(p[0], p[1], R * 0.6, 0, 7);
        x.stroke();
      }
    }
    x.globalAlpha = 1;
    x.globalCompositeOperation = 'source-over';
  };
};
