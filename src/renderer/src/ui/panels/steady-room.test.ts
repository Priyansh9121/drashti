import type { ReactElement } from 'react';
import { describe, expect, it } from 'vitest';
import { ChosenBar, chosenBarShown } from '../lists/select-many';
import { SteadyRoom } from './steady-room';

/*
 * The chosen bar's room under a held box (alpha.28, review12's §8ao follow-up and §8av nit, on alpha.27's
 * e95d72ec4 and steady2). ChosenBar draws its bar by one rule, chosenBarShown, which a SteadyRoom in a column spaced
 * with margins is told by, never a copy of it, so the two can't drift; SteadyRoom is ui's, beside ChosenBar. The
 * seven lists that use them are read from the sources by tests/rules/look/lists-and-live/steady-room-lists.test.ts;
 * tests/e2e/library/steady-lists.spec.ts and select-many.spec.ts hold a box in the window. Unit tests run without a page:
 * the parts are called as React would call them.
 */

const noop = () => undefined;

/** Whether ChosenBar, given this count, draws its bar (the row with the count, Delete and Clear). */
function drawsBar(count: number): boolean {
  const drawn = ChosenBar({ count, noun: 'rows', onDelete: noop, onClear: noop }) as ReactElement<{
    children: unknown[];
  }>;
  return drawn.props.children.some(
    (child) =>
      typeof child === 'object' &&
      child !== null &&
      (child as ReactElement<Record<string, unknown>>).props['data-testid'] === 'chosen-bar',
  );
}

/** SteadyRoom's own element as drawn: its class and style. */
function room(props: { height: number; held: boolean; shown?: boolean }) {
  const drawn = SteadyRoom({ roomRef: { current: null }, children: null, ...props }) as ReactElement<{
    className?: string;
    style?: { height: number };
  }>;
  return { className: drawn.props.className, style: drawn.props.style };
}

describe('the chosen bar’s room under a held box', () => {
  it('ChosenBar draws its bar by chosenBarShown: from two chosen, never for one or none', () => {
    for (const count of [0, 1, 2, 3, 12]) {
      expect(drawsBar(count), `${String(count)} chosen`).toBe(chosenBarShown(count));
    }
    expect([0, 1, 2, 3].map(chosenBarShown)).toEqual([false, false, true, true]);
  });

  it('not held, the room is the column’s own (no box), or a plain row where the bar is shown in a spaced column', () => {
    expect(room({ height: 0, held: false })).toEqual({ className: 'contents', style: undefined });
    expect(room({ height: 36, held: false, shown: false })).toEqual({
      className: 'contents',
      style: undefined,
    });
    expect(room({ height: 36, held: false, shown: true })).toEqual({
      className: undefined,
      style: undefined,
    });
  });

  it('held, the room stays the bar’s height as the box began, or out of the column’s flow if there was none', () => {
    expect(room({ height: 36, held: true })).toEqual({
      className: 'shrink-0 overflow-hidden',
      style: { height: 36 },
    });
    expect(room({ height: 36, held: true, shown: false })).toEqual({
      className: 'shrink-0 overflow-hidden',
      style: { height: 36 },
    });
    expect(room({ height: 0, held: true, shown: true })).toEqual({
      className: 'absolute h-0 overflow-hidden',
      style: undefined,
    });
  });
});
