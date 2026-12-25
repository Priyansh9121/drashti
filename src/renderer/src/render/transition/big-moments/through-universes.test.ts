import { describe, expect, it, vi } from 'vitest';
import { BIG_MOMENTS_30, UNIVERSES_WAIT } from '../../../../../shared/wallpapers/big-moments';
import { PHASE2_PACES, phase2TransitionPace } from '../../../../../shared/decks/phase2-transition-registry';
import { drawnSlideTransition } from '../catalogue-motion';
import { createThroughUniversesBackend } from './through-universes';
import { throughUniverses } from './through-universes-way';
import { journey } from '../../timer-shows/universes/universes-journey';

/*
 * Through the universes (alpha.31), read from its own timeline and from what is drawn where there is no chip: it begins
 * on the old slide and ends on the new one, whole and still, whatever its length and the screen's shape.
 */

const USUAL = BIG_MOMENTS_30.find((item) => item.kind === 'universes')?.durationMs ?? 0;
const PACES = PHASE2_PACES.map((pace) => phase2TransitionPace('universes', pace));
/** Shorter than the hall ever draws it, its shortest, its three paces, and between. */
const LENGTHS = [300, 600, 1200, 2000, ...PACES];
const SHAPES = [16 / 9, 4 / 3, 9 / 16];
const frames = (ms: number, aspect = 16 / 9) =>
  Array.from({ length: Math.round((ms * 60) / 1000) + 1 }, (_, i) => {
    const t = Math.min(ms, (i * 1000) / 60);
    return { t, ...throughUniverses(t / ms, ms, aspect) };
  });

describe('Through the universes', () => {
  it('is three seconds at the most', () => {
    expect(USUAL).toBeGreaterThan(2400);
    expect(Math.max(...PACES)).toBe(3000);
  });

  it('is 1.2 seconds at the least, on Calm and Bold, however short a time the slide gives it', () => {
    const drawn = (movement: 'calm' | 'bold', requestedMs: number, prefersReducedMotion = false) =>
      drawnSlideTransition({
        fading: true,
        requested: 'universes',
        requestedMs,
        native: false,
        kirtan: false,
        policy: { movement, prefersReducedMotion, sharedRefrain: false, gpuAvailable: true, failedKinds: [] },
      });
    for (const movement of ['calm', 'bold'] as const) {
      expect([100, 300, 1199, 1200, USUAL].map((ms) => drawn(movement, ms).ms)).toEqual([
        1200,
        1200,
        1200,
        1200,
        USUAL,
      ]);
      expect(drawn(movement, 100, true)).toEqual({ kind: 'dissolve', ms: 500 });
    }
  });

  it.each(LENGTHS)('of %i ms begins on the old slide and ends on the new one, whole and still', (ms) => {
    const all = frames(ms);
    for (const f of all.filter(({ t }) => t <= UNIVERSES_WAIT * ms))
      expect(f).toMatchObject({ view: null, slide: 'old', sharp: 1, size: 1, at: [0, 0], lean: 0 });
    for (const f of all.filter(({ t }) => t >= ms - 60)) {
      expect(f).toMatchObject({ view: null, slide: 'new', sharp: 1, at: [0, 0], lean: 0, point: 0 });
      expect(f.size).toBeCloseTo(1, 3);
    }
  });

  it('has its words there to be read for the last 600 ms, never more than a fiftieth too near', () => {
    for (const ms of PACES.filter((length) => length > 1700)) {
      const last = frames(ms).filter(({ t }) => t >= ms - 600);
      expect(last.length).toBeGreaterThan(30);
      for (const f of last) {
        expect([f.slide, f.sharp, f.lean]).toEqual(['new', 1, 0]);
        expect(f.size).toBeGreaterThanOrEqual(0.995);
        expect(f.size).toBeLessThan(1.02);
      }
    }
  });

  it('goes through more worlds the longer it is: one throw, two, and three as it is chosen', () => {
    const throws = (ms: number) =>
      new Set(frames(ms).flatMap(({ view }) => (view?.to ? [view.to.world] : []))).size;
    expect([600, 1200, USUAL, 3000].map(throws)).toEqual([1, 1, 3, 3]);
    expect(throws(2500)).toBe(2);
  });

  it('takes the old slide away before the first throw is over, and brings the new one only after the last', () => {
    for (const ms of LENGTHS) {
      const all = frames(ms);
      const sizes = all.filter(({ slide }) => slide === 'old').map(({ size }) => size);
      for (let i = 1; i < sizes.length; i++) expect(sizes[i]).toBeLessThanOrEqual(sizes[i - 1] ?? 0);
      expect(sizes.at(-1)).toBeLessThan(0.03);
      // From then on it only comes nearer, until it is there.
      const comes = all.filter(({ slide, size }) => slide === 'new' && size < 1).map(({ size }) => size);
      for (let i = 1; i < Math.min(comes.length, 20); i++)
        expect(comes[i]).toBeGreaterThan(comes[i - 1] ?? 1);
    }
  });

  it('never rolls faster than a quarter turn a second, in any world', () => {
    for (const aspect of SHAPES) {
      const all = frames(USUAL, aspect);
      for (let i = 1; i < all.length; i++) {
        const [was, is] = [all[i - 1]?.view?.from, all[i]?.view?.from];
        if (was && is?.world === was.world)
          expect(Math.abs(is.roll - was.roll) * 60).toBeLessThan(Math.PI / 2);
      }
    }
  });

  it('holds great brightness back for as long as worlds go by, and leaves the old slide its own light', () => {
    for (const f of frames(USUAL)) {
      if (!f.view) continue;
      if ((f.view.through?.open ?? 0) > 0) expect(f.view.calm).toBeGreaterThan(2);
      if (f.view.from.sheet && f.sharp > 0) expect(f.view.calm).toBe(0);
    }
  });

  it('goes through lit worlds, for a hall never to go dark between two slides, and through less lit ones on a narrower screen', () => {
    for (const ms of LENGTHS) for (const { view } of frames(ms)) if (view) expect(view.bright).toBe(1);
    for (const { view } of frames(USUAL, 9 / 16)) if (view) expect(view.bright).toBeCloseTo(0.1, 3);
    // The timer's own way through them keeps its dark: a room before a sabha looks at it for minutes.
    for (const left of [240_000, 69_000, 5_000, 0]) expect(journey(left, 300_000, 16 / 9).bright).toBe(0);
  });
});

describe('what draws it', () => {
  const surface = () => {
    const pen = new Proxy<Record<string, unknown>>(
      {},
      {
        get: (made, key) => (made[String(key)] ??= key === 'isContextLost' ? () => false : vi.fn()),
      },
    );
    const canvas = { width: 0, height: 0, getContext: () => pen } as unknown as HTMLCanvasElement;
    return { canvas, drawn: () => vi.mocked(pen['drawImage'] as () => void).mock.calls as unknown[][] };
  };
  const [outgoing, incoming] = [{ old: true }, { new: true }] as unknown as CanvasImageSource[];
  const frame = (progress: number) => ({
    progress,
    durationMs: USUAL,
    size: { width: 1920, height: 1080 },
    ...(outgoing && incoming ? { outgoing, incoming } : {}),
  });

  it('draws the slide itself at both ends, with no world at all', () => {
    const { canvas, drawn } = surface();
    const backend = createThroughUniversesBackend(canvas);
    expect(backend.draw('universes', frame(0.03))).toBe(true);
    expect(backend.draw('universes', frame(0.99))).toBe(true);
    expect(drawn().map(([picture]) => picture)).toEqual([outgoing, incoming]);
    expect([canvas.width, canvas.height]).toEqual([1920, 1080]);
    backend.dispose();
    expect(canvas.width).toBe(0);
  });

  it('says that it cannot, for the Fade: without its worlds, a slide, or as another change', () => {
    const backend = createThroughUniversesBackend(surface().canvas);
    expect(backend.draw('universes', frame(0.4))).toBe(false);
    expect(backend.draw('universes', { progress: 0.03, size: { width: 9, height: 9 } })).toBe(false);
    expect(backend.draw('whirlwind', frame(0.03))).toBe(false);
  });
});
