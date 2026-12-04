/*
 * The cost spec's position code (QA23-FADE-9, the owner: "Read it from the recording (Rec.)"). Each generated video's
 * sound carries a quiet sweep beside its tone: a sine whose frequency rises steadily with the media position, so the
 * frequency heard at any moment says which moment of the file is playing then (the pitch is kept whatever the stream's
 * speed correction does). Read back from the stream's recording after the run, it gives each sound's heard position
 * every 20 ms, with no page thread in the way (CI's two-core Windows starved the sound page's 50 ms sampler for
 * 0.77-0.81 s at a fade's start: a22-fadeprep-1125-084705-80663).
 *
 * Pure functions on numbers (unit tests: src/main/testing/sweep-position.test.ts); the spec passes the clocks.
 */

/** A position sweep: its frequency at the file's 0 s, and how much it rises each second of the file (Hz). */
export interface Sweep {
  from: number;
  perSecond: number;
}

/*
 * The cost spec's two generated videos (tests/e2e/video-cue-helpers.ts setupVideoCue with sweeps), in their order:
 * the outgoing (red, 440 Hz) and the incoming (blue, 880 Hz). Each sweep stays in its own band to its file's end, and
 * the reader looks for it there. The outgoing's length is a round's settle room (S5): the settle wait must end
 * NEXT_MARGIN_MS before the engine commits the playlist's own crossfade, CROSSFADE_GO_LEAD_MS before it.
 */
// The outgoing 20 s at 260 Hz/s (the lead's 17:33 ruling A2): both bands moved up, each sweep at its own rate, so
// the fade is still read within sweep-position.test.ts's 3 ms rows (2.1 ms at worst; 200 Hz/s read 3.5 ms).
export const COST_SECONDS = [20, 8] as const;
export const COST_SWEEPS = [
  { from: 2000, perSecond: 260, level: 0.1 },
  { from: 7700, perSecond: 500, level: 0.1 },
] as const;
export const COST_BANDS = [
  { lo: 1900, hi: 7300 },
  { lo: 7600, hi: 11_800 },
] as const;
/** The cost spec playlist's crossfade (ms). */
export const COST_CROSSFADE_MS = 2000;

/** The frequency a sweep has at a media position (s). */
export function sweepHz(sweep: Sweep, position: number): number {
  return sweep.from + sweep.perSecond * position;
}

/** The media position (s) a sweep's frequency says. */
export function sweepPosition(sweep: Sweep, hz: number): number {
  return (hz - sweep.from) / sweep.perSecond;
}

/** Where to look for each sweep (Hz): its whole band, a little wider. */
export interface Band {
  lo: number;
  hi: number;
}

/** One window of a recording: its middle (s from the first sample), and each band's loudest frequency and level. */
export interface Reading {
  t: number;
  bands: { hz: number; level: number }[];
}

/**
 * Each band's loudest frequency, every `hop` seconds of the samples (mono), between `from` and `to` (s). The level is
 * that sine's amplitude (1 for a full-scale sine).
 */
export function readSweeps(
  samples: Float32Array,
  rate: number,
  bands: readonly Band[],
  options: { hop?: number; from?: number; to?: number } = {},
): Reading[] {
  const half = SIZE / 2;
  const first = Math.max(half, Math.round((options.from ?? 0) * rate));
  const last = Math.min(samples.length - half, Math.round((options.to ?? samples.length / rate) * rate));
  const step = Math.max(1, Math.round((options.hop ?? 0.02) * rate));
  const w = hann();
  const sumW = w.reduce((a, b) => a + b, 0);
  const x = new Float64Array(SIZE),
    re = new Float64Array(SIZE),
    im = new Float64Array(SIZE);
  const df = rate / SIZE;
  const out: Reading[] = [];
  for (let c = first; c <= last; c += step) {
    for (let n = 0; n < SIZE; n++) {
      const v = (samples[c - half + n] ?? 0) * (w[n] ?? 0);
      x[n] = v;
      re[n] = v;
      im[n] = 0;
    }
    fft(re, im);
    const read = bands.map(({ lo, hi }) => {
      const k0 = Math.max(1, Math.ceil(lo / df)),
        k1 = Math.min(half - 1, Math.floor(hi / df));
      let best = k0,
        most = -1;
      for (let k = k0; k <= k1; k++) {
        const p = (re[k] ?? 0) ** 2 + (im[k] ?? 0) ** 2;
        if (p > most) {
          most = p;
          best = k;
        }
      }
      // Between the spectrum's lines: a parabola through the log levels either side, closer each time.
      let hz = best * df,
        d = df;
      for (let i = 0; i < 5; i++) {
        const a = Math.log(power(x, hz - d, rate) + 1e-30),
          b = Math.log(power(x, hz, rate) + 1e-30),
          g = Math.log(power(x, hz + d, rate) + 1e-30);
        const curve = a - 2 * b + g;
        if (curve < 0) hz += Math.max(-d, Math.min(d, ((0.5 * (a - g)) / curve) * d));
        d /= 3;
      }
      hz = Math.min(hi, Math.max(lo, hz));
      return { hz, level: (2 * Math.sqrt(power(x, hz, rate))) / sumW };
    });
    out.push({ t: c / rate, bands: read });
  }
  return out;
}

/** The window each reading is taken over: 2048 samples (43 ms at 48 kHz), Hann. */
const SIZE = 2048;

/** Gain reference intervals (ms relative to the fade's start/end), shared with the scenario barrier. */
export const GAIN_REFERENCE = { outFromMs: -1000, outToMs: -100, inFromMs: 100, inToMs: 500 } as const;
/** The final reference window must also retain the right half of the 2048-sample analysis at 48 kHz. */
export function fadeReferenceEnd(fade: { at: number; durationMs: number }): number {
  return fade.at + fade.durationMs + GAIN_REFERENCE.inToMs + (SIZE / 2 / 48_000) * 1000;
}

/** The received audio must cover the reference before another scenario can replace the incoming sound. */
export function recordedFadeReference(
  recordedMs: number,
  fade: { at: number; durationMs: number },
  liveAskedAt: number,
) {
  const needsMs = fadeReferenceEnd(fade) - liveAskedAt;
  return { recordedMs, needsMs, covered: Number.isFinite(recordedMs) && recordedMs >= needsMs };
}
let shape: Float64Array | null = null;
function hann(): Float64Array {
  if (shape) return shape;
  shape = new Float64Array(SIZE);
  for (let n = 0; n < SIZE; n++) shape[n] = 0.5 - 0.5 * Math.cos((2 * Math.PI * n) / SIZE);
  return shape;
}

/** The squared level of one frequency in a window (Goertzel's, at any frequency). */
function power(x: Float64Array, hz: number, rate: number): number {
  const coefficient = 2 * Math.cos((2 * Math.PI * hz) / rate);
  let one = 0,
    two = 0;
  for (const v of x) {
    const next = v + coefficient * one - two;
    two = one;
    one = next;
  }
  return Math.max(0, one * one + two * two - coefficient * one * two);
}

/** An in-place radix-2 FFT (the window's size is a power of two). */
function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j] ?? 0, re[i] ?? 0];
      [im[i], im[j]] = [im[j] ?? 0, im[i] ?? 0];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const angle = (-2 * Math.PI) / len;
    const wr = Math.cos(angle),
      wi = Math.sin(angle);
    for (let i = 0; i < n; i += len) {
      let cr = 1,
        ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k,
          b = a + len / 2;
        const br = (re[b] ?? 0) * cr - (im[b] ?? 0) * ci,
          bi = (re[b] ?? 0) * ci + (im[b] ?? 0) * cr;
        re[b] = (re[a] ?? 0) - br;
        im[b] = (im[a] ?? 0) - bi;
        re[a] = (re[a] ?? 0) + br;
        im[a] = (im[a] ?? 0) + bi;
        const next = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = next;
      }
    }
  }
}

/** One of a fade's two sounds, as the spec knows it. */
export interface FadeSound {
  role: 'out' | 'in';
  key: string;
  /** Which of the recording's bands carries its sweep, and the sweep. */
  band: number;
  sweep: Sweep;
  /** How far a heard position (s) is from where its clock says it should be at an engine moment (ms; + ahead). */
  offset: (heard: number, engineMs: number) => number;
}

export interface FadeInput {
  askedAt: number;
  at: number;
  durationMs: number;
  sounds: FadeSound[];
  /**
   * The outgoing sound's own median offset in its settled seconds, as the page's sampler read it (ms), or null when
   * it read none: the recording's clock is anchored so the heard sound matches it there.
   */
  settledMs: number | null;
}

export interface HeardSound {
  role: 'out' | 'in';
  key: string;
  /** Each reading from the ask to the fade's end where its gain is at least the floor's: ms into the fade, offset. */
  readings: { t: number; ms: number; gain: number }[];
}

export interface HeardFade {
  at: number;
  durationMs: number;
  /** The engine moment of the recording's first sample (ms), and how it was found. */
  anchor: { firstSampleAt: number; coarse: number; settledReadings: number; settledMedianMs: number };
  sounds: HeardSound[];
}

export interface HeardOptions {
  /** A band is read only at this share of its full level or more. */
  readable?: number;
  /** A sound counts only where its crossfade gain is at least this (the owner: 0.1). */
  minGain?: number;
  /** The outgoing sound's settled seconds: this long before the ask, until this long before it (ms). */
  settledFromMs?: number;
  settledToMs?: number;
}

/** A window is read only at this share of the level its sound's gain gives, or more: none of it silent to speak of. */
const FULL_SHARE = 0.7;
/** Two windows are next to each other within this (s): a 20 ms hop, and room for one window missed. */
const NEXT_S = 0.05;
/** Both sounds heard at least this many windows in a row (0.2 s) for a crossfade's stretch. */
const RUN_WINDOWS = 10;
/** Runs this close (s) are one crossfade's: a sound silent for a moment in its fade splits it in two. */
const JOIN_S = 1.5;

/** The outgoing sound's settled seconds the anchor reads: from this long before the ask (ms, heardFades' default). */
export const HEARD_SETTLED_FROM_MS = 1000;

/** Each fade's two sounds where they were heard, against their clocks; or why the recording can't say. */
export function heardFades(
  readings: readonly Reading[],
  fades: readonly FadeInput[],
  options: HeardOptions = {},
): { fades: HeardFade[] } | { error: string } {
  const readable = options.readable ?? 0.05,
    minGain = options.minGain ?? 0.1,
    settledFromMs = options.settledFromMs ?? HEARD_SETTLED_FROM_MS,
    settledToMs = options.settledToMs ?? 100;
  const bandCount = Math.max(0, ...readings.map((r) => r.bands.length));
  // Each band's full level: what it reads when its sound plays at full gain (most of the recording).
  const full = Array.from({ length: bandCount }, (_, b) =>
    quantile(
      readings.map((r) => r.bands[b]?.level ?? 0),
      0.99,
    ),
  );
  // Heard: loud enough to read, and, with a gain, at least 0.7 of what that gain makes it (so a window that is
  // partly silent, at a sound’s start or a jump’s edge, is not read as half of each).
  const heardIn = (r: Reading, band: number, gain?: number) => {
    const level = r.bands[band]?.level ?? 0;
    const whole = full[band] ?? 0;
    return (
      whole > 0 && level >= readable * whole && (gain === undefined || level >= FULL_SHARE * gain * whole)
    );
  };
  // Where each pair of sounds was heard together: one stretch for each crossfade, in order.
  const pairOf = (f: FadeInput) =>
    f.sounds
      .map((s) => s.band)
      .sort((a, b) => a - b)
      .join('+');
  // Runs of windows next to each other (a click lifts both bands for 1-4 windows, CI's Windows: never a crossfade),
  // at least RUN_WINDOWS long; then runs less than JOIN_S apart (a sound silent for a moment in its fade) as one.
  const stretches = new Map<string, { from: number; to: number }[]>();
  for (const pair of new Set(fades.map(pairOf))) {
    const bands = pair.split('+').map(Number);
    const runs: { from: number; to: number; windows: number }[] = [];
    let previous: number | null = null;
    for (const r of readings) {
      if (!bands.every((b) => heardIn(r, b))) continue;
      const run = runs.at(-1);
      if (run && previous !== null && r.t - previous <= NEXT_S) {
        run.to = r.t;
        run.windows++;
      } else runs.push({ from: r.t, to: r.t, windows: 1 });
      previous = r.t;
    }
    const found: { from: number; to: number }[] = [];
    for (const run of runs.filter((x) => x.windows >= RUN_WINDOWS)) {
      const lastOne = found.at(-1);
      if (lastOne && run.from - lastOne.to < JOIN_S) lastOne.to = run.to;
      else found.push({ from: run.from, to: run.to });
    }
    stretches.set(pair, found);
  }
  const used = new Map<string, number>();
  const out: HeardFade[] = [];
  for (const f of fades) {
    const pair = pairOf(f);
    const all = stretches.get(pair) ?? [];
    const asked = fades.filter((x) => pairOf(x) === pair).length;
    if (all.length !== asked)
      return {
        error: `the recording shows ${String(all.length)} crossfades of sounds ${pair}, for ${String(asked)} fades asked`,
      };
    const index = used.get(pair) ?? 0;
    used.set(pair, index + 1);
    const stretch = all[index];
    const outgoing = f.sounds.find((s) => s.role === 'out');
    if (!stretch || !outgoing) return { error: 'a fade without its outgoing sound' };
    // Roughly: the stretch heard together is the fade's middle. Then exactly, by the outgoing sound's settled seconds.
    const coarse = f.at + f.durationMs / 2 - ((stretch.from + stretch.to) / 2) * 1000;
    let firstSampleAt = coarse,
      settled: number[] = [];
    for (let round = 0; round < 2; round++) {
      const anchor = firstSampleAt;
      settled = readings
        .filter((r) => {
          const at = anchor + r.t * 1000;
          return (
            at >= f.askedAt - settledFromMs && at <= f.askedAt - settledToMs && heardIn(r, outgoing.band, 1)
          );
        })
        .map((r) =>
          outgoing.offset(
            sweepPosition(outgoing.sweep, r.bands[outgoing.band]?.hz ?? 0),
            anchor + r.t * 1000,
          ),
        );
      if (settled.length < 10)
        return {
          error: `the outgoing sound’s settled seconds before the ask are not in the recording (${String(settled.length)} readings)`,
        };
      firstSampleAt = anchor + (quantile(settled, 0.5) - (f.settledMs ?? 0));
    }
    const anchor = firstSampleAt;
    const progress = (at: number) => Math.min(1, Math.max(0, (at - f.at) / f.durationMs));
    out.push({
      at: f.at,
      durationMs: f.durationMs,
      anchor: {
        firstSampleAt: anchor,
        coarse,
        settledReadings: settled.length,
        settledMedianMs: quantile(
          settled.map((ms) => ms - (anchor - coarse)),
          0.5,
        ),
      },
      sounds: f.sounds.map((s) => ({
        role: s.role,
        key: s.key,
        readings: readings.flatMap((r) => {
          const at = anchor + r.t * 1000;
          if (at < f.askedAt || at >= f.at + f.durationMs) return [];
          const gain = s.role === 'out' ? 1 - progress(at) : progress(at);
          if (gain < minGain || !heardIn(r, s.band, gain)) return [];
          return [{ t: at - f.at, ms: s.offset(sweepPosition(s.sweep, r.bands[s.band]?.hz ?? 0), at), gain }];
        }),
      })),
    });
  }
  return { fades: out };
}

/** A share of the way through the values, sorted (0.5: the median). */
function quantile(values: readonly number[], share: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))] ?? 0;
}

/*
 * A fade's two gains as the recording has them (S5; the lead's rulings of 3 Dec 2026, 06:48 and 10:00): each band's
 * level in each 20 ms window, against its own level just before the fade (the outgoing sound's) or just after it (the
 * incoming's), so the level a clip plays at does not count (CI's 7763: an incoming read at 0.86-0.9 of the outgoing).
 * Windows where neither is heard (their gains under 0.5 together: silence the stream wrote for sound its capture lost,
 * design B) are left out, and at least half of the fade's middle (10% to 90% through) must be heard. Each gain's line
 * is fitted over that middle.
 */
export interface HeardGains {
  reference: { inFull: number; outFull: number; inSamples: number; outSamples: number };
  referenceError: string | null;
  /** Windows of the fade's middle where its sounds were heard, of all the middle's. */
  heard: number;
  middle: number;
  /** Each gain's rate through the fade, fitted (1: the engine's fade's; the outgoing's as its fall). */
  inRate: number;
  outRate: number;
  /** When each fitted gain is halfway, against the fade's own middle (ms; + late). */
  inLateMs: number;
  outLateMs: number;
  /** How far each gain is off its fitted line, at the 90th percentile of the middle (a share of full: steps). */
  inStep: number;
  outStep: number;
  /** How far the two gains are from summing to one, at the 90th percentile (5% to 95% through). */
  sumOff: number;
  /** The most the incoming gain falls, or the outgoing gain rises, in 100 ms (medians of five windows). */
  inFalls: number;
  outRises: number;
}

/**
 * What a fade's two gains, as heard, keep to. Calibrated on 54 fades of S5's recordings on CI's Windows (AMD EPYC 7763,
 * 9V45, 9V74; 3 Dec 2026, reports/n-avfade27b-s5-gains-text.md): the 49 healthy ones reached rates 0.954-1.029,
 * halfway 39 ms, steps 0.019, sum 0.018, wrong way 0.016, heard 46 of 80; the old build's 5 fades with sound cut out
 * mid-fade missed. 60 ms is just over one of the sound page's 50 ms writes (the old floor's 0.04 of a fade: 80 ms).
 * The rate within 0.08, as tight as that 0.04 implied (0.92-1.087; reviewer27's SHOULD-1, the lead's 3 Dec 11:2x). The
 * 46 of 80 was the old build's H1 loss, which B removes; under B the worst pinned on the 7763 is 55 of 80 (497 ms lost).
 */
export const HEARD_GAINS = {
  rateOff: 0.08,
  lateMs: 60,
  step: 0.03,
  sumOff: 0.05,
  wrongWay: 0.03,
  heardShare: 0.5,
} as const;

interface Line {
  at0: number;
  slope: number;
}

/** The least-squares line through the points. */
function fitLine(points: readonly { x: number; y: number }[]): Line {
  const n = points.length;
  if (n < 2) return { at0: Number.NaN, slope: Number.NaN };
  const mx = points.reduce((sum, p) => sum + p.x, 0) / n;
  const my = points.reduce((sum, p) => sum + p.y, 0) / n;
  let sxx = 0,
    sxy = 0;
  for (const p of points) {
    sxx += (p.x - mx) ** 2;
    sxy += (p.x - mx) * (p.y - my);
  }
  const slope = sxy / sxx;
  return { at0: my - slope * mx, slope };
}

/** One fade's two gains as heard, the recording's first sample being at `firstSampleAt` (heardFades' anchor). */
export function heardGains(readings: readonly Reading[], fade: FadeInput, firstSampleAt: number): HeardGains {
  const engineAt = (r: Reading) => firstSampleAt + r.t * 1000;
  const bandOf = (role: 'out' | 'in') => fade.sounds.find((s) => s.role === role)?.band ?? -1;
  const outBand = bandOf('out'),
    inBand = bandOf('in');
  const level = (r: Reading, band: number) => r.bands[band]?.level ?? 0;
  const referenceReadings = (from: number, to: number) =>
    readings.filter((r) => engineAt(r) >= from && engineAt(r) < to);
  const end = fade.at + fade.durationMs;
  const outgoingReference = referenceReadings(
    fade.at + GAIN_REFERENCE.outFromMs,
    fade.at + GAIN_REFERENCE.outToMs,
  );
  const incomingReference = referenceReadings(end + GAIN_REFERENCE.inFromMs, end + GAIN_REFERENCE.inToMs);
  const outFull = quantile(
    outgoingReference.map((r) => level(r, outBand)),
    0.5,
  );
  const inFull = quantile(
    incomingReference.map((r) => level(r, inBand)),
    0.5,
  );
  const reference = {
    inFull,
    outFull,
    inSamples: incomingReference.length,
    outSamples: outgoingReference.length,
  };
  const fadeReadings = referenceReadings(fade.at, end);
  // A full-level reference cannot be near silence while the same band is plainly heard in the fade.
  // FULL_SHARE already identifies a substantially audible window; this diagnoses invalid data, never accepts a miss.
  const invalidReference = (full: number, band: number, count: number) =>
    count === 0 ||
    !Number.isFinite(full) ||
    full <= 0 ||
    full < FULL_SHARE * Math.max(0, ...fadeReadings.map((r) => level(r, band)));
  const referenceError = invalidReference(inFull, inBand, reference.inSamples)
    ? 'invalid incoming full-level reference'
    : invalidReference(outFull, outBand, reference.outSamples)
      ? 'invalid outgoing full-level reference'
      : null;
  if (referenceError)
    return {
      reference,
      referenceError,
      heard: 0,
      middle: 0,
      inRate: NaN,
      outRate: NaN,
      inLateMs: NaN,
      outLateMs: NaN,
      inStep: NaN,
      outStep: NaN,
      sumOff: NaN,
      inFalls: NaN,
      outRises: NaN,
    };
  const windows = readings
    .filter((r) => engineAt(r) >= fade.at && engineAt(r) < end)
    .map((r) => ({
      p: (engineAt(r) - fade.at) / fade.durationMs,
      gIn: level(r, inBand) / inFull,
      gOut: level(r, outBand) / outFull,
    }));
  type Window = (typeof windows)[number];
  const heard = windows.filter((w) => w.gIn + w.gOut >= 0.5);
  const inMiddle = (w: Window) => w.p >= 0.1 && w.p <= 0.9;
  const middle = heard.filter(inMiddle);
  const fitIn = fitLine(middle.map((w) => ({ x: w.p, y: w.gIn })));
  const fitOut = fitLine(middle.map((w) => ({ x: w.p, y: w.gOut })));
  const halfwayMs = (line: Line) => ((0.5 - line.at0) / line.slope - 0.5) * fade.durationMs;
  const offLine = (line: Line, gain: (w: Window) => number) =>
    quantile(
      middle.map((w) => Math.abs(gain(w) - (line.at0 + line.slope * w.p))),
      0.9,
    );
  // Medians of five windows (100 ms), and the largest change the wrong way between two of them 100 ms apart.
  const smooth = (gain: (w: Window) => number) =>
    heard.map((_, i) => quantile(heard.slice(Math.max(0, i - 2), i + 3).map(gain), 0.5));
  const smoothIn = smooth((w) => w.gIn),
    smoothOut = smooth((w) => w.gOut);
  let inFalls = 0,
    outRises = 0;
  for (let i = 5; i < heard.length; i++) {
    inFalls = Math.max(inFalls, (smoothIn[i - 5] ?? 0) - (smoothIn[i] ?? 0));
    outRises = Math.max(outRises, (smoothOut[i] ?? 0) - (smoothOut[i - 5] ?? 0));
  }
  return {
    reference,
    referenceError,
    heard: middle.length,
    middle: windows.filter(inMiddle).length,
    inRate: fitIn.slope,
    outRate: -fitOut.slope,
    inLateMs: halfwayMs(fitIn),
    outLateMs: halfwayMs(fitOut),
    inStep: offLine(fitIn, (w) => w.gIn),
    outStep: offLine(fitOut, (w) => w.gOut),
    sumOff: quantile(
      heard.filter((w) => w.p >= 0.05 && w.p <= 0.95).map((w) => Math.abs(w.gIn + w.gOut - 1)),
      0.9,
    ),
    inFalls,
    outRises,
  };
}

/** Each bound of HEARD_GAINS a fade's gains, as heard, miss (none: they follow the engine's fade). NaN misses. */
export function heardGainsMisses(g: HeardGains): string[] {
  if (g.referenceError) return [g.referenceError];
  const b = HEARD_GAINS;
  const share = (v: number) => String(Math.round(v * 1000) / 1000);
  const ms = (v: number) => String(Math.round(v));
  const misses: string[] = [];
  if (!(g.heard >= b.heardShare * g.middle))
    misses.push(
      `its sounds heard in ${String(g.heard)} of the middle's ${String(g.middle)} windows (at least half)`,
    );
  if (!(Math.abs(g.inRate - 1) <= b.rateOff))
    misses.push(`the incoming rises at ${share(g.inRate)} of the fade's rate (0.92 to 1.08)`);
  if (!(Math.abs(g.outRate - 1) <= b.rateOff))
    misses.push(`the outgoing falls at ${share(g.outRate)} of the fade's rate (0.92 to 1.08)`);
  if (!(Math.abs(g.inLateMs) <= b.lateMs))
    misses.push(`the incoming is halfway up ${ms(g.inLateMs)} ms from the fade's middle (within 60)`);
  if (!(Math.abs(g.outLateMs) <= b.lateMs))
    misses.push(`the outgoing is halfway down ${ms(g.outLateMs)} ms from the fade's middle (within 60)`);
  if (!(g.inStep <= b.step))
    misses.push(`the incoming is ${share(g.inStep)} off a straight ramp (at most 0.03)`);
  if (!(g.outStep <= b.step))
    misses.push(`the outgoing is ${share(g.outStep)} off a straight ramp (at most 0.03)`);
  if (!(g.sumOff <= b.sumOff)) misses.push(`the two sum ${share(g.sumOff)} off one (at most 0.05)`);
  if (!(g.inFalls <= b.wrongWay))
    misses.push(`the incoming falls ${share(g.inFalls)} in 100 ms (at most 0.03)`);
  if (!(g.outRises <= b.wrongWay))
    misses.push(`the outgoing rises ${share(g.outRises)} in 100 ms (at most 0.03)`);
  return misses;
}
