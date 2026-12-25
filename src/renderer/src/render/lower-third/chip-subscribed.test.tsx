import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TEMPLATE_DESIGNS_29 } from '../../../../shared/lower-thirds/templates/lower-third-template-data';
import { templateSceneFrame29 } from '../../../../shared/lower-thirds/templates/lower-third-template-scene-frame';
import { drawsWithoutChip, setDrawsWithoutChip, subscribeDrawsWithoutChip } from './chipless';
import { useReviewedEnvironment } from './lower-third-environment';
import { MaxTemplateVolumeLayer29 } from './max/max-template-volume';

/*
 * The screens' word on a graphics chip is subscribed, not only read at render (B159): told "no chip" after a Max layer
 * is up, React renders it again at once and it shows its Pro version. Each store a hook subscribes to is kept here
 * (React's useSyncExternalStore, otherwise unchanged), so a test can tell what a component listens to.
 */
const stores = vi.hoisted(() => ({ subscribes: [] as ((changed: () => void) => () => void)[] }));
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useSyncExternalStore: <T,>(subscribe: (changed: () => void) => () => void, snapshot: () => T): T => {
    stores.subscribes.push(subscribe);
    return snapshot();
  },
}));

const first = TEMPLATE_DESIGNS_29.find((design) => design.gpu !== null);
if (!first) throw new Error('Expected a Max template');
const OPTIONS = { movement: 'bold', tier: 'max', reduced: false, drawing: 'tiered' } as const;
const layer = () =>
  renderToStaticMarkup(
    createElement(MaxTemplateVolumeLayer29, {
      design: first,
      accent: '#9be0cc',
      options: OPTIONS,
      phase: 'hold',
      frame: templateSceneFrame29(first, 'hold', 0, OPTIONS) ?? { clock: {} as never, poses: new Map() },
      canvas: { width: 1920, height: 1080 },
      register: () => undefined,
    }),
  );
const reason = (html: string) => /data-lt29-max-reason="([\w-]+)"/u.exec(html)?.[1];

afterEach(() => {
  setDrawsWithoutChip(false);
  vi.unstubAllGlobals();
  stores.subscribes.length = 0;
});

describe('the screens’ chip word is subscribed (B159)', () => {
  it('tells each subscriber of a change, once, until it unsubscribes', () => {
    const heard = vi.fn();
    const stop = subscribeDrawsWithoutChip(heard);
    setDrawsWithoutChip(true);
    setDrawsWithoutChip(true);
    expect(heard).toHaveBeenCalledTimes(1);
    expect(drawsWithoutChip()).toBe(true);
    setDrawsWithoutChip(false);
    expect(heard).toHaveBeenCalledTimes(2);
    stop();
    setDrawsWithoutChip(true);
    expect(heard).toHaveBeenCalledTimes(2);
  });

  it('a Max template’s layer listens to it: told "no chip" once up, it renders its Pro version', () => {
    expect(reason(layer())).toBe('drawn');
    expect(stores.subscribes).toContain(subscribeDrawsWithoutChip);
    // What React does on the store's word: a render that reads it.
    const heard = vi.fn();
    const stop = subscribeDrawsWithoutChip(heard);
    setDrawsWithoutChip(true);
    expect(heard).toHaveBeenCalledTimes(1);
    expect(reason(layer())).toBe('no-gpu');
    stop();
  });

  it('so does every lower third’s environment, whose word an item’s GPU volumes take', () => {
    vi.stubGlobal('document', {
      documentElement: { dataset: {} },
      body: { classList: { contains: (name: string) => name === 'output' } },
      visibilityState: 'visible',
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    vi.stubGlobal(
      'MutationObserver',
      class {
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
    expect(useReviewedEnvironment(true, false, 'bold').gpu).toBe(true);
    const subscribe = stores.subscribes.at(-1);
    if (!subscribe) throw new Error('Expected a subscription');
    const heard = vi.fn();
    const stop = subscribe(heard);
    setDrawsWithoutChip(true);
    expect(heard).toHaveBeenCalledTimes(1);
    expect(useReviewedEnvironment(true, false, 'bold').gpu).toBe(false);
    stop();
    setDrawsWithoutChip(false);
    expect(heard).toHaveBeenCalledTimes(1);
  });
});
