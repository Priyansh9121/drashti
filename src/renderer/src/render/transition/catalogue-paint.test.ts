import { describe, expect, it } from 'vitest';
import type { TransitionKind } from '../../../../shared/slides/model';
import { nextShowing } from '../slide/SlideLayerView';

const element = () => ({ style: {}, querySelectorAll: () => [] }) as unknown as HTMLDivElement;

async function painter() {
  const load = import.meta.glob('./catalogue-paint.ts')['./catalogue-paint.ts'];
  expect(load, 'the shared renderer paints catalogue parts without moving the picture channel').toBeDefined();
  if (!load) throw new Error('the catalogue painter is absent');
  return (await load()) as {
    paintCatalogueLayers: (
      layers: {
        in: HTMLDivElement;
        out: HTMLDivElement;
        wordsIn: HTMLDivElement;
        wordsOut: HTMLDivElement;
        ornamentsIn: HTMLDivElement;
        ornamentsOut: HTMLDivElement;
      },
      kind: TransitionKind,
      progress: number,
      size: { width: number; height: number },
    ) => void;
  };
}

describe('the shared catalogue painter and replacement', () => {
  it('moves words independently, dissolves whole pictures and restores every part at the endpoint', async () => {
    const { paintCatalogueLayers } = await painter();
    const layers = {
      in: element(),
      out: element(),
      wordsIn: element(),
      wordsOut: element(),
      ornamentsIn: element(),
      ornamentsOut: element(),
    };
    paintCatalogueLayers(layers, 'focus-pull', 0.35, { width: 1920, height: 1080 });
    expect(layers.in.style.transform).toBe('');
    expect(layers.out.style.transform).toBe('');
    expect(layers.in.style.clipPath).toBe('');
    expect(layers.out.style.clipPath).toBe('');
    expect(Number(layers.in.style.opacity) + Number(layers.out.style.opacity)).toBeCloseTo(1, 12);
    expect(layers.wordsIn.style.transform).toMatch(/^scale\(/u);
    expect(layers.ornamentsIn.style.transform).toBe('');
    paintCatalogueLayers(layers, 'focus-pull', 1, { width: 1920, height: 1080 });
    for (const part of [layers.wordsIn, layers.ornamentsIn]) {
      expect(part.style.opacity).toBe('1');
      expect(part.style.transform).toBe('');
      expect(part.style.clipPath).toBe('');
    }
    expect(layers.wordsOut.style.opacity).toBe('0');
  });

  it('replaces a running catalogue transition immediately with the newest logical slide', () => {
    const slide = (id: string, shownAt: number) => ({
      slide: { id, width: 1920, height: 1080, background: null, elements: [] },
      presentationId: 'placeholder',
      slideIndex: 0,
      notes: '',
      shownAt,
      transition: { kind: 'doors' as const, durationMs: 880 },
    });
    const one = slide('one', 1000);
    const two = slide('two', 1100);
    const three = slide('three', 1200);
    const running = { on: two, off: one, fade: { kind: 'doors' as const, ms: 880, start: 1100 } };
    const result = nextShowing(running, three, 1200);
    expect(result.on).toBe(three);
    expect(result.off).toBe(two);
    expect(result.fade).toEqual({ kind: 'doors', ms: 880, start: null });
    expect(result.afterTransition).toBeUndefined();
  });

  it.each(['line-cascade', 'word-rise', 'focus-pull'] as const)(
    'settles interrupted reveal units before the outgoing slide begins %s',
    async (kind) => {
      const { paintCatalogueLayers } = await painter();
      const child = element();
      child.style.opacity = '0.1';
      child.style.transform = 'translateY(0.3em)';
      child.style.clipPath = 'inset(0 0 20% 0)';
      child.style.top = '3px';
      const outgoing = {
        style: {},
        querySelectorAll: () => [child],
      } as unknown as HTMLDivElement;
      paintCatalogueLayers(
        {
          in: element(),
          out: element(),
          wordsIn: element(),
          wordsOut: outgoing,
          ornamentsIn: element(),
          ornamentsOut: element(),
        },
        kind,
        0.2,
        { width: 1920, height: 1080 },
      );
      expect(child.style.opacity).toBe('1');
      expect(child.style.transform).toBe('');
      expect(child.style.clipPath).toBe('');
      expect(child.style.top).toBe('');
    },
  );
});
