import React, { useEffect, useState, useRef } from 'react';
import { socket } from '../lib/socket';
import { setStoredNav, getStoredVoiceSession, setStoredVoiceSession } from '../lib/navStorage';
import { SCREEN_AUDIO_SUFFIX } from '../components/CallMedia';
import { isDmCallChannel, peerAsFriend, type DmCallState } from '../lib/dmCall';
import {
  loadVoiceIceConfig,
  currentVoiceIceConfig,
  newPeerMeta,
  type PeerConnState,
  type PeerMeta,
} from '../lib/voiceIce';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  SCREEN_SHARE_QUALITIES,
  type ScreenShareOptions,
  type ScreenShareQuality,
} from '../components/ScreenShareModal';
import { soundEffects } from '../lib/soundEffects';
import { primeSpeakingDetection, watchSpeaking } from '../lib/voiceActivity';
import { onAudioDisruption } from '../lib/audioDisruption';
import {
  getVoiceSettings,
  getSafeAudioStream,
  micErrorMessage,
  createVoiceChain,
  primeVoiceAudio,
  browserProcessingConstraints,
  type VoiceChain,
  type VoiceProcessingSettings,
} from '../lib/audioSettings';
import { MUSIC_DUCK_IN_CALL, music } from '../lib/music/musicStore';
import { type Server, type Channel, type VoiceParticipant, type FriendUser } from '@kzzt/shared';
import i18n from '../i18n';

interface VoiceEngineOptions {
  activeChannel: Channel | null;
  activeServer: Server | null;
  servers: Server[];
  setActiveChannel: React.Dispatch<React.SetStateAction<Channel | null>>;
  isConnected: boolean;
  isServersLoaded: boolean;
  selectedDmFriend: FriendUser | null;
  handleLeaveVoiceChannelRef: React.MutableRefObject<() => void>;
  goToServer: (server: Server, channel?: Channel) => void;
  selectDmFriend: (friend: FriendUser) => void;
}

/**
 * Voice engine: microphone, WebRTC links with each participant, signaling, joining and leaving a
 * voice channel, mute / deafen, camera, screen sharing and private calls (which use the same
 * engine with a virtual channel). Moved as is from App.tsx.
 */
export function useVoiceEngine({
  activeChannel,
  activeServer,
  servers,
  setActiveChannel,
  isConnected,
  isServersLoaded,
  selectedDmFriend,
  handleLeaveVoiceChannelRef,
  goToServer,
  selectDmFriend,
}: VoiceEngineOptions) {
  const { user } = useAuth();
  const { toast } = useToast();

  const [activeVoiceChannel, setActiveVoiceChannel] = useState<Channel | null>(null);
  const [activeVoiceServer, setActiveVoiceServer] = useState<Server | null>(null);

  const [voiceParticipants, setVoiceParticipants] = useState<VoiceParticipant[]>([]);
  const [isMuted, setIsMuted] = useState(false);
  const [isDeafened, setIsDeafened] = useState(false);
  const [isVideoEnabled, setIsVideoEnabled] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  const [voiceDuration, setVoiceDuration] = useState(0);

  const [localVideoStream, setLocalVideoStream] = useState<MediaStream | null>(null);
  const [localScreenStream, setLocalScreenStream] = useState<MediaStream | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<
    Record<string, { videoStream?: MediaStream; screenStream?: MediaStream }>
  >({});
  const [remoteAudioStreams, setRemoteAudioStreams] = useState<Record<string, MediaStream>>({});
  const [speakingUsers, setSpeakingUsers] = useState<Set<string>>(new Set());

  // Mic: localStreamRef = stream sent to the others (processed by voiceChainRef, or raw as a fallback);
  // rawMicStreamRef = physical mic (to stop when leaving the channel)
  const localStreamRef = useRef<MediaStream | null>(null);
  const rawMicStreamRef = useRef<MediaStream | null>(null);
  const voiceChainRef = useRef<VoiceChain | null>(null);
  const lastInputDeviceRef = useRef<string>(getVoiceSettings().selectedInputId);
  // BRUIT ZÉRO of the open mic: the browser does not change its own noise suppression on an
  // already open mic, so turning BRUIT ZÉRO on or off reopens the mic with the right settings
  const lastBruitZeroRef = useRef<boolean>(getVoiceSettings().bruitZeroEnabled);
  const switchMicDeviceRef = useRef<((settings: VoiceProcessingSettings) => void) | null>(null);
  const rebuildLocalMicRef = useRef<(() => void) | null>(null);
  const rebuildingMicRef = useRef(false);
  const localVideoStreamRef = useRef<MediaStream | null>(null);
  const localScreenStreamRef = useRef<MediaStream | null>(null);
  const screenShareQualityRef = useRef<ScreenShareQuality>('hd30');
  const [isScreenShareModalOpen, setIsScreenShareModalOpen] = useState(false);
  const peerConnectionsRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  // Negotiation of each link (see createPeerConnection) and the state shown on the tiles
  const peerMetaRef = useRef<Map<string, PeerMeta>>(new Map());
  const [peerConnStates, setPeerConnStates] = useState<Record<string, PeerConnState>>({});
  // Joining the channel confirmed by the server (voice:server_state received). Before that, our offers would
  // be dropped by the server (it does not count us among the participants yet): we wait for the
  // participants already there to contact us, which they do as soon as we arrive.
  const voiceJoinAckedRef = useRef(false);

  // This window's private call (ringing, then answered). The ref is for the realtime listeners.
  const [dmCall, setDmCallState] = useState<DmCallState | null>(null);
  const dmCallRef = useRef<DmCallState | null>(null);
  // Shared music: headphones muted → silent; voice channel, call or ringing → 30 % of its volume
  useEffect(() => {
    music.setDuck(isDeafened ? 0 : activeVoiceChannel || dmCall ? MUSIC_DUCK_IN_CALL : 1);
  }, [isDeafened, activeVoiceChannel, dmCall]);
  const setDmCall = (next: DmCallState | null) => {
    dmCallRef.current = next;
    setDmCallState(next);
  };
  // Actions called from the realtime listeners (renewed on every render)
  const dmCallActionsRef = useRef<{
    startSession: (call: DmCallState) => void;
    endSession: () => void;
  }>({
    startSession: () => {},
    endSession: () => {},
  });

  /** Replaces the mic track sent to every participant (without renegotiation). */
  const swapLocalMicTrack = (next: MediaStream) => {
    const prevTrack = localStreamRef.current?.getAudioTracks()[0];
    const nextTrack = next.getAudioTracks()[0];
    if (!nextTrack || prevTrack === nextTrack) return;
    nextTrack.enabled = isMicOpen(isMutedRef.current, isDeafenedRef.current);
    localStreamRef.current = next;
    peerConnectionsRef.current.forEach((pc) => {
      const sender = pc.getSenders().find((sd) => sd.track === prevTrack);
      if (sender) sender.replaceTrack(nextTrack).catch(() => {});
    });
  };

  /** Stops the mic: outgoing stream, processing chain and physical mic. */
  const stopLocalMic = () => {
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    voiceChainRef.current?.cleanup();
    voiceChainRef.current = null;
    rawMicStreamRef.current?.getTracks().forEach((t) => t.stop());
    rawMicStreamRef.current = null;
  };

  /**
   * Mic ready to send: browser processing, then BRUIT ZÉRO, noise gate and volume
   * (same chain as the mic test). As a fallback, the raw mic.
   */
  const acquireLocalMic = async (
    settings: VoiceProcessingSettings,
  ): Promise<{ sent: MediaStream; raw: MediaStream; chain: VoiceChain | null }> => {
    const raw = await getSafeAudioStream(settings);
    try {
      const chain = await createVoiceChain(raw, settings);
      if (chain.audioContext.state !== 'running') await chain.audioContext.resume().catch(() => {});
      if (chain.audioContext.state === 'running')
        return { sent: chain.processedStream, raw, chain };
      // Audio blocked by the browser until a click (automatic return to the channel
      // after a reload): raw mic meanwhile, processed stream from the first gesture on
      // touchend and click: the gestures iOS Safari always accepts to start audio
      const gestures = ['pointerdown', 'touchend', 'click', 'keydown'] as const;
      const resumeOnGesture = async () => {
        const stop = () =>
          gestures.forEach((g) => window.removeEventListener(g, resumeOnGesture, true));
        if (chain.audioContext.state === 'closed' || voiceChainRef.current !== chain) return stop();
        await chain.audioContext.resume().catch(() => {});
        if (chain.audioContext.state !== 'running') return; // gesture refused: wait for the next one
        stop();
        if (voiceChainRef.current === chain) swapLocalMicTrack(chain.processedStream);
      };
      gestures.forEach((g) => window.addEventListener(g, resumeOnGesture, true));
      return { sent: raw, raw, chain };
    } catch (err) {
      console.warn('Traitement de la voix indisponible, micro brut :', err);
      return { sent: raw, raw, chain: null };
    }
  };

  /** Connects the mic chosen in the settings during a call, without cutting the link. */
  switchMicDeviceRef.current = (settings: VoiceProcessingSettings) => {
    const oldRaw = rawMicStreamRef.current;
    if (!oldRaw) return;
    getSafeAudioStream(settings)
      .then((newRaw) => {
        if (rawMicStreamRef.current !== oldRaw) {
          newRaw.getTracks().forEach((t) => t.stop()); // channel left in the meantime
          return;
        }
        const chain = voiceChainRef.current;
        const sendingRaw = localStreamRef.current === oldRaw;
        if (chain) chain.replaceInput(newRaw);
        if (!chain || sendingRaw) {
          swapLocalMicTrack(
            chain && chain.audioContext.state === 'running' ? chain.processedStream : newRaw,
          );
        }
        rawMicStreamRef.current = newRaw;
        watchMicEnd(newRaw);
        oldRaw.getTracks().forEach((t) => t.stop());
      })
      .catch((err) => {
        console.warn('Changement de micro impossible :', err);
        toast.error(
          i18n.t('useVoiceEngine.couldNotUseThisMicrophone'),
          i18n.t('useVoiceEngine.audioDevice'),
        );
      });
  };

  /**
   * Restarts the mic and its processing chain without cutting the call: after sleep or an
   * AirPods switch, the old one may only send silence (voice that only came back after relaunching the app).
   */
  rebuildLocalMicRef.current = () => {
    const oldRaw = rawMicStreamRef.current;
    if (!oldRaw || rebuildingMicRef.current) return;
    rebuildingMicRef.current = true;
    acquireLocalMic(getVoiceSettings())
      .then(({ sent, raw, chain }) => {
        if (rawMicStreamRef.current !== oldRaw) {
          chain?.cleanup(); // channel left or mic changed in the meantime
          raw.getTracks().forEach((t) => t.stop());
          return;
        }
        const oldChain = voiceChainRef.current;
        swapLocalMicTrack(sent);
        rawMicStreamRef.current = raw;
        voiceChainRef.current = chain;
        watchMicEnd(raw);
        oldChain?.cleanup();
        oldRaw.getTracks().forEach((t) => t.stop());
      })
      .catch((err) => console.warn('Reprise du micro impossible :', err))
      .finally(() => {
        rebuildingMicRef.current = false;
      });
  };

  /** Mic stopped by the system (AirPods disconnected…) during the call: restart it. */
  const watchMicEnd = (raw: MediaStream) => {
    const track = raw.getAudioTracks()[0];
    if (track)
      track.onended = () => {
        if (rawMicStreamRef.current === raw) rebuildLocalMicRef.current?.();
      };
  };

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const unsubscribe = onAudioDisruption(() => {
      // Devices settle down (AirPods: several events in a row) before restarting
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => rebuildLocalMicRef.current?.(), 1500);
    });
    return () => {
      unsubscribe();
      if (timer) clearTimeout(timer);
    };
  }, []);

  /** Closes every voice link (leaving the channel, realtime reconnection). */
  const closeAllPeers = () => {
    peerMetaRef.current.forEach((meta) => {
      if (meta.restartTimer) clearTimeout(meta.restartTimer);
    });
    peerMetaRef.current.clear();
    peerConnectionsRef.current.forEach((pc) => pc.close());
    peerConnectionsRef.current.clear();
    setRemoteStreams({});
    setRemoteAudioStreams({});
    setPeerConnStates({});
  };

  const activeVoiceChannelRef = useRef<Channel | null>(null);
  const activeVoiceServerRef = useRef<Server | null>(null);
  const userRef = useRef(user);
  const isVideoEnabledRef = useRef(isVideoEnabled);
  const isScreenSharingRef = useRef(isScreenSharing);
  const isMutedRef = useRef(isMuted);
  const isDeafenedRef = useRef(isDeafened);

  useEffect(() => {
    activeVoiceChannelRef.current = activeVoiceChannel;
  }, [activeVoiceChannel]);

  useEffect(() => {
    activeVoiceServerRef.current = activeVoiceServer;
  }, [activeVoiceServer]);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  useEffect(() => {
    isVideoEnabledRef.current = isVideoEnabled;
  }, [isVideoEnabled]);

  useEffect(() => {
    isScreenSharingRef.current = isScreenSharing;
  }, [isScreenSharing]);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    isDeafenedRef.current = isDeafened;
  }, [isDeafened]);

  // Audio settings and processing (noise reduction)
  const [voiceSettings, setVoiceSettings] = useState<VoiceProcessingSettings>(() =>
    getVoiceSettings(),
  );

  // Push-to-talk: the mic only sends sound while the key is held (mute and deafen still take priority)
  const pttModeRef = useRef(voiceSettings.inputMode === 'ptt');
  pttModeRef.current = voiceSettings.inputMode === 'ptt';
  const pttTalkingRef = useRef(false);
  // Mic test running in the settings: you hear yourself without speaking in the channel
  const micTestingRef = useRef(false);
  const isMicOpen = (muted: boolean, deafened: boolean) =>
    !muted && !deafened && !micTestingRef.current && (!pttModeRef.current || pttTalkingRef.current);
  const applyMicOpen = () =>
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = isMicOpen(isMutedRef.current, isDeafenedRef.current);
    });
  useEffect(applyMicOpen, [voiceSettings.inputMode]);

  useEffect(() => {
    const handleVoiceSettingsChanged = (e: any) => {
      const next = e.detail as VoiceProcessingSettings | undefined;
      if (!next) return;
      setVoiceSettings(next);
      // During a call, settings apply right away to the outgoing mic
      const chain = voiceChainRef.current;
      const raw = rawMicStreamRef.current;
      if (chain) void chain.updateSettings(next);
      else
        raw
          ?.getAudioTracks()
          .forEach((t) => t.applyConstraints(browserProcessingConstraints(next)).catch(() => {}));

      // Mic (or BRUIT ZÉRO) change during a call: mic reopened without cutting the link
      if (
        next.selectedInputId !== lastInputDeviceRef.current ||
        next.bruitZeroEnabled !== lastBruitZeroRef.current
      ) {
        lastInputDeviceRef.current = next.selectedInputId;
        lastBruitZeroRef.current = next.bruitZeroEnabled;
        if (raw) switchMicDeviceRef.current?.(next);
      }
    };
    window.addEventListener('kzzt:voice_settings_changed', handleVoiceSettingsChanged as any);
    return () => {
      window.removeEventListener('kzzt:voice_settings_changed', handleVoiceSettingsChanged as any);
    };
  }, []);

  // Voice connection timer
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null;
    if (activeVoiceChannel) {
      timer = setInterval(() => {
        setVoiceDuration((d) => d + 1);
      }, 1000);
    } else {
      setVoiceDuration(0);
    }
    return () => {
      if (timer) clearInterval(timer);
    };
  }, [activeVoiceChannel?.id]);

  const formatVoiceDuration = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  // ---------------------------------------------------------------------------------------------
  // WebRTC voice links (one per participant). Robustness:
  // - Cloudflare relay enforced in production (configuration from /api/voice/ice-servers);
  // - "perfect negotiation": on crossed offers, the "polite" peer (the higher id)
  //   yields, the other ignores the offer it received; no more deadlock when two people turn on camera/screen;
  // - ICE candidates held back until the remote description is applied;
  // - automatic restart (ICE restart, then a full rebuild) after a drop.
  // ---------------------------------------------------------------------------------------------
  const setPeerState = (userId: string, state: PeerConnState | null) => {
    setPeerConnStates((prev) => {
      if (state === null) {
        if (!(userId in prev)) return prev;
        const copy = { ...prev };
        delete copy[userId];
        return copy;
      }
      return prev[userId] === state ? prev : { ...prev, [userId]: state };
    });
  };

  const getPeerMeta = (userId: string): PeerMeta => {
    let meta = peerMetaRef.current.get(userId);
    if (!meta) {
      meta = newPeerMeta();
      peerMetaRef.current.set(userId, meta);
    }
    return meta;
  };

  /** The "polite" peer yields on crossed offers: the same rule on both sides. */
  const isPolitePeer = (targetUserId: string) => (userRef.current?.id ?? '') > targetUserId;

  /** Closes the link with a participant and forgets everything about them. */
  const closePeer = (userId: string) => {
    const meta = peerMetaRef.current.get(userId);
    if (meta?.restartTimer) clearTimeout(meta.restartTimer);
    peerMetaRef.current.delete(userId);
    const pc = peerConnectionsRef.current.get(userId);
    if (pc) {
      peerConnectionsRef.current.delete(userId);
      pc.close();
    }
    setPeerState(userId, null);
  };

  /**
   * Sends the peer the local description the browser actually produced (offer or answer:
   * with crossed offers, one can turn into the other). An offer left unanswered for 5 s is
   * withdrawn then sent again (at most 3 times in a row): otherwise every later renegotiation would stay stuck.
   */
  const emitLocalDescription = (targetUserId: string, pc: RTCPeerConnection) => {
    const channelId = activeVoiceChannelRef.current?.id;
    const desc = pc.localDescription;
    if (!channelId || !desc || (desc.type !== 'offer' && desc.type !== 'answer')) return;
    socket.emit('voice:signal', {
      channelId,
      targetUserId,
      signal: { type: desc.type, sdp: desc.sdp },
      type: desc.type,
      streams: { screen: localScreenStreamRef.current?.id },
    });
    if (desc.type !== 'offer') return;
    const sentSdp = desc.sdp;
    setTimeout(() => {
      if (peerConnectionsRef.current.get(targetUserId) !== pc) return;
      if (pc.signalingState !== 'have-local-offer' || pc.localDescription?.sdp !== sentSdp) return;
      const m = getPeerMeta(targetUserId);
      if (m.offerRetries >= 3) return;
      m.offerRetries += 1;
      pc.setLocalDescription({ type: 'rollback' })
        .then(() => sendOffer(targetUserId, pc))
        .catch(() => {});
    }, 5000);
  };

  const sendOffer = async (targetUserId: string, pc: RTCPeerConnection, iceRestart = false) => {
    const channelId = activeVoiceChannelRef.current?.id;
    if (!channelId || pc.connectionState === 'closed') return;
    const meta = getPeerMeta(targetUserId);
    try {
      // A negotiation is already in progress: the browser will fire negotiationneeded again once stable
      if (pc.signalingState !== 'stable') return;
      meta.makingOffer = true;
      if (iceRestart) pc.restartIce();
      // Offer prepared and applied in one go by the browser: never "stale"
      // if another negotiation finished in the meantime
      await pc.setLocalDescription();
      emitLocalDescription(targetUserId, pc);
    } catch (e) {
      console.warn('Offre WebRTC impossible vers ' + targetUserId, e);
    } finally {
      meta.makingOffer = false;
    }
  };

  const flushPendingCandidates = async (targetUserId: string, pc: RTCPeerConnection) => {
    const meta = getPeerMeta(targetUserId);
    const queued = meta.pendingCandidates;
    meta.pendingCandidates = [];
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(candidate);
      } catch (e) {
        if (!meta.ignoreOffer) console.warn('Candidat ICE rejeté :', e);
      }
    }
  };

  /**
   * Restarts a link that does not (re)connect: 3 spaced-out ICE restarts, then up to
   * 3 full rebuilds, then gives up ("CONNEXION PERDUE" tile).
   */
  const scheduleIceRecovery = (targetUserId: string, pc: RTCPeerConnection, delayMs: number) => {
    const meta = getPeerMeta(targetUserId);
    if (meta.restartTimer) clearTimeout(meta.restartTimer);
    meta.restartTimer = setTimeout(() => {
      meta.restartTimer = null;
      if (peerConnectionsRef.current.get(targetUserId) !== pc || !activeVoiceChannelRef.current)
        return;
      if (pc.connectionState === 'connected') return;
      meta.restartAttempts += 1;
      if (meta.restartAttempts <= 3) {
        setPeerState(targetUserId, 'reconnecting');
        // The "impolite" peer restarts first; the polite one does too if nothing happens
        if (!isPolitePeer(targetUserId) || meta.restartAttempts >= 2)
          sendOffer(targetUserId, pc, true);
        scheduleIceRecovery(targetUserId, pc, 8000);
      } else if (meta.restartAttempts <= 6) {
        setPeerState(targetUserId, 'reconnecting');
        rebuildPeer(targetUserId);
      } else {
        setPeerState(targetUserId, 'failed');
        // Still together in the channel (back from sleep, network back): new attempt every 15 s,
        // with fresh relay credentials
        meta.restartTimer = setTimeout(() => {
          meta.restartTimer = null;
          if (
            peerConnectionsRef.current.get(targetUserId) !== pc ||
            pc.connectionState === 'connected'
          )
            return;
          loadVoiceIceConfig().then(() => {
            if (
              peerConnectionsRef.current.get(targetUserId) === pc &&
              activeVoiceChannelRef.current
            )
              rebuildPeer(targetUserId);
          });
        }, 15000);
      }
    }, delayMs);
  };

  /** Replaces a stuck link with a fresh one (keeping the attempt count). */
  const rebuildPeer = (targetUserId: string) => {
    const channelId = activeVoiceChannelRef.current?.id;
    if (!channelId) return;
    const attempts = getPeerMeta(targetUserId).restartAttempts;
    const old = peerConnectionsRef.current.get(targetUserId);
    if (old) {
      peerConnectionsRef.current.delete(targetUserId);
      old.close();
    }
    const meta = newPeerMeta();
    meta.restartAttempts = attempts;
    peerMetaRef.current.set(targetUserId, meta);
    const pc = createPeerConnection(targetUserId, channelId);
    if (!isPolitePeer(targetUserId)) sendOffer(targetUserId, pc);
  };

  // Create / reuse the link with a participant
  const createPeerConnection = (targetUserId: string, channelId: string) => {
    const existing = peerConnectionsRef.current.get(targetUserId);
    if (existing && existing.connectionState !== 'closed') return existing;

    const pc = new RTCPeerConnection(currentVoiceIceConfig());
    getPeerMeta(targetUserId);

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        socket.emit('voice:signal', {
          channelId,
          targetUserId,
          signal: event.candidate,
          type: 'candidate',
        });
      }
    };

    // Track added or removed while a negotiation was in progress: the browser reports it
    // as soon as the link is stable again, and the missing offer goes out then
    pc.onnegotiationneeded = () => {
      if (peerConnectionsRef.current.get(targetUserId) === pc) sendOffer(targetUserId, pc);
    };

    pc.onconnectionstatechange = () => {
      if (peerConnectionsRef.current.get(targetUserId) !== pc) return;
      const meta = getPeerMeta(targetUserId);
      switch (pc.connectionState) {
        case 'connected':
          meta.restartAttempts = 0;
          if (meta.restartTimer) clearTimeout(meta.restartTimer);
          meta.restartTimer = null;
          setPeerState(targetUserId, 'connected');
          break;
        case 'disconnected':
          // Often temporary (network change): give the link 4 s to come back on its own
          setPeerState(targetUserId, 'reconnecting');
          scheduleIceRecovery(targetUserId, pc, 4000);
          break;
        case 'failed':
          setPeerState(targetUserId, 'reconnecting');
          scheduleIceRecovery(targetUserId, pc, 0);
          break;
        default:
          break;
      }
    };

    pc.ontrack = (event) => {
      const stream = event.streams[0] || new MediaStream([event.track]);
      const screenId = getPeerMeta(targetUserId).screenStreamId;
      const isScreen = !!screenId && stream.id === screenId;

      if (event.track.kind === 'audio') {
        // A screen share's audio has its own player: it no longer replaces the mic
        const key = isScreen ? `${targetUserId}${SCREEN_AUDIO_SUFFIX}` : targetUserId;
        setRemoteAudioStreams((prev) => ({ ...prev, [key]: stream }));
        return;
      }

      setRemoteStreams((prev) => ({
        ...prev,
        [targetUserId]: screenId
          ? { ...prev[targetUserId], [isScreen ? 'screenStream' : 'videoStream']: stream }
          : // Peer that does not announce screen shares: legacy behavior
            { ...prev[targetUserId], videoStream: stream, screenStream: stream },
      }));
    };

    // Attach the existing local tracks (mic, webcam, screen)
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach((track) => {
        try {
          pc.addTrack(track, localStreamRef.current!);
        } catch (err) {
          console.warn('Piste non ajoutée à la liaison vocale :', err);
        }
      });
    }
    if (localVideoStreamRef.current) {
      localVideoStreamRef.current.getVideoTracks().forEach((track) => {
        try {
          pc.addTrack(track, localVideoStreamRef.current!);
        } catch (err) {
          console.warn('Piste non ajoutée à la liaison vocale :', err);
        }
      });
    }
    if (localScreenStreamRef.current) {
      localScreenStreamRef.current.getTracks().forEach((track) => {
        try {
          const sender = pc.addTrack(track, localScreenStreamRef.current!);
          if (track.kind === 'video') applyScreenEncoding(sender, screenShareQualityRef.current);
        } catch (err) {
          console.warn('Piste non ajoutée à la liaison vocale :', err);
        }
      });
    }

    peerConnectionsRef.current.set(targetUserId, pc);
    setPeerState(targetUserId, 'connecting');
    // Safety net: a link that does not connect within 15 s is restarted
    scheduleIceRecovery(targetUserId, pc, 15000);
    return pc;
  };

  // Renegotiate the streams with every connected peer (mic, camera or screen added/removed)
  const renegotiatePeers = async () => {
    for (const [targetUserId, pc] of peerConnectionsRef.current.entries()) {
      await sendOffer(targetUserId, pc);
    }
  };

  // Socket.IO listeners for voice channels and WebRTC signals
  useEffect(() => {
    const handleVoiceUserJoined = ({ participant }: { participant: VoiceParticipant }) => {
      setVoiceParticipants((prev) => {
        const filtered = prev.filter((p) => p.userId !== participant.userId);
        return [...filtered, participant];
      });

      // If we are in this channel, play the join sound and start a P2P connection with the new participant
      const curUser = userRef.current;
      const curVoice = activeVoiceChannelRef.current;
      if (
        curUser &&
        curVoice &&
        participant.userId !== curUser.id &&
        participant.channelId === curVoice.id
      ) {
        soundEffects.playJoin();
        // Our own join is not confirmed yet: this participant will contact us
        if (!voiceJoinAckedRef.current) return;
        // Any old link (participant back after a drop) starts over from scratch
        closePeer(participant.userId);
        const pc = createPeerConnection(participant.userId, curVoice.id);
        sendOffer(participant.userId, pc);
      }
    };

    const handleVoiceUserLeft = ({ channelId, userId }: { channelId: string; userId: string }) => {
      const curUser = userRef.current;
      const curVoice = activeVoiceChannelRef.current;
      if (curUser && curVoice && userId !== curUser.id && channelId === curVoice.id) {
        soundEffects.playLeave();
      }

      setVoiceParticipants((prev) =>
        prev.filter((p) => !(p.userId === userId && p.channelId === channelId)),
      );
      closePeer(userId);
      setRemoteStreams((prev) => {
        const copy = { ...prev };
        delete copy[userId];
        return copy;
      });
      setRemoteAudioStreams((prev) => {
        const copy = { ...prev };
        delete copy[userId];
        delete copy[`${userId}${SCREEN_AUDIO_SUFFIX}`];
        return copy;
      });
      setSpeakingUsers((prev) => {
        const copy = new Set(prev);
        copy.delete(userId);
        return copy;
      });
    };

    const handleVoiceStateChanged = ({
      channelId,
      userId,
      isMuted: muted,
      isDeafened: deafened,
      isVideoEnabled: videoEnabled,
      isScreenSharing: screenSharing,
    }: {
      channelId: string;
      userId: string;
      isMuted: boolean;
      isDeafened: boolean;
      isVideoEnabled?: boolean;
      isScreenSharing?: boolean;
    }) => {
      const curVoice = activeVoiceChannelRef.current;
      const curUser = userRef.current;
      if (curVoice && channelId === curVoice.id && userId !== curUser?.id) {
        setVoiceParticipants((prev) => {
          const prevParticipant = prev.find(
            (p) => p.userId === userId && p.channelId === channelId,
          );
          if (screenSharing === true && !prevParticipant?.isScreenSharing) {
            soundEffects.playScreenShare();
          } else if (screenSharing === false && prevParticipant?.isScreenSharing) {
            soundEffects.playStopScreenShare();
          }
          if (videoEnabled === true && !prevParticipant?.isVideoEnabled) {
            soundEffects.playScreenShare();
          } else if (videoEnabled === false && prevParticipant?.isVideoEnabled) {
            soundEffects.playStopScreenShare();
          }
          return prev.map((p) =>
            p.userId === userId && p.channelId === channelId
              ? {
                  ...p,
                  isMuted: muted,
                  isDeafened: deafened,
                  isVideoEnabled: videoEnabled !== undefined ? videoEnabled : p.isVideoEnabled,
                  isScreenSharing: screenSharing !== undefined ? screenSharing : p.isScreenSharing,
                }
              : p,
          );
        });
        return;
      }

      setVoiceParticipants((prev) =>
        prev.map((p) =>
          p.userId === userId && p.channelId === channelId
            ? {
                ...p,
                isMuted: muted,
                isDeafened: deafened,
                isVideoEnabled: videoEnabled !== undefined ? videoEnabled : p.isVideoEnabled,
                isScreenSharing: screenSharing !== undefined ? screenSharing : p.isScreenSharing,
              }
            : p,
        ),
      );
    };

    const handleVoiceServerState = ({ participants }: { participants: VoiceParticipant[] }) => {
      const me = userRef.current?.id;
      if (
        me &&
        participants.some(
          (p) => p.userId === me && p.channelId === activeVoiceChannelRef.current?.id,
        )
      ) {
        voiceJoinAckedRef.current = true;
      }
      // A private call's state: it is added to the server's channel list instead of replacing it
      if (participants.length > 0 && participants.every((p) => isDmCallChannel(p.channelId))) {
        const ids = new Set(participants.map((p) => p.userId));
        setVoiceParticipants((prev) => [
          ...prev.filter((p) => !ids.has(p.userId) && !isDmCallChannel(p.channelId)),
          ...participants,
        ]);
        return;
      }
      setVoiceParticipants(participants);
    };

    const handleVoiceSignal = async ({
      channelId,
      senderUserId,
      signal,
      type,
      streams,
    }: {
      channelId: string;
      senderUserId: string;
      signal: any;
      type: 'offer' | 'answer' | 'candidate';
      streams?: { screen?: string };
    }) => {
      const curUser = userRef.current;
      if (!curUser || senderUserId === curUser.id) return;
      // Signal from a channel we have left in the meantime: ignored
      if (activeVoiceChannelRef.current?.id !== channelId) return;
      const pc = createPeerConnection(senderUserId, channelId);
      const meta = getPeerMeta(senderUserId);

      try {
        if (type === 'offer') {
          const collision = meta.makingOffer || pc.signalingState !== 'stable';
          meta.ignoreOffer = !isPolitePeer(senderUserId) && collision;
          if (meta.ignoreOffer) return; // The peer will yield and answer our offer
          meta.screenStreamId = typeof streams?.screen === 'string' ? streams.screen : null;
          try {
            // Polite peer on crossed offers: the browser withdraws our offer automatically
            await pc.setRemoteDescription(signal);
          } catch (err) {
            // Browsers without automatic rollback: do it ourselves, then retry
            if (pc.signalingState !== 'have-local-offer') throw err;
            await pc.setLocalDescription({ type: 'rollback' });
            await pc.setRemoteDescription(signal);
          }
          await flushPendingCandidates(senderUserId, pc);
          // Our own offer preparation may already have produced the answer: nothing more to do
          if (pc.signalingState === 'have-remote-offer') {
            await pc.setLocalDescription();
            emitLocalDescription(senderUserId, pc);
          }
        } else if (type === 'answer') {
          // Answer to an abandoned offer (crossed offers): irrelevant
          if (pc.signalingState !== 'have-local-offer') return;
          await pc.setRemoteDescription(signal);
          meta.offerRetries = 0;
          await flushPendingCandidates(senderUserId, pc);
        } else if (type === 'candidate') {
          if (!pc.remoteDescription) {
            meta.pendingCandidates.push(signal);
            return;
          }
          try {
            await pc.addIceCandidate(signal);
          } catch (err) {
            if (!meta.ignoreOffer) throw err;
          }
        }
      } catch (err) {
        console.warn('Traitement signal WebRTC :', err);
      }
    };

    socket.on('voice:user_joined', handleVoiceUserJoined);
    socket.on('voice:user_left', handleVoiceUserLeft);
    socket.on('voice:state_changed', handleVoiceStateChanged);
    socket.on('voice:server_state', handleVoiceServerState);
    socket.on('voice:signal', handleVoiceSignal);

    return () => {
      socket.off('voice:user_joined', handleVoiceUserJoined);
      socket.off('voice:user_left', handleVoiceUserLeft);
      socket.off('voice:state_changed', handleVoiceStateChanged);
      socket.off('voice:server_state', handleVoiceServerState);
      socket.off('voice:signal', handleVoiceSignal);
    };
  }, []);

  // Sync the voice participants when switching server
  useEffect(() => {
    if (activeServer) {
      socket.emit('voice:get_server_state', { serverId: activeServer.id });
    }
  }, [activeServer?.id]);

  // Action: join a voice channel (click on the channel, or session restore on refresh)
  /**
   * Joins a voice channel, or an answered private call (isDmCall: virtual channel "call:<id>"
   * without a server, never remembered for the automatic return).
   */
  /** Prepares a call's audio during the user's gesture (iOS Safari blocks it otherwise). */
  const primeCallAudio = () => {
    primeVoiceAudio();
    primeSpeakingDetection();
  };

  /** Is voice possible in this browser? (missing from the Linux app's web engine). Warns otherwise. */
  const ensureVoiceSupported = () => {
    if (typeof RTCPeerConnection !== 'undefined') return true;
    toast.warning(
      i18n.t('useVoiceEngine.voiceIsNotAvailableIn'),
      i18n.t('useVoiceEngine.voiceUnavailable'),
    );
    return false;
  };

  const handleJoinVoiceChannel = (
    channel: Channel,
    serverOverride?: Server,
    isAutoRestore: boolean = false,
    isDmCall: boolean = false,
  ) => {
    if (!ensureVoiceSupported()) return;

    const targetServer = serverOverride || (isDmCall ? null : activeServer);
    if (!user || (!targetServer && !isDmCall)) return;
    // "Join" tap: audio starts during the gesture (required by iOS Safari)
    if (!isAutoRestore) primeCallAudio();

    // The ref is up to date from the join (the React state only on the next render): a quick
    // double trigger does not send two joins to the server
    if ((activeVoiceChannelRef.current ?? activeVoiceChannel)?.id === channel.id) {
      // Already connected to this channel: switch the main view to it on a user action
      if (!isAutoRestore && targetServer) {
        setActiveChannel(channel);
        setStoredNav({ type: 'server', serverId: targetServer.id, channelId: channel.id });
      }
      return;
    }

    // Joining a channel cancels the private call being placed (a received call keeps ringing)
    if (
      !isDmCall &&
      dmCallRef.current?.status === 'ringing' &&
      dmCallRef.current.direction === 'outgoing'
    ) {
      socket.emit('call:cancel', { callId: dmCallRef.current.callId });
      soundEffects.stopRing();
      setDmCall(null);
    }

    // Leave the old channel (or hang up the private call) if connected elsewhere
    if (activeVoiceChannel) {
      const prevServerId = activeVoiceServer?.id || targetServer?.id || '';
      socket.emit('voice:leave', { serverId: prevServerId, channelId: activeVoiceChannel.id });
      if (isDmCallChannel(activeVoiceChannel.id)) {
        setDmCall(null);
        dmCallRef.current = null;
      }
      stopLocalMic();
      if (localVideoStreamRef.current) {
        localVideoStreamRef.current.getTracks().forEach((t) => t.stop());
        localVideoStreamRef.current = null;
      }
      if (localScreenStreamRef.current) {
        localScreenStreamRef.current.getTracks().forEach((t) => t.stop());
        localScreenStreamRef.current = null;
      }
      setLocalVideoStream(null);
      setLocalScreenStream(null);
      setIsVideoEnabled(false);
      setIsScreenSharing(false);
      closeAllPeers();
    }

    // Save the active session in localStorage so it survives a refresh (F5 / Ctrl+R)
    // (a private call is never remembered, and clears the previous channel)
    setStoredVoiceSession(
      targetServer ? { serverId: targetServer.id, channelId: channel.id } : null,
    );

    // IMMEDIATE state update (no perceived latency). The refs are updated right away:
    // the actual join (step 3) and incoming signals rely on them before the next render.
    activeVoiceChannelRef.current = channel;
    activeVoiceServerRef.current = targetServer;
    setActiveVoiceChannel(channel);
    setActiveVoiceServer(targetServer);
    if (!isAutoRestore && targetServer) {
      setActiveChannel(channel);
      setStoredNav({ type: 'server', serverId: targetServer.id, channelId: channel.id });
    }
    setVoiceDuration(0);
    soundEffects.playJoin();

    // Optimistically add ourselves to the participant list right away
    const localParticipant: VoiceParticipant = {
      userId: user.id,
      username: user.username,
      discriminator: user.discriminator || '0001',
      avatarUrl: user.avatarUrl || null,
      channelId: channel.id,
      serverId: targetServer?.id ?? '',
      isMuted,
      isDeafened,
      isVideoEnabled: false,
      isScreenSharing: false,
      joinedAt: new Date().toISOString(),
    };
    setVoiceParticipants((prev) => {
      const filtered = prev.filter((p) => p.userId !== user.id);
      return [...filtered, localParticipant];
    });

    // Broadcast the event in real time, once the relay configuration is known: the links
    // created when offers arrive must go through the relay (hidden IP addresses)
    loadVoiceIceConfig().then(() => {
      if (activeVoiceChannelRef.current?.id !== channel.id) return; // channel left in the meantime
      voiceJoinAckedRef.current = false;
      socket.emit('voice:join', {
        serverId: targetServer?.id ?? '',
        channelId: channel.id,
        isMuted: isMutedRef.current,
        isDeafened: isDeafenedRef.current,
        isVideoEnabled: false,
        isScreenSharing: false,
      });
    });

    // Non-blocking mic stream setup in the background, with a resilient fallback
    const currentVoiceSettings = getVoiceSettings();
    acquireLocalMic(currentVoiceSettings)
      .then(({ sent: stream, raw, chain }) => {
        // Channel left (or changed) while the mic was opening: close what was just opened
        if (activeVoiceChannelRef.current?.id !== channel.id || localStreamRef.current) {
          chain?.cleanup();
          raw.getTracks().forEach((t) => t.stop());
          return;
        }
        rawMicStreamRef.current = raw;
        watchMicEnd(raw);
        voiceChainRef.current = chain;
        lastInputDeviceRef.current = currentVoiceSettings.selectedInputId;
        lastBruitZeroRef.current = currentVoiceSettings.bruitZeroEnabled;
        localStreamRef.current = stream;
        stream.getAudioTracks().forEach((t) => {
          t.enabled = isMicOpen(isMuted, isDeafened);
        });
        // Attach the audio track to every existing WebRTC connection
        peerConnectionsRef.current.forEach((pc) => {
          stream.getAudioTracks().forEach((track) => {
            try {
              pc.addTrack(track, stream);
            } catch (err) {
              console.warn('Piste non ajoutée à la liaison vocale :', err);
            }
          });
        });
        renegotiatePeers();
      })
      .catch((err) => {
        console.warn('Accès micro non accordé ou indisponible :', err);
        if (activeVoiceChannelRef.current?.id === channel.id)
          toast.error(micErrorMessage(err), i18n.t('voiceSettingsTab.audioMicrophone'));
      });
  };

  // Action: leave the voice channel
  const handleLeaveVoiceChannel = () => {
    // Remove the saved voice session
    setStoredVoiceSession(null);

    if (!activeVoiceChannel) return;

    // Hanging up a private call: it ends for both
    const leavingCall = dmCallRef.current;
    if (leavingCall && isDmCallChannel(activeVoiceChannel.id)) {
      socket.emit('call:hangup', { callId: leavingCall.callId });
      setDmCall(null);
    }

    const serverId = activeVoiceServer?.id || activeServer?.id;
    if (serverId) {
      socket.emit('voice:leave', {
        serverId,
        channelId: activeVoiceChannel.id,
      });
    }

    stopLocalMic();

    if (localVideoStreamRef.current) {
      localVideoStreamRef.current.getTracks().forEach((t) => t.stop());
      localVideoStreamRef.current = null;
    }
    setLocalVideoStream(null);
    setIsVideoEnabled(false);

    if (localScreenStreamRef.current) {
      localScreenStreamRef.current.getTracks().forEach((t) => t.stop());
      localScreenStreamRef.current = null;
    }
    setLocalScreenStream(null);
    setIsScreenSharing(false);

    activeVoiceChannelRef.current = null;
    activeVoiceServerRef.current = null;
    closeAllPeers();
    setSpeakingUsers(new Set());

    // Optimistic immediate removal
    setVoiceParticipants((prev) => prev.filter((p) => p.userId !== user?.id));
    setActiveVoiceChannel(null);
    setActiveVoiceServer(null);
    setVoiceDuration(0);
    soundEffects.playLeave();
  };
  handleLeaveVoiceChannelRef.current = handleLeaveVoiceChannel;

  // Automatically restore the voice session after a page reload (F5 / Ctrl+R)
  const hasAutoRejoinedVoiceRef = useRef(false);
  useEffect(() => {
    if (hasAutoRejoinedVoiceRef.current) return;
    if (!user || !isConnected) return;

    const session = getStoredVoiceSession();
    if (!session?.serverId || !session?.channelId) return;

    // Find the target server among the loaded servers
    const targetServer = servers.find((s) => s.id === session.serverId);
    if (!targetServer) {
      if (isServersLoaded) {
        setStoredVoiceSession(null);
      }
      return;
    }

    const targetChannel = targetServer.channels?.find(
      (c) => c.id === session.channelId && c.type === 'VOICE',
    );
    if (!targetChannel) {
      if (isServersLoaded) {
        setStoredVoiceSession(null);
      }
      return;
    }

    hasAutoRejoinedVoiceRef.current = true;
    handleJoinVoiceChannel(targetChannel, targetServer, true);
  }, [user, isConnected, servers, isServersLoaded]);

  // Local speech detector (active mic)
  useEffect(() => {
    if (!activeVoiceChannel || isMuted || !user?.id) {
      setSpeakingUsers((prev) => {
        if (!user?.id || !prev.has(user.id)) return prev;
        const next = new Set(prev);
        next.delete(user.id);
        return next;
      });
      return;
    }

    const userId = user.id;
    // The mic can arrive after joining the channel (iOS permission): the stream is read continuously
    return watchSpeaking(
      () => localStreamRef.current,
      (speaking) =>
        setSpeakingUsers((prev) => {
          if (speaking === prev.has(userId)) return prev;
          const next = new Set(prev);
          if (speaking) next.add(userId);
          else next.delete(userId);
          return next;
        }),
    );
  }, [activeVoiceChannel?.id, isMuted, user?.id]);

  // ---------------------------------------------------------------------------------------------
  // PRIVATE CALLS: the server is the referee (one call per person, 30 s of ringing); once
  // answered, the call uses the voice channel engine with a virtual channel "call:<id>".
  // ---------------------------------------------------------------------------------------------
  /** Starts the answered call: leave any voice channel, then join the call. */
  const startDmCallSession = (call: DmCallState) => {
    soundEffects.stopRing();
    const current = activeVoiceChannelRef.current;
    if (current && !isDmCallChannel(current.id)) {
      toast.info(
        i18n.t('useVoiceEngine.leftTheVoiceChannelFor', {
          name: current.name,
          username: call.peer.username,
        }),
        i18n.t('useVoiceEngine.privateCall'),
      );
    }
    const callChannel: Channel = {
      id: call.channelId,
      serverId: '',
      name: call.peer.username,
      type: 'VOICE',
      position: 0,
      createdAt: new Date().toISOString(),
    };
    setDmCall({ ...call, status: 'active' });
    handleJoinVoiceChannel(callChannel, undefined, false, true);
  };

  /** The server ended the call: leave the call locally if it was answered. */
  const endDmCallSession = () => {
    const current = activeVoiceChannelRef.current;
    if (current && isDmCallChannel(current.id)) handleLeaveVoiceChannel();
  };
  dmCallActionsRef.current = { startSession: startDmCallSession, endSession: endDmCallSession };

  /** Calls a friend from their private conversation. */
  const startDmCall = (friend: FriendUser, video: boolean) => {
    const current = dmCallRef.current;
    // The friend is already calling me: calling means answering
    if (
      current &&
      current.peer.id === friend.id &&
      current.direction === 'incoming' &&
      current.status === 'ringing'
    ) {
      acceptDmCall();
      return;
    }
    if (current) {
      toast.warning(
        current.peer.id === friend.id
          ? i18n.t('useVoiceEngine.aCallWithThisPerson')
          : i18n.t('useVoiceEngine.aCallWithIsAlready', { username: current.peer.username }),
        i18n.t('useVoiceEngine.privateCall'),
      );
      return;
    }
    if (!ensureVoiceSupported()) return;
    primeCallAudio(); // the call will start when the friend answers, outside this gesture
    socket.emit('call:invite', { friendId: friend.id, video });
  };

  /** Answer (from the conversation or the incoming call toast): opens the conversation. */
  const acceptDmCall = () => {
    const call = dmCallRef.current;
    if (!call || call.direction !== 'incoming' || call.status !== 'ringing') return;
    if (!ensureVoiceSupported()) return;
    soundEffects.stopRing();
    primeCallAudio();
    if (activeServer || selectedDmFriend?.id !== call.peer.id)
      selectDmFriend(peerAsFriend(call.peer));
    socket.emit('call:accept', { callId: call.callId });
  };

  const declineDmCall = () => {
    const call = dmCallRef.current;
    if (!call || call.status !== 'ringing') return;
    soundEffects.stopRing();
    socket.emit(call.direction === 'incoming' ? 'call:decline' : 'call:cancel', {
      callId: call.callId,
    });
    setDmCall(null);
  };

  // Call events sent by the server
  useEffect(() => {
    const onRinging = (data: {
      callId: string;
      channelId: string;
      peer: DmCallState['peer'];
      video: boolean;
      ownerSocketId: string;
    }) => {
      if (data.ownerSocketId !== socket.id) return; // call placed from another window
      setDmCall({
        callId: data.callId,
        channelId: data.channelId,
        peer: data.peer,
        video: data.video,
        direction: 'outgoing',
        status: 'ringing',
      });
      soundEffects.startRing('outgoing');
    };
    const onIncoming = (data: {
      callId: string;
      channelId: string;
      peer: DmCallState['peer'];
      video: boolean;
    }) => {
      if (dmCallRef.current) return; // the server prevents it; just in case
      setDmCall({
        callId: data.callId,
        channelId: data.channelId,
        peer: data.peer,
        video: data.video,
        direction: 'incoming',
        status: 'ringing',
      });
      soundEffects.startRing('incoming');
    };
    const onAccepted = (data: {
      callId: string;
      acceptedBySocketId: string;
      callerSocketId: string;
    }) => {
      const call = dmCallRef.current;
      if (!call || call.callId !== data.callId) return;
      soundEffects.stopRing();
      const handledHere =
        call.direction === 'outgoing'
          ? data.callerSocketId === socket.id
          : data.acceptedBySocketId === socket.id;
      if (!handledHere) {
        setDmCall(null);
        if (call.direction === 'incoming')
          toast.info(
            i18n.t('useVoiceEngine.callAnsweredOnAnotherDevice'),
            i18n.t('useVoiceEngine.privateCall'),
          );
        return;
      }
      dmCallActionsRef.current.startSession(call);
    };
    const onEnded = (data: { callId: string; reason: string; byUserId?: string }) => {
      const call = dmCallRef.current;
      if (!call || call.callId !== data.callId) return;
      soundEffects.stopRing();
      const wasActive = call.status === 'active';
      const byMe = data.byUserId === userRef.current?.id;
      setDmCall(null);
      if (wasActive) dmCallActionsRef.current.endSession();
      const name = `@${call.peer.username}`;
      if (byMe) return;
      if (
        call.direction === 'incoming' &&
        !wasActive &&
        (data.reason === 'missed' || data.reason === 'cancelled')
      ) {
        toast.warning(
          i18n.t('useVoiceEngine.missedCallFrom', { name }),
          i18n.t('useVoiceEngine.missedCall'),
        );
      } else if (data.reason === 'declined') {
        toast.info(
          i18n.t('useVoiceEngine.declinedTheCall', { name }),
          i18n.t('useVoiceEngine.privateCall'),
        );
      } else if (data.reason === 'missed') {
        toast.info(
          i18n.t('useVoiceEngine.didNotAnswer', { name }),
          i18n.t('useVoiceEngine.privateCall'),
        );
      } else if (data.reason === 'connection_lost') {
        toast.warning(
          i18n.t('useVoiceEngine.theCallWasInterruptedThe'),
          i18n.t('useVoiceEngine.privateCall'),
        );
      }
    };
    const onUnavailable = (data: { friendId: string; reason: string }) => {
      const messages: Record<string, string> = {
        busy: i18n.t('useVoiceEngine.thisPersonIsAlreadyIn'),
        offline: i18n.t('useVoiceEngine.thisPersonIsNotConnected'),
        forbidden: i18n.t('useVoiceEngine.youCannotCallThisPerson'),
        already_in_call: i18n.t('useVoiceEngine.aCallIsAlreadyIn'),
      };
      toast.warning(
        messages[data.reason] || i18n.t('useVoiceEngine.callFailed'),
        i18n.t('useVoiceEngine.privateCall'),
      );
    };
    socket.on('call:ringing', onRinging);
    socket.on('call:incoming', onIncoming);
    socket.on('call:accepted', onAccepted);
    socket.on('call:ended', onEnded);
    socket.on('call:unavailable', onUnavailable);
    return () => {
      socket.off('call:ringing', onRinging);
      socket.off('call:incoming', onIncoming);
      socket.off('call:accepted', onAccepted);
      socket.off('call:ended', onEnded);
      socket.off('call:unavailable', onUnavailable);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Account switch or sign-out: no more call in progress in this window
  useEffect(() => {
    soundEffects.stopRing();
    setDmCall(null);
  }, [user?.id]);

  // Video call: the camera turns on once the call is answered and the virtual channel joined
  const dmVideoStartedForRef = useRef<string | null>(null);
  useEffect(() => {
    if (!dmCall || dmCall.status !== 'active' || !dmCall.video) return;
    if (
      activeVoiceChannel?.id !== dmCall.channelId ||
      dmVideoStartedForRef.current === dmCall.callId
    )
      return;
    dmVideoStartedForRef.current = dmCall.callId;
    if (!isVideoEnabled) toggleVideo();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dmCall, activeVoiceChannel?.id]);

  // Action: mute / unmute the mic (input)
  const toggleMute = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);

    // Unmuting the mic while deafened also turns off deafen
    let nextDeafened = isDeafened;
    if (!nextMuted && isDeafened) {
      nextDeafened = false;
      setIsDeafened(false);
    }

    soundEffects.playMute(nextMuted);

    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = isMicOpen(nextMuted, nextDeafened);
      });
    }

    // Optimistic local update right away
    if (user) {
      setVoiceParticipants((prev) =>
        prev.map((p) =>
          p.userId === user.id ? { ...p, isMuted: nextMuted, isDeafened: nextDeafened } : p,
        ),
      );
    }

    if (activeVoiceChannel) {
      socket.emit('voice:state_update', {
        serverId: activeVoiceServer?.id || activeServer?.id || '',
        channelId: activeVoiceChannel.id,
        isMuted: nextMuted,
        isDeafened: nextDeafened,
        isVideoEnabled,
        isScreenSharing,
      });
    }
  };

  // Action: deafen (cut output AND input)
  const toggleDeafen = () => {
    const nextDeafened = !isDeafened;
    setIsDeafened(nextDeafened);
    soundEffects.playDeafen(nextDeafened);

    // Deafening always mutes the mic input too
    const nextMuted = nextDeafened ? true : false;
    setIsMuted(nextMuted);

    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = isMicOpen(nextMuted, nextDeafened);
      });
    }

    // Optimistic local update right away
    if (user) {
      setVoiceParticipants((prev) =>
        prev.map((p) =>
          p.userId === user.id ? { ...p, isMuted: nextMuted, isDeafened: nextDeafened } : p,
        ),
      );
    }

    if (activeVoiceChannel) {
      socket.emit('voice:state_update', {
        serverId: activeVoiceServer?.id || activeServer?.id || '',
        channelId: activeVoiceChannel.id,
        isMuted: nextMuted,
        isDeafened: nextDeafened,
        isVideoEnabled,
        isScreenSharing,
      });
    }
  };

  // Action: turn the webcam (video) on / off
  const toggleVideo = async () => {
    if (!activeVoiceChannel || !user) return;

    if (isVideoEnabled) {
      // Turn the camera off
      setIsVideoEnabled(false);
      soundEffects.playStopScreenShare();
      if (localVideoStreamRef.current) {
        localVideoStreamRef.current.getTracks().forEach((track) => {
          track.stop();
          peerConnectionsRef.current.forEach((pc) => {
            const sender = pc.getSenders().find((s) => s.track === track);
            if (sender) {
              try {
                pc.removeTrack(sender);
              } catch {}
            }
          });
        });
        localVideoStreamRef.current = null;
      }
      setLocalVideoStream(null);

      setVoiceParticipants((prev) =>
        prev.map((p) => (p.userId === user.id ? { ...p, isVideoEnabled: false } : p)),
      );

      socket.emit('voice:state_update', {
        serverId: activeVoiceServer?.id || activeServer?.id || '',
        channelId: activeVoiceChannel.id,
        isMuted,
        isDeafened,
        isVideoEnabled: false,
        isScreenSharing,
      });

      renegotiatePeers();
    } else {
      // Turn the camera on
      try {
        if (!navigator?.mediaDevices?.getUserMedia) {
          toast.error(
            i18n.t('useVoiceEngine.yourBrowserDoesNotSupport'),
            i18n.t('useVoiceEngine.videoFeedNotSupported'),
          );
          return;
        }

        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            width: { ideal: 1280 },
            height: { ideal: 720 },
            facingMode: 'user',
          },
          audio: false,
        });

        localVideoStreamRef.current = stream;
        setLocalVideoStream(stream);
        setIsVideoEnabled(true);
        soundEffects.playScreenShare();
        // Camera turned on from another screen: show the voice channel so you can see yourself
        if (activeVoiceServer && activeChannel?.id !== activeVoiceChannel.id) {
          goToServer(activeVoiceServer, activeVoiceChannel);
        }

        setVoiceParticipants((prev) =>
          prev.map((p) => (p.userId === user.id ? { ...p, isVideoEnabled: true } : p)),
        );

        socket.emit('voice:state_update', {
          serverId: activeVoiceServer?.id || activeServer?.id || '',
          channelId: activeVoiceChannel.id,
          isMuted,
          isDeafened,
          isVideoEnabled: true,
          isScreenSharing,
        });

        stream.getVideoTracks().forEach((track) => {
          peerConnectionsRef.current.forEach((pc) => {
            try {
              pc.addTrack(track, stream);
            } catch (err) {
              console.warn('Piste non ajoutée à la liaison vocale :', err);
            }
          });
        });

        renegotiatePeers();

        const videoTrack = stream.getVideoTracks()[0];
        if (videoTrack) {
          videoTrack.onended = () => {
            setIsVideoEnabled(false);
            soundEffects.playStopScreenShare();
            setLocalVideoStream(null);
            localVideoStreamRef.current = null;
            if (activeVoiceChannelRef.current) {
              socket.emit('voice:state_update', {
                serverId: activeVoiceServer?.id || activeServer?.id || '',
                channelId: activeVoiceChannelRef.current.id,
                isMuted,
                isDeafened,
                isVideoEnabled: false,
                isScreenSharing,
              });
            }
          };
        }
      } catch (err: any) {
        console.error('Erreur accès webcam :', err);
        toast.error(
          i18n.t('useVoiceEngine.couldNotAccessTheWebcam') +
            (err.message || i18n.t('useVoiceEngine.permissionDenied')),
          i18n.t('useVoiceEngine.videoFeedPermission'),
        );
      }
    }
  };

  // Action: start / stop live screen sharing
  const toggleScreenShare = async () => {
    if (!activeVoiceChannel || !user) return;

    if (isScreenSharing) {
      // Stop screen sharing
      setIsScreenSharing(false);
      soundEffects.playStopScreenShare();
      if (localScreenStreamRef.current) {
        localScreenStreamRef.current.getTracks().forEach((track) => {
          track.stop();
          peerConnectionsRef.current.forEach((pc) => {
            const sender = pc.getSenders().find((s) => s.track === track);
            if (sender) {
              try {
                pc.removeTrack(sender);
              } catch {}
            }
          });
        });
        localScreenStreamRef.current = null;
      }
      setLocalScreenStream(null);

      setVoiceParticipants((prev) =>
        prev.map((p) => (p.userId === user.id ? { ...p, isScreenSharing: false } : p)),
      );

      socket.emit('voice:state_update', {
        serverId: activeVoiceServer?.id || activeServer?.id || '',
        channelId: activeVoiceChannel.id,
        isMuted,
        isDeafened,
        isVideoEnabled,
        isScreenSharing: false,
      });

      renegotiatePeers();
    } else {
      if (!navigator?.mediaDevices?.getDisplayMedia) {
        toast.error(
          i18n.t('useVoiceEngine.yourBrowserDoesNotSupport2'),
          i18n.t('useVoiceEngine.broadcastNotSupported'),
        );
        return;
      }
      // KZZT setup window (source, quality, sound), then the system picker
      setIsScreenShareModalOpen(true);
    }
  };

  /** Starts the stream with the options from the setup window (called on the "LANCER" click). */
  const startScreenShare = async (options: ScreenShareOptions) => {
    setIsScreenShareModalOpen(false);
    if (!activeVoiceChannel || !user || isScreenSharing) return;
    const quality = SCREEN_SHARE_QUALITIES[options.quality];
    {
      // System picker, filtered on the chosen source type when it allows it
      try {
        const stream = await navigator.mediaDevices.getDisplayMedia({
          video: {
            displaySurface: options.surface,
            width: { ideal: quality.width },
            height: { ideal: quality.height },
            frameRate: { ideal: quality.frameRate, max: quality.frameRate },
          } as MediaTrackConstraints,
          audio: options.withAudio,
          // Hints for Chrome: do not offer the KZZT tab itself, allow switching source
          ...({ selfBrowserSurface: 'exclude', surfaceSwitching: 'include' } as object),
        });
        const screenVideoTrack = stream.getVideoTracks()[0];
        // 60 fps: favor smoothness (games, videos); otherwise sharpness (text, code)
        if (screenVideoTrack)
          screenVideoTrack.contentHint = quality.frameRate >= 60 ? 'motion' : 'detail';

        localScreenStreamRef.current = stream;
        setLocalScreenStream(stream);
        setIsScreenSharing(true);
        soundEffects.playScreenShare();

        setVoiceParticipants((prev) =>
          prev.map((p) => (p.userId === user.id ? { ...p, isScreenSharing: true } : p)),
        );

        socket.emit('voice:state_update', {
          serverId: activeVoiceServer?.id || activeServer?.id || '',
          channelId: activeVoiceChannel.id,
          isMuted,
          isDeafened,
          isVideoEnabled,
          isScreenSharing: true,
        });

        stream.getTracks().forEach((track) => {
          peerConnectionsRef.current.forEach((pc) => {
            try {
              const sender = pc.addTrack(track, stream);
              if (track.kind === 'video') applyScreenEncoding(sender, options.quality);
            } catch (err) {
              console.warn('Piste non ajoutée à la liaison vocale :', err);
            }
          });
        });
        screenShareQualityRef.current = options.quality;

        renegotiatePeers();

        // Detect a native stop by the browser ("Stop sharing" bar)
        const screenTrack = stream.getVideoTracks()[0];
        if (screenTrack) {
          screenTrack.onended = () => {
            setIsScreenSharing(false);
            soundEffects.playStopScreenShare();
            setLocalScreenStream(null);
            localScreenStreamRef.current = null;
            setVoiceParticipants((prev) =>
              prev.map((p) => (p.userId === user.id ? { ...p, isScreenSharing: false } : p)),
            );
            if (activeVoiceChannelRef.current) {
              socket.emit('voice:state_update', {
                serverId: activeVoiceServer?.id || activeServer?.id || '',
                channelId: activeVoiceChannelRef.current.id,
                isMuted,
                isDeafened,
                isVideoEnabled: isVideoEnabledRef.current,
                isScreenSharing: false,
              });
            }
          };
        }
      } catch (err: any) {
        if (err.name !== 'NotAllowedError') {
          console.error("Erreur partage d'écran :", err);
          toast.error(
            i18n.t('useVoiceEngine.couldNotStartScreenSharing') +
              (err.message || i18n.t('serverSettingsModal.error')),
            i18n.t('useVoiceEngine.broadcastError'),
          );
        }
      }
    }
  };

  /** Maximum bitrate and frame rate of the outgoing screen track, based on the chosen quality. */
  const applyScreenEncoding = (sender: RTCRtpSender, q: ScreenShareQuality) => {
    const quality = SCREEN_SHARE_QUALITIES[q];
    const params = sender.getParameters();
    if (!params.encodings || params.encodings.length === 0) params.encodings = [{}];
    params.encodings.forEach((enc) => {
      enc.maxBitrate = quality.maxBitrate;
      enc.maxFramerate = quality.frameRate;
    });
    sender.setParameters(params).catch(() => {});
  };

  return {
    acceptDmCall,
    activeVoiceChannel,
    activeVoiceChannelRef,
    activeVoiceServer,
    activeVoiceServerRef,
    applyMicOpen,
    closeAllPeers,
    declineDmCall,
    dmCall,
    formatVoiceDuration,
    handleJoinVoiceChannel,
    handleLeaveVoiceChannel,
    isDeafened,
    isDeafenedRef,
    isMuted,
    isMutedRef,
    isScreenShareModalOpen,
    isScreenSharing,
    isScreenSharingRef,
    isVideoEnabled,
    isVideoEnabledRef,
    localScreenStream,
    localVideoStream,
    micTestingRef,
    peerConnStates,
    pttTalkingRef,
    remoteAudioStreams,
    remoteStreams,
    setIsScreenShareModalOpen,
    setSpeakingUsers,
    setVoiceParticipants,
    speakingUsers,
    startDmCall,
    startScreenShare,
    toggleDeafen,
    toggleMute,
    toggleScreenShare,
    toggleVideo,
    voiceDuration,
    voiceJoinAckedRef,
    voiceParticipants,
    voiceSettings,
  };
}
