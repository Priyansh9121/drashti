import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { type EngineState, initialEngineState } from '../../../../../shared/engine/state';
import type { PresentationDoc } from '../../../../../shared/library/library';
import type { RemoteSimple } from '../../../../../shared/phones/network-phone';
import { DEFAULT_PIP_PLACE } from '../../../../../shared/pip/pip';
import type { PlaylistItemInfo, PlaylistNode } from '../../../../../shared/playlists/playlists';
import { phoneControls } from '../phone-mode';
import { PlaylistTabView } from './PlaylistTab';
import { BackNext, ShowColumn, SlidesView, type SlidesShown } from '../RemoteApp';

/*
 * A paired phone's page by the computer's mode, drawn (alpha.23, QA23-PHONE-1; the owner's words: "no video access in
 * either of simple or pro mode in phone, they cant change videos, only ppts an pdfs, that also in pro mode, in simple
 * mode only show the flow, whats running in live, and chat. pro contains more features than simple", then "Only PPT and
 * PDF"). Simple Mode: what is live as a view, its lines, the notes, what comes next and the Sabha flow; no control.
 * Pro Mode: that, the playlist's PowerPoint and PDF rows, their slides to put up, and Back, Next and Clear slide while
 * one is live. Never the quick bar, the other clears, the time bar, what plays, a background's or a box's clear.
 * Placeholder names and made-up ids only.
 */

const SIMPLE: RemoteSimple = { playlistId: 'one', words: 'Placeholder words', features: [] };

const slide = (id: string, index: number): PresentationDoc['groups'][number]['slides'][number] => ({
  id,
  index,
  label: '',
  notes: '',
  slide: {
    id,
    width: 1920,
    height: 1080,
    background: '#000000',
    elements: [
      {
        id: `${id}-page`,
        kind: 'image',
        mediaId: `m-${id}`,
        fit: 'fit',
        frame: { x: 0, y: 0, width: 1920, height: 1080 },
      },
    ],
  },
  cues: [],
  transition: null,
  autoAdvanceMs: null,
  macroId: null,
});

/** A PDF's two pages. */
const PDF: PresentationDoc = {
  id: 'deck',
  name: 'Placeholder deck',
  width: 1920,
  height: 1080,
  groups: [{ id: 'g1', name: 'Placeholder pages', color: null, slides: [slide('p1', 0), slide('p2', 1)] }],
  arrangements: [],
  selectedArrangementId: null,
  transition: null,
  loop: false,
  kirtan: null,
  source: { kind: 'pictures', path: null, ref: null, importedAt: null },
};

const KIRTAN: PresentationDoc = {
  ...PDF,
  id: 'kirtan',
  name: 'Placeholder kirtan',
  source: { kind: 'pp6', path: null, ref: null, importedAt: null },
};

const presentationRow = (id: string, doc: PresentationDoc, phonePlays: boolean): PlaylistItemInfo => ({
  id,
  kind: 'presentation',
  label: doc.name,
  presentationId: doc.id,
  presentationName: doc.name,
  order: { mode: 'presentation' },
  arrangementName: null,
  timers: [],
  phonePlays,
});

const ITEMS: PlaylistItemInfo[] = [
  { id: 'i-header', kind: 'header', label: 'Placeholder heading', color: null },
  presentationRow('i-deck', PDF, true),
  presentationRow('i-kirtan', KIRTAN, false),
  {
    id: 'i-video',
    kind: 'media',
    label: 'Placeholder video',
    mediaId: 'm-video',
    media: 'video',
    missing: false,
    unplayable: null,
    timers: [],
  },
];

const PLAYLIST: PlaylistNode = {
  id: 'one',
  name: 'Placeholder playlist',
  isFolder: false,
  kind: 'normal',
  parentId: null,
  itemCount: ITEMS.length,
  placeholders: 0,
  imported: false,
  template: false,
};

/**
 * The show as the engine has it: the deck's (or the kirtan's) first slide up from its row, with a video input as
 * the background, a picture in picture box and Repeat Slides going round, each with a clear of its own on the phone
 * before.
 */
function showing(presentationId: 'deck' | 'kirtan'): EngineState {
  const state = initialEngineState();
  const doc = presentationId === 'deck' ? PDF : KIRTAN;
  const first = doc.groups[0]?.slides[0];
  if (!first) throw new Error('no slide');
  return {
    ...state,
    live: {
      ...state.live,
      presentationId,
      slideIndex: 0,
      playlist: { playlistId: 'one', itemId: presentationId === 'deck' ? 'i-deck' : 'i-kirtan' },
    },
    layers: {
      ...state.layers,
      slide: { presentationId, slideIndex: 0, shownAt: 1000, notes: '', slide: first.slide },
      background: {
        kind: 'input',
        inputId: 'in-1',
        name: 'Placeholder input',
        device: 'Placeholder camera',
        fit: 'fit',
        startedAt: 900,
      },
      pip: {
        source: {
          kind: 'input',
          inputId: 'in-2',
          name: 'Placeholder box',
          device: 'Placeholder capture card',
        },
        place: DEFAULT_PIP_PLACE,
        swapped: false,
        shownAt: 950,
      },
    },
    repeat: { playlistId: 'two', name: 'Placeholder going round' },
  };
}

/** The slides the phone shows: the live row's presentation (the remote follows what goes live). */
const slidesOf = (presentationId: 'deck' | 'kirtan'): SlidesShown => {
  const state = showing(presentationId);
  const itemId = presentationId === 'deck' ? 'i-deck' : 'i-kirtan';
  return {
    viewing: { presentationId, item: { playlistId: 'one', itemId, order: { mode: 'presentation' } } },
    doc: presentationId === 'deck' ? PDF : KIRTAN,
    items: ITEMS,
    focusSlideId: null,
    live: state.live,
    shownIndex: 0,
    timerAlone: false,
  };
};

/** Each page tile: whether it may be tapped, and whether it is marked as on the screens. */
const tiles = (html: string) =>
  [...html.matchAll(/<button[^>]*data-testid="remote-slide"[^>]*>/gu)].map((m) => ({
    tappable: !/\sdisabled=""/u.test(m[0]),
    live: m[0].includes('data-live="true"'),
  }));

const show = (state: EngineState, simple: RemoteSimple | null, deckLive: boolean) =>
  renderToStaticMarkup(
    createElement(ShowColumn, { state, simple, controls: phoneControls(simple, deckLive), withSlides: true }),
  );

const has = (html: string, id: string) => html.includes(`data-testid="${id}"`);

/** Nothing of what a phone no longer does, whatever the mode. */
const NEVER = [
  'remote-quick-bar',
  'remote-time-bars',
  'remote-playing',
  'remote-clear-all',
  'remote-put-back',
  'remote-wallpaper',
  'remote-blackout',
  'remote-clear-background',
  'remote-clear-audio',
  'remote-clear-messages',
  'remote-window-clear',
  'remote-pip-take-off',
  'remote-repeat-stop',
  'remote-timer-clear',
  'remote-audience-timer-hide',
  'remote-desktop',
  'remote-music',
  'remote-messages',
  'remote-shastra',
];

describe('a phone’s Show tab in Simple Mode (QA23-PHONE-1)', () => {
  it('shows what is live as a view, its lines, the notes, what comes next and the Sabha flow; no control', () => {
    for (const live of ['deck', 'kirtan'] as const) {
      const html = show(showing(live), SIMPLE, live === 'deck');
      for (const id of [
        'remote-live',
        'remote-look-closer',
        'remote-notes-section',
        'remote-next',
        'remote-flow',
      ])
        expect(has(html, id), `${live} ${id}`).toBe(true);
      // What is behind and over the slide is said, never cleared from here.
      expect(html).toContain('Placeholder input');
      expect(html).toContain('Placeholder going round');
      for (const id of [
        ...NEVER,
        'remote-clear-slide',
        'remote-slides',
        'remote-start-item',
        'remote-look-through',
      ])
        expect(has(html, id), `${live} ${id}`).toBe(false);
    }
  });
});

describe('a phone’s Show tab in Pro Mode (QA23-PHONE-1)', () => {
  it('a PowerPoint or a PDF live: the same, and Clear slide alone of the clears', () => {
    const html = show(showing('deck'), null, true);
    for (const id of [
      'remote-live',
      'remote-look-closer',
      'remote-notes-section',
      'remote-next',
      'remote-flow',
      'remote-clear-slide',
    ])
      expect(has(html, id), id).toBe(true);
    for (const id of NEVER) expect(has(html, id), id).toBe(false);
  });

  it('a kirtan live: no Clear slide; what is live still shown', () => {
    const html = show(showing('kirtan'), null, false);
    for (const id of ['remote-live', 'remote-notes-section', 'remote-next', 'remote-flow'])
      expect(has(html, id), id).toBe(true);
    for (const id of [...NEVER, 'remote-clear-slide']) expect(has(html, id), id).toBe(false);
  });

  it('while a timer is shown alone over the PDF: no tile tapped, no Start this item, and it says why (a23-review-phoneui MUST-2a)', () => {
    const shown = slidesOf('deck');
    const html = renderToStaticMarkup(
      createElement(SlidesView, {
        ...shown,
        // This phone's playlist row of it, not the live row.
        viewing: {
          presentationId: 'deck',
          item: { playlistId: 'one', itemId: 'i-other', order: { mode: 'presentation' } },
        },
        shownIndex: null,
        timerAlone: true,
      }),
    );
    expect(tiles(html).map((t) => t.tappable)).toEqual([false, false]);
    expect(has(html, 'remote-start-item')).toBe(false);
    expect(html).toContain('A timer is on the screens: the computer takes it off.');
  });

  it('a PDF up but not from this playlist’s row: its page marked live, no tile tapped, and no “Not on the screens” (a23-review-phoneui MUST-2b, 2c; LOW-2: whoever put it up)', () => {
    const shown = slidesOf('deck');
    // b: from the library, in no playlist; c: from another playlist (the computer's, or another phone's own).
    for (const playlist of [null, { playlistId: 'other', itemId: 'i-elsewhere' }]) {
      const live = shown.live ? { ...shown.live, playlist } : null;
      const html = renderToStaticMarkup(
        createElement(SlidesView, {
          ...shown,
          viewing: { presentationId: 'deck', item: null },
          live,
          shownIndex: 1,
        }),
      );
      expect(tiles(html), JSON.stringify(playlist)).toEqual([
        { tappable: false, live: false },
        { tappable: false, live: true },
      ]);
      expect(html, JSON.stringify(playlist)).not.toContain('Not on the screens');
      // Never "put up on the computer": another phone may have put it up from its own playlist.
      expect(html).not.toContain('on the computer');
      expect(html).toContain('Not from this phone’s playlist: Back and Next go through it here.');
    }
  });

  it('a PDF shown from no row of this playlist that is no longer up: no Back and Next promised (a23-review-phoneui LOW-2)', () => {
    const shown = slidesOf('deck');
    // Something else up since (a video, the operator's), the PDF still shown here.
    const live = shown.live ? { ...shown.live, presentationId: null, playlist: null } : null;
    const html = renderToStaticMarkup(
      createElement(SlidesView, {
        ...shown,
        viewing: { presentationId: 'deck', item: null },
        live,
        shownIndex: null,
      }),
    );
    expect(tiles(html)).toEqual([
      { tappable: false, live: false },
      { tappable: false, live: false },
    ]);
    expect(html).toContain('Not on the screens now.');
    expect(html).not.toContain('Back and Next');
  });

  it('shows a PowerPoint’s or a PDF’s slides to put up, and never a kirtan’s', () => {
    const deck = renderToStaticMarkup(createElement(SlidesView, slidesOf('deck')));
    expect(has(deck, 'remote-slides')).toBe(true);
    expect(has(deck, 'remote-look-through')).toBe(true);
    expect(deck.match(/data-testid="remote-slide"/gu)).toHaveLength(2);
    const kirtan = renderToStaticMarkup(createElement(SlidesView, slidesOf('kirtan')));
    for (const id of ['remote-slides', 'remote-slide', 'remote-start-item', 'remote-look-through'])
      expect(has(kirtan, id), id).toBe(false);
    expect(has(kirtan, 'remote-slides-none')).toBe(true);
    // Nothing live: said where one is put up.
    const none = renderToStaticMarkup(
      createElement(SlidesView, { ...slidesOf('deck'), viewing: null, doc: null }),
    );
    expect(has(none, 'remote-slides-none')).toBe(true);
    expect(none).toContain('No PowerPoint or PDF is on the screens: put one up from the playlist first.');
  });
});

describe('Back, Next and the tabs (QA23-PHONE-1)', () => {
  const bar = (simple: RemoteSimple | null, deckLive: boolean) =>
    renderToStaticMarkup(
      createElement(BackNext, { layout: 'phone', controls: phoneControls(simple, deckLive) }),
    );

  it('Simple Mode: Show and Chat, and never Back or Next', () => {
    for (const deckLive of [false, true]) {
      const html = bar(SIMPLE, deckLive);
      expect(has(html, 'remote-tab-show')).toBe(true);
      expect(has(html, 'remote-tab-chat')).toBe(true);
      for (const id of [
        'remote-tab-playlist',
        'remote-tab-library',
        'remote-tab-more',
        'remote-back',
        'remote-next-button',
      ])
        expect(has(html, id), id).toBe(false);
    }
  });

  it('Pro Mode: Show, Playlist and Chat; Back and Next only while a PowerPoint or a PDF is live', () => {
    const none = bar(null, false);
    for (const id of ['remote-tab-show', 'remote-tab-playlist', 'remote-tab-chat'])
      expect(has(none, id), id).toBe(true);
    for (const id of ['remote-tab-library', 'remote-tab-more', 'remote-back', 'remote-next-button'])
      expect(has(none, id), id).toBe(false);
    const deck = bar(null, true);
    expect(has(deck, 'remote-back')).toBe(true);
    expect(has(deck, 'remote-next-button')).toBe(true);
  });
});

describe('the Playlist tab in Pro Mode (QA23-PHONE-1)', () => {
  const tab = (items: PlaylistItemInfo[], timerAlone = false) =>
    renderToStaticMarkup(
      createElement(PlaylistTabView, {
        playlists: [PLAYLIST],
        playlistId: 'one',
        items,
        docs: new Map([['deck', PDF]]),
        folded: [],
        timerAlone,
      }),
    );

  it('while a timer is shown alone over the PDF, its page rows are not tapped and it says why (a23-review-phoneui MUST-2)', () => {
    const rows = (html: string) =>
      [...html.matchAll(/<button[^>]*data-testid="remote-row"[^>]*>/gu)].map(
        (m) => !/\sdisabled=""/u.test(m[0]),
      );
    expect(rows(tab(ITEMS))).toEqual([true, true]);
    const alone = tab(ITEMS, true);
    expect(rows(alone)).toEqual([false, false]);
    expect(alone).toContain('A timer is on the screens: the computer takes it off.');
  });

  it('lists the open playlist’s PowerPoint and PDF rows only, with nothing to manage, pin, or choose a wallpaper from', () => {
    const html = tab(ITEMS);
    expect(has(html, 'remote-playlist')).toBe(true);
    expect(html).toContain('Placeholder deck');
    for (const words of ['Placeholder kirtan', 'Placeholder video', 'Placeholder heading'])
      expect(html, words).not.toContain(words);
    for (const id of [
      'remote-open-playlists',
      'remote-wallpapers',
      'remote-going-round',
      'remote-rows-undo',
      'remote-item-look',
      'remote-playlist-folder',
    ])
      expect(has(html, id), id).toBe(false);
  });

  it('says so when the playlist has no PowerPoint or PDF', () => {
    const html = tab(ITEMS.filter((i) => i.id !== 'i-deck'));
    expect(html).toContain('No PowerPoint or PDF in this playlist: only those go up from a phone.');
    expect(html).not.toContain('Placeholder kirtan');
  });
});

describe('the remote in the UI pass (alpha.28, P7; audit 6 P1, P2, P5, P6, P12)', () => {
  /** Each element of a kind (by its test id), its opening tag. */
  const tags = (html: string, id: string) =>
    [...html.matchAll(new RegExp(`<[a-z]+[^>]*data-testid="${id}"[^>]*>`, 'gu'))].map((m) => m[0]);
  const classOf = (tag: string) => /class="([^"]*)"/u.exec(tag)?.[1] ?? '';
  const playlistTab = (over: Partial<Parameters<typeof PlaylistTabView>[0]> = {}) =>
    renderToStaticMarkup(
      createElement(PlaylistTabView, {
        playlists: [PLAYLIST],
        playlistId: 'one',
        items: ITEMS,
        docs: new Map([['deck', PDF]]),
        folded: [],
        timerAlone: false,
        ...over,
      }),
    );

  it('a slide’s tile and a playlist’s rows answer a touch at once with a pressed fill, colour only, and a live one keeps its live frame', () => {
    const slides = renderToStaticMarkup(createElement(SlidesView, slidesOf('deck')));
    const shown = tags(slides, 'remote-slide');
    expect(shown).toHaveLength(2);
    const rows = [...tags(playlistTab(), 'remote-row'), ...tags(playlistTab(), 'remote-item')];
    expect(rows.length).toBeGreaterThan(1);
    for (const tag of [...shown, ...rows]) {
      const c = classOf(tag);
      expect(c, tag).toMatch(/\benabled:active:bg-\(--d-press\)/u);
      // A show control: nothing moves, and nothing fades (in the same frame as the finger).
      expect(c, tag).not.toMatch(/\b(translate|scale|transition|duration)-/u);
    }
    // The live tile's red frame stays under the finger; another's edge comes forward.
    const [live, other] = shown;
    expect(live).toContain('data-live="true"');
    expect(classOf(live ?? '')).toContain('border-live');
    expect(classOf(live ?? '')).not.toMatch(/active:border-/u);
    expect(classOf(other ?? '')).toMatch(/\benabled:active:border-line-strong\b/u);
  });

  it('a tab answers a press with a pressed fill and eases back as the finger lifts; the tab shown keeps its fill', () => {
    const bar = renderToStaticMarkup(
      createElement(BackNext, { layout: 'phone', controls: phoneControls(null, false) }),
    );
    const tabs = [...bar.matchAll(/<button[^>]*role="tab"[^>]*>/gu)].map((m) => m[0]);
    expect(tabs).toHaveLength(3);
    for (const tab of tabs) {
      const c = classOf(tab);
      expect(c, tab).toMatch(/\bactive:bg-\(--d-press\)/u);
      expect(c, tab).toMatch(/\bactive:duration-\(--dur-instant\)/u);
      expect(c, tab).not.toMatch(/\b(translate|scale)-/u);
    }
    const chosen = tabs.find((t) => t.includes('aria-selected="true"')) ?? '';
    expect(classOf(chosen)).toMatch(/(^| )bg-panel-3( |$)/u);
  });

  it('a group with no colour of its own is marked in the look’s strong line, never a fixed grey', () => {
    const slides = renderToStaticMarkup(createElement(SlidesView, slidesOf('deck')));
    expect(slides).not.toContain('#4b5563');
    expect(slides).toContain('background:var(--color-line-strong)');
  });

  it('with nothing after this, says “Next” once: the Next row says it, the notes do not again', () => {
    // The notes open, as the first time on a phone (remote-store.ts: open until hidden there).
    const html = show(showing('deck'), null, true);
    expect(has(html, 'remote-notes')).toBe(true);
    expect(has(html, 'remote-next-caption')).toBe(true);
    expect(has(html, 'remote-notes-next')).toBe(false);
  });

  it('an empty section is a small card of its own with a quiet icon, its words as they were', () => {
    const none = renderToStaticMarkup(
      createElement(SlidesView, { ...slidesOf('deck'), viewing: null, doc: null }),
    );
    const noDecks = playlistTab({ items: ITEMS.filter((i) => i.id !== 'i-deck') });
    const noPlaylists = playlistTab({ playlists: [], playlistId: null, items: null });
    for (const [html, id, said] of [
      [
        none,
        'remote-slides-none',
        'No PowerPoint or PDF is on the screens: put one up from the playlist first.',
      ],
      [noDecks, 'remote-items-none', 'No PowerPoint or PDF in this playlist: only those go up from a phone.'],
      [
        noPlaylists,
        'remote-playlists-none',
        'There are no playlists yet: they are made in Drashti on the computer.',
      ],
    ] as const) {
      expect(html, id).toMatch(new RegExp(`<div data-empty="true"[^>]*data-testid="${id}"`, 'u'));
      expect(html, id).toMatch(
        new RegExp(`data-testid="${id}"[^>]*><span aria-hidden="true" data-empty-tile="true"[^>]*><svg`, 'u'),
      );
      expect(html, id).toContain(said);
    }
  });

  it('names its sections in sentence case, without the capitals’ wide spacing (audit 6 P12)', () => {
    for (const html of [show(showing('deck'), null, true), playlistTab()]) {
      const titles = [...html.matchAll(/<h2 [^>]*class="([^"]*)"/gu)].map((m) => m[1] ?? '');
      expect(titles.length).toBeGreaterThan(0);
      for (const c of titles) expect(c).not.toMatch(/\b(uppercase|tracking-wider)\b/u);
    }
    const next = /<span class="([^"]*)">Next<\/span>/u.exec(show(showing('deck'), null, true))?.[1] ?? '';
    expect(next).toContain('font-semibold');
    expect(next).not.toMatch(/\b(uppercase|tracking-wider)\b/u);
  });

  it('names its sections in Saral’s heading colour, the words warmed by the page’s Next colour (P0’s --d-heading)', () => {
    const label = (html: string, id: string) =>
      new RegExp(`<h2 id="${id}" class="([^"]*)"`, 'u').exec(html)?.[1] ?? '';
    const shown = show(showing('deck'), null, true);
    for (const [html, id] of [
      [shown, 'live-title'],
      [shown, 'notes-title'],
      [playlistTab(), 'playlist-title'],
    ] as const) {
      expect(label(html, id), id).toMatch(/(^| )text-\(--d-heading\)( |$)/u);
      expect(label(html, id), id).not.toMatch(/(^| )text-muted( |$)/u);
    }
  });

  it('Start this item puts the item up, so it is a show control: its colour changes at once and a press never sinks it', () => {
    const html = renderToStaticMarkup(createElement(SlidesView, { ...slidesOf('deck'), live: null }));
    const start = /<button[^>]*data-testid="remote-start-item"[^>]*>/u.exec(html)?.[0] ?? '';
    expect(start).not.toBe('');
    expect(start).toContain('data-show-control=""');
    expect(start).not.toMatch(/\btransition-/u);
  });
});
