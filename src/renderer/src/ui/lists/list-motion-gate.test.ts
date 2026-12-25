import type { EffectCallback } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { useListMotion } from '../panels/structure-motion';

const hooks = vi.hoisted(() => ({
  refs: [] as { current: unknown }[],
  at: 0,
  effects: [] as EffectCallback[],
}));
const scene = vi.hoisted(() => ({ mode: null as 'lively' | 'calm' | null, off: true }));
vi.mock('react', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  useRef: (initial: unknown) => (hooks.refs[hooks.at++] ??= { current: initial }),
  useLayoutEffect: (effect: EffectCallback) => hooks.effects.push(effect),
}));
vi.mock('../panels/fold', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  newMotionNow: () => scene.mode,
}));
const motion = vi.hoisted(() => ({
  slide: vi.fn(),
  arrive: vi.fn(),
  settle: vi.fn(),
}));
vi.mock('../movement/motion', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  // Keep the real rowTops so every row measurement is counted below.
  motionOff: () => scene.off,
  slideRows: motion.slide,
  animateMotion: motion.arrive,
  settleRow: motion.settle,
  motionTargetSafe: () => true,
  duration: () => 180,
  easing: () => 'ease-out',
}));

class Row {
  constructor(
    readonly id: string,
    public top: number,
  ) {}
  getAttribute() {
    return this.id;
  }
  getBoundingClientRect = vi.fn(() => ({ top: this.top }));
}
class List {
  rows = [new Row('a', 20), new Row('b', 40)];
  scrollTop = 0;
  getBoundingClientRect = vi.fn(() => ({ top: 0 }));
  querySelectorAll() {
    return this.rows;
  }
  matches() {
    return false;
  }
}
let list: List;
function ListRender() {
  useListMotion(
    { current: list as unknown as HTMLElement },
    list.rows.map((row) => row.id),
    'rows',
  );
}
function render() {
  hooks.at = 0;
  hooks.effects = [];
  ListRender();
  for (const effect of hooks.effects) effect();
}
function prepend(id: string) {
  for (const row of list.rows) row.top += 20;
  list.rows.unshift(new Row(id, 20));
}
beforeEach(() => {
  hooks.refs = [];
  scene.mode = null;
  scene.off = true;
  list = new List();
  vi.clearAllMocks();
});

it('reads no list or row rect on membership changes while motion is off', () => {
  render();
  prepend('new');
  render();
  expect(list.getBoundingClientRect).not.toHaveBeenCalled();
  for (const row of list.rows) expect(row.getBoundingClientRect).not.toHaveBeenCalled();
  expect(motion.slide).not.toHaveBeenCalled();
  expect(motion.arrive).not.toHaveBeenCalled();
});

it('discards old tops while off and starts fresh when motion returns', () => {
  scene.off = false;
  scene.mode = 'lively';
  render();
  scene.off = true;
  scene.mode = null;
  prepend('off');
  render();
  motion.slide.mockClear();
  motion.arrive.mockClear();
  scene.off = false;
  scene.mode = 'lively';
  prepend('on');
  render();
  expect(motion.slide).not.toHaveBeenCalled();
  expect(motion.arrive).not.toHaveBeenCalled();
  prepend('later');
  render();
  expect(motion.slide).toHaveBeenCalledOnce();
  expect(motion.slide.mock.calls[0]?.[2]).toEqual(
    new Map([
      ['on', 20],
      ['off', 40],
      ['a', 60],
      ['b', 80],
    ]),
  );
});

it('still slides from the previous tops and arrives with motion on', () => {
  scene.off = false;
  scene.mode = 'lively';
  render();
  prepend('new');
  render();
  expect(motion.slide).toHaveBeenCalledWith(
    list,
    'data-structure-row',
    new Map([
      ['a', 20],
      ['b', 40],
    ]),
  );
  expect(motion.arrive).toHaveBeenCalledOnce();
  expect(motion.arrive.mock.calls[0]?.[0]).toBe(list.rows[0]);
  expect(motion.arrive.mock.calls[0]?.[1]).toEqual([
    { opacity: 0, transform: 'translateY(var(--rise-arrive))' },
    { opacity: 1, transform: 'none' },
  ]);
});

it('still sends Calm membership changes through the slide path and settles the new row', () => {
  scene.off = false;
  scene.mode = 'calm';
  render();
  prepend('new');
  render();
  expect(motion.slide).toHaveBeenCalledWith(
    list,
    'data-structure-row',
    new Map([
      ['a', 20],
      ['b', 40],
    ]),
  );
  expect(motion.settle).toHaveBeenCalledWith(list.rows[0]);
  expect(motion.arrive).not.toHaveBeenCalled();
});

it('keeps a Lively baseline through a transient null that ends without a render', () => {
  scene.off = false;
  scene.mode = null;
  render();
  expect(motion.slide).not.toHaveBeenCalled();
  scene.mode = 'lively';
  prepend('ready');
  render();
  expect(motion.slide).toHaveBeenCalledWith(
    list,
    'data-structure-row',
    new Map([
      ['a', 20],
      ['b', 40],
    ]),
  );
  expect(motion.arrive).toHaveBeenCalledOnce();
});
