import { describe, expect, it } from 'vitest';
import {
  COST_BANDS,
  COST_SWEEPS,
  heardFades,
  heardGains,
  heardGainsMisses,
  readSweeps,
  type FadeInput,
  type Reading,
} from '../../../tests/e2e/sweep-position';
import { captureWitness, gainWitness, pcmWitnesses, peakWitness } from '../../../tests/e2e/pcm-witnesses';

const fade: FadeInput = {
  askedAt: 4000,
  at: 5000,
  durationMs: 2000,
  settledMs: 0,
  sounds: [
    {
      role: 'out',
      key: 'out',
      band: 0,
      sweep: COST_SWEEPS[0],
      offset: (heard, at) => (heard - at / 1000) * 1000,
    },
    {
      role: 'in',
      key: 'in',
      band: 1,
      sweep: COST_SWEEPS[1],
      offset: (heard, at) => (heard - Math.max(0, (at - 5000) / 1000)) * 1000,
    },
  ],
};

function readings(disturb = false, lateMs = 0): Reading[] {
  return Array.from({ length: 251 }, (_, i) => {
    const ms = 3000 + i * 20,
      t = ms / 1000,
      relative = ms - fade.at;
    const p = Math.max(0, Math.min(1, relative / fade.durationMs));
    let gIn = p,
      gOut = 1 - p;
    if (disturb && relative >= 900 && relative < 1000) gIn += 0.25;
    if (disturb && relative >= 1060 && relative < 1160) gOut += 0.25;
    if (disturb && relative >= 1000 && relative < 1060) gIn = gOut = 0;
    return {
      t,
      bands: [
        { hz: COST_SWEEPS[0].from + COST_SWEEPS[0].perSecond * t, level: 0.04 * gOut },
        {
          hz:
            COST_SWEEPS[1].from +
            COST_SWEEPS[1].perSecond * Math.max(0, (relative - (relative >= 1500 ? lateMs : 0)) / 1000),
          level: 0.02 * gIn,
        },
      ],
    };
  });
}

describe('post-measurement PCM witnesses, never acceptance inputs', () => {
  it('reconstructs both wrong-way scalars with original indices across removed rows and leaves genuine misses intact', () => {
    const raw = readings(true),
      before = JSON.stringify(raw);
    const gains = heardGains(raw, fade, 0);
    const witness = gainWitness(raw, fade, 0, gains);
    expect(witness.matches).toBe(true);
    expect(witness.inFalls.value).toBe(gains.inFalls);
    expect(witness.outRises.value).toBe(gains.outRises);
    expect(gains.inFalls).toBeGreaterThan(0.03);
    expect(gains.outRises).toBeGreaterThan(0.03);
    expect(witness.removed.total).toBe(3);
    expect(witness.inFalls.witness?.separationMs).toBeGreaterThan(100);
    expect(witness.inFalls.witness?.earlier.every((r) => raw[r.index]?.t === r.recordingSeconds)).toBe(true);
    expect(heardGainsMisses(gains).join('\n')).toContain('the incoming falls');
    expect(heardGainsMisses(gains).join('\n')).toContain('the outgoing rises');
    expect(JSON.stringify(raw)).toBe(before);
    expect(heardGains(raw, fade, 0)).toEqual(gains);
  });

  it('keeps a healthy fade identical and reports a true 65 ms incoming late step without rounding or replacing the verdict', () => {
    const raw = readings(false, 65),
      gains = heardGains(raw, fade, 0);
    const heard = heardFades(raw, [fade]);
    expect(heard).not.toHaveProperty('error');
    if (!('fades' in heard)) return;
    const saved = JSON.stringify({ raw, gains, heard });
    const input = {
      recording: new Float32Array(9 * 48_000),
      rate: 48_000,
      bands: COST_BANDS,
      readings: raw,
      fades: [fade],
      heard,
      gains: [gains],
      clocks: [{ original: true }],
      capture: [],
      limits: { mostOffMs: 100, closedAfterMs: 1500, closedWithinMs: 50 },
    };
    const result = pcmWitnesses(input)[0];
    expect(result).toHaveProperty('gain.matches', true);
    expect(result).toHaveProperty('engineClocks.original', true);
    const incoming = result && 'positions' in result ? result.positions?.find((s) => s.role === 'in') : null;
    expect(incoming?.total).toBeGreaterThan(0);
    expect(incoming?.retained.length).toBeLessThanOrEqual(3);
    expect(incoming?.retained.every((r) => r.t >= 1500 && Math.abs(r.ms) > 50)).toBe(true);
    expect(incoming?.retained.every((r) => r.available && r.peak?.available)).toBe(true);
    expect(
      heard.fades[0]?.sounds
        .find((s) => s.role === 'in')
        ?.readings.some((r) => r.t >= 1500 && Math.abs(r.ms) > 50),
    ).toBe(true);
    expect(heardGainsMisses(gains)).toEqual([]);
    expect(JSON.stringify({ raw, gains, heard })).toBe(saved);
    expect(heardFades(raw, [fade])).toEqual(heard);
    expect(heardGains(raw, fade, 0)).toEqual(gains);

    const healthy = readings(),
      healthyGains = heardGains(healthy, fade, 0);
    expect(gainWitness(healthy, fade, 0, healthyGains).matches).toBe(true);
    expect(heardGainsMisses(healthyGains)).toEqual([]);
  });

  it('retains the selected FFT bin, refined reading and nearby powers for a known two-tone window', () => {
    const rate = 48_000,
      bin = 171,
      samples = Float32Array.from(
        { length: rate },
        (_, i) =>
          0.5 * Math.sin((2 * Math.PI * bin * i) / 2048) +
          0.1 * Math.sin((2 * Math.PI * (bin + 3) * i) / 2048),
      );
    const raw = readSweeps(samples, rate, COST_BANDS, { from: 0.5, to: 0.5 });
    const reading = raw[0];
    expect(reading).toBeDefined();
    if (!reading) return;
    const witness = peakWitness(samples, rate, COST_BANDS, reading);
    expect(witness.available).toBe(true);
    if (!('bands' in witness)) return;
    expect(witness.center).toBe(24_000);
    expect(witness.bands[0]?.selected?.bin).toBe(bin);
    expect(witness.bands[0]?.refined).toEqual(reading.bands[0]);
    expect(witness.bands[0]?.nearby.length).toBe(5);
    expect(witness.bands[0]?.top.length).toBe(3);
    expect(readSweeps(samples, rate, COST_BANDS, { from: 0.5, to: 0.5 })).toEqual(raw);
  });

  it('exposes saturation and bounded omissions while retaining exact late capture rows and their predecessor', () => {
    const rows = Array.from({ length: 500 }, (_, i) => ({
      at: fade.at - 1500 + i * 10,
      timestamp: i * 16_000,
      frames: 480,
    }));
    const before = JSON.stringify(rows);
    const narrow = captureWitness(rows, fade, [{ reason: 'late', from: fade.at + 1900, to: fade.at + 1900 }]);
    expect(narrow.available).toBe(true);
    if (!('rows' in narrow)) return;
    expect(narrow.qualifyingJumps).toBeGreaterThan(20);
    expect(narrow.historicalJumpListWouldTruncate).toBe(true);
    expect(narrow.rows.omitted).toBe(0);
    expect(narrow.rows.retained[0]).toMatchObject({ at: fade.at + 1740, predecessor: true });
    expect(narrow.rows.retained.some((r) => r.at === fade.at + 1900 && r.timestamp === 340 * 16_000)).toBe(
      true,
    );
    const wide = captureWitness(rows, fade, [{ reason: 'wide', from: fade.at, to: fade.at + 2000 }]);
    expect(wide).toHaveProperty('rows.retained.length', 128);
    expect(wide).toHaveProperty('rows.cap', 128);
    if ('rows' in wide) expect(wide.rows.omitted).toBe(wide.rows.total - 128);
    expect(JSON.stringify(rows)).toBe(before);
  });
});
