import { beforeEach, describe, expect, it, vi } from 'vitest';

const opened: string[] = [];
vi.mock('./openExternal', () => ({
  openExternalUrl: async (url: string) => {
    opened.push(url);
  },
}));

const store = new Map<string, string>();
vi.stubGlobal('window', { location: { hostname: 'chat.example.org' } });
vi.stubGlobal('localStorage', {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => store.set(k, v),
});

const { onLinkConfirmation, openUserLink } = await import('./linkGuard');

let asked: { host: string; resolve: (open: boolean, trust: boolean) => void }[] = [];
onLinkConfirmation((request) => {
  if (request) asked.push(request);
});

beforeEach(() => {
  opened.length = 0;
  asked = [];
  store.clear();
});

describe('openUserLink', () => {
  it('opens KZZT links directly', async () => {
    await openUserLink('https://chat.example.org/page');
    expect(asked).toHaveLength(0);
    expect(opened).toEqual(['https://chat.example.org/page']);
  });

  it('asks first for another domain, and opens only if confirmed', async () => {
    const pending = openUserLink('https://example.com/a');
    await vi.waitFor(() => expect(asked).toHaveLength(1));
    expect(asked[0]!.host).toBe('example.com');
    asked[0]!.resolve(false, false);
    await pending;
    expect(opened).toEqual([]);
  });

  it('remembers a trusted domain', async () => {
    const first = openUserLink('https://example.com/a');
    await vi.waitFor(() => expect(asked).toHaveLength(1));
    asked[0]!.resolve(true, true);
    await first;
    await openUserLink('https://example.com/b');
    expect(asked).toHaveLength(1);
    expect(opened).toEqual(['https://example.com/a', 'https://example.com/b']);
  });

  it('shows a look-alike domain in punycode', async () => {
    const pending = openUserLink('https://еxample.com/');
    await vi.waitFor(() => expect(asked).toHaveLength(1));
    expect(asked[0]!.host.startsWith('xn--')).toBe(true);
    asked[0]!.resolve(false, false);
    await pending;
  });

  it('ignores an invalid link', async () => {
    await openUserLink('pas une adresse');
    expect(asked).toHaveLength(0);
    expect(opened).toHaveLength(0);
  });
});
