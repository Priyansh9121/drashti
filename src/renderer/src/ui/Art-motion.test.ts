import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement, type EffectCallback } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Art } from './Art';

// Run Art's real effects and token readers; only React's hooks, image decoding and WAAPI are stood in.
const hooks = vi.hoisted(() => ({
  states: [] as unknown[],
  at: 0,
  box: null as unknown,
  effects: [] as EffectCallback[],
  layouts: [] as EffectCallback[],
}));
vi.mock('react', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  useState: (initial: unknown) => {
    const index = hooks.at++;
    if (!(index in hooks.states)) hooks.states[index] = initial;
    return [
      hooks.states[index],
      (value: unknown) => {
        hooks.states[index] = value;
      },
    ];
  },
  useRef: () => ({ current: hooks.box }),
  useEffect: (effect: EffectCallback) => hooks.effects.push(effect),
  useLayoutEffect: (effect: EffectCallback) => hooks.layouts.push(effect),
}));

const css = readFileSync(join(__dirname, '..', 'styles', 'app.css'), 'utf8');
const token = (name: string) => new RegExp(`--${name}:\\s*([^;]+);`, 'u').exec(css)?.[1]?.trim() ?? '';
let values: Record<string, string>;
let reduced = false;
let frames: FrameRequestCallback[];
let nextFrame = 0;
let cleanups: (() => void)[];
const root = { dataset: { interfaceMotion: 'lively' } };

function part(drawing: boolean) {
  let finish: () => void = () => undefined;
  const finished = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const animation = { finished, cancel: vi.fn() };
  return {
    matches: (selector: string) => drawing && selector === '[data-art-drawing]',
    animate: vi.fn((_frames: Keyframe[], _options: KeyframeAnimationOptions) => animation),
    animation,
    finish: () => finish(),
  };
}
let drawing: ReturnType<typeof part>;
let picture: ReturnType<typeof part>;

function render() {
  hooks.at = 0;
  hooks.effects = [];
  hooks.layouts = [];
  return Art({ slot: 'about', width: 480, height: 270, children: createElement('svg') });
}
function run(effect: EffectCallback | undefined) {
  expect(effect).toBeTypeOf('function');
  const stop = effect?.();
  if (stop) cleanups.push(stop);
}
async function decode() {
  render();
  run(hooks.effects[0]);
  expect(frames).toHaveLength(1);
  frames.shift()?.(0);
  expect(frames).toHaveLength(1);
  frames.shift()?.(0);
  await Promise.resolve();
  expect(hooks.states[0]).toBe(true);
  const tree = render();
  run(hooks.layouts[0]);
  return tree;
}

beforeEach(() => {
  hooks.states = [];
  reduced = false;
  frames = [];
  nextFrame = 0;
  cleanups = [];
  root.dataset.interfaceMotion = 'lively';
  values = { '--dur-exit': token('dur-exit'), '--ease-out': token('ease-out') };
  drawing = part(true);
  picture = part(false);
  hooks.box = { children: [drawing, picture] };
  const matchMedia = (query: string) => ({
    matches: query === '(prefers-reduced-motion: reduce)' && reduced,
  });
  vi.stubGlobal('document', { documentElement: root });
  vi.stubGlobal('window', { matchMedia });
  vi.stubGlobal('matchMedia', matchMedia);
  vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: (name: string) => values[name] ?? '' }));
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    frames.push(callback);
    return ++nextFrame;
  });
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  vi.stubGlobal(
    'Image',
    class {
      srcset = '';
      decode() {
        return Promise.resolve();
      }
    },
  );
});
afterEach(() => {
  for (const stop of cleanups.reverse()) stop();
  vi.unstubAllGlobals();
});

describe('Art’s cross-fade timing', () => {
  it.each([
    { name: 'the page’s motion tokens', milliseconds: 150, override: null },
    {
      name: 'changed tokens, including a duration in seconds',
      milliseconds: 375,
      override: { '--dur-exit': '0.375s', '--ease-out': 'cubic-bezier(0.1, 0.2, 0.3, 1)' },
    },
  ])('uses $name for both the drawing and arriving picture', async ({ milliseconds, override }) => {
    if (override) values = override;
    await decode();
    const timing = { duration: milliseconds, easing: values['--ease-out'], fill: 'both' };
    expect(drawing.animate).toHaveBeenCalledWith([{ opacity: 1 }, { opacity: 0 }], timing);
    expect(picture.animate).toHaveBeenCalledWith([{ opacity: 0 }, { opacity: 1 }], timing);
    expect(hooks.states[1]).toBe(false);
    drawing.finish();
    picture.finish();
    await Promise.all([drawing.animation.finished, picture.animation.finished]);
    await Promise.resolve();
    expect(hooks.states[1]).toBe(true);
    for (const stop of cleanups.splice(0).reverse()) stop();
    expect(drawing.animation.cancel).toHaveBeenCalledOnce();
    expect(picture.animation.cancel).toHaveBeenCalledOnce();
  });

  it.each(['Interface motion Off', 'Reduce motion'])(
    'keeps %s still and replaces the drawing immediately after decode',
    async (setting) => {
      root.dataset.interfaceMotion = setting === 'Interface motion Off' ? 'off' : 'lively';
      reduced = setting === 'Reduce motion';
      const html = renderToStaticMarkup(await decode());
      expect(hooks.states[1]).toBe(true);
      expect(drawing.animate).not.toHaveBeenCalled();
      expect(picture.animate).not.toHaveBeenCalled();
      expect(html).toContain('<picture');
      expect(html).not.toContain('data-art-drawing');
    },
  );
});
