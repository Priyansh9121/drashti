import { describe, expect, it } from 'vitest';
import { CROSSFADE_GO_LEAD_MS } from '../../shared/video-cue';
import { NEXT_MARGIN_MS, SETTLED_FOR_MS } from './fade-observation';
import {
  COST_BANDS,
  COST_CROSSFADE_MS,
  COST_SECONDS,
  COST_SWEEPS,
  heardFades,
  heardGains,
  heardGainsMisses,
  readSweeps,
  recordedPastFade,
  sweepHz,
  type FadeInput,
  type Sweep,
} from '../../../tests/e2e/sweep-position';

/*
 * The cost spec's position code (tests/e2e/sweep-position.ts; QA23-FADE-9, the owner: "Read it from the recording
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

/**
 * The recording read back; begins 3.217 s on the engine's clock, which the reader must find for itself. In `bands`:
 * the fixture's own (COST_BANDS) for its sweeps (the lead's 17:33 ruling A2 moved them up for the 20 s clip).
 */
function heard(
  voices: Voice[],
  input = fade(),
  firstSampleAt = 3217,
  bands: Parameters<typeof readSweeps>[2] = BANDS,
) {
  const samples = record(10, firstSampleAt, voices);
  const result = heardFades(readSweeps(samples, RATE, bands), [input]);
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

/*
 * S5's gains floor, read from the recording (the lead's rulings of 3 Dec 2026, 06:48 and 10:00): each fade's two gains
 * from their bands' levels, not from the sound page's writes of them. The product's ramp passes, as does the silence
 * design B writes for sound the capture lost; a ramp in steps, cut at once, reversed, never begun or late, and a fade
 * mostly unheard, each miss by name.
 */
describe('a fade’s two gains read from the recording (S5)', () => {
  type Gain = (at: number) => number;
  const END = FADE_AT + DURATION;
  const ramp =
    (lateMs = 0): Gain =>
    (at) =>
      Math.min(1, Math.max(0, (at - FADE_AT - lateMs) / DURATION));
  /** The recording's two gains for a fade with these gains (the outgoing's 1 − the incoming's unless given), both sounds silent in `hole`. */
  function gainsOf(
    incoming: Gain,
    outgoing: Gain = (at) => 1 - incoming(at),
    hole: [number, number] | null = null,
  ) {
    const silent =
      (gain: Gain): Gain =>
      (at) =>
        hole && at >= hole[0] && at < hole[1] ? 0 : gain(at);
    const voices: Voice[] = [
      { tone: 440, sweep: A, position: outClock, gain: silent(outgoing) },
      { tone: 880, sweep: B, position: (at) => (at < FADE_AT ? null : inClock(at)), gain: silent(incoming) },
    ];
    const gains = heardGains(readSweeps(record(10, 3217, voices), RATE, BANDS), fade(), 3217);
    return { gains, misses: heardGainsMisses(gains) };
  }

  it('the product’s ramp follows the engine’s fade: no misses', () => {
    const { gains, misses } = gainsOf(ramp());
    expect(misses).toEqual([]);
    expect(Math.abs(gains.inRate - 1)).toBeLessThanOrEqual(0.02);
    expect(Math.abs(gains.inLateMs)).toBeLessThanOrEqual(10);
    expect(gains.heard).toBe(gains.middle);
  });

  it('an incoming clip at 0.9 of the outgoing’s level, a ramp 50 ms late: no misses', () => {
    expect(
      gainsOf(
        (at) => 0.9 * ramp()(at),
        (at) => 1 - ramp()(at),
      ).misses,
    ).toEqual([]);
    expect(gainsOf(ramp(50)).misses).toEqual([]);
  });

  it('300 ms of silence mid-fade (design B’s for sound the capture lost) is left out: no misses', () => {
    const { gains, misses } = gainsOf(ramp(), undefined, [FADE_AT + 900, FADE_AT + 1200]);
    expect(misses).toEqual([]);
    expect(gains.heard).toBeLessThan(gains.middle);
  });

  it('a ramp in 8 steps of 250 ms misses: off a straight ramp, and late', () => {
    const misses = gainsOf((at) => Math.floor(ramp()(at) * 8) / 8).misses.join('\n');
    expect(misses).toMatch(/the incoming is [\d.]+ off a straight ramp/u);
    expect(misses).toMatch(/the incoming is halfway up \d+ ms/u);
  });

  it('a fade cut at once at its middle misses: its rate, off a straight ramp', () => {
    const misses = gainsOf((at) => (at >= FADE_AT + DURATION / 2 ? 1 : 0)).misses.join('\n');
    expect(misses).toMatch(/the incoming rises at [\d.]+ of the fade's rate/u);
    expect(misses).toMatch(/the incoming is [\d.]+ off a straight ramp/u);
  });

  it('a reversed fade misses: its rate, and the incoming falls', () => {
    const misses = gainsOf((at) => (at < FADE_AT ? 0 : at >= END ? 1 : 1 - ramp()(at))).misses.join('\n');
    expect(misses).toMatch(/the incoming rises at -[\d.]+ of the fade's rate/u);
    expect(misses).toMatch(/the incoming falls [\d.]+ in 100 ms/u);
  });

  it('a fade never begun misses: its rate, and halfway', () => {
    const misses = gainsOf((at) => (at < END ? 0 : 1)).misses.join('\n');
    expect(misses).toMatch(/the incoming rises at -?[\d.]+ of the fade's rate/u);
    expect(misses).toMatch(/the incoming is halfway up/u);
  });

  it('a ramp 80 ms late (the old floor’s edge) or 100 ms late (two writes) misses halfway, and only that', () => {
    for (const late of [80, 100]) {
      const { misses } = gainsOf(ramp(late));
      expect(misses.length, String(late)).toBeGreaterThan(0);
      expect(
        misses.filter((m) => !m.includes('halfway')),
        String(late),
      ).toEqual([]);
    }
  });

  it('a ramp at 0.91 of the fade’s rate, or 9% fast and 50 ms late, misses its rate (reviewer27 SHOULD-1)', () => {
    // As tight as the old floor's 0.04 of the fade implied (0.92-1.087): a ramp 9% fast and 50 ms late was 0.066 behind
    // the fade's progress at its start, and passed every other bound.
    const rated =
      (rate: number, lateMs = 0): Gain =>
      (at) =>
        at < FADE_AT
          ? 0
          : at >= END
            ? 1
            : Math.min(1, Math.max(0, 0.5 + rate * ((at - FADE_AT - lateMs) / DURATION - 0.5)));
    for (const [rate, lateMs] of [
      [0.91, 0],
      [1.09, 50],
    ] as [number, number][]) {
      expect(gainsOf(rated(rate, lateMs)).misses.join('\n'), String(rate)).toMatch(
        /the incoming rises at [\d.]+ of the fade's rate/u,
      );
    }
  });

  it('an outgoing sound cut at once while the incoming rises misses: its fall, and the sum', () => {
    const misses = gainsOf(ramp(), (at) => (at < FADE_AT ? 1 : 0)).misses.join('\n');
    expect(misses).toMatch(/the outgoing falls at [\d.]+ of the fade's rate/u);
    expect(misses).toMatch(/the two sum [\d.]+ off one/u);
  });

  it('a fade silent over more than half its middle, or heard only in its last third, misses: heard in at least half', () => {
    for (const hole of [
      [FADE_AT + 600, FADE_AT + 1500],
      [FADE_AT, FADE_AT + (DURATION * 2) / 3],
    ] as [number, number][]) {
      expect(gainsOf(ramp(), undefined, hole).misses.join('\n'), JSON.stringify(hole)).toMatch(
        /its sounds heard in \d+ of the middle's \d+ windows \(at least half\)/u,
      );
    }
  });
});

/*
 * S5's settle room (the lead's ruling of 3 Dec 2026, 13:0x): on CI's two-core Windows a crossfade round's outgoing
 * sound starts up to 0.42 s off its clock and is brought back at 8% (runs 46997331972 and 47011544894), 5.25 s,
 * after its start lands (~1.2 s; up to 3.1 s on a 9V74, run 47039700056, the lead's 16:5x ruling A); then it must stay
 * settled SETTLED_FOR_MS (fade-observation.ts settleWatch; the lead's 13:4x approval). The round's settle wait must end NEXT_MARGIN_MS before the engine commits the playlist's own
 * crossfade, so the outgoing video is long enough to settle first, and its sweep slow enough to stay in its band to
 * its end. The reader is calibrated at the fixture's own sweeps: in step within 3 ms, and a real miss or
 * the stream's lost sound read as it is.
 */
describe('the cost fixture’s outgoing has room to settle, its sweep read to its end (S5)', () => {
  const [OUT, IN] = COST_SWEEPS;
  const [OUT_SECONDS] = COST_SECONDS;
  /** The outgoing's clock in the fixture: 2 s from its file's end at the fade's moment. */
  const outAt = (at: number) => (at - FADE_AT) / 1000 + OUT_SECONDS - DURATION / 1000;
  function fixtureScene(outgoing = outAt, lostMs = 0) {
    // A recording that lost `lostMs` of both sounds at the fade's moment plays on that much ahead.
    const heardAt = (at: number) => (at >= FADE_AT ? at + lostMs : at);
    return [
      {
        tone: 440,
        sweep: OUT,
        position: (at: number) => outgoing(heardAt(at)),
        gain: (at: number) => 1 - progress(heardAt(at)),
      },
      {
        tone: 880,
        sweep: IN,
        position: (at: number) => (heardAt(at) < FADE_AT ? null : inClock(heardAt(at))),
        gain: (at: number) => progress(heardAt(at)),
      },
    ];
  }
  const fixtureFade = (settledMs: number | null = null): FadeInput => ({
    askedAt: FADE_AT - 150,
    at: FADE_AT,
    durationMs: DURATION,
    settledMs,
    sounds: [
      { role: 'out', key: 'out', band: 0, sweep: OUT, offset: (h, at) => (h - outAt(at)) * 1000 },
      { role: 'in', key: 'in', band: 1, sweep: IN, offset: (h, at) => (h - inClock(at)) * 1000 },
    ],
  });

  it('the outgoing lands, closes its start’s offset and stays settled a second before the wait must end', () => {
    // The slowest start allowed for (the lead's 14:0x and 16:5x rulings): the outgoing starts correcting up to 3.1 s
    // after it plays (a 9V74's start of four seeks, one of 710 ms, run 47039700056; the 1.2 s first allowed for missed
    // it), up to 0.6 s off its clock (0.47 s seen on the 7763, run 47019893225; 0.46 s on that 9V74), closed at 8%,
    // then the correction's slower last 1.23 s (that 9V74), then held SETTLED_FOR_MS, seen at the next reading (the
    // settle wait reads every 250-350 ms): 13.18 s in all.
    const needed = 3100 + (0.6 / 0.08) * 1000 + 1230 + SETTLED_FOR_MS + 350;
    expect(
      OUT_SECONDS * 1000 - COST_CROSSFADE_MS - CROSSFADE_GO_LEAD_MS - NEXT_MARGIN_MS,
    ).toBeGreaterThanOrEqual(needed);
  });

  it('the outgoing’s sweep at its file’s end is under its band’s top: 2000 + 260 × 20 = 7200 < 7300', () => {
    expect(sweepHz(OUT, OUT_SECONDS)).toBeLessThan(COST_BANDS[0].hi);
  });

  it('each sweep stays inside its own band, 50 Hz clear, from its file’s start to its end', () => {
    for (const [index, sweep] of COST_SWEEPS.entries()) {
      const band = COST_BANDS[index],
        seconds = COST_SECONDS[index];
      expect(band && seconds, `band and length ${String(index)}`).toBeTruthy();
      expect(sweepHz(sweep, 0) - (band?.lo ?? Infinity)).toBeGreaterThanOrEqual(50);
      expect((band?.hi ?? -Infinity) - sweepHz(sweep, seconds ?? Infinity)).toBeGreaterThanOrEqual(50);
    }
    expect(COST_BANDS[0].hi).toBeLessThan(COST_BANDS[1].lo);
  });

  it('at the fixture’s sweeps, two sounds in step are read within 3 ms, the clock found', () => {
    const f = heard(fixtureScene(), fixtureFade(), 3217, COST_BANDS);
    expect(Math.abs(f.anchor.firstSampleAt - 3217)).toBeLessThanOrEqual(3);
    for (const role of ['out', 'in'] as const) {
      const s = sound(f, role);
      expect(s.readings.length, role).toBeGreaterThanOrEqual(80);
      for (const r of s.readings)
        expect(Math.abs(r.ms), `${role} at ${String(r.t)} ms`).toBeLessThanOrEqual(3);
    }
  });

  it('at the fixture’s sweeps, an outgoing 150 ms behind from the ask is read 150 ms behind (over the 100 ms bound)', () => {
    const behind = (at: number) => (at < FADE_AT - 150 ? outAt(at) : outAt(at) - 0.15);
    const s = sound(heard(fixtureScene(behind), fixtureFade(), 3217, COST_BANDS), 'out');
    const after = s.readings.filter((r) => r.t >= 0);
    expect(after.length).toBeGreaterThanOrEqual(20);
    for (const r of after) expect(Math.abs(r.ms + 150), `at ${String(r.t)} ms`).toBeLessThanOrEqual(3);
  });

  it('at the fixture’s sweeps, a recording that lost 213 ms at the fade reads both sounds 213 ms ahead from there', () => {
    const f = heard(fixtureScene(outAt, 213), fixtureFade(), 3217, COST_BANDS);
    for (const role of ['out', 'in'] as const) {
      const after = sound(f, role).readings.filter((r) => r.t >= 50);
      expect(after.length, role).toBeGreaterThanOrEqual(20);
      for (const r of after)
        expect(Math.abs(r.ms - 213), `${role} at ${String(r.t)} ms`).toBeLessThanOrEqual(3);
    }
  });

  it('at the fixture’s sweeps, the anchor still matches the page’s own settled reading', () => {
    const f = heard(fixtureScene(), fixtureFade(12), 3217, COST_BANDS);
    for (const role of ['out', 'in'] as const)
      for (const r of sound(f, role).readings) expect(Math.abs(r.ms - 12), role).toBeLessThanOrEqual(3);
    expect(f.anchor.settledReadings).toBeGreaterThanOrEqual(30);
  });
});

/*
 * pcmtime's tail (the lead's 22:24 ruling): run 47088206126's failing try (the crossfade test's third repeat) recorded
 * 26,830 ms, and its third fade, the last thing before End stream, ended 27,510 ms into the recording: the fade's
 * readings stop 1,327 ms into its 2 s. Before End the crossfade test waits until the recording holds the last fade's
 * end and a second after (recordedPastFade). The try's numbers, on the recording's clock: its first sample at FIRST.
 */
describe('before End stream, the recording holds the last fade and a second after (pcmtime’s tail)', () => {
  const FIRST = 1_000_000;
  const FADE_END = FIRST + 27_510;

  it('the failing try’s recording (26,830 ms) does not hold its third fade’s end and a second after', () => {
    expect(recordedPastFade(26_830, FADE_END, FIRST)).toEqual({
      recordedMs: 26_830,
      needsMs: 28_510,
      covered: false,
    });
  });

  it('a recording a second past the fade’s end holds it; one a millisecond short does not', () => {
    expect(recordedPastFade(28_510, FADE_END, FIRST).covered).toBe(true);
    expect(recordedPastFade(28_509, FADE_END, FIRST).covered).toBe(false);
  });

  it('asked to go live 1.5 s before its first sample, the wait is 1.5 s longer, never shorter', () => {
    expect(recordedPastFade(30_009, FADE_END, FIRST - 1500)).toEqual({
      recordedMs: 30_009,
      needsMs: 30_010,
      covered: false,
    });
    expect(recordedPastFade(30_010, FADE_END, FIRST - 1500).covered).toBe(true);
  });
});
