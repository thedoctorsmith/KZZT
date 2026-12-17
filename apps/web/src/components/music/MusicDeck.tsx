import { useEffect, useState, type MouseEvent } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Headphones,
  Loader2,
  Music,
  Pause,
  Play,
  SkipForward,
  Volume2,
} from 'lucide-react';
import type { Channel, ServerMember } from '@kzzt/shared';
import { expectedPositionMs, music, useMusic } from '../../lib/music/musicStore';
import { useToast } from '../../context/ToastContext';
import { MusicVideoSlot, resumeMusicPlayback } from './MusicPlayerHost';
import {
  ListenerAvatars,
  MusicDuckLabel,
  MusicEq,
  MusicVolume,
  fmtTime,
  useIsWide,
  useTicker,
} from './musicUi';
import { Tooltip } from '../Tooltip';
import { useTranslation } from 'react-i18next';

const GHOST_BTN =
  'flex items-center justify-center shrink-0 border border-[#262a39] rounded text-[#8e92a4] hover:text-[#00f59b] hover:bg-[#1a1d29] transition cursor-pointer touch-manipulation disabled:opacity-40 disabled:pointer-events-none';
const PRIMARY_BTN =
  'flex items-center justify-center shrink-0 bg-[#00f59b] hover:bg-white text-black transition neon-glow cursor-pointer touch-manipulation disabled:opacity-40 disabled:pointer-events-none';

/**
 * Music banner under a text channel's header:
 * - thin bar when not listening (or empty queue);
 * - large banner with the video while listening;
 * - collapsed banner (60 px) on large screens, the video then moves to the right panel.
 */
export function MusicDeck({
  channel,
  members,
  onOpenQueue,
}: {
  channel: Channel;
  members: ServerMember[];
  onOpenQueue: () => void;
}) {
  const { t } = useTranslation();
  const { states, listening, prefs, needsGesture } = useMusic();
  const { toast } = useToast();
  const wide = useIsWide();
  const state = states[channel.id];
  const [joining, setJoining] = useState(false);

  // State tracked while the channel is on screen
  useEffect(() => music.watch(channel.id), [channel.id]);

  const listeningHere = listening?.channelId === channel.id;
  useTicker(Boolean(listeningHere && state?.playing));
  if (!state?.enabled) return null;

  const run = async (p: Promise<{ ok: boolean; error?: string }>) => {
    const res = await p;
    if (!res.ok && res.error) toast.error(res.error);
  };

  const join = async () => {
    setJoining(true);
    const res = await music.listen(channel.id, channel.serverId);
    setJoining(false);
    if (!res.ok) toast.error(res.error);
  };

  const c = state.current;
  const stripBase =
    'flex items-center gap-3 min-h-[52px] pl-6 pr-3 py-1.5 border-b border-[#262a39] bg-[#151821] shrink-0 @max-[640px]:pl-4';

  if (!c) {
    return (
      <div className={stripBase}>
        <Music className="w-4 h-4 text-[#00f59b] shrink-0" />
        <span className="flex-1 min-w-0 font-mono text-xs text-[#d3d5de] truncate">
          {t('musicDeck.queueEmptyPasteAYoutube')}
        </span>
        <button
          type="button"
          onClick={onOpenQueue}
          className="lg:hidden font-mono text-[11px] uppercase tracking-wider text-[#737686] hover:text-white px-1 min-h-[44px] cursor-pointer"
        >
          {t('musicDeck.openTheQueue')}
        </button>
      </div>
    );
  }

  const status =
    state.playing || state.autoPaused ? t('musicDeck.nowPlaying') : t('musicDeck.paused');

  if (!listeningHere) {
    return (
      <div className={stripBase}>
        <MusicEq paused={!state.playing && !state.autoPaused} />
        <span className="flex-1 min-w-0 font-mono text-xs text-[#d3d5de] truncate">
          <span className="text-[11px] text-[#717588] uppercase">{status} //</span> {c.title}
        </span>
        <span className="font-mono text-[10px] uppercase text-[#717588] whitespace-nowrap @max-[480px]:hidden">
          {state.listeners.length} {t('musicDeck.listening')}
        </span>
        <button
          type="button"
          onClick={join}
          disabled={joining}
          className="clip-chamfer-xs inline-flex items-center gap-2 h-9 px-4 shrink-0 bg-[#00f59b] hover:bg-white text-black font-['Space_Grotesk'] font-bold text-xs uppercase tracking-wide transition cursor-pointer touch-manipulation disabled:opacity-60"
        >
          {joining ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Headphones className="w-3.5 h-3.5" />
          )}
          {listening ? t('musicDeck.listenHere') : t('musicDeck.joinTheListening')}
        </button>
      </div>
    );
  }

  const posSec = expectedPositionMs(state) / 1000;
  const pct = c.durationSec ? Math.min(100, (posSec / c.durationSec) * 100) : 0;
  const playLabel = state.playing
    ? t('musicDeck.pauseForEveryone')
    : t('musicDeck.playForEveryone');
  const playBtn = (size: string) => (
    <Tooltip content={playLabel}>
      <button
        type="button"
        onClick={() => run(state.playing ? music.pause(channel.id) : music.play(channel.id))}
        aria-label={
          state.playing
            ? t('musicDeck.pauseForEveryone2')
            : t('musicDeck.resumePlaybackForEveryone')
        }
        className={`${PRIMARY_BTN} ${size}`}
      >
        {state.playing ? (
          <Pause className="w-4 h-4 fill-current" />
        ) : (
          <Play className="w-4 h-4 fill-current" />
        )}
      </button>
    </Tooltip>
  );
  const nextBtn = (size: string) => (
    <Tooltip content={t('musicDeck.nextTrackForEveryone')}>
      <button
        type="button"
        onClick={() => run(music.skip(channel.id, c.id))}
        aria-label={t('musicDeck.skipToTheNextTrack')}
        className={`${GHOST_BTN} ${size}`}
      >
        <SkipForward className="w-4 h-4 fill-current" />
      </button>
    </Tooltip>
  );
  const seek = (e: MouseEvent<HTMLDivElement>) => {
    if (!c.durationSec) return;
    const r = e.currentTarget.getBoundingClientRect();
    void run(music.seek(channel.id, c.id, ((e.clientX - r.left) / r.width) * c.durationSec * 1000));
  };
  // Autoplay blocked by the browser: one click is enough to start the sound
  const gesture = needsGesture && (
    <button
      type="button"
      onClick={resumeMusicPlayback}
      className="clip-chamfer-xs inline-flex items-center gap-2 h-9 px-3 bg-amber-400 hover:bg-white text-black font-['Space_Grotesk'] font-bold text-xs uppercase transition cursor-pointer animate-pulse"
    >
      <Volume2 className="w-3.5 h-3.5" /> {t('musicDeck.turnOnTheSound')}
    </button>
  );

  // ---------- Collapsed banner (large screen) ----------
  if (prefs.folded && wide) {
    return (
      <div
        className={`relative h-[60px] flex items-center gap-2.5 pl-6 pr-4 border-b border-[#262a39] bg-[#151821] shrink-0`}
        aria-label={t('musicDeck.channelPlayerCollapsed')}
      >
        <MusicEq paused={!state.playing} />
        <p className="flex-1 min-w-0 ml-1 text-[13px] text-[#8e92a4] truncate">
          <b className="text-white font-semibold">{c.title}</b>
          {c.author && <span> · {c.author}</span>}
        </p>
        {gesture}
        <span className="font-mono text-[10px] text-[#717588] tabular-nums whitespace-nowrap mr-1">
          {fmtTime(posSec)} / {fmtTime(c.durationSec)}
        </span>
        {playBtn('w-9 h-9 clip-chamfer-xs')}
        {nextBtn('w-9 h-9')}
        <MusicVolume
          sliderClassName="w-[72px] @max-[640px]:hidden"
          duckLabelClassName="@max-[800px]:hidden"
        />
        <span className="font-mono text-[10px] uppercase text-[#717588] whitespace-nowrap mx-1 @max-[640px]:hidden">
          {state.listeners.length} {t('musicDeck.listening')}
        </span>
        <Tooltip content={t('musicDeck.expandThePlayer')}>
          <button
            type="button"
            onClick={() => music.setPrefs({ folded: false })}
            aria-label={t('musicDeck.expandThePlayer')}
            className={`${GHOST_BTN} w-9 h-9`}
          >
            <ChevronDown className="w-4 h-4" />
          </button>
        </Tooltip>
        <div className="absolute left-0 right-0 -bottom-px h-0.5 bg-[#2c3144]">
          <div
            className="h-full bg-[#00f59b] shadow-[0_0_6px_#00f59b]"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
    );
  }

  // ---------- Grand bandeau ----------
  return (
    <section
      className="flex gap-5 px-6 py-4 border-b border-[#262a39] bg-[#151821] shrink-0 @max-[640px]:flex-col @max-[640px]:px-4 @max-[640px]:py-3 @max-[640px]:gap-3"
      aria-label={t('musicDeck.channelPlayer')}
    >
      {/* Border around the slot: the video itself keeps at least 200 × 200 px (YouTube rule).
          self-start: the frame keeps the video's height instead of stretching to the text's. */}
      <div className="shrink-0 self-start border border-[#2c3144] bg-black @max-[640px]:w-full">
        <MusicVideoSlot className="w-[356px] h-[200px] @max-[640px]:w-full @max-[640px]:h-auto @max-[640px]:aspect-video @max-[640px]:min-h-[200px]" />
      </div>
      <div className="flex-1 min-w-0 flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-3">
          <span className="flex items-center gap-2 font-mono text-[10px] uppercase text-[#717588] min-w-0">
            <MusicEq paused={!state.playing} />
            <span className="truncate">
              // {state.playing ? t('musicDeck.playing') : t('musicDeck.paused')}{' '}
              {t('musicDeck.in')}
              {channel.name}
            </span>
          </span>
          <span className="flex items-center gap-2 shrink-0">
            <span className="font-mono text-[10px] uppercase text-[#00f59b] whitespace-nowrap">
              [ {state.queue.length + 1} {t('musicDeck.inTheQueue')}
            </span>
            {wide && (
              <Tooltip content={t('musicDeck.collapseThePlayerTheVideo')}>
                <button
                  type="button"
                  onClick={() => music.setPrefs({ folded: true })}
                  aria-label={t('musicDeck.collapseThePlayer')}
                  className={`${GHOST_BTN} w-9 h-9`}
                >
                  <ChevronUp className="w-4 h-4" />
                </button>
              </Tooltip>
            )}
          </span>
        </div>
        <div className="flex flex-col gap-1 min-w-0">
          <h3 className="font-['Space_Grotesk'] font-bold text-xl leading-tight text-white line-clamp-2 @max-[640px]:text-[17px] @max-[640px]:line-clamp-1">
            {c.title}
          </h3>
          <p className="font-mono text-[11px] uppercase text-[#717588] truncate">
            {c.author ? `${c.author} · ` : ''}
            {t('musicDeck.addedBy')}{' '}
            <b className="text-[#d3d5de] font-medium">
              {c.addedBy?.username ?? t('musicDeck.deletedUser')}
            </b>
          </p>
        </div>
        <div className="flex items-center gap-2.5 font-mono text-[10px] text-[#717588] tabular-nums">
          <span>{fmtTime(posSec)}</span>
          <Tooltip
            content={
              c.durationSec
                ? t('musicDeck.seekForwardOrBackFor')
                : t('musicDeck.durationWhilePlaying')
            }
          >
            <div
              onClick={seek}
              role="presentation"
              className={`flex-1 h-1 bg-[#2c3144] relative ${c.durationSec ? 'cursor-pointer' : ''}`}
            >
              <div
                className="absolute inset-y-0 left-0 bg-[#00f59b] shadow-[0_0_8px_#00f59b]"
                style={{ width: `${pct}%` }}
              >
                <span className="absolute -right-[5px] -top-[3px] w-2.5 h-2.5 rounded-full bg-white" />
              </div>
            </div>
          </Tooltip>
          <span>{fmtTime(c.durationSec)}</span>
        </div>
        <div className="flex items-center gap-2.5 flex-wrap">
          {playBtn('w-11 h-11 clip-chamfer-sm')}
          {nextBtn('w-11 h-11')}
          <span className="w-px h-7 bg-[#262a39] mx-1" />
          <MusicVolume
            sliderClassName="w-24 @max-[640px]:w-[72px] @max-[480px]:hidden"
            showDuckLabel={false}
          />
          {gesture}
          <div className="w-full flex items-center gap-2 @max-[640px]:w-auto @max-[640px]:ml-auto">
            <ListenerAvatars listeners={state.listeners} members={members} />
            <span className="font-mono text-[10px] uppercase text-[#717588] whitespace-nowrap @max-[480px]:hidden">
              {state.listeners.length} {t('musicDeck.listening')}
            </span>
            <MusicDuckLabel />
            <button
              type="button"
              onClick={() => music.unlisten()}
              className="font-mono text-[11px] uppercase tracking-wider text-[#737686] hover:text-white px-1 min-h-[44px] cursor-pointer"
            >
              {t('membersSidebar.leave')}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
