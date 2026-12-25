import { describe, expect, it } from 'vitest';
import type { DeckSlide } from '../../../../shared/decks/deck';
import { type EngineState, initialEngineState } from '../../../../shared/engine/state';
import type { OrderedSlide } from '../../../../shared/playlists/order';
import { PLAIN } from '../../../../shared/slides/picture-look';
import { lookOnSlide } from '../../../../shared/slides/picture-on-slide';
import { renderEditedSlide } from '../../../../shared/slides/slide-design';
import type { EditDoc, EditSlide } from '../../../../shared/decks/slide-edit';
import { findSlide, newSlide } from '../../editor/ops';
import { turnPdfPageRight } from '../../editor/pdf/pdf-page-ops';
import { picturePage, presentationPages, screensPage, slidePage, slidePages, slideTitle } from './pages';

/*
 * A deck looked through on a phone (Session 54, D1/D2 review): one page for each of a deck slide's steps, in order,
 * so Next and Previous go click by click as the deck does; the viewer opened at the step on the screens; and only
 * that step live, with the screens' zoom offered. Made-up ids and placeholder names only.
 */

const DECK: DeckSlide = {
  steps: [
    { clipId: 'clip-0', clipMs: 1000, lastId: 'last-0' },
    { clipId: 'clip-1', clipMs: 1000, lastId: 'last-1' },
    { clipId: 'clip-2', clipMs: 1000, lastId: 'last-2' },
  ],
  media: [],
};

/** A slide at its place in the order: the deck's (its picture its last step's last frame), or one of words. */
function ordered(position: number, deck: boolean): OrderedSlide {
  const id = `slide-${String(position)}`;
  return {
    position,
    group: { id: 'group', name: 'Placeholder group', color: null },
    occurrence: 0,
    slide: {
      id,
      index: position,
      label: '',
      notes: '',
      cues: [],
      transition: null,
      autoAdvanceMs: null,
      macroId: null,
      slide: {
        id,
        width: 1920,
        height: 1080,
        background: null,
        elements: deck
          ? [
              {
                id: `picture-${String(position)}`,
                kind: 'image',
                mediaId: 'last-2',
                fit: 'fit',
                frame: { x: 0, y: 0, width: 1920, height: 1080 },
              },
            ]
          : [],
        ...(deck ? { deck: DECK } : {}),
      },
    },
  };
}

/** The deck's slide on the screens at a step. */
function up(step: number): EngineState {
  const state = initialEngineState();
  const s = ordered(0, true);
  return {
    ...state,
    layers: {
      ...state.layers,
      slide: { presentationId: 'deck', slideIndex: 0, slide: s.slide.slide, shownAt: 5000, notes: '', step },
    },
  };
}

describe('a slide’s name on a phone (alpha.27, ui-phones12)', () => {
  it('is its number and its label or group’s name, or its number alone for a PowerPoint’s or a PDF’s page (never "1 ·")', () => {
    const named = ordered(0, false);
    expect(slideTitle(named)).toBe('1 · Placeholder group');
    expect(slideTitle({ ...named, slide: { ...named.slide, label: 'Placeholder label' } })).toBe(
      '1 · Placeholder label',
    );
    const page = ordered(0, true);
    const bare = { ...page, group: { ...page.group, name: '' }, slide: { ...page.slide, label: '' } };
    expect(slideTitle(bare)).toBe('1');
    expect(slidePages('deck', bare).map((p) => p.title)).toEqual([
      '1',
      '1 · click 1 of 2',
      '1 · click 2 of 2',
    ]);
  });
});

describe('a deck looked through on a phone (Session 54, D1/D2 review)', () => {
  it('is a page for each of a deck slide’s steps, click by click, and one for any other slide', () => {
    expect(slidePages('deck', ordered(0, true)).map((p) => p.title)).toEqual([
      '1 · Placeholder group',
      '1 · Placeholder group · click 1 of 2',
      '1 · Placeholder group · click 2 of 2',
    ]);
    expect(new Set(slidePages('deck', ordered(0, true)).map((p) => p.key)).size).toBe(3);
    expect(slidePages('deck', ordered(1, false))).toHaveLength(1);
    const slides = [ordered(0, true), ordered(1, false)];
    expect(presentationPages('deck', slides, 0, null)).toMatchObject({ start: 0 });
    expect(presentationPages('deck', slides, 0, null).pages).toHaveLength(4);
    // Opened on the deck's slide while the screens show its second click: from that click's page.
    expect(presentationPages('deck', slides, 0, 2).start).toBe(2);
    expect(presentationPages('deck', slides, 1, null).start).toBe(3);
  });

  it('is live, with the screens’ zoom offered, on the step the screens show and no other', () => {
    const pages = slidePages('deck', ordered(0, true));
    const state = up(1);
    expect(pages.map((p) => p.live?.(state) ?? false)).toEqual([false, true, false]);
    expect(pages.map((p) => (p.onScreens?.(state) ?? null) !== null)).toEqual([false, true, false]);
    expect(pages.map((p) => p.live?.(up(2)) ?? false)).toEqual([false, false, true]);
  });

  /** A deck's slide Drashti plays itself (W6): no PowerPoint video, its clicks in its own motion. */
  const NATIVE: DeckSlide = {
    steps: [],
    media: [],
    motion: {
      effects: [
        { shapeId: '2', step: 1, phase: 'in', kind: 'fade', delayMs: 0, durationMs: 300 },
        { shapeId: '3', step: 2, phase: 'in', kind: 'fade', delayMs: 0, durationMs: 300 },
      ],
      stepsMs: [0, 300, 300],
      approximate: false,
    },
  };
  const played = (deck: DeckSlide): OrderedSlide => {
    const s = ordered(0, false);
    return { ...s, slide: { ...s.slide, slide: { ...s.slide.slide, deck } } };
  };

  it('offers Save for the native click being viewed and for the click on the screens', () => {
    const native = played(NATIVE);
    expect(slidePages('deck', native)[2]?.save).toMatchObject({
      presentationId: 'deck',
      slideId: native.slide.id,
      slide: 1,
      click: 2,
    });
    const state = up(2);
    if (!state.layers.slide) throw new Error('Missing placeholder live slide.');
    state.layers.slide.slide = native.slide.slide;
    const save = screensPage().save;
    expect(typeof save === 'function' ? save(state) : null).toMatchObject({
      presentationId: 'deck',
      slideId: native.slide.slide.id,
      slide: 1,
      click: 2,
    });
  });

  it('is a page for each click of a deck slide Drashti plays itself, as of one with PowerPoint’s video', () => {
    const pages = slidePages('deck', played(NATIVE));
    expect(pages.map((p) => p.title)).toEqual([
      '1 · Placeholder group',
      '1 · Placeholder group · click 1 of 2',
      '1 · Placeholder group · click 2 of 2',
    ]);
    // Opened while the screens show its second click: from that click's page, the only one live.
    expect(presentationPages('deck', [played(NATIVE), ordered(1, false)], 0, 2)).toMatchObject({ start: 2 });
    const state = up(2);
    const layer = state.layers.slide;
    if (!layer) throw new Error('no slide up');
    const shown = {
      ...state,
      layers: { ...state.layers, slide: { ...layer, slide: played(NATIVE).slide.slide } },
    };
    expect(pages.map((p) => p.live?.(shown) ?? false)).toEqual([false, false, true]);
    // A deck slide left with no clicks (an alpha.16 deck's, edited): one page, as before.
    expect(slidePages('deck', played({ steps: [], media: [] }))).toHaveLength(1);
  });
});

describe('a picture looked at on a phone while it is the background (Session 54, D1/D2 review)', () => {
  it('is drawn with its kept look, which the screens’ zoom then starts from', () => {
    const state = initialEngineState();
    const up: EngineState = {
      ...state,
      layers: {
        ...state.layers,
        background: {
          kind: 'media',
          mediaId: 'm-backdrop',
          media: 'image',
          fit: 'fit',
          loop: false,
          startedAt: 7000,
        },
      },
      pictures: { 'm-backdrop': { ...PLAIN, zoom: 1.5, x: 0.1 } },
    };
    expect(picturePage('m-backdrop', 'Placeholder backdrop').onScreens?.(up)?.kept).toEqual({
      zoom: 1.5,
      x: 0.1,
      y: 0,
    });
    expect(picturePage('m-other', 'Placeholder other').onScreens?.(up) ?? null).toBeNull();
  });
});

/*
 * Save picture… of a PDF page on a phone (a22-x95nits): the page as the screens show it, turned with Turn page right
 * and cropped with Crop page…, not the whole page as it was imported (a22-review-x95's nit). A made-up 480 x 320 page
 * whose picture is the whole page, by the real Turn page right and the real page drawing.
 */

/** The page turned right `turns` times and kept to `crop` of the turned page, as the phone has it in the order. */
function pdfPage(turns: number, crop?: { x: number; y: number; w: number; h: number }): OrderedSlide {
  const page: EditSlide = {
    ...newSlide(null),
    id: 'page',
    documentPage: { sha256: 'a'.repeat(64), ext: 'pdf', page: 0, width: 480, height: 320 },
    pageSize: { width: 480, height: 320 },
    elements: [
      {
        id: 'e1',
        kind: 'image',
        mediaId: 'm-page',
        fit: 'fill',
        frame: { x: 0, y: 0, width: 480, height: 320 },
      },
    ],
  };
  let doc: EditDoc = {
    presentationId: 'placeholder-pdf',
    name: 'Placeholder PDF',
    width: 1920,
    height: 1080,
    transition: null,
    loop: false,
    groups: [{ id: 'g', name: '', color: null, slides: [page] }],
  };
  for (let turn = 0; turn < turns; turn += 1) doc = turnPdfPageRight(doc, 'page');
  const turned = findSlide(doc, 'page');
  if (!turned?.documentPage) throw new Error('no page');
  const shown = crop ? { ...turned, documentPage: { ...turned.documentPage, crop } } : turned;
  const s = ordered(0, false);
  return { ...s, slide: { ...s.slide, slide: renderEditedSlide(doc, shown) } };
}

/** The look Save picture… draws the page's picture with, from its kept look (PLAIN here). */
function savedLook(s: OrderedSlide) {
  const save = slidePage('placeholder-pdf', s).save;
  if (!save || typeof save === 'function' || !('slide' in save) || 'presentationId' in save)
    throw new Error('no save');
  expect(save.mediaId).toBe('m-page');
  return lookOnSlide(PLAIN, save.onSlide ?? null);
}

describe('Save picture… of a PDF page on a phone (a22-x95nits)', () => {
  it('saves the page as it was imported where it is neither turned nor cropped', () => {
    expect(savedLook(pdfPage(0))).toBe(PLAIN);
  });

  it('saves a page turned with Turn page right turned, and one cropped with Crop page… cropped', () => {
    expect(savedLook(pdfPage(1))).toMatchObject({ turn: 90 });
    expect(savedLook(pdfPage(3))).toMatchObject({ turn: 270 });
    expect(savedLook(pdfPage(0, { x: 0, y: 0, w: 0.6, h: 1 }))).toMatchObject({
      crop: { x: 0, y: 0, w: 0.6, h: 1 },
    });
    // Turned right, then its top right quarter kept (the crop in the turned page's parts).
    expect(savedLook(pdfPage(1, { x: 0.5, y: 0, w: 0.5, h: 0.5 }))).toMatchObject({
      turn: 90,
      crop: { x: 0.5, y: 0, w: 0.5, h: 0.5 },
    });
  });
});
