import { describe, expect, it } from 'vitest';
import type { LiveCursor } from '../engine/state';
import { type ContinueAt, continueFromLive, continueFromOpened, readContinueAt, RECENT_MAX } from './today';

/*
 * Today's Continue (alpha.28 UI pass, P8; the owner's yes to the pass's one saved setting): where the operator left
 * off, the playlist last opened and the row and slide last live from it, kept by the main process as the show goes.
 */

const AT = '2026-12-12T08:00:00.000Z';
const LATER = '2026-12-12T09:00:00.000Z';

const cursor = (over: Partial<LiveCursor> = {}): LiveCursor => ({
  presentationId: 'deck-1',
  slideIndex: 4,
  slideCount: 9,
  arrangementId: null,
  playlist: { playlistId: 'sabha', itemId: 'row-3' },
  ...over,
});

describe('Today’s Continue: the playlist opened last', () => {
  it('is the playlist opened, with no row or slide yet', () => {
    expect(continueFromOpened(null, 'sabha', AT)).toEqual({
      playlistId: 'sabha',
      itemId: null,
      slideIndex: null,
      at: AT,
    });
  });

  it('keeps the row and slide when the same playlist is opened again (only its time moves on)', () => {
    const was: ContinueAt = { playlistId: 'sabha', itemId: 'row-3', slideIndex: 4, at: AT };
    expect(continueFromOpened(was, 'sabha', LATER)).toEqual({ ...was, at: LATER });
  });

  it('forgets the row and slide of another playlist', () => {
    const was: ContinueAt = { playlistId: 'sabha', itemId: 'row-3', slideIndex: 4, at: AT };
    expect(continueFromOpened(was, 'youth', LATER)).toEqual({
      playlistId: 'youth',
      itemId: null,
      slideIndex: null,
      at: LATER,
    });
  });

  it('is kept as it was when the playlist is closed (closing is not leaving off somewhere else)', () => {
    const was: ContinueAt = { playlistId: 'sabha', itemId: 'row-3', slideIndex: 4, at: AT };
    expect(continueFromOpened(was, null, LATER)).toBe(was);
    expect(continueFromOpened(null, null, LATER)).toBeNull();
  });
});

describe('Today’s Continue: the row and slide last live from a playlist', () => {
  it('is the playlist, its row and the slide in its order', () => {
    expect(continueFromLive(null, cursor(), AT)).toEqual({
      playlistId: 'sabha',
      itemId: 'row-3',
      slideIndex: 4,
      at: AT,
    });
  });

  it('is the same object while the same slide stays live, so nothing is written again', () => {
    const was = continueFromLive(null, cursor(), AT);
    expect(continueFromLive(was, cursor(), LATER)).toBe(was);
  });

  it('moves with the slide', () => {
    const was = continueFromLive(null, cursor(), AT);
    expect(continueFromLive(was, cursor({ slideIndex: 5 }), LATER)).toEqual({
      playlistId: 'sabha',
      itemId: 'row-3',
      slideIndex: 5,
      at: LATER,
    });
  });

  it('keeps a media row’s place without a slide', () => {
    expect(
      continueFromLive(
        null,
        cursor({
          presentationId: null,
          slideIndex: null,
          playlist: { playlistId: 'sabha', itemId: 'video' },
        }),
        AT,
      ),
    ).toEqual({ playlistId: 'sabha', itemId: 'video', slideIndex: null, at: AT });
  });

  it('is not moved by the library (nothing from a playlist) or by a cleared show', () => {
    const was: ContinueAt = { playlistId: 'sabha', itemId: 'row-3', slideIndex: 4, at: AT };
    expect(continueFromLive(was, cursor({ playlist: null }), LATER)).toBe(was);
    expect(
      continueFromLive(
        was,
        { presentationId: null, slideIndex: null, slideCount: 0, arrangementId: null, playlist: null },
        LATER,
      ),
    ).toBe(was);
  });
});

describe('Today’s Continue as it is saved', () => {
  it('reads back what was saved', () => {
    const saved: ContinueAt = { playlistId: 'sabha', itemId: 'row-3', slideIndex: 4, at: AT };
    expect(readContinueAt(JSON.parse(JSON.stringify(saved)))).toEqual(saved);
  });

  it('is nothing when nothing, or something else, was saved', () => {
    expect(readContinueAt(undefined)).toBeNull();
    expect(readContinueAt('sabha')).toBeNull();
    expect(readContinueAt({ playlistId: '', itemId: null, slideIndex: null, at: AT })).toBeNull();
    expect(readContinueAt({ playlistId: 'sabha', itemId: null, slideIndex: -1, at: AT })).toBeNull();
    expect(
      readContinueAt({ playlistId: 'sabha', itemId: null, slideIndex: null, at: AT, extra: 1 }),
    ).toBeNull();
  });
});

describe('Today’s Recent', () => {
  it('asks for a few playlists, never the whole list', () => {
    expect(RECENT_MAX).toBe(6);
  });
});
