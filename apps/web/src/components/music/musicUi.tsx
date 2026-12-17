import { useEffect, useState } from 'react';
import { Volume1, Volume2, VolumeX } from 'lucide-react';
import type { MusicLogEntry, ServerMember } from '@kzzt/shared';
import { getAvatarUrl } from '../../lib/api';
import { music, useMusic } from '../../lib/music/musicStore';
import { Tooltip } from '../Tooltip';
import { useTranslation } from 'react-i18next';
import i18n from '../../i18n';

/** Animated equalizer (current track, channel playing). */
export function MusicEq({ paused = false }: { paused?: boolean }) {
  return (
    <span className={`music-eq ${paused ? 'is-paused' : ''}`} aria-hidden="true">
      <span />
      <span />
      <span />
    </span>
  );
}

/** "03:54", or "--:--" if the duration is not known yet. */
export function fmtTime(sec: number | null | undefined): string {
  if (sec === null || sec === undefined || !Number.isFinite(sec)) return '--:--';
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** Re-renders the component regularly while `active` (playback position). */
export function useTicker(active: boolean, ms = 500) {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setTick((n) => n + 1), ms);
    return () => clearInterval(t);
  }, [active, ms]);
}

const WIDE_QUERY = '(min-width: 1024px)';

/** Large screen (≥ 1024 px, like `lg:`): the only case where the video can move to the right panel. */
export function useIsWide() {
  const [wide, setWide] = useState(
    () => typeof window !== 'undefined' && window.matchMedia(WIDE_QUERY).matches,
  );
  useEffect(() => {
    const mq = window.matchMedia(WIDE_QUERY);
    const on = () => setWide(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return wide;
}

/** Why the music is quieter: voice / call, or headphones muted (null if nothing). */
function useDuckInfo() {
  const { t } = useTranslation();
  const { prefs, duck } = useMusic();
  const level = prefs.muted ? 0 : prefs.volume;
  if (level === 0 || duck >= 1) return null;
  return duck === 0
    ? { label: t('musicUi.headsetMuted'), tip: t('musicUi.soundIsOffHeadsetButton') }
    : {
        label: t('musicUi.call', { v1: Math.round((1 - duck) * 100) }),
        tip: t('musicUi.duringAVoiceChannelOr', { v1: Math.round(duck * 100) }),
      };
}

/** Marker shown when the music is ducked automatically. */
export function MusicDuckLabel({ className = '' }: { className?: string }) {
  const info = useDuckInfo();
  if (!info) return null;
  return (
    <Tooltip content={info.tip}>
      <span
        className={`font-mono text-[9px] uppercase tracking-wider text-amber-400 whitespace-nowrap ${className}`}
      >
        {info.label}
      </span>
    </Tooltip>
  );
}

/** Volume and mute specific to this device. */
export function MusicVolume({
  sliderClassName = 'w-24',
  duckLabelClassName = '',
  showDuckLabel = true,
}: {
  sliderClassName?: string;
  duckLabelClassName?: string;
  showDuckLabel?: boolean;
}) {
  const { t } = useTranslation();
  const { prefs } = useMusic();
  const ducked = useDuckInfo();
  const level = prefs.muted ? 0 : prefs.volume;
  const Icon = level === 0 ? VolumeX : level < 50 ? Volume1 : Volume2;
  const muteLabel =
    level === 0 ? t('musicUi.turnTheSoundBackOn') : t('musicUi.turnTheSoundOffJust');
  return (
    <div className="flex items-center gap-1 text-[#8e92a4]">
      <Tooltip content={muteLabel}>
        <button
          type="button"
          onClick={() =>
            music.setPrefs(
              level === 0 ? { muted: false, volume: prefs.volume || 50 } : { muted: true },
            )
          }
          aria-label={muteLabel}
          aria-pressed={level === 0}
          className={`w-9 h-9 flex items-center justify-center rounded transition cursor-pointer shrink-0 touch-manipulation hover:bg-[#1a1d29] focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#00f59b] ${
            level === 0 ? 'text-rose-400' : ducked ? 'text-amber-400' : 'hover:text-[#00f59b]'
          }`}
        >
          <Icon className="w-4 h-4" />
        </button>
      </Tooltip>
      <Tooltip content={t('musicUi.myVolumeOnlyChangesFor', { level })} closeOnClick={false}>
        <input
          type="range"
          min={0}
          max={100}
          value={level}
          onChange={(e) => {
            const v = Number(e.target.value);
            music.setPrefs(v === 0 ? { muted: true } : { muted: false, volume: v });
          }}
          aria-label={t('musicUi.myVolume')}
          className={`accent-[#00f59b] cursor-pointer ${sliderClassName}`}
        />
      </Tooltip>
      {showDuckLabel && <MusicDuckLabel className={`ml-1 ${duckLabelClassName}`} />}
    </div>
  );
}

/** Listener dots (initial or avatar), like the member list. */
export function ListenerAvatars({
  listeners,
  members,
}: {
  listeners: { id: string; username: string }[];
  members: ServerMember[];
}) {
  const shown = listeners.slice(0, 5);
  return (
    <div className="flex">
      {shown.map((l, i) => {
        const avatar = members.find((m) => m.userId === l.id)?.user.avatarUrl;
        return avatar ? (
          <img
            key={l.id}
            src={getAvatarUrl(avatar)}
            alt={l.username}
            className={`w-6 h-6 rounded-full object-cover border border-[#00f59b]/50 shadow-[0_0_0_2px_#151821] ${i ? '-ml-1.5' : ''}`}
          />
        ) : (
          <span
            key={l.id}
            className={`w-6 h-6 rounded-full border border-[#00f59b]/50 bg-[#222636] flex items-center justify-center font-['Space_Grotesk'] font-bold text-[10px] text-[#00f59b] shadow-[0_0_0_2px_#151821] ${i ? '-ml-1.5' : ''}`}
          >
            {l.username.charAt(0).toUpperCase()}
          </span>
        );
      })}
    </div>
  );
}

/** YouTube thumbnail of a track. */
export const thumbUrl = (videoId: string) =>
  `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/mqdefault.jpg`;

/** Log line: "a ajouté « … »". */
export function logText(l: MusicLogEntry): string {
  const t = l.title ? i18n.t('musicUi.quoted', { title: l.title }) : '';
  switch (l.action) {
    case 'ADD':
      return i18n.t('musicUi.added', { t });
    case 'REMOVE':
      return i18n.t('musicUi.removed', { t });
    case 'MOVE':
      return i18n.t('musicUi.movedToPosition', { t, v2: l.detail ?? '?' });
    case 'PLAY_NOW':
      return i18n.t('musicUi.started', { t });
    case 'SKIP':
      return i18n.t('musicUi.skipped', { t });
    case 'PLAY':
      return i18n.t('musicUi.resumedPlayback');
    case 'PAUSE':
      return i18n.t('musicUi.paused');
    case 'SEEK':
      return i18n.t('musicUi.movedPlaybackTo', { v1: l.detail ?? '' });
    case 'UNAVAILABLE':
      return i18n.t('musicUi.cannotBePlayedSkippedAutomatically', { t });
    case 'ENABLED':
      return i18n.t('musicUi.turnedOnMusicInThis');
    case 'DISABLED':
      return i18n.t('musicUi.turnedOffMusicInThis');
  }
}
