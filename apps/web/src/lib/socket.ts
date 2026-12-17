import { io, Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '@kzzt/shared';
import { ensureFreshAccessToken } from './api';
import { getAccessToken } from './authToken';
import i18n from '../i18n';

const SERVER_URL =
  import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:4000' : '');

export const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io(SERVER_URL, {
  // Token read on every (re)connection: if it has expired (e.g. after sleep), it is renewed
  // before the handshake. Without a session (sign-in screen), anonymous connection.
  auth: (cb) => {
    if (!getAccessToken()) {
      cb({ token: '', locale: i18n.language });
      return;
    }
    ensureFreshAccessToken()
      .catch(() => null)
      .then((token) => cb({ token: token || '', locale: i18n.language }));
  },
  autoConnect: true,
  withCredentials: true,
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 5000,
});

export function authenticateSocket(token: string | null) {
  if (!token) return;
  if (socket.connected) {
    socket.emit('auth:authenticate', { token });
  } else {
    socket.connect();
  }
}

// The server's messages follow the interface language
i18n.on('languageChanged', (lng) => {
  if (socket.connected) socket.emit('session:locale', lng);
});

// Backward-compatible alias
export const updateSocketAuth = authenticateSocket;
