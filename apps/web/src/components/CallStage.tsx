// Call stage (voice channel or private call): one tile shown large (screen share first),
// the others in a bar below; clicking a tile makes it large.
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Maximize2, MicOff, Minimize2, MonitorUp } from 'lucide-react';
import type { PeerConnState } from '../lib/voiceIce';
import { fitStrip } from '../lib/fitGrid';
import { useElementSize } from '../hooks/useElementSize';
import { CallAvatar } from './CallAvatar';
import { PeerLinkBadge, VideoFeed } from './CallMedia';
import { useTranslation } from 'react-i18next';

/** A call tile: a participant's camera (or avatar), or their screen share. */
export interface CallTile {
  /** `${userId}:camera` or `${userId}:screen` */
  key: string;
  kind: 'camera' | 'screen';
  userId: string;
  name: string;
  avatarUrl: string | null;
  isSelf: boolean;
  stream: MediaStream | null;
  /** Camera on (always true for a screen share) */
  videoOn: boolean;
  muted?: boolean;
  speaking?: boolean;
  linkState?: PeerConnState;
}

export const cameraTileKey = (userId: string) => `${userId}:camera`;
export const screenTileKey = (userId: string) => `${userId}:screen`;

/**
 * Tile shown large: the one picked by the user if it still exists, otherwise the first
 * screen share of another participant, otherwise your own. null: no stage (grid layout).
 */
export function resolveStageFocus(tiles: CallTile[], chosenKey: string | null): CallTile | null {
  if (chosenKey) {
    const chosen = tiles.find((tile) => tile.key === chosenKey);
    if (chosen) return chosen;
  }
  return (
    tiles.find((tile) => tile.kind === 'screen' && !tile.isSelf) ??
    tiles.find((tile) => tile.kind === 'screen') ??
    null
  );
}

/** Red "LIVE" badge for an ongoing screen share (REC style). */
export function LiveBadge({ size = 'sm' }: { size?: 'xs' | 'sm' }) {
  const { t } = useTranslation();
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-sm bg-rose-600 text-white font-mono font-bold tracking-wider shrink-0 ${
        size === 'xs' ? 'px-1 py-px text-[8px]' : 'px-1.5 py-0.5 text-[10px]'
      }`}
      title={t('callStage.liveScreenShare')}
    >
      <span
        className={`rounded-full bg-white animate-pulse ${size === 'xs' ? 'w-1 h-1' : 'w-1.5 h-1.5'}`}
      />
      LIVE
    </span>
  );
}

/** Name and mic state, bottom left of a tile. */
function TileName({ tile, compact = false }: { tile: CallTile; compact?: boolean }) {
  const { t } = useTranslation();
  return (
    <div
      className={`absolute bottom-1.5 left-1.5 flex items-center gap-1.5 bg-[#000000]/80 backdrop-blur-md border border-white/10 font-mono text-white ${
        compact ? 'px-1.5 py-0.5 rounded text-[10px]' : 'px-2.5 py-1 rounded-lg text-[11px]'
      }`}
    >
      {tile.kind === 'screen' ? (
        <MonitorUp className={`${compact ? 'w-2.5 h-2.5' : 'w-3 h-3'} text-[#00f59b]`} />
      ) : tile.muted ? (
        <MicOff className={`${compact ? 'w-2.5 h-2.5' : 'w-3 h-3'} text-rose-400`} />
      ) : (
        <span className="w-1.5 h-1.5 rounded-full bg-[#00f59b]" />
      )}
      <span
        className={`font-['Space_Grotesk'] font-bold uppercase truncate ${compact ? 'max-w-[90px]' : 'max-w-[160px]'}`}
      >
        {tile.kind === 'screen'
          ? tile.isSelf
            ? t('callStage.yourScreen')
            : t('callStage.sScreen', { name: tile.name })
          : tile.isSelf
            ? t('callStage.you')
            : tile.name}
      </span>
    </div>
  );
}

/**
 * "+N" tile when not everyone fits: opens the list of hidden people,
 * clicking a name makes them large.
 */
export function OverflowTile({
  hidden,
  onPick,
  style,
  compact = false,
}: {
  hidden: CallTile[];
  onPick: (key: string) => void;
  style?: React.CSSProperties;
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={boxRef} className="relative shrink-0" style={style}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        title={t('callStage.seeTheOtherParticipants')}
        className={`w-full h-full rounded-sm bg-[#1a1d29] border flex items-center justify-center cursor-pointer transition font-['Space_Grotesk'] font-bold hover:text-white hover:border-[#00f59b]/60 ${
          open ? 'border-[#00f59b]/60 text-white' : 'border-[#2c3144] text-[#a0a3b5]'
        } ${compact ? 'text-xl' : 'text-3xl'}`}
      >
        +{hidden.length}
      </button>
      {open && (
        <div className="absolute bottom-full right-0 mb-2 z-30 w-56 max-h-72 overflow-y-auto chat-scrollbar bg-[#141620] border border-[#2c3144] rounded-sm shadow-2xl py-1">
          {hidden.map((tile) => (
            <button
              key={tile.key}
              type="button"
              onClick={() => {
                setOpen(false);
                onPick(tile.key);
              }}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 text-left hover:bg-[#1e2332] cursor-pointer transition-colors"
            >
              <CallAvatar
                person={{ id: tile.userId, username: tile.name, avatarUrl: tile.avatarUrl }}
                sizeClass="w-6 h-6 text-[10px]!"
              />
              <span className="flex-1 truncate font-['Space_Grotesk'] font-bold uppercase text-xs text-[#d3d5de]">
                {tile.isSelf ? t('callStage.you') : tile.name}
              </span>
              {tile.muted && <MicOff className="w-3.5 h-3.5 text-rose-400 shrink-0" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Tile content: video (screen or camera), waiting for the stream, or avatar. */
function TileMedia({ tile, large }: { tile: CallTile; large: boolean }) {
  const { t } = useTranslation();
  if (tile.kind === 'screen') {
    if (tile.stream)
      return <VideoFeed stream={tile.stream} className="w-full h-full object-contain" />;
    return (
      <div className="flex flex-col items-center justify-center text-center gap-2 p-3">
        <MonitorUp className={`${large ? 'w-10 h-10' : 'w-6 h-6'} text-[#00f59b] animate-pulse`} />
        {large && (
          <span className="text-xs font-mono text-[#a0a3b5]">
            {t('callStage.connectingToTheScreenShare')} {tile.name}…
          </span>
        )}
      </div>
    );
  }
  if (tile.videoOn && tile.stream) {
    return (
      <VideoFeed
        stream={tile.stream}
        mirrored={tile.isSelf}
        className={`w-full h-full ${large ? 'object-contain' : 'object-cover'}`}
      />
    );
  }
  return (
    <CallAvatar
      person={{ username: tile.name, avatarUrl: tile.avatarUrl }}
      sizeClass={large ? 'w-24 h-24 sm:w-32 sm:h-32' : 'w-10 h-10'}
    />
  );
}

/**
 * Stage and tile bar. The expand button shows the stage over the whole window
 * (Escape to come back), with the call controls if provided.
 */
export function CallStage({
  tiles,
  focus,
  onFocus,
  canReturnToGrid,
  controls,
  onTileContextMenu,
}: {
  tiles: CallTile[];
  focus: CallTile;
  onFocus: (key: string | null) => void;
  /** No screen share: a click on the large tile goes back to the grid */
  canReturnToGrid: boolean;
  /** Call controls, shown in expanded mode */
  controls?: React.ReactNode;
  /** Right-click on a tile: the participant's menu */
  onTileContextMenu?: (e: React.MouseEvent, userId: string) => void;
}) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExpanded(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [expanded]);

  const others = tiles.filter((tile) => tile.key !== focus.key);
  // Bar without scrolling: as many tiles as the width allows, then "+N"
  const [stripRef, strip] = useElementSize<HTMLDivElement>();
  const thumbWidth = strip.width < 560 ? 144 : 176;
  const thumbSize = { width: thumbWidth, height: Math.round((thumbWidth * 9) / 16) };
  const { visible } = fitStrip(others.length, strip.width, thumbWidth, 10);

  const body = (
    <div className={`flex flex-col gap-3 min-h-0 ${expanded ? 'h-full' : 'flex-1'}`}>
      {/* Large tile */}
      <div
        onClick={canReturnToGrid && !expanded ? () => onFocus(null) : undefined}
        onContextMenu={(e) => onTileContextMenu?.(e, focus.userId)}
        className={`relative flex-1 min-h-[180px] bg-black border overflow-hidden flex items-center justify-center rounded-sm ${
          canReturnToGrid && !expanded ? 'cursor-pointer' : ''
        } ${
          focus.speaking && focus.kind === 'camera'
            ? 'border-[#00f59b]'
            : focus.kind === 'screen'
              ? 'border-[#00f59b]/40'
              : 'border-[#2c3144]'
        }`}
      >
        {!focus.isSelf && focus.kind === 'camera' && (
          <PeerLinkBadge state={focus.linkState} position="top-2 left-2" />
        )}
        <TileMedia tile={focus} large />
        {focus.kind === 'screen' && (
          <span className="absolute top-2 left-2">
            <LiveBadge />
          </span>
        )}
        <TileName tile={focus} />
        <div className="absolute top-2 right-2 flex items-center gap-1.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setExpanded((v) => !v);
            }}
            title={expanded ? t('callStage.shrinkEsc') : t('callStage.enlarge')}
            className="w-8 h-8 flex items-center justify-center bg-black/70 hover:bg-[#1e2332] text-[#a0a3b5] hover:text-[#00f59b] border border-white/10 hover:border-[#00f59b]/50 rounded-sm transition cursor-pointer"
          >
            {expanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Bar with the other tiles */}
      {others.length > 0 && (
        <div
          ref={stripRef}
          className="flex items-center justify-center gap-2.5 shrink-0"
          style={{ minHeight: thumbSize.height }}
        >
          {strip.width > 0 &&
            others.slice(0, visible).map((tile) => (
              <button
                key={tile.key}
                type="button"
                onClick={() => onFocus(tile.key)}
                onContextMenu={(e) => onTileContextMenu?.(e, tile.userId)}
                title={
                  tile.kind === 'screen'
                    ? tile.isSelf
                      ? t('callStage.watchYourScreen')
                      : t('callStage.watchSScreen', { name: tile.name })
                    : undefined
                }
                style={thumbSize}
                className={`relative shrink-0 rounded-sm bg-[#1a1d29] border overflow-hidden flex items-center justify-center cursor-pointer transition hover:border-[#00f59b]/60 ${
                  tile.speaking && tile.kind === 'camera'
                    ? 'border-[#00f59b] shadow-[0_0_14px_rgba(var(--theme-color-rgb,0,245,155),0.2)]'
                    : 'border-[#2c3144]'
                } ${tile.kind === 'screen' ? 'bg-black' : ''}`}
              >
                {!tile.isSelf && tile.kind === 'camera' && (
                  <PeerLinkBadge state={tile.linkState} position="top-1 left-1" />
                )}
                <TileMedia tile={tile} large={false} />
                {tile.kind === 'screen' && (
                  <span className="absolute top-1.5 right-1.5">
                    <LiveBadge size="xs" />
                  </span>
                )}
                <TileName tile={tile} compact />
              </button>
            ))}
          {strip.width > 0 && visible < others.length && (
            <OverflowTile
              hidden={others.slice(visible)}
              onPick={onFocus}
              style={thumbSize}
              compact
            />
          )}
        </div>
      )}
    </div>
  );

  if (!expanded) return body;
  // Rendered at page level: a parent set as a container (@container) would confine "fixed" to its area
  return createPortal(
    <div className="fixed inset-0 z-[70] bg-[#0b0c12] p-3 sm:p-4 flex flex-col gap-3">
      {body}
      {controls && <div className="flex justify-center shrink-0">{controls}</div>}
    </div>,
    document.body,
  );
}
