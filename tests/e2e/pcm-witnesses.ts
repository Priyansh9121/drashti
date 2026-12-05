import type { Band, FadeInput, HeardFade, HeardGains, Reading } from './sweep-position';

const SIZE = 2048;
const CAPTURE_LIMIT = 60_000;

export interface PcmCaptureRow {
  at: number;
  timestamp: number;
  frames: number;
}

interface GainRow {
  index: number;
  recordingSeconds: number;
  engineMs: number;
  relativeMs: number;
  levels: number[];
  gIn: number;
  gOut: number;
}

interface Span {
  reason: string;
  from: number;
  to: number;
}

function bounded<T>(rows: T[], cap: number) {
  const retained = rows.length <= cap ? rows : [...rows.slice(0, cap / 2), ...rows.slice(-cap / 2)];
  return { total: rows.length, retained, omitted: rows.length - retained.length, cap };
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

/** Reconstruct the existing scalar from its actual filtered rows; never supplies an acceptance result. */
export function gainWitness(
  readings: readonly Reading[],
  fade: FadeInput,
  anchor: number,
  gains: HeardGains,
) {
  const inBand = fade.sounds.find((s) => s.role === 'in')?.band ?? -1;
  const outBand = fade.sounds.find((s) => s.role === 'out')?.band ?? -1;
  const rows: GainRow[] = readings.flatMap((r, index) => {
    const engineMs = anchor + r.t * 1000;
    if (engineMs < fade.at || engineMs >= fade.at + fade.durationMs) return [];
    return [
      {
        index,
        recordingSeconds: r.t,
        engineMs,
        relativeMs: engineMs - fade.at,
        levels: r.bands.map((b) => b.level),
        gIn: (r.bands[inBand]?.level ?? 0) / gains.reference.inFull,
        gOut: (r.bands[outBand]?.level ?? 0) / gains.reference.outFull,
      },
    ];
  });
  const heard = rows.filter((r) => r.gIn + r.gOut >= 0.5);
  const group = (i: number) => heard.slice(Math.max(0, i - 2), i + 3);
  const extreme = (key: 'gIn' | 'gOut') => {
    let value = 0;
    let witness: {
      earlierHeardIndex: number;
      laterHeardIndex: number;
      separationMs: number;
      earlierMedian: number;
      laterMedian: number;
      earlier: GainRow[];
      later: GainRow[];
    } | null = null;
    for (let i = 5; i < heard.length; i++) {
      const earlier = group(i - 5),
        later = group(i);
      const a = median(earlier.map((r) => r[key])),
        b = median(later.map((r) => r[key]));
      const delta = key === 'gIn' ? a - b : b - a;
      const next = Math.max(value, delta);
      if (!Object.is(next, value)) {
        value = next;
        witness = {
          earlierHeardIndex: i - 5,
          laterHeardIndex: i,
          separationMs: (heard[i]?.engineMs ?? 0) - (heard[i - 5]?.engineMs ?? 0),
          earlierMedian: a,
          laterMedian: b,
          earlier,
          later,
        };
      }
    }
    return { value, witness };
  };
  const inFalls = extreme('gIn'),
    outRises = extreme('gOut');
  return {
    bands: { in: inBand, out: outBand },
    reference: gains.reference,
    referenceError: gains.referenceError,
    reconstructionAvailable: gains.referenceError === null,
    canonical: { inFalls: gains.inFalls, outRises: gains.outRises },
    inFalls,
    outRises,
    matches:
      gains.referenceError === null
        ? Object.is(inFalls.value, gains.inFalls) && Object.is(outRises.value, gains.outRises)
        : null,
    fadeRows: rows.length,
    heardRows: heard.length,
    removed: bounded(
      rows.filter((r) => !(r.gIn + r.gOut >= 0.5)),
      24,
    ),
  };
}

/** Same radix-2 arithmetic as the existing reader, repeated only after measurement for selected breach windows. */
function spectrum(samples: Float32Array, center: number) {
  const re = new Float64Array(SIZE),
    im = new Float64Array(SIZE);
  let peak = 0,
    squares = 0;
  for (let n = 0; n < SIZE; n++) {
    const v = samples[center - SIZE / 2 + n] ?? 0;
    re[n] = v * (0.5 - 0.5 * Math.cos((2 * Math.PI * n) / SIZE));
    peak = Math.max(peak, Math.abs(v));
    squares += v * v;
  }
  for (let i = 1, j = 0; i < SIZE; i++) {
    let bit = SIZE >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j] ?? 0, re[i] ?? 0];
      [im[i], im[j]] = [im[j] ?? 0, im[i] ?? 0];
    }
  }
  for (let len = 2; len <= SIZE; len <<= 1) {
    const angle = (-2 * Math.PI) / len,
      wr = Math.cos(angle),
      wi = Math.sin(angle);
    for (let i = 0; i < SIZE; i += len) {
      let cr = 1,
        ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k,
          b = a + len / 2;
        const br = (re[b] ?? 0) * cr - (im[b] ?? 0) * ci;
        const bi = (re[b] ?? 0) * ci + (im[b] ?? 0) * cr;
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
  return { re, im, peak, rms: Math.sqrt(squares / SIZE) };
}

export function peakWitness(samples: Float32Array, rate: number, bands: readonly Band[], reading: Reading) {
  const center = Math.round(reading.t * rate);
  if (center < SIZE / 2 || center + SIZE / 2 > samples.length)
    return { available: false, center, size: SIZE };
  const { re, im, peak, rms } = spectrum(samples, center);
  const df = rate / SIZE;
  return {
    available: true,
    center,
    size: SIZE,
    rate,
    binHz: df,
    window: 'Hann; selected bin recomputed after measurement, original refined Hz/level retained',
    peak,
    rms,
    bands: bands.map(({ lo, hi }, band) => {
      const bins = [];
      for (
        let bin = Math.max(1, Math.ceil(lo / df));
        bin <= Math.min(SIZE / 2 - 1, Math.floor(hi / df));
        bin++
      )
        bins.push({ bin, hz: bin * df, power: (re[bin] ?? 0) ** 2 + (im[bin] ?? 0) ** 2 });
      const ranked = [...bins].sort((a, b) => b.power - a.power || a.bin - b.bin);
      const selected = ranked[0] ?? null;
      return {
        band,
        lo,
        hi,
        refined: reading.bands[band] ?? null,
        selected,
        top: ranked.slice(0, 3),
        nearby: selected ? bins.filter((b) => Math.abs(b.bin - selected.bin) <= 2) : [],
      };
    }),
  };
}

/** Raw retained capture rows, including each requested neighborhood's predecessor; no inference from arrival alone. */
export function captureWitness(
  rows: readonly PcmCaptureRow[] | null,
  fade: FadeInput,
  spans: readonly Span[],
) {
  if (!rows) return { available: false };
  const requested = spans.map((s) => ({ ...s, from: s.from - 150, to: s.to + 150 }));
  const predecessors = new Set(requested.map((s) => rows.findLastIndex((r) => r.at < s.from)));
  const selected = rows.flatMap((r, index) =>
    predecessors.has(index) || requested.some((s) => r.at >= s.from && r.at <= s.to)
      ? [{ index, ...r, relativeMs: r.at - fade.at, predecessor: predecessors.has(index) }]
      : [],
  );
  const near = rows.filter((r) => r.at >= fade.at - 1500 && r.at < fade.at + fade.durationMs + 500);
  let jumps = 0,
    stalls = 0;
  for (let i = 1; i < near.length; i++) {
    const before = near[i - 1],
      r = near[i];
    if (!before || !r) continue;
    if (Math.abs((r.timestamp - before.timestamp) / 1000 - (before.frames / 48_000) * 1000) > 5) jumps++;
    if (r.at - before.at > 60) stalls++;
  }
  return {
    available: true,
    units: 'at: engine epoch ms; timestamp: native microseconds; frames: sample frames at 48000 Hz',
    sourceRows: rows.length,
    sourceLimit: CAPTURE_LIMIT,
    sourceLimitReached: rows.length >= CAPTURE_LIMIT,
    sourceOmittedAfterLimit:
      rows.length >= CAPTURE_LIMIT ? 'unknown; existing collector has no dropped counter' : 0,
    originalSummaryCap: 20,
    summaryWindow: { from: fade.at - 1500, toExclusive: fade.at + fade.durationMs + 500 },
    qualifyingJumps: jumps,
    qualifyingArrivalStalls: stalls,
    historicalJumpListWouldTruncate: jumps > 20,
    historicalStallListWouldTruncate: stalls > 20,
    requested,
    rows: bounded(selected, 128),
  };
}

export interface PcmWitnessInput {
  recording: Float32Array;
  rate: number;
  bands: readonly Band[];
  readings: readonly Reading[];
  fades: readonly FadeInput[];
  heard: { fades: HeardFade[] } | { error: string };
  gains: readonly (HeardGains | null)[];
  clocks: readonly unknown[];
  capture: readonly PcmCaptureRow[] | null;
  limits: { mostOffMs: number; closedAfterMs: number; closedWithinMs: number };
}

/** Observation only. Called after capture and recording analysis; never changes arrays, clocks, filters or verdicts. */
export function pcmWitnesses(input: PcmWitnessInput) {
  const bandFullP99 = input.bands.map((_, band) => {
    const levels = input.readings.map((r) => r.bands[band]?.level ?? 0).sort((a, b) => a - b);
    return levels[Math.min(levels.length - 1, Math.floor(0.99 * levels.length))] ?? 0;
  });
  return input.fades.map((fade, index) => {
    const heard = 'fades' in input.heard ? input.heard.fades[index] : null;
    const gains = input.gains[index];
    if (!heard || !gains) return { fade: index, unavailable: true, reason: 'missing canonical fade/gains' };
    const anchor = heard.anchor.firstSampleAt;
    const gain = gainWitness(input.readings, fade, anchor, gains);
    const spans: Span[] = [];
    for (const [name, extreme] of [
      ['inFalls', gain.inFalls],
      ['outRises', gain.outRises],
    ] as const) {
      const witness = extreme.witness;
      if (!witness) continue;
      for (const [side, rows] of [
        ['earlier', witness.earlier],
        ['later', witness.later],
      ] as const) {
        spans.push({
          reason: `${name}:${side}`,
          from: Math.min(...rows.map((r) => r.engineMs)),
          to: Math.max(...rows.map((r) => r.engineMs)),
        });
      }
    }
    const positions = heard.sounds.map((sound) => {
      const breaches = sound.readings.filter(
        (r) =>
          Math.abs(r.ms) > input.limits.mostOffMs ||
          (r.t >= input.limits.closedAfterMs && Math.abs(r.ms) > input.limits.closedWithinMs),
      );
      const worst = breaches.reduce<(typeof breaches)[number] | null>(
        (a, b) => (!a || Math.abs(b.ms) > Math.abs(a.ms) ? b : a),
        null,
      );
      const selected = [...new Set([breaches[0], worst, breaches.at(-1)])].filter((r) => r != null);
      return {
        role: sound.role,
        key: sound.key,
        total: breaches.length,
        omitted: breaches.length - selected.length,
        cap: 3,
        retained: selected.map((r) => {
          const engineMs = fade.at + r.t;
          spans.push({ reason: `position:${sound.role}`, from: engineMs, to: engineMs });
          const readingIndex = input.readings.findIndex(
            (raw) => Math.abs(anchor + raw.t * 1000 - engineMs) < 0.001,
          );
          const raw = input.readings[readingIndex];
          const clock = fade.sounds.find((s) => s.role === sound.role);
          return {
            ...r,
            engineMs,
            clock: {
              askedAt: fade.askedAt,
              fadeAt: fade.at,
              durationMs: fade.durationMs,
              role: clock?.role,
              band: clock?.band,
              sweep: clock?.sweep,
              key: clock?.key,
              anchor: heard.anchor,
              limits: input.limits,
            },
            readingIndex,
            available: raw !== undefined,
            neighbors: raw
              ? input.readings
                  .slice(Math.max(0, readingIndex - 2), readingIndex + 3)
                  .map((v, j) => ({
                    index: Math.max(0, readingIndex - 2) + j,
                    ...v,
                    engineMs: anchor + v.t * 1000,
                  }))
              : [],
            peak: raw ? peakWitness(input.recording, input.rate, input.bands, raw) : null,
          };
        }),
      };
    });
    return {
      fade: index,
      askedAt: fade.askedAt,
      at: fade.at,
      durationMs: fade.durationMs,
      engineClocks: input.clocks[index] ?? null,
      anchor: heard.anchor,
      bandFullP99,
      gain,
      positions,
      capture: captureWitness(input.capture, fade, spans),
    };
  });
}
