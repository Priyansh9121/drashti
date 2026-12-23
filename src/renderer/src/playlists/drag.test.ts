import type { DragEvent } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { dragsOver } from './drag';

/*
 * A row let go over another is taken wherever the hand stands still (alpha.31, found in a film of the row in the hand):
 * Chromium drops only where the last thing it told was taken, and that may be that the drag came to a part of the row,
 * as the row's words make way under a hand that is still. A place that hears only `dragover` refuses it there.
 */
describe('a place that takes a drag', () => {
  it('takes it as it comes to anything inside, as it does over it', () => {
    const over = vi.fn((event: DragEvent) => {
      event.preventDefault();
    });
    const place = dragsOver(over);
    for (const hears of ['onDragEnter', 'onDragOver'] as const) {
      const event = { preventDefault: vi.fn() } as unknown as DragEvent;
      place[hears](event);
      expect(event.preventDefault, hears).toHaveBeenCalledOnce();
    }
    expect(over).toHaveBeenCalledTimes(2);
  });
});
