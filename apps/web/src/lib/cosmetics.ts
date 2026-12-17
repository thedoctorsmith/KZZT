import { useEffect, useSyncExternalStore } from 'react';
import { COSMETICS_LOOKUP_MAX, type ProfileCosmetics } from '@kzzt/shared';
import { API_BASE_URL, fetchWithAuth } from './api';
import { socket } from './socket';

/** Skins of displayed users: requested in batches on first display, then kept up to date by the server. */
const known = new Map<string, ProfileCosmetics | null>();
// Every user seen: requested again on each (re)connection
const seen = new Set<string>();
const pending = new Set<string>();
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;

const notify = () => listeners.forEach((l) => l());

async function flush() {
  timer = null;
  const ids = [...pending].slice(0, COSMETICS_LOOKUP_MAX);
  if (ids.length === 0) return;
  ids.forEach((id) => pending.delete(id));
  if (pending.size > 0) schedule();
  try {
    const res = await fetchWithAuth(`${API_BASE_URL}/api/cosmetics/lookup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userIds: ids }),
    });
    if (!res.ok) return; // requested again on the next connection
    const { cosmetics } = (await res.json()) as { cosmetics: Record<string, ProfileCosmetics> };
    for (const id of ids) known.set(id, cosmetics[id] ?? null);
    notify();
  } catch {
    // Network down: requested again on the next connection
  }
}

function schedule() {
  timer ??= setTimeout(() => void flush(), 60);
}

function request(userId: string) {
  if (seen.has(userId)) return;
  seen.add(userId);
  pending.add(userId);
  schedule();
}

export function setCosmetics(userId: string, cosmetics: ProfileCosmetics | null) {
  known.set(userId, cosmetics);
  notify();
}

// Sent by the server on every authenticated connection
socket.on('presence:sync', () => {
  seen.forEach((id) => pending.add(id));
  schedule();
});
socket.on('user:cosmetics', ({ userId, cosmetics }) => setCosmetics(userId, cosmetics));

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function useCosmetics(userId: string | undefined): ProfileCosmetics | null {
  useEffect(() => {
    if (userId) request(userId);
  }, [userId]);
  return useSyncExternalStore(subscribe, () => (userId ? (known.get(userId) ?? null) : null));
}
