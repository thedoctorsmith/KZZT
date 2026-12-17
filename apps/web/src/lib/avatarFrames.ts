import { AVATAR_FRAMES, SKIN_COLORS, type AvatarFrameId, type SkinColor } from '@kzzt/shared';
import {
  createEclipse,
  createGlitch,
  createLightning,
  createPlasma,
  createThorns,
} from './frames/earned';
import {
  createCircuit,
  createFrost,
  createGear,
  createHazard,
  createOrbit,
  createPixels,
  createSpectrum,
  createVisor,
} from './frames/free';
import { createSonar } from './frames/sonar';
import type { DrawSkin, SkinColors } from './skinDraw';

const FRAMES: Record<AvatarFrameId, (colors: SkinColors, square: boolean) => DrawSkin> = {
  circuit: createCircuit,
  visor: createVisor,
  frost: createFrost,
  spectrum: createSpectrum,
  orbit: createOrbit,
  gear: createGear,
  pixels: createPixels,
  sonar: createSonar,
  hazard: createHazard,
  thorns: createThorns,
  kzzt: createGlitch,
  plasma: createPlasma,
  lightning: createLightning,
  eclipse: createEclipse,
};

/** Moment of the still image, where the animation starts again. */
export const FRAME_START = 5.2;

/** Colors of an equipped skin: the chosen one, otherwise the original. */
export function frameColors(id: AvatarFrameId, color: SkinColor | null): SkinColors {
  return SKIN_COLORS[color ?? AVATAR_FRAMES[id].color];
}

/** A frame's drawing: keep it only for the duration of the animation (each one holds its canvases in memory). */
export function createFrame(id: AvatarFrameId, square: boolean, colors: SkinColors): DrawSkin {
  return FRAMES[id](colors, square);
}

const stills = new Map<string, string>();

/** Still image of the frame, drawn once per model, shape and color. */
export function stillFrameUrl(id: AvatarFrameId, square: boolean, colors: SkinColors): string {
  const key = `${id}:${square}:${colors[0]}`;
  let url = stills.get(key);
  if (!url) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 280;
    const ctx = canvas.getContext('2d');
    ctx?.scale(2, 2);
    if (ctx) createFrame(id, square, colors)(ctx, FRAME_START);
    url = canvas.toDataURL();
    stills.set(key, url);
  }
  return url;
}
