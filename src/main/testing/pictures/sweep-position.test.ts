import { describe, expect, it } from 'vitest';
import {
  heardFades,
  readSweeps,
  sweepHz,
  type FadeInput,
  type Sweep,
} from '../../../../tests/e2e/buttons-and-movement/sweep-position';

/*
 * The cost spec's position code (tests/e2e/buttons-and-movement/sweep-position.ts; QA23-FADE-9, the owner: "Read it from the recording
 * (Rec.)"): each generated video's sound carries a quiet sweep whose frequency says its media position; read back from
 * a recording, it says where each sound was heard, every 20 ms. Generated numbers only.
 */

const RATE = 48_000;
const A: Sweep = { from: 2000, perSecond: 500 };
const B: Sweep = { from: 7000, perSecond: 500 };
const BANDS = [
  { lo: 1900, hi: 6300 },
  { lo: 6900, hi: 11_300 },
];

/** One sound in a generated recording: its tone, its sweep, where it plays at each engine moment (null: silent). */
interface Voice {
  tone: number;
  sweep: Sweep;
  position: (engineMs: number) => number | null;
  gain: (engineMs: number) => number;
}

/**
 * A recording that begins at engine moment `firstSampleAt` (ms), as the generated videos sound: a tone at 0.9 and its
 * sweep at 0.1, the sweep's frequency following the position however fast it moves (the pitch is kept), plus a little
 * noise (-40 dB).
 */
function record(seconds: number, firstSampleAt: number, voices: Voice[], noise = 0.01): Float32Array {
  const out = new Float32Array(Math.round(seconds * RATE));
  for (const voice of voices) {
    let tone = 0,
      sweep = 0;
    for (let i = 0; i < out.length; i++) {
      const at = firstSampleAt + (i / RATE) * 1000;
      const p = voice.position(at);
      if (p === null || p < 0) continue;
      tone += (2 * Math.PI * voice.tone) / RATE;
      sweep += (2 * Math.PI * sweepHz(voice.sweep, p)) / RATE;
      out[i] = (out[i] ?? 0) + voice.gain(at) * (0.9 * Math.sin(tone) + 0.1 * Math.sin(sweep));
    }
  }
  let seed = 7;
  for (let i = 0; i < out.length; i++) {
    seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
    out[i] = (out[i] ?? 0) + noise * (seed / 1_073_741_824 - 1);
  }
  return out;
}

/** The fade every test uses: at 10 s on the engine's clock, 2 s, asked 150 ms before it. */
const FADE_AT = 10_000;
const DURATION = 2000;
const progress = (at: number) => Math.min(1, Math.max(0, (at - FADE_AT) / DURATION));
/** The outgoing sound's clock: 6 s into its file at the fade's moment; the incoming's starts at the fade. */
const outClock = (at: number) => (at - 4000) / 1000;
const inClock = (at: number) => (at - FADE_AT) / 1000;

function scene(incoming: (at: number) => number | null, outgoing: (at: number) => number | null = outClock) {
  return [
    { tone: 440, sweep: A, position: outgoing, gain: (at: number) => 1 - progress(at) },
    {
      tone: 880,
      sweep: B,
      position: (at: number) => (at < FADE_AT ? null : incoming(at)),
      gain: (at: number) => progress(at),
    },
  ];
}

function fade(settledMs: number | null = null): FadeInput {
  return {
    askedAt: FADE_AT - 150,
    at: FADE_AT,
    durationMs: DURATION,
    settledMs,
    sounds: [
      { role: 'out', key: 'out', band: 0, sweep: A, offset: (heard, at) => (heard - outClock(at)) * 1000 },
      { role: 'in', key: 'in', band: 1, sweep: B, offset: (heard, at) => (heard - inClock(at)) * 1000 },
    ],
  };
}

/** The recording read back; begins 3.217 s on the engine's clock, which the reader must find for itself. */
function heard(voices: Voice[], input = fade(), firstSampleAt = 3217) {
  const samples = record(10, firstSampleAt, voices);
  const result = heardFades(readSweeps(samples, RATE, BANDS), [input]);
  if ('error' in result) throw new Error(result.error);
  const [only] = result.fades;
  if (!only) throw new Error('no fade');
  return only;
}

const sound = (f: ReturnType<typeof heard>, role: 'out' | 'in') => {
  const s = f.sounds.find((x) => x.role === role);
  if (!s) throw new Error(`no ${role} sound`);
  return s;
};

describe('the position sweep read back from a recording', () => {
  it('reads a sweep’s frequency and level beside the loud tone and the noise', () => {
    const samples = record(2, 0, [{ tone: 440, sweep: A, position: (at) => 3 + at / 1000, gain: () => 1 }]);
    const readings = readSweeps(samples, RATE, BANDS, { from: 0.5, to: 1.5 });
    expect(readings.length).toBeGreaterThanOrEqual(45);
    for (const r of readings) {
      const band = r.bands[0];
      expect(band?.hz, `at ${String(r.t)} s`).toBeCloseTo(sweepHz(A, 3 + r.t), 0);
      expect(band?.level).toBeGreaterThan(0.09);
      expect(band?.level).toBeLessThan(0.11);
      expect(r.bands[1]?.level ?? 1, 'nothing in the other band').toBeLessThan(0.005);
    }
  });

  it('two sounds in step: each read every 20 ms where its gain is at least 0.1, within 3 ms, the clock found', () => {
    const f = heard(scene(inClock));
    expect(f.anchor.firstSampleAt).toBeCloseTo(3217, -1);
    expect(Math.abs(f.anchor.firstSampleAt - 3217)).toBeLessThanOrEqual(3);
    for (const role of ['out', 'in'] as const) {
      const s = sound(f, role);
      expect(s.readings.length, role).toBeGreaterThanOrEqual(80);
      for (const r of s.readings) {
        expect(Math.abs(r.ms), `${role} at ${String(r.t)} ms`).toBeLessThanOrEqual(3);
        expect(r.gain).toBeGreaterThanOrEqual(0.1);
      }
    }
    // The outgoing sound from the ask until its gain falls under 0.1; the incoming from 0.1 on.
    expect(Math.min(...sound(f, 'out').readings.map((r) => r.t))).toBeLessThan(-100);
    expect(Math.max(...sound(f, 'out').readings.map((r) => r.t))).toBeLessThanOrEqual(1800);
    expect(Math.min(...sound(f, 'in').readings.map((r) => r.t))).toBeGreaterThanOrEqual(200);
  });

  it('an incoming sound that starts 0.3 s late and closes at 8%: read as it was, a reading a few ms off at most', () => {
    const late = (at: number) => Math.max(0, 0.3 - 0.08 * ((at - FADE_AT) / 1000));
    const f = heard(scene((at) => inClock(at) - late(at)));
    const s = sound(f, 'in');
    expect(s.readings.length).toBeGreaterThanOrEqual(20);
    for (const r of s.readings)
      expect(Math.abs(r.ms + late(FADE_AT + r.t) * 1000), `at ${String(r.t)} ms`).toBeLessThanOrEqual(3);
    for (const r of sound(f, 'out').readings) expect(Math.abs(r.ms)).toBeLessThanOrEqual(3);
  });

  it('a sound played a little fast with its pitch kept is read where it is', () => {
    // The outgoing sound 5% fast from the ask: 0.1 s ahead 2 s later.
    const fast = (at: number) => outClock(at) + Math.max(0, (at - (FADE_AT - 150)) / 1000) * 0.05;
    const f = heard(scene(inClock, fast));
    for (const r of sound(f, 'out').readings)
      expect(Math.abs(r.ms - (fast(FADE_AT + r.t) - outClock(FADE_AT + r.t)) * 1000)).toBeLessThanOrEqual(3);
  });

  it('a silent sound is not read: a jump from 0.2 s to 0.8 s into the fade leaves no reading there', () => {
    const f = heard(scene((at) => (at >= FADE_AT + 200 && at < FADE_AT + 800 ? null : inClock(at))));
    const s = sound(f, 'in');
    expect(s.readings.filter((r) => r.t > 230 && r.t < 770)).toEqual([]);
    expect(s.readings.filter((r) => r.t >= 800).length).toBeGreaterThanOrEqual(20);
  });

  it('anchors the recording so the outgoing sound’s settled seconds match the page’s own reading of them', () => {
    // The page's sampler read the outgoing sound 12 ms ahead before the ask: the heard sounds are read 12 ms ahead too.
    const f = heard(scene(inClock), fade(12));
    for (const role of ['out', 'in'] as const)
      for (const r of sound(f, role).readings) expect(Math.abs(r.ms - 12), role).toBeLessThanOrEqual(3);
    expect(f.anchor.settledReadings).toBeGreaterThanOrEqual(30);
  });

  it('reads no settled second from before the outgoing sound’s own jump back, just before the ask (Mac S5)', () => {
    // CI's Mac (rc3 and rc4, S5's third crossfade): the outgoing video, already the background, was moved 2.6 s back to
    // 0 by its round's reset 0.2-0.5 s before Next. Its clock (the jump's) holds 0 until the jump, so the seconds before
    // it read 2.1-2.6 s ahead; taken into its settled seconds, they anchored the recording 67 ms or 2.6 s off (the
    // incoming sound not read at all, the outgoing 2.6 s behind from the middle of the fade).
    const jumpAt = FADE_AT - 650;
    const moved = (at: number) => (at < jumpAt ? (at - jumpAt + 2600) / 1000 : (at - jumpAt) / 1000);
    const input = (from: number): FadeInput => ({
      ...fade(0),
      steadyFrom: from + 50,
      sounds: [
        {
          role: 'out',
          key: 'out',
          band: 0,
          sweep: A,
          offset: (heard, at) => (heard - Math.max(0, at - from) / 1000) * 1000,
        },
        { role: 'in', key: 'in', band: 1, sweep: B, offset: (heard, at) => (heard - inClock(at)) * 1000 },
      ],
    });
    const f = heard(scene(inClock, moved), input(jumpAt));
    expect(Math.abs(f.anchor.firstSampleAt - 3217)).toBeLessThanOrEqual(3);
    for (const role of ['out', 'in'] as const) {
      const s = sound(f, role);
      expect(s.readings.length, role).toBeGreaterThanOrEqual(80);
      for (const r of s.readings)
        expect(Math.abs(r.ms), `${role} at ${String(r.t)} ms`).toBeLessThanOrEqual(3);
    }
    // A jump so near the ask that no settled seconds follow it: said so, never read across the jump.
    const nearAt = FADE_AT - 300;
    const near = (at: number) => (at < nearAt ? (at - nearAt + 2600) / 1000 : (at - nearAt) / 1000);
    const result = heardFades(readSweeps(record(10, 3217, scene(inClock, near)), RATE, BANDS), [
      input(nearAt),
    ]);
    expect('error' in result ? result.error : '').toMatch(/settled/u);
  });

  it('passes over, in order, a crossfade the recording holds that no fade asks for (S5 redone after the playlist’s own)', () => {
    // CI's Windows (rc6, S5's round 2): LIVE answered the playItem 9.8 s late, after its playlist had crossfaded by
    // itself; S5 lets that crossfade end and does the round again, so its recording holds one more crossfade of the
    // same two sounds than it asks about (counted, it was "2 crossfades … for 1 fades asked").
    const ownAt = 4500,
      resetAt = 7000;
    const own = (at: number) => Math.min(1, Math.max(0, (at - ownAt) / DURATION));
    // The outgoing video plays from 1 s, crossfades out by itself, and is put back at 0 by the round's reset.
    const outgoing = (at: number) => (at < resetAt ? (at - 1000) / 1000 : (at - resetAt) / 1000);
    const voices: Voice[] = [
      {
        tone: 440,
        sweep: A,
        position: outgoing,
        gain: (at) => (at < resetAt ? 1 - own(at) : 1 - progress(at)),
      },
      {
        tone: 880,
        sweep: B,
        position: (at) =>
          at >= ownAt && at < resetAt ? (at - ownAt) / 1000 : at >= FADE_AT ? inClock(at) : null,
        gain: (at) => (at < resetAt ? own(at) : progress(at)),
      },
    ];
    const input: FadeInput = {
      ...fade(),
      steadyFrom: resetAt,
      sounds: [
        { role: 'out', key: 'out', band: 0, sweep: A, offset: (heard, at) => (heard - outgoing(at)) * 1000 },
        { role: 'in', key: 'in', band: 1, sweep: B, offset: (heard, at) => (heard - inClock(at)) * 1000 },
      ],
    };
    const readings = readSweeps(record(10, 3217, voices), RATE, BANDS);
    // Not told of it: the count still says so.
    const counted = heardFades(readings, [input]);
    expect('error' in counted ? counted.error : '').toMatch(/2 crossfades .* 1 fades asked/u);
    // Told of it: passed over, and the asked fade read as before.
    const result = heardFades(readings, [input], {
      unasked: [{ at: ownAt, durationMs: DURATION, bands: [0, 1] }],
    });
    expect('error' in result ? result.error : '').toBe('');
    const [only] = 'fades' in result ? result.fades : [];
    if (!only) throw new Error('no fade');
    expect(Math.abs(only.anchor.firstSampleAt - 3217)).toBeLessThanOrEqual(3);
    for (const role of ['out', 'in'] as const) {
      const s = sound(only, role);
      expect(s.readings.length, role).toBeGreaterThanOrEqual(80);
      for (const r of s.readings)
        expect(Math.abs(r.ms), `${role} at ${String(r.t)} ms`).toBeLessThanOrEqual(3);
    }
    // Told of one more than the recording holds: said so, never a fade matched to the wrong stretch.
    const extra = heardFades(readings, [input], {
      unasked: [
        { at: 3500, durationMs: DURATION, bands: [0, 1] },
        { at: ownAt, durationMs: DURATION, bands: [0, 1] },
      ],
    });
    expect('error' in extra ? extra.error : '').toMatch(/2 crossfades .* 1 fades asked and 2 passed over/u);
  });

  it('passes over a crossfade the stream’s encoder stalled in, held whole or lost, never guessing which (S5, a-s5cue)', () => {
    // CI's Windows (run 48356645230, try 1): the encoder gave nothing for 5.3 s as round 2's fade began, and the
    // recording lost that fade. S5 now does such a round again, so its recording holds the stalled fade whole, in
    // part, or not at all, then the round's fade again. Here a stalled fade at 4.5 s, the round done again at 10 s.
    const stalledAt = 4500,
      resetAt = 7000;
    const stalled = (at: number) => Math.min(1, Math.max(0, (at - stalledAt) / DURATION));
    const outgoing = (at: number) => (at < resetAt ? (at - 1000) / 1000 : (at - resetAt) / 1000);
    const voices: Voice[] = [
      {
        tone: 440,
        sweep: A,
        position: outgoing,
        gain: (at) => (at < resetAt ? 1 - stalled(at) : 1 - progress(at)),
      },
      {
        tone: 880,
        sweep: B,
        position: (at) =>
          at >= stalledAt && at < resetAt ? (at - stalledAt) / 1000 : at >= FADE_AT ? inClock(at) : null,
        gain: (at) => (at < resetAt ? stalled(at) : progress(at)),
      },
    ];
    const input: FadeInput = {
      ...fade(),
      steadyFrom: resetAt,
      sounds: [
        { role: 'out', key: 'out', band: 0, sweep: A, offset: (heard, at) => (heard - outgoing(at)) * 1000 },
        { role: 'in', key: 'in', band: 1, sweep: B, offset: (heard, at) => (heard - inClock(at)) * 1000 },
      ],
    };
    const lost = [{ at: stalledAt, durationMs: DURATION, bands: [0, 1] }];
    const readAsked = (result: ReturnType<typeof heardFades>) => {
      expect('error' in result ? result.error : '').toBe('');
      const [only] = 'fades' in result ? result.fades : [];
      if (!only) throw new Error('no fade');
      expect(Math.abs(only.anchor.firstSampleAt - 3217)).toBeLessThanOrEqual(3);
      for (const role of ['out', 'in'] as const) {
        const s = sound(only, role);
        expect(s.readings.length, role).toBeGreaterThanOrEqual(80);
        for (const r of s.readings)
          expect(Math.abs(r.ms), `${role} at ${String(r.t)} ms`).toBeLessThanOrEqual(3);
      }
    };
    // Held whole: passed over in its order, the round's fade read as before.
    const whole = record(10, 3217, voices);
    readAsked(heardFades(readSweeps(whole, RATE, BANDS), [input], { lost }));
    // Lost, as in the recorded try (nothing of it in the recording): nothing to pass over, the round's fade read.
    const gone = Float32Array.from(whole);
    gone.fill(
      0,
      Math.round(((stalledAt - 200 - 3217) / 1000) * RATE),
      Math.round(((resetAt - 3217) / 1000) * RATE),
    );
    readAsked(heardFades(readSweeps(gone, RATE, BANDS), [input], { lost }));
    // Two stalled, the recording holding one: which one can't be told, so it says so and matches nothing.
    const one = heardFades(readSweeps(whole, RATE, BANDS), [input], {
      lost: [{ at: 3500, durationMs: DURATION, bands: [0, 1] }, ...lost],
    });
    expect('error' in one ? one.error : '').toMatch(
      /2 crossfades of sounds 0\+1, for 1 fades asked and 2 the stream’s encoder stalled in/u,
    );
    // No stall said: a crossfade more than asked is still said, as before.
    const unsaid = heardFades(readSweeps(whole, RATE, BANDS), [input]);
    expect('error' in unsaid ? unsaid.error : '').toBe(
      'the recording shows 2 crossfades of sounds 0+1, for 1 fades asked',
    );
  });

  // Its own timeout: this row makes and reads seven recordings of 33 to 37 s at 48 kHz (some four minutes of sound,
  // each sample computed and every window's sweep read), the work itself; it took 19.3 s of the default 20 under a full
  // unit run on a loaded Mac (load average 33 on 10 cores). Nothing in it waits on a clock.
  it('passes over a fade past the end of a recording cut short, never one that lies inside it (S5, trial6 244, trial7 255)', () => {
    // CI's Windows under the full suite: x264 at 13-16 fps, the encoder 11-13 s behind when the stream ended and stopped
    // 9.4 s later, so the recording lost its last seconds and round 3's fade (recording 43.7 s, fade 3 at 44.1-46.1 s).
    // Here three rounds as S5's, 17.5 s then 9.5 s apart, each a reset of the outgoing sound 4 s before its fade; the
    // stream asked to go live at 2 s on the engine's clock, and its recording begins at 3.217 s.
    const fadesAt = [10_000, 27_500, 37_000];
    const resetsAt = fadesAt.map((at) => at - 4000);
    const round = (at: number) => fadesAt.reduce((k, _, i) => (at >= (resetsAt[i] ?? 0) ? i : k), -1);
    const into = (at: number, k: number) => Math.min(1, Math.max(0, (at - (fadesAt[k] ?? 0)) / DURATION));
    const outgoing = (at: number) => {
      const k = round(at);
      return k < 0 ? (at - 1000) / 1000 : (at - (resetsAt[k] ?? 0)) / 1000;
    };
    const voices: Voice[] = [
      {
        tone: 440,
        sweep: A,
        position: (at) => (round(at) < 0 || into(at, round(at)) < 1 ? outgoing(at) : null),
        gain: (at) => (round(at) < 0 ? 1 : 1 - into(at, round(at))),
      },
      {
        tone: 880,
        sweep: B,
        position: (at) => {
          const k = round(at);
          return k < 0 || at < (fadesAt[k] ?? 0) ? null : (at - (fadesAt[k] ?? 0)) / 1000;
        },
        gain: (at) => (round(at) < 0 ? 0 : into(at, round(at))),
      },
    ];
    const inputs: FadeInput[] = fadesAt.map((at, k) => ({
      askedAt: at - 150,
      at,
      durationMs: DURATION,
      settledMs: null,
      steadyFrom: resetsAt[k] ?? 0,
      sounds: [
        { role: 'out', key: 'out', band: 0, sweep: A, offset: (heard, t) => (heard - outgoing(t)) * 1000 },
        { role: 'in', key: 'in', band: 1, sweep: B, offset: (heard, t) => (heard - (t - at) / 1000) * 1000 },
      ],
    }));
    const liveAskedAt = 2000;
    const readAt = (seconds: number, silent: number[] = []) => {
      const samples = record(seconds, 3217, voices);
      // A fade lost from a recording that holds its moment: nothing of it heard.
      for (const k of silent)
        samples.fill(
          0,
          Math.round((((fadesAt[k] ?? 0) - 300 - 3217) / 1000) * RATE),
          Math.round((((fadesAt[k] ?? 0) + DURATION + 300 - 3217) / 1000) * RATE),
        );
      return readSweeps(samples, RATE, BANDS);
    };
    // Cut short: the recording ends at 36.2 s, before fade 3's moment.
    const short = readAt(33);
    // Not told when the stream was asked to go live: the count still says so.
    const counted = heardFades(short, inputs);
    expect('error' in counted ? counted.error : '').toBe(
      'the recording shows 2 crossfades of sounds 0+1, for 3 fades asked',
    );
    // Told: fade 3 passed over as past its end, fades 1 and 2 read as before.
    const result = heardFades(short, inputs, { liveAskedAt });
    expect('error' in result ? result.error : '').toBe('');
    expect('fades' in result ? result.pastEnd : null).toEqual([{ at: 37_000, durationMs: DURATION }]);
    const read = 'fades' in result ? result.fades : [];
    expect(read.map((f) => f.at)).toEqual([10_000, 27_500]);
    for (const f of read) {
      expect(Math.abs(f.anchor.firstSampleAt - 3217)).toBeLessThanOrEqual(3);
      for (const role of ['out', 'in'] as const) {
        const s = sound(f, role);
        expect(s.readings.length, role).toBeGreaterThanOrEqual(80);
        for (const r of s.readings)
          expect(Math.abs(r.ms), `${role} at ${String(r.t)} ms`).toBeLessThanOrEqual(3);
      }
    }
    // The recording holds every fade: none past its end.
    const whole = heardFades(readAt(37), inputs, { liveAskedAt });
    expect('error' in whole ? whole.error : '').toBe('');
    expect('fades' in whole ? [whole.fades.length, whole.pastEnd.length] : null).toEqual([3, 0]);
    // Fade 3 lies inside the recording (it ends 1.2 s before the recording does) and is missing: still a failure.
    expect(heardFades(readAt(37, [2]), inputs, { liveAskedAt })).toEqual({
      error:
        'the recording shows 2 crossfades of sounds 0+1, for 3 fades asked: the fade at 35.0 s after the stream was asked to go live lies inside the recording, which ends at 38.2 s',
    });
    // Fade 1 or fade 2 missing from a recording that holds fade 3: matching the rest in order would begin the recording
    // 16.3 s or 8.3 s before the stream was asked to go live.
    const before = (missing: number) => heardFades(readAt(37, [missing]), inputs, { liveAskedAt });
    for (const [missing, seconds] of [
      [0, '16.3'],
      [1, '8.3'],
    ] as const)
      expect(before(missing)).toEqual({
        error: `the recording shows 2 crossfades of sounds 0+1, for 3 fades asked: read without the last fade, the recording would begin ${seconds} s before the stream was asked to go live`,
      });
    // And if the stream had been asked long before (a slow start), the two fades read that way disagree on when the
    // recording began, by the 8 s or 9.5 s their rounds' spacing differs.
    for (const [missing, seconds] of [
      [0, '8.0'],
      [1, '9.5'],
    ] as const)
      expect(heardFades(readAt(37, [missing]), inputs, { liveAskedAt: -60_000 })).toEqual({
        error: `the recording shows 2 crossfades of sounds 0+1, for 3 fades asked: read without the last fade, its fades disagree by ${seconds} s on when the recording began`,
      });
  }, 60_000);

  it('counts a crossfade only where both sounds are heard window after window, never a few clicks (QFP-6)', () => {
    // CI's Windows (a22-fadeprep-1125-105151-7516): a sound's start or stop is a click that lifts both bands over their
    // floor for 1-4 windows; three such clicks within 3 s were taken for a crossfade (8 counted for 3 fades).
    const samples = record(10, 3217, scene(inClock));
    let seed = 11;
    for (const at of [4500, 5100, 5700]) {
      const first = Math.round(((at - 3217) / 1000) * RATE);
      for (let i = first; i < first + 480; i++) {
        seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
        samples[i] = (samples[i] ?? 0) + 0.8 * (seed / 1_073_741_824 - 1);
      }
    }
    const result = heardFades(readSweeps(samples, RATE, BANDS), [fade()]);
    expect('error' in result ? result.error : '').toBe('');
    const [only] = 'fades' in result ? result.fades : [];
    expect(Math.abs((only?.anchor.firstSampleAt ?? 0) - 3217)).toBeLessThanOrEqual(3);
  });

  it('says why when it cannot read: no settled seconds before the ask, or not every fade heard', () => {
    // The recording begins after the ask.
    const samples = record(4, FADE_AT - 50, scene(inClock));
    const late = heardFades(readSweeps(samples, RATE, BANDS), [fade()]);
    expect('error' in late ? late.error : '').toMatch(/settled/u);
    // Two fades asked, one heard.
    const one = heardFades(readSweeps(record(10, 3217, scene(inClock)), RATE, BANDS), [fade(), fade()]);
    expect('error' in one ? one.error : '').toMatch(/fades/u);
  });
});
