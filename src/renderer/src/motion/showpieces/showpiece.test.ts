import { afterEach, expect, it, vi } from 'vitest';
import { showUpNow31 } from '../../engine/show-up';
import { forgetMovements31, picturesSeen31 } from './brisk';
import { tellShow31 } from './show-asked';
import { flourish31, showpiece31, useBuilding31 } from './showpiece';

const page = vi.hoisted(() => ({ live: false, mouse: true, lively: true }));
vi.mock('../../engine/engine-store', () => ({ getCurrentEngineState: () => ({ layers: {} }) }));
vi.mock('../../engine/something-live', () => ({ somethingLive: () => page.live }));
vi.mock('../../ui/movement/motion', () => ({ livelyNow: () => page.lively }));
vi.mock('../../ui/buttons/use-console-motion', () => ({ consolePointerMotion30: () => page.mouse }));

const computer = (perf?: string) => {
  vi.stubGlobal('document', { documentElement: { dataset: perf === undefined ? {} : { perf } } });
};
afterEach(() => {
  Object.assign(page, { live: false, mouse: true, lively: true });
  vi.unstubAllGlobals();
});

it('plays neither in a window that never said how to ask for the show (the lock screen, the access list)', () => {
  computer('capable');
  expect([showpiece31(), flourish31()]).toEqual([false, false]);
  // As every window with the engine does as it starts, and for all the tests below.
  tellShow31(showUpNow31, () => undefined);
  expect([showpiece31(), flourish31()]).toEqual([true, true]);
});

it('plays the big ones on a capable computer, and on one Main has said nothing of', () => {
  for (const perf of ['capable', undefined]) {
    computer(perf);
    expect(showpiece31(), String(perf)).toBe(true);
  }
});

it('keeps the big ones off a computer that draws slowly (the owner: “older PCs can’t handle it”), and the small ones on', () => {
  for (const perf of ['light', 'minimal']) {
    computer(perf);
    expect(showpiece31(), perf).toBe(false);
    expect(flourish31(), perf).toBe(true);
  }
});

it('keeps them off a computer that was seen to draw them in jumps too', () => {
  computer('capable');
  let clock = 0;
  vi.stubGlobal('performance', { now: () => clock });
  for (let n = 0; n < 3; n++) {
    expect(showpiece31()).toBe(true);
    picturesSeen31([16, 55, 55, 73, 55]);
    clock += 6000;
  }
  expect([showpiece31(), flourish31()]).toEqual([false, true]);
  forgetMovements31();
  expect(showpiece31()).toBe(true);
});

it('plays neither while anything is live, for the keyboard, or with movement off', () => {
  computer('capable');
  for (const off of [{ live: true }, { mouse: false }, { lively: false }]) {
    Object.assign(page, { live: false, mouse: true, lively: true }, off);
    expect([showpiece31(), flourish31()], JSON.stringify(off)).toEqual([false, false]);
  }
});

it('asks for no hand while the window builds itself, and for all the rest as ever', () => {
  computer('capable');
  Object.assign(page, { mouse: false });
  document.documentElement.dataset['consoleMotion'] = 'on';
  useBuilding31.setState({ words: 0 });
  expect(showpiece31()).toBe(true);
  Object.assign(page, { live: true });
  expect(showpiece31()).toBe(false);
  Object.assign(page, { live: false });
  useBuilding31.setState({ words: null });
  expect(showpiece31()).toBe(false);
});
