import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * The preview asks for the stream's page once the panel it sits in has arrived (alpha.27, ui-top11; the a28 list's
 * item 5): opening that page starts its graphics warm-up, the likely cause, not a proven one, of the Stream panel's
 * slide held on its first frame for over half a second on CI's Mac (fallback run 48242112638, a27-ui-top-lines:341 read
 * 8 px out). What this pins is the order, not a cure. The real usePreview, its effect run as React runs it once mounted
 * (React's two hooks stood in for), in a panel whose slide this test ends.
 */

interface Arrival {
  finished: Promise<unknown>;
  animationName: string;
}

/** A slide in, as the browser has it, that ends when this test says. */
function slide(): { arrival: Arrival; end: () => void } {
  let end: () => void = () => undefined;
  const finished = new Promise<void>((resolve) => {
    end = resolve;
  });
  return { arrival: { finished, animationName: 'surface-in' }, end };
}

/** The preview's canvas inside a panel arriving with `arrivals` (none: it is there at once), or in none at all. */
function canvasIn(arrivals: Arrival[] | null): HTMLCanvasElement {
  const panel = { getAnimations: () => arrivals ?? [] };
  return {
    closest: (selector: string) => (arrivals !== null && selector === '[data-motion]' ? panel : null),
  } as unknown as HTMLCanvasElement;
}

/** The preview mounted on `canvas`: whether it has asked for the stream's page, let it go, and its unmount. */
async function mounted(canvas: HTMLCanvasElement) {
  const ends: (() => void)[] = [];
  vi.doMock('react', async (original) => ({
    ...(await original<object>()),
    useState: (initial: unknown) => [
      typeof initial === 'function' ? (initial as () => unknown)() : initial,
      () => undefined,
    ],
    useEffect: (effect: () => (() => void) | undefined) => {
      const end = effect();
      if (end) ends.push(end);
    },
  }));
  const asked = vi.fn();
  const letGo = vi.fn();
  vi.doMock('./stream-store', () => ({
    watchProgram: () => {
      asked();
      return letGo;
    },
  }));
  // The hook called as React would once (its two hooks stood in for above), not inside a component.
  const { usePreview: mountPreview } = await import('./preview');
  mountPreview({ current: canvas });
  return {
    asked,
    letGo,
    unmount: () => {
      for (const end of ends) end();
    },
  };
}

/** Let the promises that are ready settle (the timers stay held). */
async function settle(): Promise<void> {
  for (let i = 0; i < 10; i++) await Promise.resolve();
}

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  vi.stubGlobal('window', { addEventListener: () => undefined, removeEventListener: () => undefined });
  // ui/movement/motion.ts (under ui/panels/fold.ts's whenArrived) waits for the window's load as it loads.
  vi.stubGlobal('document', { readyState: 'loading' });
});

afterEach(() => {
  vi.doUnmock('react');
  vi.doUnmock('./stream-store');
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('the preview opens the stream’s page after its panel has arrived (the a28 list’s item 5)', () => {
  it('not while the panel slides in, so the stream’s page never opens under the slide, and at once when the slide ends', async () => {
    const { arrival, end } = slide();
    const preview = await mounted(canvasIn([arrival]));
    await settle();
    await vi.advanceTimersByTimeAsync(170);
    expect(preview.asked, 'the stream’s page asked for while the panel slides in').not.toHaveBeenCalled();
    end();
    await settle();
    expect(preview.asked, 'the stream’s page asked for once the slide has ended').toHaveBeenCalledTimes(1);
    preview.unmount();
    expect(preview.letGo, 'let go of as the panel closes').toHaveBeenCalledTimes(1);
  });

  it('at once when the panel does not slide (motion Off, reduced motion, the window still opening), or the preview is in no panel that arrives', async () => {
    for (const [arrivals, what] of [
      [[], 'a panel that does not slide'],
      [null, 'no panel that arrives'],
    ] as const) {
      vi.resetModules();
      const preview = await mounted(canvasIn(arrivals === null ? null : [...arrivals]));
      expect(preview.asked, `${what}: asked for as the preview mounts`).toHaveBeenCalledTimes(1);
      preview.unmount();
      expect(preview.letGo, `${what}: let go of`).toHaveBeenCalledTimes(1);
    }
  });

  it('at the latest 400 ms after the panel opens, if its slide never ends (a hidden window draws no frames), so the stream’s picture is never kept waiting longer', async () => {
    const { arrival } = slide();
    const preview = await mounted(canvasIn([arrival]));
    await vi.advanceTimersByTimeAsync(399);
    expect(preview.asked, 'asked for before 400 ms').not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(preview.asked, 'asked for at 400 ms').toHaveBeenCalledTimes(1);
    preview.unmount();
    expect(preview.letGo).toHaveBeenCalledTimes(1);
  });

  it('never, when the panel closes while it slides in: nothing opened, nothing to let go', async () => {
    const { arrival, end } = slide();
    const preview = await mounted(canvasIn([arrival]));
    preview.unmount();
    end();
    await settle();
    await vi.advanceTimersByTimeAsync(1000);
    expect(preview.asked, 'asked for after the panel closed').not.toHaveBeenCalled();
    expect(preview.letGo).not.toHaveBeenCalled();
  });
});
