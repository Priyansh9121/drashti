import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { SlideElement } from '../../../../shared/slides/model';
import type { PlaylistItemInfo, PlaylistNode } from '../../../../shared/playlists/playlists';
import type { ContinueAt } from '../../../../shared/calendar/today';
import {
  cardPicture,
  continueCard,
  dateLine,
  dayWords,
  firstSteps,
  greeting,
  nextPictures31,
  plainGround31,
  recentCards,
  RECENT_SHOWN,
  todayAtStart,
} from './today-view';
import { FirstSteps } from './Today';

/*
 * What Today shows (alpha.28 UI pass, P8), worked out from what the window already holds and Today's one read: its
 * greeting and date, where the operator left off, the recent playlists, and the first steps for a new library. View
 * state only: nothing here is saved or sent. Placeholder names.
 */

const node = (id: string, over: Partial<PlaylistNode> = {}): PlaylistNode => ({
  id,
  name: `Placeholder ${id}`,
  isFolder: false,
  kind: 'normal',
  parentId: null,
  itemCount: 3,
  placeholders: 0,
  imported: false,
  template: false,
  ...over,
});

const at = (iso: string) => ({ id: 'x', at: iso });

describe('Today’s greeting and date', () => {
  it('says good morning, afternoon or evening by this computer’s clock', () => {
    expect(greeting(new Date(2026, 11, 12, 6, 0))).toBe('Good morning');
    expect(greeting(new Date(2026, 11, 12, 11, 59))).toBe('Good morning');
    expect(greeting(new Date(2026, 11, 12, 12, 0))).toBe('Good afternoon');
    expect(greeting(new Date(2026, 11, 12, 16, 59))).toBe('Good afternoon');
    expect(greeting(new Date(2026, 11, 12, 17, 0))).toBe('Good evening');
    expect(greeting(new Date(2026, 11, 12, 2, 0))).toBe('Good evening');
  });

  it('writes the date in words', () => {
    expect(dateLine(new Date(2026, 11, 12, 14, 15))).toBe('Saturday 12 December 2026');
  });

  it('says when a playlist was last used in a word where it can', () => {
    const now = new Date(2026, 11, 12, 14, 15);
    expect(dayWords(new Date(2026, 11, 12, 8, 0).toISOString(), now)).toBe('Today');
    expect(dayWords(new Date(2026, 11, 11, 23, 0).toISOString(), now)).toBe('Yesterday');
    expect(dayWords(new Date(2026, 11, 7, 9, 0).toISOString(), now)).toBe('Mon 7 Dec');
    expect(dayWords(new Date(2026, 11, 6, 9, 0).toISOString(), now)).toBe('Sun 6 Dec');
    // Older dates always include their day/month; the weekday alone is ambiguous.
    expect(dayWords(new Date(2026, 11, 5, 9, 0).toISOString(), now)).toBe('Sat 5 Dec');
    expect(dayWords(new Date(2025, 10, 9, 9, 0).toISOString(), now)).toBe('Sun 9 Nov 2025');
    expect(dayWords('not a date', now)).toBe('');
  });
});

describe('Today’s first steps (the audit’s S1: a returning operator is never told to import every day)', () => {
  it('marks step 1 done once the library has something, step 2 once a playlist exists; the first undone step leads', () => {
    expect(firstSteps({ presentations: 0, playlists: 0 })).toEqual([
      { done: false, now: true },
      { done: false, now: false },
      { done: false, now: false },
    ]);
    expect(firstSteps({ presentations: 12, playlists: 0 })).toEqual([
      { done: true, now: false },
      { done: false, now: true },
      { done: false, now: false },
    ]);
    expect(firstSteps({ presentations: 12, playlists: 2 })).toEqual([
      { done: true, now: false },
      { done: true, now: false },
      { done: false, now: true },
    ]);
  });
});

describe('Today’s Continue and Recent cards', () => {
  const tree = [node('sabha'), node('folder', { isFolder: true }), node('youth'), node('bal')];
  const saved: ContinueAt = {
    playlistId: 'sabha',
    itemId: 'row-3',
    slideIndex: 4,
    at: '2026-12-10T10:00:00.000Z',
  };

  it('continues a playlist that is still there, with its row and slide', () => {
    expect(continueCard(saved, tree)).toEqual({
      node: tree[0],
      itemId: 'row-3',
      slideIndex: 4,
      at: saved.at,
    });
  });

  it('has nothing to continue when the playlist is gone or is a folder', () => {
    expect(continueCard(null, tree)).toBeNull();
    expect(continueCard({ ...saved, playlistId: 'deleted' }, tree)).toBeNull();
    expect(continueCard({ ...saved, playlistId: 'folder' }, tree)).toBeNull();
  });

  it('shows recent playlists still there, never the one to continue, a few at most', () => {
    const recent = [
      { id: 'sabha', at: '2026-12-11T10:00:00.000Z' },
      { id: 'gone', at: '2026-12-10T10:00:00.000Z' },
      { id: 'youth', at: '2026-12-09T10:00:00.000Z' },
      { id: 'bal', at: '2026-12-08T10:00:00.000Z' },
    ];
    expect(recentCards(recent, tree, 'sabha')).toEqual([
      { node: tree[2], at: '2026-12-09T10:00:00.000Z' },
      { node: tree[3], at: '2026-12-08T10:00:00.000Z' },
    ]);
    const many = Array.from({ length: 9 }, (_, n) => node(`p${String(n)}`));
    expect(
      recentCards(
        many.map((n) => ({ ...at('2026-12-01T10:00:00.000Z'), id: n.id })),
        many,
        null,
      ),
    ).toHaveLength(RECENT_SHOWN);
  });
});

describe('Today as the window opens', () => {
  const tree = [node('sabha')];
  const saved: ContinueAt = {
    playlistId: 'sabha',
    itemId: null,
    slideIndex: null,
    at: '2026-12-10T10:00:00.000Z',
  };

  it('greets an operator who has somewhere to continue', () => {
    expect(todayAtStart({ continueAt: saved, tree, somethingLive: false, playlistOpen: false })).toBe(true);
  });

  it('never covers a show that came back on the screens, a playlist already open, or nothing to continue', () => {
    expect(todayAtStart({ continueAt: saved, tree, somethingLive: true, playlistOpen: false })).toBe(false);
    expect(todayAtStart({ continueAt: saved, tree, somethingLive: false, playlistOpen: true })).toBe(false);
    expect(todayAtStart({ continueAt: null, tree, somethingLive: false, playlistOpen: false })).toBe(false);
    expect(todayAtStart({ continueAt: saved, tree: [], somethingLive: false, playlistOpen: false })).toBe(
      false,
    );
  });
});

describe('Today’s card pictures (the playlist’s own: never one of their own)', () => {
  const deck = (id: string, presentationId: string, gone = false): PlaylistItemInfo => ({
    id,
    kind: 'presentation',
    label: `Placeholder ${id}`,
    presentationId,
    presentationName: gone ? null : `Placeholder ${presentationId}`,
    order: { mode: 'all' },
    arrangementName: null,
    timers: [],
  });
  const file = (id: string, media: 'image' | 'video' | 'audio', missing = false): PlaylistItemInfo => ({
    id,
    kind: 'media',
    label: `Placeholder ${id}`,
    mediaId: `m-${id}`,
    media,
    missing,
    unplayable: null,
    timers: [],
  });
  const header: PlaylistItemInfo = { id: 'h', kind: 'header', label: 'Placeholder header', color: null };

  it('fans out what comes after a card’s own picture: the next rows, and its deck where there are none', () => {
    const items = [
      header,
      deck('one', 'p1'),
      file('song', 'audio'),
      file('photo', 'image'),
      deck('two', 'p2'),
    ];
    const photo = { kind: 'media', mediaId: 'm-photo', media: 'image' };
    const two = { kind: 'slide', presentationId: 'p2' };
    expect(nextPictures31(items, null, 2)).toEqual({ rows: [photo, two], deck: 'p1' });
    expect(nextPictures31(items, 'photo', 2)).toEqual({ rows: [two], deck: null });
    expect(nextPictures31(items, 'two', 2)).toEqual({ rows: [], deck: 'p2' });
    expect(nextPictures31([], null, 2)).toEqual({ rows: [], deck: null });
  });
  it('shows the row to continue at, else the first row with a picture', () => {
    const items = [
      header,
      file('song', 'audio'),
      deck('one', 'p1'),
      file('photo', 'image'),
      deck('two', 'p2'),
    ];
    expect(cardPicture(items, 'two')).toEqual({ kind: 'slide', presentationId: 'p2' });
    expect(cardPicture(items, 'photo')).toEqual({ kind: 'media', mediaId: 'm-photo', media: 'image' });
    expect(cardPicture(items, null)).toEqual({ kind: 'slide', presentationId: 'p1' });
    // A row with no picture of its own (a sound), or one no longer there: the playlist's first picture.
    expect(cardPicture(items, 'song')).toEqual({ kind: 'slide', presentationId: 'p1' });
    expect(cardPicture(items, 'gone-row')).toEqual({ kind: 'slide', presentationId: 'p1' });
  });

  it('draws a slide of words on one colour whole on that colour, and fills the place with any other', () => {
    const words = { kind: 'text' } as SlideElement;
    const photo = { kind: 'media' } as unknown as SlideElement;
    const shape = { kind: 'shape' } as SlideElement;
    expect(plainGround31({ background: '#101820', elements: [words, words] })).toBe('#101820');
    // A screen's own black, where the slide has no colour.
    expect(plainGround31({ background: null, elements: [words] })).toBe('#000000');
    expect(plainGround31({ background: '#101820', elements: [photo, words] })).toBeNull();
    expect(plainGround31({ background: '#101820', elements: [shape, words] })).toBeNull();
    const backdrop = { kind: 'gradient', from: '#000000', to: '#ffffff', angle: 90 } as const;
    expect(plainGround31({ background: '#101820', backdrop, elements: [words] })).toBeNull();
  });

  it('has no picture for headers, sounds, missing files or presentations no longer in the library', () => {
    expect(
      cardPicture([header, file('song', 'audio'), file('lost', 'video', true), deck('d', 'p', true)], null),
    ).toBeNull();
    expect(cardPicture([], 'x')).toBeNull();
    expect(cardPicture([file('clip', 'video')], null)).toEqual({
      kind: 'media',
      mediaId: 'm-clip',
      media: 'video',
    });
  });
});

/*
 * Step 3 in a whole sentence, carried over from Start here's own test (alpha.27 A, the owner's screenshot map, 9 Dec):
 * it read "A display plugged in shows the audience picture, the next the stage", a sentence with its verb left out.
 * Its card at 1024 × 645 is small-window.spec's and first-start.spec's.
 */
describe('Today’s first steps (Start here’s, carried over)', () => {
  it('says in step 1 that words can be typed as well as brought in', () => {
    const html = renderToStaticMarkup(
      createElement(FirstSteps, { steps: firstSteps({ presentations: 0, playlists: 0 }) }),
    );
    expect(html.split('data-testid="start-step"')[1]).toContain('or type the words yourself');
  });

  it('says step 3 in a whole sentence: the first extra screen shows the audience picture; the next shows the stage', () => {
    const html = renderToStaticMarkup(
      createElement(FirstSteps, { steps: firstSteps({ presentations: 0, playlists: 0 }) }),
    );
    const steps = html.split('data-testid="start-step"').slice(1);
    expect(steps).toHaveLength(3);
    expect(steps[2]).toContain('The screens set themselves');
    // Like steps 1 and 2, no full stop (the lead, 9 Dec).
    expect(steps[2]).toContain(
      '>The first extra screen shows the audience picture; the next shows the stage</span>',
    );
    expect(html).not.toContain('the next the stage');
  });
});
