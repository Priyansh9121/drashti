import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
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

  it('is said so of every place a playlist or its rows are dropped on', () => {
    const files = [
      ...readdirSync(__dirname)
        .filter((name) => /\.tsx$/u.test(name) && !name.includes('.test.'))
        .map((name) => join(__dirname, name)),
      join(__dirname, '../operator/Middle.tsx'),
    ];
    const places = files.map((file) => ({ file, text: readFileSync(file, 'utf8') }));
    expect(places.filter(({ text }) => /\bonDragOver(?:=\{|: )/u.test(text)).map(({ file }) => file)).toEqual(
      [],
    );
    expect(places.filter(({ text }) => text.includes('...dragsOver(')).length).toBeGreaterThanOrEqual(4);
  });
});
