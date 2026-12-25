import { beforeEach, describe, expect, it } from 'vitest';
import type { PresentationDoc, SlideInfo } from '../../../../shared/library/library';
import type { PlaylistItemInfo, PlaylistNode } from '../../../../shared/playlists/playlists';
import { repeatPresentationId } from '../../../../shared/playlists/repeat';
import { useLibrary } from '../../library/list/library-store';
import { useDocs } from '../panel/docs-store';
import { pickItem, usePlaylists } from '../panel/playlist-store';

/*
 * A click on a Repeat Slides playlist's item shows its steps in the slide grid at that item's first (Session 26d), and
 * the library's middle scrolls to it and marks it found once the playlist is closed (Middle's `focusSlideId`). Main
 * names a step by its item and its slide since alpha.27 F3c ("<item>/<slide>"; a picture "<item>/picture"), so the
 * focus is the first step of the item's own group in the steps main gave, never a name made here: "<item>/0" named
 * nothing after F3c (responsive2's review S1). Placeholder names only.
 */

const REPEAT = 'R';
const STEPS = repeatPresentationId(REPEAT);

const node: PlaylistNode = {
  id: REPEAT,
  name: 'Placeholder lobby',
  isFolder: false,
  kind: 'repeat',
  parentId: null,
  itemCount: 2,
  placeholders: 0,
  imported: false,
  template: false,
};

const picture: PlaylistItemInfo = {
  id: 'pic',
  kind: 'media',
  label: 'Placeholder.png',
  mediaId: 'media-pic',
  media: 'image',
  missing: false,
  unplayable: null,
  timers: [],
};
const deck: PlaylistItemInfo = {
  id: 'deckItem',
  kind: 'presentation',
  label: 'Placeholder deck',
  presentationId: 'deck',
  presentationName: 'Placeholder deck',
  order: { mode: 'presentation' },
  arrangementName: null,
  timers: [],
};

/** A step as main's RepeatSlides.doc() gives it: its slide's id is its name. */
const step = (id: string, index: number): SlideInfo => ({
  id,
  index,
  label: '',
  notes: '',
  slide: { id, width: 1920, height: 1080, background: null, elements: [] },
  cues: [],
  transition: null,
  autoAdvanceMs: 8000,
  macroId: null,
});

/** The playlist's steps as main names them: a group per item, its steps named by their slides. */
const steps: PresentationDoc = {
  id: STEPS,
  name: 'Placeholder lobby',
  width: 1920,
  height: 1080,
  groups: [
    { id: 'pic', name: 'Placeholder.png', color: null, slides: [step('pic/picture', 0)] },
    {
      id: 'deckItem',
      name: 'Placeholder deck',
      color: null,
      slides: [step('deckItem/d1', 1), step('deckItem/d2', 2), step('deckItem/d1#1', 3)],
    },
  ],
  arrangements: [],
  selectedArrangementId: null,
  transition: null,
  loop: true,
  kirtan: null,
  source: null,
  repeat: { playlistId: REPEAT },
};

beforeEach(() => {
  (globalThis as { window?: unknown }).window = {
    drashti: { library: { getPresentation: () => Promise.resolve(steps) } },
  };
  usePlaylists.setState({
    openId: REPEAT,
    tree: [node],
    templates: [],
    items: [picture, deck],
    marked: [],
    anchorId: null,
    filling: null,
  });
  useLibrary.setState({ item: null, selectedId: null, doc: null, focusSlideId: null });
  // The open playlist's grid has read its steps (OpenPlaylist's repeatRows reads them from here).
  useDocs.setState({ docs: { [STEPS]: steps } });
});

describe('a click on a Repeat Slides playlist’s item', () => {
  it('focuses its presentation’s first step by the name main gave it', async () => {
    await pickItem(deck);
    expect(useLibrary.getState().selectedId).toBe(STEPS);
    expect(useLibrary.getState().focusSlideId).toBe('deckItem/d1');
  });

  it('focuses a picture’s one step', async () => {
    await pickItem(picture);
    expect(useLibrary.getState().focusSlideId).toBe('pic/picture');
  });

  it('focuses a step the middle can find among the steps it shows', async () => {
    await pickItem(deck);
    const shown = useLibrary.getState().doc?.groups.flatMap((g) => g.slides.map((s) => s.id)) ?? [];
    expect(shown).toContain(useLibrary.getState().focusSlideId);
  });

  it('focuses nothing while its steps are not yet read, never a name made up here', async () => {
    useDocs.setState({ docs: {} });
    await pickItem(deck);
    expect(useLibrary.getState().selectedId).toBe(STEPS);
    expect(useLibrary.getState().focusSlideId).toBeNull();
  });
});
