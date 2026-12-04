import { afterEach, describe, expect, it, vi } from 'vitest';
import { CROSSFADE_GO_LEAD_MS } from '../../shared/video-cue';
import {
  fadeReferenceEnd,
  recordedFadeReference,
  HEARD_SETTLED_FROM_MS,
} from '../../../tests/e2e/sweep-position';
import {
  automaticCueNotReady,
  finishFadeObservation,
  notNextsOwnFade,
  SETTLED_FOR_MS,
  settleBy,
  settleWatch,
  type SettleReading,
} from './fade-observation';

afterEach(() => vi.useRealTimers());

it('keeps the first scenario intact through a fade whose engine lead outlasts the fixed sampling window', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(10_000);
  const seen: { at: number; scenario: string }[] = [];
  let scenario = 'crossfade';
  // S5 starts a 2300ms frame sample before Next. The real fade starts 900ms after Next and lasts 2000ms.
  const fade = { at: Date.now() + 900, durationMs: 2000 };
  setInterval(() => seen.push({ at: Date.now(), scenario }), 20);
  await vi.advanceTimersByTimeAsync(2300);
  const finish = finishFadeObservation(
    fade,
    Date.now,
    (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  );
  const nextScenario = finish.then(() => {
    scenario = 'next scenario';
  });
  await vi.advanceTimersByTimeAsync(1121);
  expect(scenario).toBe('crossfade');
  await vi.advanceTimersByTimeAsync(1);
  await nextScenario;
  expect(scenario).toBe('next scenario');
  expect(seen.filter((row) => row.at >= fade.at && row.at < fade.at + fade.durationMs)).toHaveLength(100);
  expect(
    seen.filter((row) => row.at < fade.at + fade.durationMs).every((row) => row.scenario === 'crossfade'),
  ).toBe(true);
});

it('checks recording coverage even when wall time already passed the reference', async () => {
  const wait = vi.fn();
  expect(await finishFadeObservation({ at: 1000, durationMs: 2000 }, () => 4000, wait)).toBe(4000);
  expect(wait).toHaveBeenCalledWith(0);
});

it('fails closed if an observation wait ends early or has no real engine window', async () => {
  await expect(
    finishFadeObservation(
      { at: 1000, durationMs: 2000 },
      () => 2500,
      () => Promise.resolve(),
    ),
  ).rejects.toThrow('before the actual crossfade');
  await expect(
    finishFadeObservation(
      { at: 1000, durationMs: 0 },
      () => 2500,
      () => Promise.resolve(),
    ),
  ).rejects.toThrow('No complete crossfade');
});

/*
 * S5's crossfade rounds against the engine's own commit (the lead's ruling of 3 Dec 2026, 09:39; the timings are CI's
 * two-core Windows, AMD EPYC 7763: reports/n-avfade27b-s5-other-misses.md). The engine's rule for a Next on a ready
 * automatic crossfade (show-engine.ts goVideoCue, QA23-FADE-9): taken before its own Go, at automatic.at −
 * CROSSFADE_GO_LEAD_MS, it blends a second after the press, never after the playlist's moment; from its Go on, the fade
 * is the engine's own, at the playlist's moment.
 */
describe('a crossfade round’s Next against the engine’s own crossfade (S5)', () => {
  const AUTOMATIC_AT = 100_000;
  const fadeAtFor = (takenAt: number) =>
    takenAt < AUTOMATIC_AT - CROSSFADE_GO_LEAD_MS
      ? Math.min(takenAt + CROSSFADE_GO_LEAD_MS, AUTOMATIC_AT)
      : AUTOMATIC_AT;

  it('a Next asked as the settle wait ends makes its round’s crossfade, on the 7763’s slowest timings', () => {
    // The wait's last read 305 ms over (18517 z2 round 2), a Next taken 951 ms after it was asked (18517 z3 round 1),
    // and both at once.
    for (const { askedAfter, takenAfter } of [
      { askedAfter: 305, takenAfter: 0 },
      { askedAfter: 2, takenAfter: 951 },
      { askedAfter: 305, takenAfter: 951 },
    ]) {
      const askedAt = settleBy(AUTOMATIC_AT) + askedAfter;
      const round = { askedAt, fadeAt: fadeAtFor(askedAt + takenAfter), automaticAt: AUTOMATIC_AT };
      expect(notNextsOwnFade(round), JSON.stringify({ askedAfter, takenAfter })).toBeNull();
    }
  });

  it('the settle wait ends before the engine commits the playlist’s own crossfade, with room for the slowest Next', () => {
    expect(settleBy(AUTOMATIC_AT)).toBeLessThanOrEqual(AUTOMATIC_AT - CROSSFADE_GO_LEAD_MS - 305 - 951);
  });

  it('names a round whose crossfade is the engine’s own, or none, instead of measuring it', () => {
    // 18517 z4 round 0: the old wait ended at the engine's Go, and Next was asked 600 ms after it.
    expect(
      notNextsOwnFade({
        askedAt: AUTOMATIC_AT - CROSSFADE_GO_LEAD_MS + 600,
        fadeAt: AUTOMATIC_AT,
        automaticAt: AUTOMATIC_AT,
      }),
    ).toMatch(/-400 ms from the fade’s start.*the engine’s own crossfade/u);
    // A Next taken 50 ms after the Go and let go (s60-a27-nextskip): asked 950 ms before the fade, yet the engine's own.
    expect(
      notNextsOwnFade({
        askedAt: AUTOMATIC_AT - CROSSFADE_GO_LEAD_MS + 50,
        fadeAt: AUTOMATIC_AT,
        automaticAt: AUTOMATIC_AT,
      }),
    ).toMatch(/the playlist’s own moment.*not Next’s/u);
    // 18517 z4 round 1: no crossfade after Next (the round's clock was lost).
    expect(notNextsOwnFade({ askedAt: 50_000, fadeAt: null, automaticAt: AUTOMATIC_AT })).toMatch(
      /no crossfade after Next/u,
    );
    // E retry1-repeat1 round 0: Next asked 2321 ms after the fade began.
    expect(
      notNextsOwnFade({ askedAt: AUTOMATIC_AT + 2321, fadeAt: AUTOMATIC_AT, automaticAt: AUTOMATIC_AT }),
    ).toMatch(/2321 ms from the fade’s start/u);
    // No automatic crossfade to tell it from: not taken as Next's.
    expect(notNextsOwnFade({ askedAt: 50_000, fadeAt: 51_000, automaticAt: null })).toMatch(/not Next’s/u);
    // A press a second before its fade, before the playlist's moment: Next's own.
    expect(notNextsOwnFade({ askedAt: 50_000, fadeAt: 51_000, automaticAt: AUTOMATIC_AT })).toBeNull();
  });
});

/*
 * S5's round precondition (the lead, 3 Dec 2026, 11:3x, with reviewer27's read). The spec's cueReady accepts any
 * ready cue. Read without the playlist's automatic crossfade, the settle wait ends at once, and Next, finding no
 * automatic cue, steps on (show-engine.ts `case 'next'`): no crossfade, the likely cause of 3 of 6 executions'
 * misses on CI's two-core Windows (AMD EPYC 7763, run 46997331972). A round now waits for the automatic cue,
 * ready, and is named if it never comes.
 */
describe('a crossfade round waits for the playlist’s automatic cue, ready (S5)', () => {
  const automatic = { from: 'red@1', at: 100_000, durationMs: 2000 };
  const pages = ['picture:1', 'sound:2', 'picture:3'];

  it('takes an automatic cue every page has prepared', () => {
    expect(automaticCueNotReady({ automatic, required: pages, ready: [...pages].reverse() })).toBeNull();
  });

  it('names what is missing instead of going on', () => {
    expect(automaticCueNotReady(null)).toMatch(/no cue/u);
    expect(automaticCueNotReady(undefined)).toMatch(/no cue/u);
    expect(automaticCueNotReady({ required: pages, ready: pages })).toMatch(
      /not the playlist’s automatic crossfade/u,
    );
    expect(
      automaticCueNotReady({ automatic: { ...automatic, durationMs: 0 }, required: pages, ready: pages }),
    ).toMatch(/no crossfade length/u);
    expect(automaticCueNotReady({ automatic, required: pages, ready: pages, error: 'gone' })).toMatch(
      /failed: gone/u,
    );
    expect(automaticCueNotReady({ automatic, required: pages, ready: ['picture:1'] })).toMatch(
      /still preparing on sound:2, picture:3/u,
    );
  });
});

/*
 * A round's outgoing sound, settled before its Next (S5): run 47015976925 (9V45) ended the wait on one reading at
 * -37 ms with the speed correction at 1.08, 0.76 s after the outgoing began; it went back to rate 1 0.55 s before the
 * fade, and the heard anchor's second before the ask held the correction.
 */
describe('a crossfade round’s outgoing sound, settled before its Next (S5)', () => {
  const calm: Omit<SettleReading, 't'> = { offsetS: 0.01, rate: 1, seeking: false, paused: false };
  /** Readings every 100 ms from `from` to `to` (ms): what the watch says after the last. */
  const feed = (
    watch: ReturnType<typeof settleWatch>,
    from: number,
    to: number,
    r: Omit<SettleReading, 't'>,
  ) => {
    const said: boolean[] = [];
    for (let t = from; t <= to; t += 100) said.push(watch({ t, ...r }));
    return said;
  };

  it('near its clock while the speed correction still closes (rate 1.08 or 1.046) is never settled', () => {
    for (const rate of [1.08, 1.046, 0.92]) {
      const watch = settleWatch();
      expect(feed(watch, 0, 3000, { ...calm, offsetS: -0.037, rate }), `rate ${String(rate)}`).not.toContain(
        true,
      );
    }
  });

  it('settled once at rate 1 within 0.05 s for a second on end, and not before', () => {
    const watch = settleWatch();
    feed(watch, 0, 900, { ...calm, offsetS: -0.2, rate: 1.08 });
    const said = feed(watch, 1000, 2100, calm);
    expect(said.slice(0, 10)).toEqual(Array<boolean>(10).fill(false));
    expect(said.slice(10)).toEqual([true, true]);
  });

  it('a jump, a pause, 0.05 s off, a correction or no player starts the second again', () => {
    for (const [what, upset] of [
      ['a jump', { ...calm, seeking: true }],
      ['a pause', { ...calm, paused: true }],
      ['0.05 s off', { ...calm, offsetS: 0.05 }],
      ['0.06 s behind', { ...calm, offsetS: -0.06 }],
      ['a correction', { ...calm, rate: 1.02 }],
      ['no player', null],
    ] as const) {
      const watch = settleWatch();
      feed(watch, 0, 800, calm);
      expect(watch(upset === null ? null : { t: 900, ...upset }), what).toBe(false);
      const said = feed(watch, 1000, 2100, calm);
      expect(said.indexOf(true), what).toBe(10);
    }
  });

  it('the second held covers the heard anchor’s reading of the outgoing before the ask', () => {
    expect(SETTLED_FOR_MS).toBeGreaterThanOrEqual(HEARD_SETTLED_FROM_MS);
  });
});

// pcmobs: a fast runner may finish at the fade end and reset before the gain reference exists.
it('retains the scenario through the incoming reference and the spectral half-window', async () => {
  let now = 3000;
  const finished = await finishFadeObservation(
    { at: 1000, durationMs: 2000 },
    () => now,
    (ms) => {
      now += ms;
      return Promise.resolve();
    },
  );
  expect(
    finished,
    'the next reset must preserve the reference through end+500 and 1024 samples',
  ).toBeGreaterThanOrEqual(3000 + 500 + 1024 / 48);
});

it('a lagging recording blocks reset after wall time passed, and passes only when audio covers the shared reference', async () => {
  const fade = { at: 1000, durationMs: 2000 };
  let audioMs = 2000;
  let reset = false;
  let release: (() => void) | undefined;
  const finish = finishFadeObservation(
    fade,
    () => 5000,
    async () => {
      if (!recordedFadeReference(audioMs, fade, 500).covered)
        await new Promise<void>((resolve) => {
          release = resolve;
        });
    },
  ).then(() => {
    reset = true;
  });
  await Promise.resolve();
  expect(reset).toBe(false);
  expect(recordedFadeReference(audioMs, fade, 500).covered).toBe(false);
  audioMs = fadeReferenceEnd(fade) - 500;
  expect(recordedFadeReference(audioMs - 0.01, fade, 500).covered).toBe(false);
  expect(recordedFadeReference(audioMs, fade, 500).covered).toBe(true);
  release?.();
  await finish;
  expect(reset).toBe(true);
  expect(recordedFadeReference(NaN, fade, 500).covered).toBe(false);
});
