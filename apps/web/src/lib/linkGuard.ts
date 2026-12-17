import { openExternalUrl } from './openExternal';

/**
 * Links written by users (messages, link previews) go through a confirmation that shows
 * the real domain before leaving KZZT. Links of the app itself open directly.
 */
const TRUSTED_KEY = 'kzzt_trusted_link_domains';

export interface LinkConfirmation {
  url: string;
  host: string;
  resolve: (open: boolean, trustHost: boolean) => void;
}

let listener: ((request: LinkConfirmation | null) => void) | null = null;

/** The confirmation window registers here (one per app). */
export function onLinkConfirmation(fn: typeof listener) {
  listener = fn;
}

function trustedHosts(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(TRUSTED_KEY) || '[]');
    return Array.isArray(list) ? list.filter((h) => typeof h === 'string') : [];
  } catch {
    return [];
  }
}

function trustHost(host: string) {
  try {
    localStorage.setItem(TRUSTED_KEY, JSON.stringify([...new Set([...trustedHosts(), host])]));
  } catch {}
}

/** Opens a link written by a user, after confirmation unless its domain is KZZT or trusted. */
export async function openUserLink(url: string, e?: React.MouseEvent | MouseEvent) {
  e?.preventDefault();
  e?.stopPropagation();
  let host: string;
  try {
    // hostname is in punycode: a look-alike domain (е cyrillic) shows as xn--…
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return;
  }
  const own = host === window.location.hostname;
  if (own || trustedHosts().includes(host) || !listener) {
    await openExternalUrl(url);
    return;
  }
  const show = listener;
  const confirmed = await new Promise<boolean>((resolve) =>
    show({
      url,
      host,
      resolve: (open, trust) => {
        if (open && trust) trustHost(host);
        resolve(open);
      },
    }),
  );
  show(null);
  if (confirmed) await openExternalUrl(url);
}
