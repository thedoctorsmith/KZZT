import { useEffect, useState } from 'react';
import { socket } from '../lib/socket';

const SAMPLE_COUNT = 5;

/** Median (an integer: the server refuses decimals): a single spike does not make the value jump. */
export function medianPing(samples: number[]): number {
  return [...samples].sort((a, b) => a - b)[Math.floor((samples.length - 1) / 2)] ?? 0;
}

/** Continuous live network latency measurement (WebSocket ping), null when offline. */
export function useNetworkPing() {
  const [networkPing, setNetworkPing] = useState<number | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null;
    let lastReport = 0;
    let samples: number[] = [];

    const measurePing = () => {
      if (!socket.connected) {
        setNetworkPing(null);
        return;
      }
      const start = Date.now();
      socket.emit('system:ping', () => {
        samples = [...samples, Math.max(1, Date.now() - start)].slice(-SAMPLE_COUNT);
        const latency = medianPing(samples);
        setNetworkPing(latency);
        // Shared with contacts (member card, signal bars), at most every 30 s
        if (Date.now() - lastReport >= 30_000) {
          lastReport = Date.now();
          socket.emit('system:latency', { ms: Math.min(latency, 10_000) });
        }
      });
    };

    measurePing();
    timer = setInterval(measurePing, 8000);

    const onConnect = () => {
      samples = [];
      lastReport = 0; // new connection: the server no longer knows our latency
      measurePing();
    };
    const onDisconnect = () => setNetworkPing(null);
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);

    return () => {
      if (timer) clearInterval(timer);
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
    };
  }, []);

  return networkPing;
}
