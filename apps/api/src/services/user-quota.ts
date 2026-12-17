/**
 * Per-account counter over a fixed window (e.g. 15 calls per hour).
 * shortcut: in memory (a single API process, reset on restart), move it to Redis if the API runs as several instances
 */
export function createUserQuota(max: number, windowMs: number) {
  const usage = new Map<string, { start: number; count: number }>();
  /** Consumes a call; false if the account has reached the limit. */
  return function take(userId: string): boolean {
    const now = Date.now();
    const u = usage.get(userId);
    if (!u || now - u.start > windowMs) {
      // Lazy purge of finished windows so the table does not grow forever
      if (usage.size > 10_000)
        for (const [k, v] of usage) if (now - v.start > windowMs) usage.delete(k);
      usage.set(userId, { start: now, count: 1 });
      return true;
    }
    if (u.count >= max) return false;
    u.count++;
    return true;
  };
}
