import { useEffect, useMemo, useRef, useState } from 'react';
import type { ProfileCosmetics, ProfilePlateId } from '@kzzt/shared';
import { useCosmetics } from '../lib/cosmetics';
import {
  canvasScene,
  isCanvasPlate,
  PLATE_WIDTH,
  plateColors,
  plateStart,
  plateSvg,
  stillPlateUrl,
} from '../lib/plates';
import type { SkinColors } from '../lib/skinDraw';
import { useSkinMotion } from '../hooks/useSkinMotion';
import { SkinCanvas } from './SkinCanvas';

const ROW_HEIGHT = 70;
const BANNER_HEIGHT = 120;

/** Where the scene starts to show, so the text stays readable on the left. */
const FADE = {
  row: 'linear-gradient(90deg, transparent 22%, #000 85%)',
  narrow: 'linear-gradient(90deg, transparent 45%, #000 95%)',
  banner: 'linear-gradient(90deg, transparent 12%, #000 48%)',
  none: undefined,
};

/**
 * Plate: decorated background of a row (friend, member). Place it first in a "relative isolate group" row.
 * Still and subtle at rest; animated and full on row hover.
 */
export function ProfilePlate({
  userId,
  cosmetics,
  fade = 'row',
  animated = false,
}: {
  userId?: string;
  /** Preview in the settings: replaces the user's skins */
  cosmetics?: ProfileCosmetics;
  fade?: 'row' | 'narrow';
  /** Preview: animated and full even without hover */
  animated?: boolean;
}) {
  const own = useCosmetics(cosmetics ? undefined : userId);
  const worn = cosmetics ?? own;
  if (!worn?.plate) return null;
  return (
    <Plate
      key={`${worn.plate}:${worn.plateColor}`}
      id={worn.plate}
      colors={plateColors(worn.plate, worn.plateColor)}
      height={ROW_HEIGHT}
      fade={fade}
      animated={animated}
    />
  );
}

/**
 * Top of the card, always animated. Place it in a "relative isolate" banner.
 * `tile`: catalog tile, whole and animated on hover.
 */
export function ProfileBanner({
  cosmetics,
  tile = false,
}: {
  cosmetics: ProfileCosmetics | null;
  tile?: boolean;
}) {
  if (!cosmetics?.plate) return null;
  const { plate, plateColor } = cosmetics;
  return (
    <Plate
      key={`${plate}:${plateColor}`}
      id={plate}
      colors={plateColors(plate, plateColor)}
      height={BANNER_HEIGHT}
      fade={tile ? 'none' : 'banner'}
      animated={!tile}
    />
  );
}

function Plate({
  id,
  colors,
  height,
  fade,
  animated = false,
}: {
  id: ProfilePlateId;
  colors: SkinColors;
  height: number;
  fade: keyof typeof FADE;
  animated?: boolean;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const moving = useSkinMotion(ref, animated);
  const [still, setStill] = useState('');
  useEffect(() => {
    let cancelled = false;
    void stillPlateUrl(id, colors, height).then((url) => !cancelled && setStill(url));
    return () => {
      cancelled = true;
    };
  }, [id, colors, height]);
  const html = useMemo(
    () => (moving && !isCanvasPlate(id) ? { __html: plateSvg(id, colors, height) } : null),
    [moving, id, colors, height],
  );

  return (
    <span
      ref={ref}
      aria-hidden="true"
      // Proportions kept, aligned right: on a very wide row, the scene is neither stretched nor cropped
      className={`absolute top-0 right-0 h-full max-w-full rounded-[inherit] z-[-1] overflow-hidden pointer-events-none transition-opacity duration-200 ${animated || fade === 'none' ? '' : 'opacity-[0.38] group-hover:opacity-100'}`}
      style={{
        aspectRatio: `${PLATE_WIDTH} / ${height}`,
        maskImage: FADE[fade],
        WebkitMaskImage: FADE[fade],
        background: `linear-gradient(90deg, transparent 20%, ${colors[0]}29)`,
      }}
    >
      {html ? (
        <span className="block w-full h-full" dangerouslySetInnerHTML={html} />
      ) : moving && isCanvasPlate(id) ? (
        <SkinCanvas
          draw={canvasScene(id, colors, height)}
          width={PLATE_WIDTH}
          height={height}
          start={plateStart(id)}
        />
      ) : (
        still && (
          <img
            src={still}
            alt=""
            draggable={false}
            className="block w-full h-full max-w-none object-cover object-right"
          />
        )
      )}
    </span>
  );
}
