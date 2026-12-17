const VIDEO_ID = /^[a-zA-Z0-9_-]{11}$/;
// Exact YouTube domains: "youtube.com.attacker.net" must not get through
const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
]);

/** Video id of a YouTube link (watch, youtu.be, shorts, embed, live), otherwise null. */
export function extractYouTubeId(url: string): string | null {
  try {
    const u = new URL(url);
    const host = u.hostname.toLowerCase();
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    if (u.username || u.password) return null;
    if (YOUTUBE_HOSTS.has(host)) {
      const v = u.searchParams.get('v');
      if (v && VIDEO_ID.test(v)) return v;
      for (const prefix of ['/shorts/', '/embed/', '/live/']) {
        if (u.pathname.startsWith(prefix)) {
          const id = u.pathname.split('/')[2];
          if (id && VIDEO_ID.test(id)) return id;
        }
      }
    } else if (host === 'youtu.be' || host === 'www.youtu.be') {
      const id = u.pathname.slice(1).split('?')[0];
      if (id && VIDEO_ID.test(id)) return id;
    }
  } catch {}
  return null;
}

export type YouTubeMeta =
  | { status: 'ok'; title: string; author: string | null }
  // Private or deleted video
  | { status: 'unavailable' }
  // The author forbids playback outside YouTube (common for record label clips)
  | { status: 'embed_disabled' }
  // YouTube unreachable: unknown
  | { status: 'unknown' };

/** A video's title and channel through YouTube's public oEmbed (no key, no cookie). */
export async function fetchYouTubeMeta(videoId: string): Promise<YouTubeMeta> {
  if (!VIDEO_ID.test(videoId)) return { status: 'unavailable' };
  try {
    const res = await fetch(
      `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`,
      { signal: AbortSignal.timeout(4000) },
    );
    if (res.ok) {
      const data = (await res.json()) as { title?: unknown; author_name?: unknown };
      const title =
        typeof data.title === 'string' && data.title.trim() ? data.title.trim() : 'Vidéo YouTube';
      const author =
        typeof data.author_name === 'string' && data.author_name.trim()
          ? data.author_name.trim()
          : null;
      return { status: 'ok', title, author };
    }
    if (res.status === 401 || res.status === 403) return { status: 'embed_disabled' };
    if (res.status === 400 || res.status === 404) return { status: 'unavailable' };
    return { status: 'unknown' };
  } catch {
    return { status: 'unknown' };
  }
}
