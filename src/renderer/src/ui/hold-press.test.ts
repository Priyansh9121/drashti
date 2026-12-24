import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { HoldState } from './hold-press';
import { HoldPress } from './hold-press';

let said: HoldState[];
let did: number;
let key: HoldPress;
beforeEach(() => {
  vi.useFakeTimers();
  said = [];
  did = 0;
  key = new HoldPress(
    (state) => said.push(state),
    () => did++,
  );
});
afterEach(() => vi.useRealTimers());

it('held until it is full, it is done, once', () => {
  key.hold(true, Date.now());
  vi.advanceTimersByTime(899);
  expect(did).toBe(0);
  vi.advanceTimersByTime(1);
  expect(did).toBe(1);
  key.letGo(false, Date.now());
  key.hold(true, Date.now());
  key.press();
  vi.advanceTimersByTime(1799);
  expect(did).toBe(1);
  expect(said).toEqual(['held', 'done']);
});

it('what it was for did not go, and the key is still there: it is as it was, to be held again', () => {
  key.hold(true, Date.now());
  vi.advanceTimersByTime(900 + 1800);
  expect([did, said.at(-1)]).toEqual([1, 'rest']);
  key.hold(true, Date.now());
  vi.advanceTimersByTime(900);
  expect(did).toBe(2);
});

it('let go early, nothing is done; it says so, and is as it was', () => {
  for (let i = 0; i < 5; i++) {
    key.hold(true, Date.now());
    vi.advanceTimersByTime(850);
    key.letGo(false, Date.now());
  }
  expect(said.at(-1)).toBe('more');
  vi.advanceTimersByTime(1800);
  expect(said.at(-1)).toBe('rest');
  expect(did).toBe(0);
});

it('held long enough and let go of before a busy computer’s timer is heard, it is done; let go of early, it is not', () => {
  key.hold(true, 1000);
  key.letGo(false, 1900);
  expect([did, said.at(-1)]).toEqual([1, 'done']);
  vi.advanceTimersByTime(5000);
  expect(did).toBe(1);
  key = new HoldPress(
    (state) => said.push(state),
    () => did++,
  );
  key.hold(true, 1000);
  key.letGo(false, 1899);
  expect([did, said.at(-1)]).toEqual([1, 'more']);
});

it('two quick clicks of the mouse are no two presses', () => {
  key.hold(true, Date.now());
  key.letGo(false, Date.now());
  key.hold(true, Date.now());
  key.letGo(false, Date.now());
  expect(did).toBe(0);
});

it('by key: held as well, or pressed twice; the second is waited for five seconds', () => {
  key.hold(false, Date.now());
  vi.advanceTimersByTime(900);
  expect(did).toBe(1);

  key = new HoldPress(
    (state) => said.push(state),
    () => did++,
  );
  const press = () => {
    key.hold(false, Date.now());
    vi.advanceTimersByTime(80);
    key.letGo(true, Date.now());
  };
  press();
  expect([said.at(-1), did]).toEqual(['again', 1]);
  vi.advanceTimersByTime(5000);
  expect(said.at(-1)).toBe('rest');
  press();
  expect(did).toBe(1);
  press();
  expect(did).toBe(2);
});

it('a screen reader’s press has no hand in it: twice too', () => {
  key.press();
  expect(did).toBe(0);
  key.press();
  expect(did).toBe(1);
});

it('the keyboard gone elsewhere, or the key itself: nothing is left waiting', () => {
  key.press();
  key.drop();
  key.press();
  expect(did).toBe(0);
  key.hold(true, Date.now());
  key.drop();
  vi.advanceTimersByTime(5000);
  expect(did).toBe(0);
  key.hold(true, Date.now());
  key.end();
  vi.advanceTimersByTime(5000);
  expect(did).toBe(0);
});
