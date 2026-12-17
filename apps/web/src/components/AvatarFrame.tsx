import { useMemo, useRef } from 'react';
import type { AvatarFrameId, ProfileCosmetics, SkinColor } from '@kzzt/shared';
import { createFrame, FRAME_START, frameColors, stillFrameUrl } from '../lib/avatarFrames';
import { useCosmetics } from '../lib/cosmetics';
import { useSkinMotion } from '../hooks/useSkinMotion';
import { SkinCanvas } from './SkinCanvas';

/**
 * Avatar frame, to place right after the avatar inside a positioned parent of exactly its size.
 * Always animated (banners only animate on hover); a still image when animations are reduced.
 */
export function AvatarFrame({
  userId,
  square = false,
  cosmetics,
}: {
  userId?: string;
  square?: boolean;
  /** Preview in the settings: replaces the user's skins */
  cosmetics?: ProfileCosmetics | null;
}) {
  const own = useCosmetics(cosmetics === undefined ? userId : undefined);
  const worn = cosmetics === undefined ? own : cosmetics;
  if (!worn?.frame) return null;
  return (
    <Frame
      key={`${worn.frame}:${worn.frameColor}:${square}`}
      id={worn.frame}
      color={worn.frameColor}
      square={square}
    />
  );
}

function Frame({
  id,
  color,
  square,
}: {
  id: AvatarFrameId;
  color: SkinColor | null;
  square: boolean;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const moving = useSkinMotion(ref, true);
  const colors = frameColors(id, color);
  const draw = useMemo(
    () => (moving ? createFrame(id, square, colors) : null),
    [moving, id, square, colors],
  );

  return (
    <span ref={ref} aria-hidden="true" className="absolute inset-[-20%] pointer-events-none">
      {draw ? (
        <SkinCanvas draw={draw} width={140} height={140} start={FRAME_START} />
      ) : (
        <img
          src={stillFrameUrl(id, square, colors)}
          alt=""
          draggable={false}
          className="block w-full h-full max-w-none"
        />
      )}
    </span>
  );
}
