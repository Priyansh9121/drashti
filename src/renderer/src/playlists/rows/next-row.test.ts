import { describe, expect, it } from 'vitest';
import type { LiveCursor, UpNext } from '../../../../shared/engine/state';
import type { RenderSlide } from '../../../../shared/slides/model';
import { fromNextKey, isNextRow, nextAt, nextKey, type NextRowAt } from './next-row';

/*
 * The NEXT row (alpha.28, P12 Signature 3; the approved mockup's row after LIVE, with a bhagwa edge and a NEXT tag):
 * the row of the slide Next will put up, from the engine's `next`. Placeholder ids only.
 */

const slide = (id: string) =>
  ({ id, width: 1920, height: 1080, background: null, elements: [] }) as unknown as RenderSlide;
const upNext = (
  presentationId: string,
  slideIndex: number,
  slideId: string,
  itemId: string | null = null,
): UpNext => ({
  kind: 'slide',
  presentationId,
  slideIndex,
  slide: slide(slideId),
  background: null,
  itemId,
  notes: '',
});
const live = (
  presentationId: string,
  slideIndex: number,
  itemId: string | null,
  arrangementId: string | null = null,
): LiveCursor => ({
  presentationId,
  slideIndex,
  slideCount: 5,
  arrangementId,
  playlist: itemId === null ? null : { playlistId: 'pl-1', itemId },
});
const row = (position: number, itemId: string | null, more: Partial<NextRowAt> = {}): NextRowAt => ({
  presentationId: 'kirtan',
  itemId,
  arrangementId: null,
  position,
  slideId: `s${String(position)}`,
  ...more,
});

describe('the NEXT row: the slide Next will put up', () => {
  it('the next slide in the order playing now, in the item it plays from', () => {
    const next = upNext('kirtan', 3, 's3');
    const now = live('kirtan', 2, 'item-a');
    expect(isNextRow(nextAt(next, now), row(3, 'item-a'))).toBe(true);
    expect(isNextRow(nextAt(next, now), row(2, 'item-a'))).toBe(false);
    expect(isNextRow(nextAt(next, now), row(4, 'item-a'))).toBe(false);
    // The same presentation in another item of the playlist is not where Next goes.
    expect(isNextRow(nextAt(next, now), row(3, 'item-b'))).toBe(false);
    // The library's slides mark it as they mark LIVE, whatever item plays it.
    expect(isNextRow(nextAt(next, now), row(3, null))).toBe(true);
  });

  it('the first slide of the item Next starts, in that item only', () => {
    const next = upNext('kirtan', 0, 's0', 'item-b');
    const now = live('welcome', 0, 'item-a');
    expect(isNextRow(nextAt(next, now), row(0, 'item-b'))).toBe(true);
    expect(isNextRow(nextAt(next, now), row(0, 'item-a'))).toBe(false);
    expect(isNextRow(nextAt(next, now), row(0, null))).toBe(false);
  });

  it('in another arrangement: by place where the arrangement is the one playing, by its slide in the library', () => {
    const next = upNext('kirtan', 3, 's1');
    const now = live('kirtan', 2, 'item-a', 'chorus-twice');
    expect(isNextRow(nextAt(next, now), row(3, 'item-a', { arrangementId: 'chorus-twice' }))).toBe(true);
    expect(isNextRow(nextAt(next, now), row(1, null, { slideId: 's1' }))).toBe(true);
    expect(isNextRow(nextAt(next, now), row(3, null))).toBe(false);
  });

  it('a Repeat Slides playlist’s step, by its slide', () => {
    const next = upNext('repeat:pl-1', 0, 'item-x/s0');
    const now = live('repeat:pl-1', 4, null);
    expect(
      isNextRow(
        nextAt(next, now),
        row(0, 'item-x', { presentationId: 'repeat:pl-1', slideId: 'item-x/s0', repeat: true }),
      ),
    ).toBe(true);
    expect(
      isNextRow(
        nextAt(next, now),
        row(0, 'item-x', { presentationId: 'repeat:pl-1', slideId: 'item-x/s1', repeat: true }),
      ),
    ).toBe(false);
  });

  it('nothing next, or a picture, a video or an input next: no slide row is NEXT', () => {
    const now = live('kirtan', 4, 'item-a');
    expect(isNextRow(nextAt(null, now), row(0, 'item-a'))).toBe(false);
    const media: UpNext = {
      kind: 'media',
      itemId: 'item-c',
      mediaId: 'm1',
      media: 'image',
      label: 'Placeholder backdrop.png',
    };
    expect(isNextRow(nextAt(media, now), row(0, 'item-c'))).toBe(false);
    // A presentation with nothing up: Next starts nowhere in its order.
    expect(isNextRow(nextAt(upNext('kirtan', 1, 's1'), null), row(1, 'item-a'))).toBe(false);
  });

  it('is read from a string the store gives, which moves only when where Next goes moved', () => {
    const next = upNext('kirtan', 3, 's3');
    const key = nextKey(nextAt(next, live('kirtan', 2, 'item-a')));
    expect(isNextRow(fromNextKey(key), row(3, 'item-a'))).toBe(true);
    // The same next from another moment of the same order: the same string, so no row draws again.
    expect(nextKey(nextAt(upNext('kirtan', 3, 's3'), live('kirtan', 2, 'item-a')))).toBe(key);
    expect(nextKey(nextAt(upNext('kirtan', 4, 's4'), live('kirtan', 3, 'item-a')))).not.toBe(key);
    expect(nextKey(nextAt(null, live('kirtan', 4, 'item-a')))).toBeNull();
    expect(fromNextKey(null)).toBeNull();
  });
});
