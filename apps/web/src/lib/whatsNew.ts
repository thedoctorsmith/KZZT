import { isNewerSemver } from './semver';
import i18n from '../i18n';

/**
 * Presentation of a new feature ("Nouveauté" modal).
 *
 * The cards live in /whats-new/ (public/whats-new) and show on the first launch of the
 * version that brings them (after the update). A card shows only once per device.
 */

export interface WhatsNewSlide {
  src: string;
  caption: string;
  alt: string;
}

export interface WhatsNewEntry {
  id: string;
  // First version that includes the feature
  version: string;
  label: string;
  title: string;
  lead: string;
  points: { strong: string; text: string }[];
  note: string | null;
  slides: WhatsNewSlide[];
}

const BASE = '/whats-new/';
const SEEN_KEY = 'kzzt_whats_new_seen';
const IMAGE_TIMEOUT_MS = 5000;

const str = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
// Simple relative paths only (no external URL, no going up a folder)
const SAFE_SRC = /^[a-z0-9][a-z0-9/_-]*\.(?:jpe?g|png|webp)$/i;

function parseEntry(raw: unknown): WhatsNewEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (!str(r.id) || !str(r.version) || !str(r.title) || !str(r.lead) || !Array.isArray(r.slides))
    return null;
  const slides = r.slides
    .filter((s): s is Record<string, unknown> => !!s && typeof s === 'object')
    .filter(
      (s) => str(s.src) && SAFE_SRC.test(s.src as string) && !(s.src as string).includes('..'),
    )
    .map((s) => ({
      src: BASE + (s.src as string),
      caption: str(s.caption) ? s.caption : '',
      alt: str(s.alt) ? s.alt : '',
    }))
    .slice(0, 5);
  if (!slides.length) return null;
  const points = Array.isArray(r.points)
    ? r.points
        .filter(
          (p): p is Record<string, unknown> =>
            !!p && typeof p === 'object' && str((p as Record<string, unknown>).text),
        )
        .map((p) => ({ strong: str(p.strong) ? p.strong : '', text: p.text as string }))
        .slice(0, 6)
    : [];
  return {
    id: r.id,
    version: r.version,
    label: str(r.label) ? r.label : i18n.t('whatsNew.system'),
    title: r.title,
    lead: r.lead,
    points,
    note: str(r.note) ? r.note : null,
    slides,
  };
}

/** Preloads the images so the carousel does not open on empty frames. */
function preload(slides: WhatsNewSlide[]): Promise<boolean> {
  const one = (src: string) =>
    new Promise<boolean>((resolve) => {
      const img = new Image();
      const t = setTimeout(() => resolve(false), IMAGE_TIMEOUT_MS);
      img.onload = () => {
        clearTimeout(t);
        resolve(true);
      };
      img.onerror = () => {
        clearTimeout(t);
        resolve(false);
      };
      img.src = src;
    });
  return Promise.all(slides.map((s) => one(s.src))).then((ok) => ok.every(Boolean));
}

const cache = new Map<string, Promise<WhatsNewEntry | null>>();

/**
 * Card to present when going from `current` to `target`: the most recent card whose
 * version is newer than the installed one and already released (≤ target). null if there is none
 * (small update: no modal).
 */
export function loadWhatsNew(current: string, target: string): Promise<WhatsNewEntry | null> {
  const key = `${current}>${target}`;
  if (!cache.has(key)) {
    cache.set(
      key,
      (async () => {
        try {
          const res = await fetch(`${BASE}index.json?v=${encodeURIComponent(target)}`, {
            cache: 'no-store',
          });
          if (!res.ok) return null;
          const data = (await res.json()) as { announcements?: unknown };
          const entries = (Array.isArray(data.announcements) ? data.announcements : [])
            .map(parseEntry)
            .filter(
              (e): e is WhatsNewEntry =>
                !!e && isNewerSemver(e.version, current) && !isNewerSemver(e.version, target),
            )
            .sort((a, b) => (isNewerSemver(a.version, b.version) ? -1 : 1));
          const entry = entries[0] ?? null;
          if (!entry) return null;
          // Images not found: the usual toast is better than an empty modal
          return (await preload(entry.slides)) ? entry : null;
        } catch {
          return null;
        }
      })(),
    );
  }
  const p = cache.get(key)!;
  // A failure (network) can be retried on the next check
  void p.then((e) => {
    if (!e) cache.delete(key);
  });
  return p;
}

export function isWhatsNewSeen(id: string): boolean {
  try {
    const list = JSON.parse(localStorage.getItem(SEEN_KEY) || '[]');
    return Array.isArray(list) && list.includes(id);
  } catch {
    return false;
  }
}

export function markWhatsNewSeen(id: string): void {
  try {
    const list = JSON.parse(localStorage.getItem(SEEN_KEY) || '[]');
    const next = Array.isArray(list) ? list.filter((x) => typeof x === 'string') : [];
    if (!next.includes(id)) next.push(id);
    localStorage.setItem(SEEN_KEY, JSON.stringify(next.slice(-50)));
  } catch {}
}

const LAST_VERSION_KEY = 'kzzt_last_launched_version';

/** Last version launched on this device (null: never recorded). */
export function lastLaunchedVersion(): string | null {
  try {
    return localStorage.getItem(LAST_VERSION_KEY);
  } catch {
    return null;
  }
}

export function rememberLaunchedVersion(version: string): void {
  try {
    localStorage.setItem(LAST_VERSION_KEY, version);
  } catch {}
}
