import { anim, seeded } from '../skinDraw';

// Animated SVG scenes. Frame of reference: 480 wide, `h` high, the important motif is on the right.
type SvgScene = (main: string, light: string, h: number) => string;
const LEFT = 80;
const times = (n: number, draw: (i: number) => string) =>
  Array.from({ length: n }, (_, i) => draw(i)).join('');
let uid = 0;

export const code: SvgScene = (main, light) => {
  const r = seeded(129);
  const H = 121;
  return times(30, (i) => {
    const chars = Array.from({ length: 11 }, () => '01AF7KZ3E9'[Math.floor(r() * 10)]!);
    const column = [-1, 0, 1]
      .map((b) =>
        chars
          .map(
            (c, k) =>
              `<text y="${b * H + k * 11}" fill="${k === 10 ? light : main}" opacity="${Math.max(0.08, (k + 1) / 11).toFixed(2)}">${c}</text>`,
          )
          .join(''),
      )
      .join('');
    const y = (r() * 30).toFixed(1);
    return `<g transform="translate(${(LEFT + i * 13.4).toFixed(1)} ${y})" font-family="ui-monospace,Menlo,monospace" font-size="11"><g ${anim('fall', 2.5 + r() * 3, -r() * 5, 'linear', `--h:${H}px`)}>${column}</g></g>`;
  });
};

export const radar: SvgScene = (main, light, h) => {
  const r = seeded(160);
  const y = h / 2;
  const at = (a: number) => `${(150 * Math.cos(a)).toFixed(1)} ${(150 * Math.sin(a)).toFixed(1)}`;
  return (
    [22, 48, 78, 112, 150]
      .map((R) => `<circle cx="360" cy="${y}" r="${R}" fill="none" stroke="${main}" opacity=".4"/>`)
      .join('') +
    `<path d="M210 ${y}H510M360 0V${h}" stroke="${main}" opacity=".25"/>` +
    `<g transform="translate(360 ${y})"><g ${anim('spin', 4, 0, 'linear', 'transform-box:view-box;transform-origin:0 0')}>` +
    times(
      14,
      (i) =>
        `<path d="M0 0L${at(i * 0.065)}L${at(i * 0.065 + 0.066)}Z" fill="${main}" opacity="${(0.03 + i * 0.035).toFixed(3)}"/>`,
    ) +
    `<path d="M0 0L${at(0.91)}" stroke="${light}" stroke-width="1.5"/></g></g>` +
    times(
      8,
      () =>
        `<circle cx="${(240 + r() * 220).toFixed(1)}" cy="${(6 + r() * (h - 12)).toFixed(1)}" r="${(1.5 + r() * 1.5).toFixed(1)}" fill="${light}" ${anim('pulse', 2, -r() * 2, 'ease-in-out')}/>`,
    )
  );
};

export const relief: SvgScene = (main, light, h) =>
  `<g ${anim('slide', 6)}>` +
  times(13, (k) => {
    const d = Array.from({ length: 104 }, (_, i) => {
      const u = ((i * 6) / 120) * 2 * Math.PI;
      return `${i ? 'L' : 'M'}${i * 6} ${((k * h) / 12 + 9 * Math.sin(u + k * 0.42) * Math.sin(k * 0.35 + 1) + 4 * Math.sin(2 * u - k * 0.6)).toFixed(1)}`;
    }).join('');
    return `<path d="${d}" fill="none" stroke="${k % 4 ? main : light}" stroke-width="${k % 4 ? 1 : 1.5}" opacity="${k % 4 ? 0.6 : 0.85}"/>`;
  }) +
  '</g>';

export const horizon: SvgScene = (main, _light, h) => {
  const y = h * 0.42;
  const R = y * 0.82;
  const id = `skin-horizon-${++uid}`;
  // The sun keeps its colors, whatever the skin's color; its bands get thinner toward the top
  const cuts = [0, 0.2, 0.38, 0.56, 0.74, 1];
  const gaps = [1.6, 1.3, 1, 0.7, 0.4];
  const bands = gaps
    .map((g, i) => `M0 ${y - cuts[i]! * R - (g * R) / 18}H480V${y - cuts[i + 1]! * R}H0Z`)
    .join('');
  return (
    times(
      29,
      (i) =>
        `<path d="M${300 + (i - 14) * 9} ${y}L${300 + (i - 14) * 70} ${h}" stroke="${main}" opacity=".5"/>`,
    ) +
    // At rest (still image), the lines are already spread out: the starting translation is cancelled by the animation
    times(
      9,
      (k) =>
        `<g ${anim('approach', 4.5, -k * 0.5, 'cubic-bezier(.6,0,1,.7)', `--y:${(h - y).toFixed(1)}px;transform:translateY(${((k / 9) ** 2 * (h - y)).toFixed(1)}px)`)}><path d="M0 ${y}H480" stroke="${main}" stroke-width="1.4" opacity=".7"/></g>`,
    ) +
    `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#ffe45c"/><stop offset=".55" stop-color="#ff9d2e"/><stop offset="1" stop-color="#ff5a36"/></linearGradient>` +
    `<radialGradient id="${id}g"><stop stop-color="#ff9d2e" stop-opacity=".55"/><stop offset="1" stop-color="#ff9d2e" stop-opacity="0"/></radialGradient>` +
    `<clipPath id="${id}b"><path d="${bands}"/></clipPath><clipPath id="${id}s"><rect width="480" height="${y}"/></clipPath></defs>` +
    `<ellipse cx="340" cy="${y}" rx="${R * 2.6}" ry="${R * 1.5}" fill="url(#${id}g)" clip-path="url(#${id}s)"/>` +
    `<g clip-path="url(#${id}b)"><path d="M${340 - R} ${y}A${R} ${R} 0 0 1 ${340 + R} ${y}Z" fill="url(#${id})"/></g>` +
    `<path d="M0 ${y}H480" stroke="#ffc27a" stroke-width="1.4"/>`
  );
};

export const equalizer: SvgScene = (main, light, h) => {
  const r = seeded(284);
  return times(40, (i) => {
    const b = (0.25 + 0.75 * r()) * h * 0.9;
    return `<rect x="${LEFT + i * 10}" y="${(h - b).toFixed(1)}" width="6" height="${b.toFixed(1)}" fill="${i % 5 ? main : light}" opacity="${i % 5 ? 0.45 : 0.7}" ${anim('eq', 0.7 + r() * 0.9, -r() * 2, 'ease-in-out', 'transform-origin:50% 100%')}/>`;
  });
};

export const hive: SvgScene = (main, light, h) => {
  const r = seeded(160);
  const R = 13;
  const W = R * Math.sqrt(3);
  return times(Math.ceil((h + R) / (R * 1.5)), (j) =>
    times(18, (i) => {
      const x = LEFT + 20 + i * W + ((j % 2) * W) / 2;
      const points = Array.from(
        { length: 6 },
        (_, k) =>
          `${(x + (R - 1.5) * Math.sin((k * Math.PI) / 3)).toFixed(1)},${(j * R * 1.5 + (R - 1.5) * Math.cos((k * Math.PI) / 3)).toFixed(1)}`,
      ).join(' ');
      const cell = `<polygon points="${points}" fill="none" stroke="${main}" opacity=".3"/>`;
      if (r() >= 0.4) return cell;
      return (
        cell +
        `<polygon points="${points}" fill="${r() < 0.2 ? light : main}" opacity="${(0.06 + 0.4 * Math.max(0, Math.sin(x / 40))).toFixed(2)}" ${anim('cell', 2.8, -x / 170, 'ease-in-out')}/>`
      );
    }),
  );
};
