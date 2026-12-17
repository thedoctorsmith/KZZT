import {
  createCanvas,
  glowSprite,
  mix,
  rgb,
  rgba,
  seeded,
  type DrawSkin,
  type SkinColors,
} from '../skinDraw';
import { at } from './shapes';

/** Sonar frame: dial, waves, beam and echoes. 140 x 140 frame of reference, t in seconds. */
export function createSonar(colors: SkinColors, square: boolean): DrawSkin {
  const main = rgb(colors[0]);
  const light = rgb(colors[1]);
  const r = seeded(33);
  const echoes = Array.from({ length: 15 }, () => ({
    at: r(),
    out: 5 + r() * 12,
    size: 0.7 + r() * 1.5,
  }));
  const lightGlow = glowSprite(light);
  const mainGlow = glowSprite(main);
  const trace = (x: CanvasRenderingContext2D, out: number) => {
    x.beginPath();
    if (square) x.rect(20 - out, 20 - out, 100 + 2 * out, 100 + 2 * out);
    else x.arc(70, 70, 50 + out, 0, 2 * Math.PI);
  };

  // Fixed dial, drawn only once
  const { canvas: dial, ctx: d } = createCanvas(420, 420);
  d.scale(3, 3);
  const rings: [number, number, number][] = [
    [2, 9, 0.07],
    [2, 5, 0.14],
    [2, 2.2, 0.95],
    [9.5, 0.7, 0.32],
    [17, 0.7, 0.22],
  ];
  for (const [out, width, alpha] of rings) {
    d.lineWidth = width;
    d.strokeStyle = rgba(main, alpha);
    trace(d, out);
    d.stroke();
  }
  for (let i = 0; i < 48; i++) {
    const major = i % 6 === 0;
    d.lineWidth = major ? 1.3 : 0.7;
    d.strokeStyle = rgba(main, major ? 0.8 : 0.4);
    d.beginPath();
    d.moveTo(...at(square, i / 48, 17));
    d.lineTo(...at(square, i / 48, major ? 12.5 : 15));
    d.stroke();
  }

  return (x, t) => {
    x.drawImage(dial, 0, 0, 140, 140);
    // Waves: start from the avatar and fade out
    for (let k = 0; k < 3; k++) {
      const u = (t / 2.7 + k / 3) % 1;
      x.strokeStyle = rgba(mix(light, main, u), (1 - u) ** 1.6 * 0.9);
      x.lineWidth = 0.6 + 2.4 * (1 - u);
      trace(x, 2 + 17 * (1 - (1 - u) ** 2));
      x.stroke();
    }

    x.save();
    // Nothing spills onto the photo
    x.beginPath();
    x.rect(-9, -9, 158, 158);
    if (square) x.rect(20, 20, 100, 100);
    else x.arc(70, 70, 50, 0, 7);
    x.clip('evenodd');

    // Trail: layers all starting from the beam, for a gradient without streaks
    const beam = (t * 0.26) % 1;
    const steps = 26;
    const edge = Array.from({ length: steps + 1 }, (_, i) => {
      const u = beam + 1 - (0.22 * i) / steps;
      return { inner: at(square, u, 2), outer: at(square, u, 19) };
    });
    if (square) {
      for (let c = 0; c < 4; c++) {
        const i = Math.ceil((((((beam - c / 4) % 1) + 1) % 1) / 0.22) * steps);
        if (i > 0 && i <= steps)
          edge[i] = { inner: at(true, c / 4, 2), outer: at(true, c / 4, 19) };
      }
    }
    x.fillStyle = rgba(main, 0.045);
    for (let i = 1; i <= steps; i++) {
      x.beginPath();
      for (let k = 0; k <= i; k++) x.lineTo(...edge[k]!.inner);
      for (let k = i; k >= 0; k--) x.lineTo(...edge[k]!.outer);
      x.fill();
    }
    x.lineCap = 'round';
    x.lineWidth = 1.8;
    x.strokeStyle = rgba(light, 1);
    x.beginPath();
    x.moveTo(...at(square, beam, 2));
    x.lineTo(...at(square, beam, 19));
    x.stroke();

    const head = at(square, beam, 2);
    x.globalCompositeOperation = 'lighter';
    x.drawImage(mainGlow, head[0] - 15, head[1] - 15, 30, 30);
    for (const echo of echoes) {
      const age = (((beam - echo.at) % 1) + 1) % 1;
      const lit = Math.exp(-age * 4.2) * (age < 0.012 ? age / 0.012 : 1);
      const p = at(square, echo.at, echo.out);
      const size = echo.size * (1 + lit * 1.3) * 2.6;
      x.globalAlpha = 0.12 + 0.88 * lit;
      x.drawImage(lightGlow, p[0] - size, p[1] - size, size * 2, size * 2);
      if (lit > 0.12) {
        x.globalAlpha = lit * 0.7;
        x.lineWidth = 0.7;
        x.beginPath();
        x.arc(p[0], p[1], 2 + (1 - lit) * 6, 0, 7);
        x.stroke();
      }
    }
    x.restore();
  };
}
