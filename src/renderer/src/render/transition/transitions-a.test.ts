import { describe, expect, it } from 'vitest';
import type { TransitionKind } from '../../../../shared/slides/model';
import type { PartFrame, TransitionPartsFrame } from './transition-parts';

interface Frames {
  transitionAFrame: (
    kind: TransitionKind,
    progress: number,
    size: { width: number; height: number },
  ) => TransitionPartsFrame | undefined;
  cascadeUnitFrame: (
    kind: 'line-cascade' | 'word-rise',
    index: number,
    count: number,
    progress: number,
  ) => PartFrame;
  refrainWordFrame: (progress: number, dx: number, dy: number) => PartFrame;
}

async function frames(): Promise<Frames> {
  const load = import.meta.glob('./transitions-a.ts')['./transitions-a.ts'];
  expect(load, 'T1–T9 have deterministic frame functions').toBeDefined();
  if (!load) throw new Error('T1–T9 frame module is absent');
  return (await load()) as Frames;
}

const kinds = [
  'dissolve',
  'focus-pull',
  'line-cascade',
  'word-rise',
  'refrain-hold',
  'iris',
  'doors',
  'light-sweep',
  'push-in',
] as const;
const size = { width: 1920, height: 1080 };

describe('catalogue T1 through T9 frames', () => {
  it.each(kinds)(
    '%s seeks in either direction, clamps and settles without a remaining clip or effect',
    async (kind) => {
      const { transitionAFrame } = await frames();
      const middle = transitionAFrame(kind, 0.37, size);
      expect(middle).toBeDefined();
      for (const progress of [-1, 0, 0.25, 0.5, 0.75, 1, 2]) {
        const frame = transitionAFrame(kind, progress, size);
        expect(frame).toBeDefined();
        if (!frame) throw new Error('an owned frame is absent');
        expect(frame.pictures.in + frame.pictures.out).toBeCloseTo(1, 12);
        expect(frame.pictures.in).toBeGreaterThanOrEqual(0);
        expect(frame.pictures.in).toBeLessThanOrEqual(1);
        for (const part of [
          frame.words.in,
          frame.words.out,
          frame.ornaments.in,
          frame.ornaments.out,
          ...(frame.outgoingCopies ?? []),
        ])
          expect(part.clip === '' || part.clip.startsWith('inset('), `${kind}: ${part.clip}`).toBe(true);
        expect(JSON.stringify(frame)).not.toMatch(/NaN|Infinity|filter|mask|blur|polygon/u);
      }
      expect(transitionAFrame(kind, 0.37, size)).toEqual(middle);
      const end = transitionAFrame(kind, 1, size);
      expect(end).toMatchObject({
        pictures: { in: 1, out: 0 },
        words: { in: { opacity: 1, transform: '', clip: '' }, out: { opacity: 0 } },
        ornaments: { in: { opacity: 1, transform: '', clip: '' }, out: { opacity: 0 } },
        flash: 0,
      });
      expect(end?.sweep?.opacity ?? 0).toBe(0);
      for (const copy of end?.outgoingCopies ?? []) expect(copy.opacity).toBe(0);
      expect(transitionAFrame(kind, Number.NaN, size)).toEqual(transitionAFrame(kind, 0, size));
    },
  );

  it('keeps Fade still, gives Focus pull its small word scale and Push-in its two depths', async () => {
    const { transitionAFrame } = await frames();
    expect(transitionAFrame('dissolve', 0.5, size)?.words.in.transform).toBe('');
    expect(transitionAFrame('focus-pull', 0, size)?.words.in.transform).toBe('scale(1.025)');
    expect(transitionAFrame('push-in', 0, size)).toMatchObject({
      words: { in: { transform: 'scale(0.88)' } },
      ornaments: { in: { transform: 'scale(0.96)' } },
    });
    expect(transitionAFrame('pull-out', 0.5, size)).toBeUndefined();
  });

  it('opens a rectangular iris and copies only outgoing parts for the two doors', async () => {
    const { transitionAFrame } = await frames();
    expect(transitionAFrame('iris', 0, size)?.words.in.clip).toBe('inset(50% 50% 50% 50%)');
    const doors = transitionAFrame('doors', 0.5, size);
    expect(doors?.outgoingCopies).toHaveLength(2);
    expect(doors?.outgoingCopies?.map((part) => part.clip)).toEqual([
      'inset(0% 50% 0% 0%)',
      'inset(0% 0% 0% 50%)',
    ]);
    expect(doors?.outgoingCopies?.[0]?.transform).toMatch(/translateX\(-/u);
    expect(doors?.outgoingCopies?.[1]?.transform).toMatch(/translateX\([^-]/u);
    expect(doors?.words.out.opacity).toBe(0);
  });

  it('staggers whole lines or language-safe word units, and lands every unit by the endpoint', async () => {
    const { cascadeUnitFrame } = await frames();
    for (const kind of ['line-cascade', 'word-rise'] as const) {
      const first = cascadeUnitFrame(kind, 0, 8, 0.4);
      const last = cascadeUnitFrame(kind, 7, 8, 0.4);
      expect(first.opacity).toBeGreaterThan(last.opacity);
      expect(last.transform).toMatch(/translateY\(.+em\)/u);
      for (let index = 0; index < 8; index++)
        expect(cascadeUnitFrame(kind, index, 8, 1)).toEqual({ opacity: 1, transform: '', clip: '' });
    }
  });

  it('holds every shared refrain word opaque while its position glides, with no word reveal', async () => {
    const { refrainWordFrame } = await frames();
    expect(refrainWordFrame(0, 120, -36)).toEqual({
      opacity: 1,
      transform: 'translate(120px, -36px)',
      clip: '',
    });
    expect(refrainWordFrame(0.5, 120, -36)).toMatchObject({ opacity: 1 });
    expect(refrainWordFrame(1, 120, -36)).toEqual({ opacity: 1, transform: '', clip: '' });
  });
});
