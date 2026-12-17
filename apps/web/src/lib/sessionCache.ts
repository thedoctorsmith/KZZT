// Account data kept in memory only, never in the browser's storage:
// servers, friends, recent contacts, private messages, presence. Same interface as localStorage
// so the old caches could be replaced without changing their logic. Everything disappears when the app
// closes or reloads, and SessionBootstrap reloads the essentials from the API at startup.
const store = new Map<string, string>();

export const sessionCache = {
  getItem: (key: string): string | null => store.get(key) ?? null,
  setItem: (key: string, value: string): void => {
    store.set(key, value);
  },
  removeItem: (key: string): void => {
    store.delete(key);
  },
  clear: (): void => store.clear(),
};

// Signed-in account id (in memory), for preferences stored per account
let sessionUserId: string | null = null;
export const setSessionUserId = (id: string | null): void => {
  sessionUserId = id;
};
export const getSessionUserId = (): string | null => sessionUserId;
