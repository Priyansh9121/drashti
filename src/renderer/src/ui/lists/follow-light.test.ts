import { describe, expect, it } from 'vitest';
import { from31, inSight31, rowAt31 } from './follow-light';

/* The light that goes with the mouse. Its paints: tests/rules/look/colours-and-movement/follow-light.test.ts; in the app: tests/e2e/operator-window/sidebar.spec.ts. */
const box = (left: number, top: number, width: number, height: number) => ({ left, top, width, height });

describe('where the light stands', () => {
  it('is on the part of a row that is in sight in its list', () => {
    const list = box(10, 100, 200, 300);
    expect(inSight31(box(10, 120, 200, 32), list)).toEqual(box(10, 120, 200, 32));
    expect(inSight31(box(10, 90, 200, 32), list)).toEqual(box(10, 100, 200, 22));
    expect(inSight31(box(10, 380, 200, 32), list, box(0, 0, 100, 390))).toEqual(box(10, 380, 90, 10));
    expect(inSight31(box(10, 420, 200, 32), list)).toBeNull();
  });

  it('sets off exactly where it was, drawn by transform alone', () => {
    expect(from31(box(10, 100, 200, 32), box(10, 164, 200, 32))).toBe('translate(0px, -64px) scale(1, 1)');
    expect(from31(box(10, 100, 100, 64), box(20, 100, 200, 32))).toBe('translate(-10px, 0px) scale(0.5, 2)');
  });
});

/** Stands in for a page's part: only what is asked of it here is there. */
const row = (off: boolean) => ({ matches: () => off });
const target = (list: unknown, its: unknown) =>
  ({ closest: (selector: string) => (selector === '[data-follow31]' ? list : its) }) as unknown as Element;

describe('the row pointed at', () => {
  it('is one of its own list, that can be chosen', () => {
    const its = row(false);
    const list = { contains: (one: unknown) => one === its };
    expect(rowAt31(target(list, its))).toEqual({ row: its, list });
    // A list in a row of another list is no list of its.
    expect(rowAt31(target(list, row(false)))).toBeNull();
    expect(rowAt31(target(null, its))).toBeNull();
    expect(rowAt31(target(list, null))).toBeNull();
    expect(rowAt31(null)).toBeNull();
  });

  it('is none where the row is off, or changes the screens', () => {
    const off = row(true);
    expect(rowAt31(target({ contains: () => true }, off))).toBeNull();
  });
});
