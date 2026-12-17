/**
 * Counts failures per key (email, account): past `limit` within the window,
 * the key stays "blocked" for `blockMs` after the last failure.
 */
// shortcut: process memory (single-instance API); move to Redis if the API ever runs as several processes.
export class FailureCounter {
  private entries = new Map<string, { count: number; resetAt: number }>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    private readonly blockMs: number,
  ) {}

  isBlocked(key: string): boolean {
    return (this.get(key)?.count ?? 0) >= this.limit;
  }

  /** Returns true on the failure that tips the key into blocking (to alert only once). */
  fail(key: string): boolean {
    const now = Date.now();
    const entry = this.get(key) ?? { count: 0, resetAt: now + this.windowMs };
    entry.count += 1;
    if (entry.count >= this.limit) entry.resetAt = now + this.blockMs;
    this.entries.set(key, entry);
    // Keys chosen by the attacker (made-up emails): expired entries are purged past a threshold
    if (this.entries.size > 10_000) for (const k of this.entries.keys()) this.get(k);
    return entry.count === this.limit;
  }

  reset(key: string): void {
    this.entries.delete(key);
  }

  private get(key: string) {
    const entry = this.entries.get(key);
    if (entry && entry.resetAt <= Date.now()) {
      this.entries.delete(key);
      return undefined;
    }
    return entry;
  }
}
