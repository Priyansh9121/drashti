import { MEDIA_SCHEME } from '../../shared/video-and-sound/media';

/*
 * Tests only (P_EVIDENCE_V1, macp9, 9 Dec 2026): the opening sound's requests (drashti-media://opening-sound/…) as
 * Main's media scheme saw them, for P10's evidence line (tests/e2e/helpers/p-evidence.ts pOpeningSoundRead). As Drashti
 * started late in a CI Mac run, the opening's <audio> read no data and no error for 10 s. This says whether Chromium
 * asked Main for the file at all, when, and how Main answered. Since alpha.28 the window asks for the sound's bytes
 * through the bridge (opening:sound, for Web Audio) instead: those asks are counted the same way (answer). Main keeps it only under a test switch (index.ts),
 * never in a packaged Drashti, and it changes nothing the request gets.
 */

/** The requests kept with their times (the first ones: the start's); the rest are only counted. */
export const SEEN_KEPT = 6;

/** One request: when it came (ms on Main's clock), how long Main took to answer (ms, null: not yet), and its status (0: the handler threw). */
export type SoundAsk = [at: number, took: number | null, status: number | null];

/** What a test reads: how many came, Main's clock as it is read (ms), and the first SEEN_KEPT. */
export interface SoundAsksRead {
  n: number;
  now: number;
  asks: SoundAsk[];
}

/** Whether a request is for the opening's sound, by its address alone. */
export function isOpeningSound(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === `${MEDIA_SCHEME}:` && parsed.hostname === 'opening-sound';
  } catch {
    return false;
  }
}

export class OpeningSoundSeen {
  private count = 0;
  private readonly asks: SoundAsk[] = [];

  /** `now`: Main's clock (ms; performance.now() in Main, the time since it started). */
  constructor(private readonly now: () => number) {}

  /** The media scheme's handler with this count kept: every request goes on to `serve` as it was, answered as it was. */
  watch(serve: (request: Request) => Promise<Response>): (request: Request) => Promise<Response> {
    return async (request) => {
      if (!isOpeningSound(request.url)) return serve(request);
      const at = this.now();
      this.count++;
      const ask: SoundAsk | null = this.asks.length < SEEN_KEPT ? [Math.round(at), null, null] : null;
      if (ask) this.asks.push(ask);
      try {
        const response = await serve(request);
        if (ask) {
          ask[1] = Math.round(this.now() - at);
          ask[2] = response.status;
        }
        return response;
      } catch (error) {
        if (ask) {
          ask[1] = Math.round(this.now() - at);
          ask[2] = 0;
        }
        throw error;
      }
    };
  }

  /**
   * The bridge's answer for the sound's bytes with this count kept (alpha.28: opening:sound, no longer the scheme):
   * 200 with bytes, 404 with none, 0 if reading them threw (the error goes on); answered as it was.
   */
  async answer<T>(read: () => Promise<T | null>): Promise<T | null> {
    const at = this.now();
    this.count++;
    const ask: SoundAsk | null = this.asks.length < SEEN_KEPT ? [Math.round(at), null, null] : null;
    if (ask) this.asks.push(ask);
    try {
      const got = await read();
      if (ask) {
        ask[1] = Math.round(this.now() - at);
        ask[2] = got === null ? 404 : 200;
      }
      return got;
    } catch (error) {
      if (ask) {
        ask[1] = Math.round(this.now() - at);
        ask[2] = 0;
      }
      throw error;
    }
  }

  /** What has been seen so far (copies). */
  read(): SoundAsksRead {
    return { n: this.count, now: Math.round(this.now()), asks: this.asks.map((a) => [...a] as SoundAsk) };
  }
}
