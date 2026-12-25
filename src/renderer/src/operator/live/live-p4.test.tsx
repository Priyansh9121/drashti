import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initialEngineState, type EngineState } from '../../../../shared/engine/state';
import type * as EngineStore from '../../engine/engine-store';
import { useEngine } from '../../engine/engine-store';
import type * as LibraryStore from '../../library/list/library-store';
import { useLibrary } from '../../library/list/library-store';
import { SoundLevels } from '../../sound/SoundLevels';
import { LIVE_WORD, liveDotClass, liveWordClass } from './LivePreview';
import { BACK_IDLE, NEXT_STARTS, NextBack, NOTHING_NEXT, Oops, OOPS_IDLE } from '../keys/NextBack';
import type * as ModeStore from '../top-bar/mode-store';
import { useMode } from '../top-bar/mode-store';

/*
 * The live column's presentation in the alpha.28 UI pass (P4, the LIVE column audit's L5–L10 and O3): words that say
 * what Next and the idle show controls do, Up next's picture drawn by what it holds, the mute switches as the show
 * controls they are, the level sliders drawn as quietly as the time bars, and the viewfinder's corners concentric with
 * the frame. Presentation only: what each control does is unchanged.
 */

const { now } = vi.hoisted(() => ({
  now: <T extends { getState: () => unknown }>(hook: T) =>
    Object.assign(
      (selector: (state: ReturnType<T['getState']>) => unknown) => selector(hook.getState() as never),
      hook,
    ),
}));
vi.mock('../../engine/engine-store', async (original) => {
  const actual = await original<typeof EngineStore>();
  return { ...actual, useEngine: now(actual.useEngine) };
});
vi.mock('../../library/list/library-store', async (original) => {
  const actual = await original<typeof LibraryStore>();
  return { ...actual, useLibrary: now(actual.useLibrary) };
});
vi.mock('../top-bar/mode-store', async (original) => {
  const actual = await original<typeof ModeStore>();
  return { ...actual, useMode: now(actual.useMode) };
});

const global = globalThis as { window?: unknown };
let previous: unknown;
beforeEach(() => {
  previous = global.window;
  global.window = { drashti: {} };
});
afterEach(() => {
  global.window = previous;
  useEngine.setState({ state: null });
  useLibrary.setState({ selectedId: null, doc: null, item: null });
  useMode.setState({ mode: null });
});

/** The opening tag of the element with this test id. */
function tagOf(markup: string, testId: string): string {
  const tag = new RegExp(`<[a-z]+ [^>]*data-testid="${testId}"[^>]*>`, 'u').exec(markup)?.[0];
  if (tag === undefined) throw new Error(`no ${testId}`);
  return tag;
}
const classesOf = (tag: string) => (/ class="([^"]*)"/u.exec(tag)?.[1] ?? '').split(/\s+/u).filter(Boolean);
const titleOf = (tag: string) => / title="([^"]*)"/u.exec(tag)?.[1];

/** The show as the engine says it: nothing live, nothing next; `live` puts a slide up, `next` a next slide. */
function show({ live = false, next = false, canOops = false } = {}): EngineState {
  const state = initialEngineState();
  const slide = { id: 's', elements: [] } as never;
  return {
    ...state,
    canOops,
    layers: {
      ...state.layers,
      slide: live ? ({ slide, presentationId: 'p', slideIndex: 0 } as never) : null,
    },
    next: next
      ? {
          kind: 'slide',
          presentationId: 'p',
          slideIndex: 1,
          slide,
          background: null,
          cue: null,
          itemId: null,
        }
      : null,
  } as EngineState;
}

const nextBack = (canStart?: boolean) =>
  renderToStaticMarkup(createElement(NextBack, { platform: 'darwin', run: () => undefined, canStart }));

/** Presentation `p` open in the middle with `slides` slides. */
const deck = (slides: number) =>
  useLibrary.setState({
    selectedId: 'p',
    doc: {
      id: 'p',
      selectedArrangementId: null,
      groups: [{ slides: Array.from({ length: slides }, () => ({})) }],
    } as never,
  });
/** A playlist row of this kind open in the middle. */
const row = (item: Record<string, unknown>) =>
  useLibrary.setState({
    selectedId: 'p',
    item: { id: 'r', playlistId: 'l', label: 'Row', ...item } as never,
  });
const upNext = (canStart?: boolean) =>
  /aria-label="Next up: ([^"]*)"/u.exec(tagOf(nextBack(canStart), 'next-up'))?.[1];

describe('Up next says what Next does, and its picture is drawn by what it holds (L7, L8, O3)', () => {
  it('a presentation open, nothing live, nothing next: Next starts what is open, and Up next says so', () => {
    useEngine.setState({ state: show() });
    deck(1);
    const html = nextBack();
    expect(tagOf(html, 'show-next')).not.toContain(' disabled=""');
    expect(tagOf(html, 'next-up')).toContain(`aria-label="Next up: ${NEXT_STARTS}"`);
    expect(NEXT_STARTS).toBe('Next starts what is open');
  });

  it('nothing open and nothing live: nothing next, as before', () => {
    useEngine.setState({ state: show() });
    expect(tagOf(nextBack(), 'next-up')).toContain(`aria-label="Next up: ${NOTHING_NEXT}"`);
  });

  it('live with nothing after it: nothing next, as before', () => {
    useEngine.setState({ state: show({ live: true }) });
    deck(1);
    expect(tagOf(nextBack(), 'next-up')).toContain(`aria-label="Next up: ${NOTHING_NEXT}"`);
  });

  it('only where Next starts something (actions.ts): an empty presentation, a heading, a placeholder or a passage open says nothing next (the UI review’s #10)', () => {
    useEngine.setState({ state: show() });
    deck(0);
    expect(upNext(), 'an empty presentation').toBe(NOTHING_NEXT);
    useLibrary.setState({ doc: null });
    for (const kind of ['header', 'placeholder', 'shastra']) {
      row({ kind });
      expect(upNext(), kind).toBe(NOTHING_NEXT);
    }
    row({ kind: 'presentation', presentationId: 'q', presentationName: null });
    expect(upNext(), 'a presentation that is not there').toBe(NOTHING_NEXT);
    for (const item of [
      { kind: 'media', mediaId: 'm', media: 'video' },
      { kind: 'input', name: 'Camera', missing: false },
      { kind: 'presentation', presentationId: 'q', presentationName: 'Aarti' },
    ]) {
      row(item);
      expect(upNext(), item.kind).toBe(NEXT_STARTS);
    }
  });

  it('Simple Mode: Next starts only where its playlist has a row that plays (canStart), whatever is open', () => {
    useEngine.setState({ state: show() });
    useMode.setState({ mode: 'simple' });
    deck(1);
    expect(upNext(false)).toBe(NOTHING_NEXT);
    expect(upNext(true)).toBe(NEXT_STARTS);
  });

  it('its picture: dashed and clear while nothing is next (no second black hole), edged in next’s colour while something is', () => {
    useEngine.setState({ state: show() });
    const empty = classesOf(tagOf(nextBack(), 'next-up'));
    expect(empty).toEqual(expect.arrayContaining(['border-dashed', 'bg-transparent']));
    expect(empty).not.toContain('bg-black');
    expect(empty).not.toContain('border-next');
    useEngine.setState({ state: show({ live: true, next: true }) });
    const full = classesOf(tagOf(nextBack(), 'next-up'));
    expect(full).toEqual(expect.arrayContaining(['border-next', 'bg-black']));
    expect(full).not.toContain('border-dashed');
    // Its size never changes with what it holds: 26 px high, 16:9.
    for (const c of [empty, full])
      expect(c).toEqual(expect.arrayContaining(['h-6.5', 'aspect-video', 'border']));
  });
});

describe('Disabled show controls say why (L12)', () => {
  it('Back with nothing live, and Oops with nothing to put back', () => {
    useEngine.setState({ state: show() });
    expect(titleOf(tagOf(nextBack(), 'show-back'))).toBe(BACK_IDLE);
    expect(BACK_IDLE).toBe('Nothing is live');
    const oops = renderToStaticMarkup(createElement(Oops, { platform: 'darwin', run: () => undefined }));
    expect(titleOf(tagOf(oops, 'show-oops'))).toBe(OOPS_IDLE);
    expect(OOPS_IDLE).toBe('Nothing to put back yet');
  });

  it('enabled, they say what they do, as before', () => {
    useEngine.setState({ state: show({ live: true, canOops: true }) });
    expect(titleOf(tagOf(nextBack(), 'show-back'))).toBeUndefined();
    const oops = renderToStaticMarkup(createElement(Oops, { platform: 'darwin', run: () => undefined }));
    expect(titleOf(tagOf(oops, 'show-oops'))).toBe('Put back what was up or playing before the last change');
  });
});

describe('The levels (L5, L6, O7)', () => {
  it('each mute switch is a show control: no text selection, a hover edge and a press edge, at once', () => {
    const html = renderToStaticMarkup(createElement(SoundLevels));
    for (const kind of ['audio', 'video']) {
      const tag = tagOf(html, `sound-mute-${kind}`);
      expect(tag, kind).toContain('data-show-control=""');
      const c = classesOf(tag);
      expect(c).toContain('select-none');
      expect(c.some((x) => x.startsWith('hover:border-'))).toBe(true);
      expect(c.some((x) => x.startsWith('active:shadow-'))).toBe(true);
      expect(c.filter((x) => /transition|duration|animate/u.test(x))).toEqual([]);
    }
  });

  it('each slider is drawn as quietly as the time bars: a 4 px rail with its level filled, the native bar gone', () => {
    const html = renderToStaticMarkup(createElement(SoundLevels));
    for (const kind of ['audio', 'video']) {
      const tag = tagOf(html, `sound-level-${kind}-slider`);
      const slider = classesOf(tag);
      expect(slider).toEqual(expect.arrayContaining(['appearance-none', 'h-6', 'live-level']));
      expect(slider).not.toContain('accent-primary');
      // Its level filled in the accent (layout-live.css draws the rail from these two).
      expect(tag).toContain('--live-level:1');
      expect(slider).toContain('[--live-level-fill:var(--color-accent)]');
    }
  });
});

describe('LIVE’s word (L10)', () => {
  it('the LIVE word is the column’s own label size, in its words’ colour while lit; its dot takes the frame’s red, in the same frame', () => {
    expect(LIVE_WORD.split(' ')).toEqual(expect.arrayContaining(['text-xs', 'font-bold', 'uppercase']));
    expect(LIVE_WORD.split(' ')).not.toContain('text-2xs');
    expect(liveWordClass(true).split(' ')).toContain('text-fg');
    expect(liveWordClass(false).split(' ')).toContain('text-muted');
    // The frame's red is 3:1, a frame's colour, never a word's: the word takes fg, the dot the red.
    expect(liveWordClass(true)).not.toMatch(/text-live/u);
    expect(liveDotClass(true).split(' ')).toContain('bg-live-edge');
    expect(liveDotClass(false).split(' ')).toContain('bg-line-strong');
    for (const lit of [true, false])
      expect(`${liveWordClass(lit)} ${liveDotClass(lit)}`).not.toMatch(/transition|animate|duration/u);
  });
});
