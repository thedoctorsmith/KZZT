import { API_BASE_URL, fetchWithAuth } from './api';
import i18n from '../i18n';

/**
 * Network configuration for voice calls (ICE servers), provided by the API (/api/voice/ice-servers).
 *
 * In production, the API hands out temporary credentials for the Cloudflare relay and forces all traffic
 * through it (iceTransportPolicy "relay"): participants do not see each other's IP address.
 * Credentials last 24 h; new ones are requested past 12 h for new connections.
 */

const REFRESH_AFTER_MS = 12 * 60 * 60 * 1000;
const FALLBACK: RTCConfiguration = { iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }] };

let cached: { config: RTCConfiguration; fetchedAt: number } | null = null;
let pending: Promise<RTCConfiguration> | null = null;

/** Fetches (or reuses) the configuration; never throws. */
export function loadVoiceIceConfig(): Promise<RTCConfiguration> {
  if (cached && Date.now() - cached.fetchedAt < REFRESH_AFTER_MS)
    return Promise.resolve(cached.config);
  if (pending) return pending;
  pending = (async () => {
    try {
      const res = await fetchWithAuth(`${API_BASE_URL}/api/voice/ice-servers`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as {
        iceServers?: RTCIceServer[];
        iceTransportPolicy?: RTCIceTransportPolicy;
      };
      if (!Array.isArray(data.iceServers) || data.iceServers.length === 0)
        throw new Error(i18n.t('voiceIce.emptyResponse'));
      const config: RTCConfiguration = {
        iceServers: data.iceServers,
        iceTransportPolicy: data.iceTransportPolicy === 'relay' ? 'relay' : 'all',
      };
      cached = { config, fetchedAt: Date.now() };
      return config;
    } catch (err) {
      console.warn('Configuration du relais vocal indisponible, liaison directe :', err);
      return cached?.config ?? FALLBACK;
    } finally {
      pending = null;
    }
  })();
  return pending;
}

/** Last known configuration (to create a connection without waiting). */
export function currentVoiceIceConfig(): RTCConfiguration {
  return cached?.config ?? FALLBACK;
}

/** State of a voice link with a participant, shown on their tile. */
export type PeerConnState = 'connecting' | 'connected' | 'reconnecting' | 'failed';

/**
 * Negotiation tracking for a link (W3C "perfect negotiation" pattern):
 * - makingOffer / ignoreOffer: resolving crossed offers (camera and screen turned on at the same time);
 * - pendingCandidates: candidates received before the remote description, applied afterwards;
 * - restart*: automatic restarts after a drop;
 * - screenStreamId: screen-share stream announced by the peer (to tell it apart from their camera).
 */
export interface PeerMeta {
  makingOffer: boolean;
  ignoreOffer: boolean;
  pendingCandidates: RTCIceCandidateInit[];
  restartAttempts: number;
  restartTimer: ReturnType<typeof setTimeout> | null;
  screenStreamId: string | null;
  /** Successive resends of an offer that got no answer */
  offerRetries: number;
}

export function newPeerMeta(): PeerMeta {
  return {
    makingOffer: false,
    ignoreOffer: false,
    pendingCandidates: [],
    restartAttempts: 0,
    restartTimer: null,
    screenStreamId: null,
    offerRetries: 0,
  };
}
