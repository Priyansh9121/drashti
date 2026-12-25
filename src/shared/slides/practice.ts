import { type Covers, coversOf, coversPutBack } from '../engine/covers';
import type { EngineState } from '../engine/state';
import { initialEngineState } from '../engine/state';
import type { RenderSlide, TextElement } from './model';
import { NEW_TEXT_LINE_HEIGHT } from './model';

/*
 * The practice show (Session 26g): placeholder slides on the operator's own screen only, for trying
 * Next, Back, Black-out, the Wallpaper (the Logo's place since Session 55) and Clear all before anything is set up. It
 * lives in the operator window alone: a little state of its own, turned into an EngineState only so the window's own
 * pictures (LIVE, the slides) can draw it. It never goes to the main process, so it never reaches
 * an output, a node, the stream, a recording, a phone or the API, and nothing of it is saved.
 */

export const PRACTICE_ID = 'practice';

/** Placeholder words, written for Drashti: never kirtan or scripture text. */
const LINES: readonly { label: string; lines: readonly [string, string, string] }[] = [
  { label: 'Welcome', lines: ['Practice slide one', 'અભ્યાસ સ્લાઇડ એક', 'अभ्यास स्लाइड एक'] },
  { label: 'Verse', lines: ['Practice slide two', 'અભ્યાસ સ્લાઇડ બે', 'अभ्यास स्लाइड दो'] },
  { label: 'Chorus', lines: ['Practice slide three', 'અભ્યાસ સ્લાઇડ ત્રણ', 'अभ्यास स्लाइड तीन'] },
  { label: 'Verse', lines: ['Practice slide four', 'અભ્યાસ સ્લાઇડ ચાર', 'अभ्यास स्लाइड चार'] },
  { label: 'Thank you', lines: ['Practice slide five', 'અભ્યાસ સ્લાઇડ પાંચ', 'अभ्यास स्लाइड पाँच'] },
];

function words(id: string, text: string, y: number, size: number, lang: 'en' | 'gu' | 'hi'): TextElement {
  return {
    id,
    kind: 'text',
    frame: { x: 160, y, width: 1600, height: size * 1.9 },
    text,
    lang,
    style: {
      fontFamily: null,
      fontSize: size,
      fontWeight: 500,
      color: '#ffffff',
      align: 'center',
      verticalAlign: 'middle',
      lineHeight: NEW_TEXT_LINE_HEIGHT,
      shadow: true,
      shrinkToFit: true,
    },
    runs: [{ text, lang, size }],
  };
}

/** The practice show's slides: five placeholder slides in English, Gujarati and Hindi. */
export function practiceSlides(): RenderSlide[] {
  return LINES.map(({ lines: [en, gu, hi] }, i) => ({
    id: `practice-${String(i + 1)}`,
    width: 1920,
    height: 1080,
    background: '#000000',
    elements: [
      words(`practice-${String(i + 1)}-gu`, gu, 300, 96, 'gu'),
      words(`practice-${String(i + 1)}-hi`, hi, 480, 84, 'hi'),
      words(`practice-${String(i + 1)}-en`, en, 660, 64, 'en'),
    ],
  }));
}

/**
 * A practice card with one line of words (Session 55: a practised playlist's sound or video input, named, as the
 * practice plays no sound and opens no camera).
 */
export function practiceWords(id: string, text: string): RenderSlide {
  return {
    id,
    width: 1920,
    height: 1080,
    background: '#000000',
    elements: [words(`${id}-en`, text, 480, 72, 'en')],
  };
}

/** What each practice slide is called in its caption (its group). */
export const practiceLabels = (): string[] => LINES.map((l) => l.label);

export interface Practice {
  /** The slide on the operator's screen, or null when nothing is up. */
  index: number | null;
  blackout: boolean;
  /** The Wallpaper up (Session 55, Part 13): black in practice, as with no wallpaper chosen. */
  wallpaper: boolean;
  /** What Clear all took down, while Put it back can bring it back. */
  cleared: number | null;
  /**
   * The covers at Clear all (QA24-OOPS-COVERS): Put it back leaves on one on then and still on, as a show does
   * (engine/covers.ts). Null with nothing to put back.
   */
  clearedCovers: Covers | null;
  /** Counts every change, as the engine's rev does, so pictures know to draw again. */
  rev: number;
}

export const PRACTICE_START: Practice = {
  index: null,
  blackout: false,
  wallpaper: false,
  cleared: null,
  clearedCovers: null,
  rev: 0,
};

export type PracticeAction =
  | 'next'
  | 'previous'
  | 'back'
  | 'clearAll'
  | 'clearSlide'
  | 'putBack'
  | 'dropPutBack'
  | 'toggleBlackout'
  | 'toggleWallpaper'
  | { goTo: number };

/** One step of the practice show, as the real show takes it (a little simpler: one presentation). */
export function practiceStep(p: Practice, action: PracticeAction, count = LINES.length): Practice {
  const next = (change: Partial<Practice>): Practice => ({ ...p, ...change, rev: p.rev + 1 });
  const show = (index: number) =>
    next({ index, cleared: null, clearedCovers: null, blackout: false, wallpaper: false });
  if (typeof action === 'object') {
    if (action.goTo < 0 || action.goTo >= count) return p;
    return show(action.goTo);
  }
  switch (action) {
    case 'next':
      if (p.index === null) return show(0);
      return p.index + 1 < count ? show(p.index + 1) : p;
    case 'previous':
    case 'back':
      return p.index !== null && p.index > 0 ? show(p.index - 1) : p;
    case 'clearAll':
    case 'clearSlide':
      if (p.index === null) return p;
      return action === 'clearAll'
        ? next({ index: null, cleared: p.index, clearedCovers: coversOf(p) })
        : next({ index: null, cleared: null, clearedCovers: null });
    case 'putBack': {
      // The slide back, the covers as a show's Put it back leaves them (QA24-OOPS-COVERS): one on at Clear all and still
      // on stays on, the slide under it; any other comes off, so the slide is seen.
      if (p.cleared === null) return p;
      const at = p.clearedCovers ?? coversOf(p);
      return { ...show(p.cleared), ...coversPutBack(at, at, coversOf(p), true) };
    }
    // Its offer over, 10 s after Clear all, as a show's (alpha.27, item 7): Clear all is back; nothing comes back.
    case 'dropPutBack':
      return p.cleared === null ? p : next({ cleared: null, clearedCovers: null });
    // One cover at a time, as in a show (Session 57, one-at-a-time.ts): the one put on takes the other off.
    case 'toggleBlackout':
      return next(p.blackout ? { blackout: false } : { blackout: true, wallpaper: false });
    case 'toggleWallpaper':
      return next(p.wallpaper ? { wallpaper: false } : { wallpaper: true, blackout: false });
  }
}

/** The practice show as an EngineState, for the window's own pictures to draw (never sent anywhere). */
export function practiceState(p: Practice, slides: readonly RenderSlide[] = practiceSlides()): EngineState {
  const state = initialEngineState();
  const slide = p.index === null ? undefined : slides[p.index];
  const following = p.index === null ? slides[0] : slides[p.index + 1];
  return {
    ...state,
    live: {
      presentationId: slide ? PRACTICE_ID : null,
      slideIndex: slide ? p.index : null,
      slideCount: slide ? slides.length : 0,
      arrangementId: null,
      playlist: null,
    },
    layers: {
      ...state.layers,
      slide:
        slide && p.index !== null
          ? { presentationId: PRACTICE_ID, slideIndex: p.index, slide, shownAt: 0, notes: '' }
          : null,
    },
    blackout: p.blackout,
    wallpaper: p.wallpaper,
    canPutBack: p.cleared !== null,
    next: following
      ? {
          kind: 'slide',
          presentationId: PRACTICE_ID,
          slideIndex: p.index === null ? 0 : p.index + 1,
          slide: following,
          background: null,
          itemId: null,
          notes: '',
        }
      : null,
  };
}
