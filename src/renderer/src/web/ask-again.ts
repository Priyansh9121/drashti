/*
 * A read asked for as the Wi-Fi broke, or the phone slept, may never be answered, and the browser waits for it a minute
 * and more: the page was Connected again, its lists and pictures still waiting, and its few connections to Drashti
 * taken up (alpha.33). So one still without an answer when the feed was lost is asked again as soon as the feed is back.
 */

const waiting = new Set<AbortController>();
/** Those that had no answer yet when the feed was last lost. */
let doubtful: AbortController[] = [];

export function feedLost(): void {
  doubtful = [...waiting];
}

export function feedBack(): void {
  for (const one of doubtful.splice(0)) one.abort();
}

/**
 * Asks for something that changes nothing in Drashti, over and over if need be: never a press. `ask` reads the answer to
 * its end: one broken off in the middle is as lost as one that never began.
 */
export async function readAcrossBreaks<T>(ask: (signal: AbortSignal) => Promise<T>): Promise<T> {
  for (;;) {
    const one = new AbortController();
    waiting.add(one);
    try {
      const got = await ask(one.signal);
      if (!one.signal.aborted) return got;
    } catch (error) {
      if (!one.signal.aborted) throw error;
    } finally {
      waiting.delete(one);
    }
  }
}
