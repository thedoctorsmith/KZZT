import { useSyncExternalStore } from 'react';
import { socket } from './socket';

/** Contacts' real latency (ms), announced by their app through the server. */
let latencies: Record<string, number> = {};
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

socket.on('presence:latency_sync', ({ latencies: next }) => {
  latencies = next ?? {};
  notify();
});
socket.on('presence:latency', ({ userId, ms }) => {
  latencies = { ...latencies };
  if (ms === null) delete latencies[userId];
  else latencies[userId] = ms;
  notify();
});

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function useLatencies(): Record<string, number> {
  return useSyncExternalStore(subscribe, () => latencies);
}
