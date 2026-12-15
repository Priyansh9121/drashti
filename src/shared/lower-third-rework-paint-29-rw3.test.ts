import { describe, expect, it } from 'vitest';
import { sampleTemplatePaint29 } from './lower-third-template-frame-29';
import { reworkDesignRw3, REWORK_IDS_RW3_29, sampleReworkTrack29 } from './lower-third-rework-29-rw3';
import { reworkPaintTracks29 } from './lower-third-rework-paint-29-rw3';

function must<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error('missing');
  return value;
}

describe('rework paint compile rw3', () => {
  it('ticker-in in: p2 opacity and p0 word turn stay unpainted rotateXdeg', () => {
    const compiled = reworkPaintTracks29(must(reworkDesignRw3('ticker-in')), 'in');
    expect(compiled.unpainted.map((t) => `${t.target}|${t.property}`)).toEqual([
      'p0[*word]|rotateXdeg',
      'p1[*word]|rotateXdeg',
    ]);
    const p2 = must(compiled.tracks.find((t) => t.target === 'p2'));
    expect(sampleTemplatePaint29(p2, 0)?.opacity).toBe(0);
    expect(sampleTemplatePaint29(p2, 300 / 700)?.opacity).toBe(1);
    expect(sampleTemplatePaint29(p2, 1)?.opacity).toBe(1);
  });
  it('word-cascade-settle in: translateYpx -12 at 80ms and 0 at 480ms through y', () => {
    const t = must(
      reworkPaintTracks29(must(reworkDesignRw3('word-cascade-settle')), 'in').tracks.find(
        (x) => x.target === 'p2[*word]',
      ),
    );
    expect(sampleTemplatePaint29(t, 80 / 700)?.y).toBeCloseTo(-12, 9);
    expect(sampleTemplatePaint29(t, 480 / 700)?.y).toBeCloseTo(0, 9);
  });
  it('every painted channel is exact at every authored keyframe of every item and phase', () => {
    for (const id of REWORK_IDS_RW3_29) {
      const design = must(reworkDesignRw3(id));
      for (const phase of ['in', 'out', 'takeover', 'loop'] as const) {
        const { tracks } = reworkPaintTracks29(design, phase);
        for (const track of tracks)
          for (const frame of track.keyframes)
            for (const [channel, value] of Object.entries(frame.pose)) {
              const authored = must(
                design[phase].tracks.find(
                  (a) =>
                    a.target === track.target &&
                    (channel === 'y' ? 'translateYpx' : channel === 'x' ? 'translateXpx' : channel) ===
                      a.property,
                ),
              );
              expect(sampleReworkTrack29(authored, frame.p * design[phase].durationMs)).toBeCloseTo(value, 9);
              const sampled = must(sampleTemplatePaint29(track, frame.p));
              expect(sampled[channel as 'opacity']).toBeCloseTo(value, 9);
            }
      }
    }
  });
});
