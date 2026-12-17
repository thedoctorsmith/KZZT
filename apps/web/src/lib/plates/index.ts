import { PROFILE_PLATES, SKIN_COLORS, type ProfilePlateId, type SkinColor } from '@kzzt/shared';
import { createCanvas, rgb, type DrawSkin, type SkinColors } from '../skinDraw';
import { blizzard, constellation, embers, nebula, storm, traces } from './scenes';
import { code, equalizer, hive, horizon, radar, relief } from './svgScenes';

const CANVAS_SCENES = { constellation, storm, nebula, blizzard, embers, traces };
const SVG_SCENES = { code, radar, relief, horizon, equalizer, hive };
export type CanvasPlateId = keyof typeof CANVAS_SCENES;
export type SvgPlateId = keyof typeof SVG_SCENES;

/** Width of the scenes' frame of reference. */
export const PLATE_WIDTH = 480;

export const isCanvasPlate = (id: ProfilePlateId): id is CanvasPlateId => id in CANVAS_SCENES;

/** Moment shown by the still image, and start of the animation (for the storm: mid-lightning). */
export const plateStart = (id: CanvasPlateId) => (id === 'storm' ? 3.6 : 5.2);

export function plateColors(id: ProfilePlateId, color: SkinColor | null): SkinColors {
  return SKIN_COLORS[color ?? PROFILE_PLATES[id].color];
}

const scenes = new Map<string, DrawSkin>();
/** Scene ready to draw, prepared once per model, color and height. */
export function canvasScene(id: CanvasPlateId, colors: SkinColors, height: number): DrawSkin {
  const key = `${id}:${colors[0]}:${height}`;
  let scene = scenes.get(key);
  if (!scene) {
    scene = CANVAS_SCENES[id](rgb(colors[0]), rgb(colors[1]), height);
    scenes.set(key, scene);
  }
  return scene;
}

/** Animated SVG scene. No user data in this HTML: everything comes from the catalog. */
export function plateSvg(id: SvgPlateId, colors: SkinColors, height: number): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${PLATE_WIDTH}" height="${height}" viewBox="0 0 ${PLATE_WIDTH} ${height}" preserveAspectRatio="xMaxYMid slice" style="display:block;width:100%;height:100%">${SVG_SCENES[id](colors[0], colors[1], height)}</svg>`;
}

const stills = new Map<string, Promise<string>>();
// One image at a time, between two browser tasks: a long member list does not block the app
let queue: Promise<unknown> = Promise.resolve();

async function renderStill(
  id: ProfilePlateId,
  colors: SkinColors,
  height: number,
): Promise<string> {
  if (!isCanvasPlate(id)) {
    const svg = plateSvg(id as SvgPlateId, colors, height).replace(
      'style="display:block;width:100%;height:100%"',
      '',
    );
    return URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  }
  await new Promise((resolve) => setTimeout(resolve, 0));
  const { canvas, ctx } = createCanvas(PLATE_WIDTH * 2, height * 2);
  ctx.scale(2, 2);
  canvasScene(id, colors, height)(ctx, plateStart(id));
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve));
  return blob ? URL.createObjectURL(blob) : '';
}

/** Still image of the scene (URL kept in memory for the whole session). */
export function stillPlateUrl(
  id: ProfilePlateId,
  colors: SkinColors,
  height: number,
): Promise<string> {
  const key = `${id}:${colors[0]}:${height}`;
  let still = stills.get(key);
  if (!still) {
    still = queue.then(() => renderStill(id, colors, height)).catch(() => '');
    queue = still;
    stills.set(key, still);
  }
  return still;
}
