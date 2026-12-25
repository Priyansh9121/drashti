import { describe, expect, it } from 'vitest';
import { DEFAULT_REPEAT, repeatPresentationId } from '../../shared/playlists/repeat';
import type { PlayItem } from '../engine/show/playlist-source';
import { MemorySlideSource } from '../engine/show/slide-source';
import { textSlide } from '../engine/show/testing';
import { RepeatSlides } from './repeat-slides';

/*
 * A Repeat Slides playlist's steps named by their slides (alpha.27 F3c, reports/n-a27-repeatkeys.md). A step of a
 * presentation was named by its place in the presentation's order ("<item>/<n>"), so a slide put in near the top gave
 * every step below it its neighbour's name: the grid (keyed and kept by those names) drew each of them again, and the
 * step on the screens was marked LIVE on the row that took its name. A step is named by its slide instead
 * ("<item>/<slide>"), the times an order plays one slide told apart ("#1", "#2"); the item stays the name's first part,
 * as the window and the phones read it. Placeholder content only.
 */

const LIST = 'placeholder-lobby';
const ID = repeatPresentationId(LIST);

/** The playlist's steps with its deck's slides as given (an arrangement: the slides' indexes, as it plays them). */
function steps(deck: string[], arrangement?: number[]) {
  const source = new MemorySlideSource();
  source.set(
    'deck',
    deck.map((id) => textSlide(id, `Placeholder words of ${id}`)),
    [],
    arrangement ? { arrangements: { sung: arrangement } } : {},
  );
  const items: PlayItem[] = [
    { id: 'pic', kind: 'media', mediaId: 'm1', media: 'image', label: 'Placeholder.png' },
    {
      id: 'deckItem',
      kind: 'presentation',
      presentationId: 'deck',
      arrangementId: arrangement ? 'sung' : undefined,
      label: 'Placeholder deck',
    },
  ];
  const repeat = new RepeatSlides({
    playlist: (id) => (id === LIST ? { name: 'Placeholder lobby', settings: DEFAULT_REPEAT } : null),
    items: (id) => (id === LIST ? items : null),
    slides: source,
  });
  return {
    order: repeat.order(ID),
    doc: repeat.doc(ID),
    ids: repeat.order(ID)?.slides.map((s) => s.id) ?? [],
  };
}

describe('a Repeat Slides playlist’s steps', () => {
  it('are named by their slides: a slide put in or taken out leaves every other step’s name as it was', () => {
    expect(steps(['d1', 'd2', 'd3', 'd4']).ids).toEqual([
      'pic/picture',
      'deckItem/d1',
      'deckItem/d2',
      'deckItem/d3',
      'deckItem/d4',
    ]);
    expect(steps(['d1', 'in', 'd2', 'd3', 'd4']).ids).toEqual([
      'pic/picture',
      'deckItem/d1',
      'deckItem/in',
      'deckItem/d2',
      'deckItem/d3',
      'deckItem/d4',
    ]);
    expect(steps(['d1', 'd3', 'd4']).ids).toEqual([
      'pic/picture',
      'deckItem/d1',
      'deckItem/d3',
      'deckItem/d4',
    ]);
  });

  it('tell apart each time an arrangement plays one slide (a chorus sung again), so no two share a name', () => {
    const { ids } = steps(['chorus', 'v1', 'v2'], [0, 1, 0, 2, 0]);
    expect(ids).toEqual([
      'pic/picture',
      'deckItem/chorus',
      'deckItem/v1',
      'deckItem/chorus#1',
      'deckItem/v2',
      'deckItem/chorus#2',
    ]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('never share a name, even with a slide whose own id looks like a time told apart', () => {
    const { ids } = steps(['c', 'c#1'], [0, 1, 0]);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(['pic/picture', 'deckItem/c', 'deckItem/c#1', 'deckItem/c#2']);
  });

  it('are named alike in the grid’s presentation, their pictures too, each in its item’s group', () => {
    const { order, doc } = steps(['d1', 'd2']);
    const grid = doc?.groups.flatMap((g) =>
      g.slides.map((s) => ({ group: g.id, id: s.id, picture: s.slide.id })),
    );
    expect(grid).toEqual(
      (order?.slides ?? []).map((s) => ({ group: s.id.split('/')[0], id: s.id, picture: s.id })),
    );
  });
});
