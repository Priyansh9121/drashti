import { createElement, type EffectCallback } from 'react';
import type * as ReactModule from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../../../shared/lower-thirds/lower-thirds';
import { engineNow, holdClock } from '../timer/clock';
import { LowerThirdView } from './LowerThirdView';

const layoutEffects = vi.hoisted(() => [] as EffectCallback[]);
vi.mock('react', async (original) => ({
  ...(await original<typeof ReactModule>()),
  useLayoutEffect: (create: EffectCallback) => {
    layoutEffects.push(create);
  },
}));
const probe = vi.hoisted(() => vi.fn(() => false));
vi.mock('./max/max-light-allowed', () => ({ maxLightAllowed: probe }));

const frames = vi.fn(() => 1);
const cleanups: (() => void)[] = [];
let surface = 'operator';
let reduced = false;
let motion = 'off';

beforeEach(() => {
  holdClock(null);
  layoutEffects.length = 0;
  frames.mockClear();
  probe.mockClear();
  surface = 'operator';
  reduced = false;
  motion = 'off';
  vi.stubGlobal('requestAnimationFrame', frames);
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  vi.stubGlobal('document', {
    body: { classList: { contains: (name: string) => name === surface } },
    documentElement: {
      get dataset() {
        return { interfaceMotion: motion, chip: 'yes', opened: '' };
      },
    },
    visibilityState: 'visible',
    hidden: false,
  });
  vi.stubGlobal('matchMedia', () => ({ matches: reduced }));
});
afterEach(() => {
  for (const stop of cleanups.splice(0)) stop();
  vi.unstubAllGlobals();
});

function commit(animation = 'ribbon-gl', ago = 0, outputReduced = false, preview = surface === 'operator') {
  const props = {
    layer: {
      id: 'preview',
      lines: ['Placeholder name'],
      look: DEFAULT_LOWER_THIRD_LOOK,
      where: 'both' as const,
      animation,
      shownAt: engineNow() - ago,
    },
    off: null,
    canvas: { width: 1920, height: 1080 },
    place: 'hall' as const,
    reduced: outputReduced,
    preview,
  };
  renderToStaticMarkup(createElement(LowerThirdView, props));
  for (const create of layoutEffects) {
    const stop = create();
    if (stop) cleanups.push(stop);
  }
}

describe('reviewed lower-third preview/output separation', () => {
  it('creates no animation frame in the operator under Motion Off', () => {
    commit();
    expect(frames).not.toHaveBeenCalled();
  });
  it('creates no animation frame in the operator under system reduction', () => {
    motion = 'lively';
    reduced = true;
    commit();
    expect(frames).not.toHaveBeenCalled();
  });
  it('keeps the audience’s existing output Look independent of operator Motion Off', () => {
    surface = 'output';
    commit();
    expect(frames).toHaveBeenCalledTimes(1);
  });
  it('creates no frame or graphics probe for a native legacy Max preview under Motion Off', () => {
    commit('lt28-golden-streak');
    expect(frames).not.toHaveBeenCalled();
    expect(probe).not.toHaveBeenCalled();
  });
  it('creates no frame or graphics probe for a native legacy Max preview under system reduction', () => {
    motion = 'lively';
    reduced = true;
    commit('lt28-golden-streak');
    expect(frames).not.toHaveBeenCalled();
    expect(probe).not.toHaveBeenCalled();
  });
  it('continues an ornament for a native retiered Pro after its original entrance ends', () => {
    surface = 'output';
    commit('slide-left-steady', 20000);
    expect(frames).toHaveBeenCalledTimes(1);
  });
  it('creates no frame or graphics probe for explicit output reduction', () => {
    surface = 'output';
    motion = 'lively';
    commit('lt28-golden-streak', 20000, true);
    expect(frames).not.toHaveBeenCalled();
    expect(probe).not.toHaveBeenCalled();
  });
  it('keeps an audience picture embedded in the operator independent of operator Motion Off', () => {
    commit('lt28-golden-streak', 20000, false, false);
    expect(frames).toHaveBeenCalledTimes(1);
    expect(probe).not.toHaveBeenCalled();
  });
  it('never probes graphics on an ordinary operator surface even under lively Motion', () => {
    motion = 'lively';
    commit('lt28-golden-streak', 0, false, false);
    expect(frames).toHaveBeenCalledTimes(1);
    expect(probe).not.toHaveBeenCalled();
  });
});
