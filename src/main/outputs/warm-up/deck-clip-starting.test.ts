import { describe, expect, it } from 'vitest';
import type { DeckSlide } from '../../../shared/decks/deck';
import type { EngineState, SlideLayer } from '../../../shared/engine/state';
import { deckClipUp, notOnScreensNow } from '../../../shared/screens/not-on-screens';
import { REPORTED_DECK_CLIPS_MAX, type ReportedDeckClip } from '../../../shared/screens/screens';
import { HallWords } from '../../media/playing/cannot-play';
import { LiveLinesFollow } from '../../media/playing/not-on-screens-follow';
import { DeckClipStarting, deckClipsIn } from './deck-clip-starting';

/*
 * A deck's clip slow to show its first frame on a hall screen (alpha.28, the owner's "Measure, then show" of 10 Dec):
 * the screen's 2-second report names its deck clips and how ready each is, and LIVE says "Starting on the screen “…”…"
 * only while that screen's clip truly has no first frame (ready state under 2), from 2 s after its step went up, and no
 * longer once it has. Before, LIVE said nothing (macp9's P9 face, deck-show's deck start on CI's late Mac). A slide's
 * own videos say so themselves (render/video/no-picture.ts); a deck's step clip did not. Placeholder ids and names only.
 */

const STEP_AT = 1_000_000;

/** A baked deck: step 0 comes in (its clip 1.2 s), step 1 a click (its clip 3 s). */
const DECK: DeckSlide = {
  steps: [
    { clipId: 'deck-clip-0', clipMs: 1200, lastId: 'deck-last-0' },
    { clipId: 'deck-clip-1', clipMs: 3000, lastId: 'deck-last-1' },
  ],
  media: [],
};

function deckLayer(step: number, over: Partial<SlideLayer> = {}): SlideLayer {
  return {
    presentationId: 'deck-show',
    slideIndex: 0,
    shownAt: STEP_AT - 5000,
    notes: '',
    slide: { id: 'deck-slide', width: 1920, height: 1080, background: null, elements: [], deck: DECK },
    step,
    stepAt: STEP_AT,
    ...over,
  };
}

const showing = (layer: SlideLayer | null): EngineState =>
  ({ layers: { slide: layer } }) as unknown as EngineState;

const NAMES: Record<string, string> = {
  'screen-hall': 'Placeholder Hall',
  'screen-side': 'Placeholder Side',
};
const nameOf = (id: string): string | undefined => NAMES[id];

const clip = (mediaId: string, readyState: number): ReportedDeckClip => ({ mediaId, readyState });

describe('the deck clip up now (shared/screens/not-on-screens.ts deckClipUp)', () => {
  it('a baked step shown with its motion: its clip, when its step went up, and when its clip ends', () => {
    expect(deckClipUp(showing(deckLayer(1)))).toEqual({
      mediaId: 'deck-clip-1',
      startedAt: STEP_AT,
      endsAt: STEP_AT + 3000,
    });
  });

  it('shown part-way in (a jump): when its step went up, its clip ending as it plays from there', () => {
    expect(deckClipUp(showing(deckLayer(1, { stepFromMs: 1000 })))).toEqual({
      mediaId: 'deck-clip-1',
      startedAt: STEP_AT,
      endsAt: STEP_AT + 2000,
    });
  });

  it('none: no slide, a slide with no deck, a step shown still (come back to), a deck still being made, an editable deck', () => {
    expect(deckClipUp(showing(null))).toBeNull();
    expect(deckClipUp(null)).toBeNull();
    const plain = deckLayer(1);
    expect(deckClipUp(showing({ ...plain, slide: { ...plain.slide, deck: undefined } }))).toBeNull();
    expect(deckClipUp(showing(deckLayer(1, { stepFromMs: 3000 })))).toBeNull();
    expect(
      deckClipUp(showing({ ...plain, slide: { ...plain.slide, deck: { ...DECK, preparing: true } } })),
    ).toBeNull();
    expect(
      deckClipUp(
        showing({
          ...plain,
          slide: {
            ...plain.slide,
            deck: { steps: [], media: [], motion: { stepsMs: [0, 300], effects: [], approximate: false } },
          },
        }),
      ),
    ).toBeNull();
  });

  it('LIVE keeps a line for the deck clip up now, and drops one for a clip no longer up (notOnScreensNow)', () => {
    const line = {
      mediaId: 'deck-clip-1',
      startedAt: STEP_AT,
      lines: [],
      starting: 'Starting on the screen “Placeholder Hall”…',
    };
    expect(notOnScreensNow([line], showing(deckLayer(1)))).toEqual([line]);
    expect(notOnScreensNow([line], showing(deckLayer(0)))).toEqual([]);
    expect(notOnScreensNow([line], showing(deckLayer(1, { stepAt: STEP_AT + 4000 })))).toEqual([]);
  });
});

describe('a screen’s deck clips as Main checks them (deckClipsIn; a page is never trusted)', () => {
  it('each its file’s id and a ready state 0 to 4, at most REPORTED_DECK_CLIPS_MAX', () => {
    expect(deckClipsIn([clip('deck-clip-1', 1)])).toEqual([clip('deck-clip-1', 1)]);
    expect(deckClipsIn([])).toEqual([]);
    expect(REPORTED_DECK_CLIPS_MAX).toBe(2);
  });

  it('anything else is not known (null)', () => {
    for (const raw of [
      undefined,
      null,
      'x',
      {},
      [clip('deck-clip-1', 5)],
      [clip('deck-clip-1', -1)],
      [clip('deck-clip-1', 1.5)],
      [clip('../not an id', 1)],
      [{ mediaId: 'deck-clip-1' }],
      [{ mediaId: 'deck-clip-1', readyState: 1, more: 1 }],
      [clip('a', 1), clip('b', 1), clip('c', 1)],
    ])
      expect(deckClipsIn(raw)).toBeNull();
  });
});

/** Main's measure, a screen's reports given by hand, at times after the step went up. */
function measure() {
  const starting = new DeckClipStarting();
  const logs: string[] = [];
  let state = showing(deckLayer(1));
  const report = (screenId: string, clips: ReportedDeckClip[] | null, afterMs: number) => {
    const r = starting.heard(screenId, clips, state, STEP_AT + afterMs, NAMES[screenId] ?? screenId);
    if (r.log !== null) logs.push(r.log);
    return r.changed;
  };
  const lines = () => starting.list(nameOf).map((e) => e.starting ?? '');
  return {
    starting,
    logs,
    report,
    lines,
    show: (layer: SlideLayer | null) => {
      state = showing(layer);
      return starting.showChanged(state);
    },
  };
}

describe('LIVE says “Starting on the screen …” only while that screen’s deck clip truly has no first frame (Measure, then show)', () => {
  it('a hall screen whose clip has no first frame 2 s after its step went up is named, with its step’s clip, and the line goes at the report that says it has one', () => {
    const m = measure();
    expect(m.report('screen-hall', [clip('deck-clip-1', 1)], 2100)).toBe(true);
    expect(m.lines()).toEqual(['Starting on the screen “Placeholder Hall”…']);
    expect(m.starting.list(nameOf)).toEqual([
      {
        mediaId: 'deck-clip-1',
        startedAt: STEP_AT,
        lines: [],
        starting: 'Starting on the screen “Placeholder Hall”…',
      },
    ]);
    // Still loading at the next report: nothing new to tell.
    expect(m.report('screen-hall', [clip('deck-clip-1', 1)], 2600)).toBe(false);
    expect(m.report('screen-hall', [clip('deck-clip-1', 2)], 2900)).toBe(true);
    expect(m.lines()).toEqual([]);
    expect(m.logs).toEqual([
      'A deck’s clip had no first frame on the screen “Placeholder Hall” 2.1 s after its step went up (ready state 1): deck-clip-1',
      'A deck’s clip drew on the screen “Placeholder Hall” 2.9 s after its step went up: deck-clip-1',
    ]);
  });

  it('never before 2 s, however unready (a clip starting as it should); never for a clip with its first frame', () => {
    const m = measure();
    expect(m.report('screen-hall', [clip('deck-clip-1', 0)], 1900)).toBe(false);
    expect(m.report('screen-side', [clip('deck-clip-1', 2)], 2500)).toBe(false);
    expect(m.report('screen-side', [clip('deck-clip-1', 4)], 4500)).toBe(false);
    expect(m.lines()).toEqual([]);
    expect(m.logs).toEqual([]);
  });

  it('only the step’s own clip counts: another clip on the page (the slide before’s, going) is not measured', () => {
    const m = measure();
    expect(m.report('screen-hall', [clip('deck-clip-0', 0)], 2500)).toBe(false);
    expect(m.report('screen-hall', [clip('deck-clip-0', 0), clip('deck-clip-1', 4)], 2500)).toBe(false);
    expect(m.report('screen-hall', [clip('deck-clip-0', 4), clip('deck-clip-1', 0)], 2500)).toBe(true);
    expect(m.lines()).toEqual(['Starting on the screen “Placeholder Hall”…']);
  });

  it('two screens waiting are named together; each goes as its own clip draws', () => {
    const m = measure();
    m.report('screen-hall', [clip('deck-clip-1', 1)], 2100);
    m.report('screen-side', [clip('deck-clip-1', 0)], 2200);
    expect(m.lines()).toEqual(['Starting on the screens “Placeholder Hall” and “Placeholder Side”…']);
    m.report('screen-hall', [clip('deck-clip-1', 3)], 2700);
    expect(m.lines()).toEqual(['Starting on the screen “Placeholder Side”…']);
  });

  it('not measured is not named: a report with no clip of the step (none, or not known) takes its line away, with no “drew” said', () => {
    const m = measure();
    m.report('screen-hall', [clip('deck-clip-1', 1)], 2100);
    expect(m.report('screen-hall', [], 2300)).toBe(true);
    expect(m.lines()).toEqual([]);
    m.report('screen-hall', [clip('deck-clip-1', 1)], 2500);
    expect(m.report('screen-hall', null, 2700)).toBe(true);
    expect(m.lines()).toEqual([]);
    expect(m.logs.filter((l) => l.includes('drew'))).toEqual([]);
  });

  it('the clip’s time over (its step holds its last frame now): the line goes at the next report', () => {
    const m = measure();
    m.report('screen-hall', [clip('deck-clip-1', 1)], 2100);
    expect(m.report('screen-hall', [clip('deck-clip-1', 1)], 3100)).toBe(true);
    expect(m.lines()).toEqual([]);
  });

  it('the show moving on (the next step, another slide, nothing up) forgets it at once; the same step does not', () => {
    const m = measure();
    m.report('screen-hall', [clip('deck-clip-1', 1)], 2100);
    expect(m.show(deckLayer(1))).toBe(false);
    expect(m.lines()).toEqual(['Starting on the screen “Placeholder Hall”…']);
    expect(m.show(deckLayer(0, { stepAt: STEP_AT + 2500 }))).toBe(true);
    expect(m.lines()).toEqual([]);
    expect(m.show(null)).toBe(false);
  });

  it('a screen whose page loads again, or whose window closes, is no longer named; the names are as the screens are now', () => {
    const m = measure();
    m.report('screen-hall', [clip('deck-clip-1', 1)], 2100);
    m.report('screen-side', [clip('deck-clip-1', 1)], 2100);
    expect(m.starting.screenGone('screen-hall')).toBe(true);
    expect(m.starting.screenGone('screen-hall')).toBe(false);
    expect(m.starting.naming()).toBe(true);
    expect(m.starting.list((id) => (id === 'screen-side' ? 'Placeholder Side Renamed' : undefined))).toEqual([
      {
        mediaId: 'deck-clip-1',
        startedAt: STEP_AT,
        lines: [],
        starting: 'Starting on the screen “Placeholder Side Renamed”…',
      },
    ]);
    m.starting.screenGone('screen-side');
    expect(m.starting.naming()).toBe(false);
    expect(m.starting.list(nameOf)).toEqual([]);
  });
});

describe('Main’s LIVE lines follow the deck clip too (media/playing/not-on-screens-follow.ts)', () => {
  function follow() {
    let sent = 0;
    const live = new LiveLinesFollow(new HallWords(), () => {
      sent++;
    });
    return { live, sent: () => sent };
  }

  it('a report naming a screen tells the window, with the log line; the list carries it after the hall’s own lines', () => {
    const { live, sent } = follow();
    const state = showing(deckLayer(1));
    expect(
      live.deckClipsHeard('screen-hall', [clip('deck-clip-1', 1)], state, STEP_AT + 2100, 'Placeholder Hall'),
    ).toBe(
      'A deck’s clip had no first frame on the screen “Placeholder Hall” 2.1 s after its step went up (ready state 1): deck-clip-1',
    );
    expect(sent()).toBe(1);
    expect(live.list(nameOf).map((e) => e.starting)).toEqual(['Starting on the screen “Placeholder Hall”…']);
    expect(
      live.deckClipsHeard('screen-hall', [clip('deck-clip-1', 1)], state, STEP_AT + 2600, 'Placeholder Hall'),
    ).toBeNull();
    expect(sent()).toBe(1);
  });

  it('its page loading again, its window closing, the show moving on: the line goes and the window is told; the screens changing tells it again while named', () => {
    const { live, sent } = follow();
    const state = showing(deckLayer(1));
    const name = () =>
      live.deckClipsHeard('screen-hall', [clip('deck-clip-1', 1)], state, STEP_AT + 2100, 'Placeholder Hall');
    name();
    live.screensChanged();
    expect(sent()).toBe(2);
    live.pageLoading('screen-hall');
    expect(live.list(nameOf)).toEqual([]);
    expect(sent()).toBe(3);
    name();
    live.windowClosed('screen-hall');
    expect(sent()).toBe(5);
    live.screensChanged();
    expect(sent()).toBe(5);
    name();
    live.showChanged(showing(deckLayer(0, { stepAt: STEP_AT + 3000 })));
    expect(live.list(nameOf)).toEqual([]);
    expect(sent()).toBe(7);
  });
});
