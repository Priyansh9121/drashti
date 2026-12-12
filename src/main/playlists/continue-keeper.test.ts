import { describe, expect, it } from 'vitest';
import type { LiveCursor } from '../../shared/engine/state';
import type { ContinueAt } from '../../shared/today';
import { ContinueKeeper } from './continue-keeper';

/*
 * Today's Continue as the main process keeps it (alpha.28 UI pass, P8): the one saved setting of the pass. It follows
 * the playlist the operator window opens and the row and slide put up from a playlist, and saves only when that
 * changes (the engine says something changed many times a second while a video or a timer runs).
 */

const NOW = new Date('2026-12-12T08:00:00.000Z');

const live = (over: Partial<LiveCursor> = {}): LiveCursor => ({
  presentationId: 'deck-1',
  slideIndex: 2,
  slideCount: 9,
  arrangementId: null,
  playlist: { playlistId: 'sabha', itemId: 'row-3' },
  ...over,
});

function keeper(saved: unknown = undefined) {
  const writes: ContinueAt[] = [];
  const k = new ContinueKeeper({
    saved,
    save: (value) => {
      writes.push(value);
    },
    now: () => NOW,
  });
  return { k, writes };
}

describe('Today’s Continue, kept by the main process', () => {
  it('starts from what was saved, and from nothing when nothing (or nothing it can read) was', () => {
    const saved: ContinueAt = {
      playlistId: 'sabha',
      itemId: 'row-3',
      slideIndex: 4,
      at: '2026-12-10T08:00:00.000Z',
    };
    expect(keeper(saved).k.view()).toEqual(saved);
    expect(keeper().k.view()).toBeNull();
    expect(keeper({ playlistId: 7 }).k.view()).toBeNull();
  });

  it('saves the playlist the window opens, and the row and slide put up from it', () => {
    const { k, writes } = keeper();
    k.opened('sabha');
    k.live(live());
    expect(writes).toEqual([
      { playlistId: 'sabha', itemId: null, slideIndex: null, at: NOW.toISOString() },
      { playlistId: 'sabha', itemId: 'row-3', slideIndex: 2, at: NOW.toISOString() },
    ]);
    expect(k.view()).toEqual(writes[1]);
  });

  it('writes nothing while the same slide stays up, however often the engine says something changed', () => {
    const { k, writes } = keeper();
    k.live(live());
    for (let n = 0; n < 50; n += 1) k.live(live());
    expect(writes).toHaveLength(1);
  });

  it('writes nothing for the library’s slides or a closed playlist', () => {
    const { k, writes } = keeper();
    k.live(live({ playlist: null }));
    k.opened(null);
    expect(writes).toEqual([]);
    expect(k.view()).toBeNull();
  });
});
