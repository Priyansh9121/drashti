/*
 * Limits on what anyone on the network can ask of Drashti, so a busy or
 * hostile device cannot slow the show: so many requests a second per device
 * or address, and few wrong pairing codes.
 */

/** The time by a clock nobody can set: the computer's as this process began, and what has gone by since. */
export const steadyNow = (): number => Math.round(performance.timeOrigin + performance.now());

/**
 * What is left (ms) of `ms` from now, by whichever clock says less: the computer's own or the steady one. So a clock set
 * back makes a code last no longer, and neither does a sleep the steady one may have stood through.
 */
export function timeLeft(ms: number, wall: () => number, steady: () => number): () => number {
  const ends = { wall: wall() + ms, steady: steady() + ms };
  return () => Math.min(ends.wall - wall(), ends.steady - steady());
}

/** A token bucket per key: `rate` a second on average, up to `burst` at once. */
export class RateLimiter {
  private readonly buckets = new Map<string, { tokens: number; at: number }>();

  constructor(
    private readonly rate: number,
    private readonly burst: number,
    private readonly now: () => number = steadyNow,
  ) {}

  /** Reserve a whole count or none; existing callers count one request. */
  take(key: string, count = 1): boolean {
    if (!Number.isInteger(count) || count < 1 || count > this.burst) return false;
    const t = this.now();
    const b = this.buckets.get(key) ?? { tokens: this.burst, at: t };
    b.tokens = Math.min(this.burst, b.tokens + (Math.max(0, t - b.at) / 1000) * this.rate);
    b.at = t;
    const ok = b.tokens >= count;
    if (ok) b.tokens -= count;
    this.buckets.set(key, b);
    // Forget keys that have been quiet (full buckets) so the map cannot grow without end.
    if (this.buckets.size > 1000) {
      for (const [k, v] of this.buckets) {
        const refilled = v.tokens + (Math.max(0, t - v.at) / 1000) * this.rate;
        if (refilled >= this.burst) this.buckets.delete(k);
      }
    }
    return ok;
  }
  /** Only for a discarded connection UUID, never an address/device that can reconnect. */
  forget(key: string): void {
    this.buckets.delete(key);
  }
}

/**
 * Wrong pairing codes: each address may get `perAddress` wrong in a minute,
 * and everyone together `overall`; past that, every try is refused until the
 * minute has passed (the right code too), so guessing a code is hopeless.
 * A try not answered yet counts as a wrong one of its address's: many sent at
 * once are no more than one after another.
 */
export class WrongCodeLimiter {
  private readonly wrong = new Map<string, number[]>();
  private all: number[] = [];
  private readonly trying = new Map<string, number>();

  constructor(
    private readonly perAddress = 5,
    private readonly overall = 30,
    private readonly windowMs = 60_000,
    private readonly now: () => number = steadyNow,
  ) {}

  private recent(list: number[]): number[] {
    const since = this.now() - this.windowMs;
    return list.filter((t) => t > since);
  }

  /** May this address try a code now? */
  allowed(address: string): boolean {
    const mine = this.recent(this.wrong.get(address) ?? []);
    this.all = this.recent(this.all);
    const trying = this.trying.get(address) ?? 0;
    return mine.length + trying < this.perAddress && this.all.length < this.overall;
  }

  /** This address's try is on its way until what this returns is called. */
  begin(address: string): () => void {
    this.trying.set(address, (this.trying.get(address) ?? 0) + 1);
    return () => {
      const left = (this.trying.get(address) ?? 1) - 1;
      if (left > 0) this.trying.set(address, left);
      else this.trying.delete(address);
    };
  }

  failed(address: string): void {
    const mine = this.recent(this.wrong.get(address) ?? []);
    mine.push(this.now());
    this.wrong.set(address, mine);
    this.all.push(this.now());
    if (this.wrong.size > 1000) {
      for (const [k, v] of this.wrong) if (this.recent(v).length === 0) this.wrong.delete(k);
    }
  }
}
