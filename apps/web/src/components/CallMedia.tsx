// Playback of call streams: video (camera, screen share), remote audio with speech
// detection, and a badge for a struggling connection.
import { useEffect, useRef } from 'react';
import type { PeerConnState } from '../lib/voiceIce';
import { watchSpeaking } from '../lib/voiceActivity';
import { useTranslation } from 'react-i18next';

export function VideoFeed({
  stream,
  muted = true,
  mirrored = false,
  className = 'w-full h-full object-cover',
}: {
  stream: MediaStream | null;
  muted?: boolean;
  mirrored?: boolean;
  className?: string;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    if (stream) {
      video.srcObject = stream;
      video.play().catch((err) => {
        console.warn('Lecture vidéo en attente :', err);
      });
    } else {
      video.srcObject = null;
    }
  }, [stream]);

  if (!stream) return null;

  return (
    <video
      ref={videoRef}
      autoPlay
      playsInline
      muted={muted}
      className={`${className} ${mirrored ? 'scale-x-[-1]' : ''}`}
    />
  );
}

/** Badge for a struggling voice connection (a participant's tile). */
export function PeerLinkBadge({ state, position }: { state?: PeerConnState; position: string }) {
  const { t } = useTranslation();
  if (state !== 'reconnecting' && state !== 'failed') return null;
  const failed = state === 'failed';
  // Same size as the name badge (translucent black background), in amber or red
  return (
    <span
      className={`absolute ${position} z-10 flex items-center gap-1.5 bg-[#000000]/80 backdrop-blur-md px-3 py-1.5 rounded-lg border text-xs font-mono uppercase shadow-lg ${
        failed ? 'text-rose-400 border-rose-400/40' : 'text-amber-400 border-amber-400/40'
      }`}
      title={
        failed
          ? t('callMedia.theLinkWithThisParticipant')
          : t('callMedia.linkInterruptedReconnectingAutomatically')
      }
    >
      <span
        className={`w-2 h-2 rounded-full ${failed ? 'bg-rose-400' : 'bg-amber-400 animate-pulse'}`}
      />
      {failed ? t('callMedia.connectionLost') : t('callMedia.reconnecting')}
    </span>
  );
}

/** Key of a screen share's audio player (next to the mic's, which is the participant id). */
export const SCREEN_AUDIO_SUFFIX = '::screen';

export function RemoteAudioPlayer({
  stream,
  isDeafened,
  volume,
  sinkId,
  onSpeakingChange,
}: {
  stream: MediaStream;
  isDeafened: boolean;
  /** Output volume chosen in Voix & Périphériques (0 to 100) */
  volume: number;
  /** Chosen headphones / speaker ("default": the system's) */
  sinkId: string;
  onSpeakingChange?: (speaking: boolean) => void;
}) {
  const audioRef = useRef<HTMLAudioElement>(null);
  // The callback changes on every parent render: keep the latest without restarting the audio analysis
  const onSpeakingChangeRef = useRef(onSpeakingChange);
  onSpeakingChangeRef.current = onSpeakingChange;
  const hasSpeakingCallback = !!onSpeakingChange;

  useEffect(() => {
    const audio = audioRef.current;
    if (audio) audio.volume = Math.min(1, Math.max(0, volume / 100));
  }, [volume, stream]);

  useEffect(() => {
    const audio = audioRef.current as
      (HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> }) | null;
    // Output selection: supported by Chrome/Edge; ignored elsewhere (system output)
    if (!audio?.setSinkId) return;
    audio.setSinkId(sinkId && sinkId !== 'default' ? sinkId : '').catch((err) => {
      console.warn('Sortie audio choisie indisponible, sortie par défaut :', err);
    });
  }, [sinkId, stream]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (stream) {
      audio.srcObject = stream;
      audio.play().catch((err) => {
        console.warn('Lecture audio distante bloquée par autoplay:', err);
      });
    } else {
      audio.srcObject = null;
    }
  }, [stream]);

  useEffect(() => {
    if (!stream || !hasSpeakingCallback) return;
    return watchSpeaking(
      () => stream,
      (speaking) => onSpeakingChangeRef.current?.(speaking),
    );
  }, [stream, hasSpeakingCallback]);

  return <audio ref={audioRef} autoPlay playsInline muted={isDeafened} className="hidden" />;
}
