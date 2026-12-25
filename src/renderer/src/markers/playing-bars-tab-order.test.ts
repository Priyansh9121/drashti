import { createElement, type FunctionComponent, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type EngineState, initialEngineState } from '../../../shared/engine/state';
import { useEngine } from '../engine/engine-store';
import type * as EngineStore from '../engine/engine-store';
import { useMode } from '../operator/top-bar/mode-store';
import type * as ModeStore from '../operator/top-bar/mode-store';
import { holdClock } from '../render/timer/clock';
import { PlayingBars } from './PlayingBars';

// Read the stores' current state in server rendering, where Zustand normally uses its initial snapshot.
vi.mock('../engine/engine-store', async (importOriginal) => {
  const actual = await importOriginal<typeof EngineStore>();
  return {
    ...actual,
    useEngine: Object.assign(
      (selector: (state: ReturnType<typeof actual.useEngine.getState>) => unknown) =>
        selector(actual.useEngine.getState()),
      actual.useEngine,
    ),
  };
});
vi.mock('../operator/top-bar/mode-store', async (importOriginal) => {
  const actual = await importOriginal<typeof ModeStore>();
  return {
    ...actual,
    useMode: Object.assign(
      (selector: (state: ReturnType<typeof actual.useMode.getState>) => unknown) =>
        selector(actual.useMode.getState()),
      actual.useMode,
    ),
  };
});

/*
 * Tab through LIVE's fixed time-bar room (alpha.27, N01). The fixed row draws its ⋯ (More) at the head's right end,
 * above the slider, so Tab reaches it before the slider, as the eye reads the row: Play or Pause, CC, ⋯, then the
 * slider. Before, ⋯ came last in the page, after the slider under it. The wrapped rows outside LIVE keep ⋯ after
 * the slider, where it is drawn. Every fixed cell keeps its definite grid row and column, so the order of the page
 * is all that changes: what is drawn, and where, stays the same.
 * Nothing here has a positive tabindex, so Tab's order is the page's order of what can take focus.
 */

const playing = (): EngineState => {
  const s = initialEngineState();
  return {
    ...s,
    layers: {
      ...s.layers,
      background: {
        kind: 'media',
        mediaId: 'bg',
        media: 'video',
        fit: 'fill',
        loop: false,
        startedAt: 0,
        durationMs: 60_000,
        marks: [],
        // A-B on, so the fixed row's A-B cell is drawn too.
        ab: { loop: false },
      },
      audio: {
        id: 'sound-1',
        title: 'Placeholder sound',
        mediaId: 'tone',
        volume: 1,
        loop: false,
        startedAt: 0,
        durationMs: 90_000,
      },
    },
  };
};

// PlayingBars' props are optional (its `= {}`), which createElement's overloads cannot read: the same function, typed
const Bars: FunctionComponent<{ under?: ReactNode }> = PlayingBars;
/** LIVE's fixed room (with nothing under it), and the wrapped rows used outside LIVE. */
const fixedRoom = () => renderToStaticMarkup(createElement(Bars, { under: null }));
const wrapped = () => renderToStaticMarkup(createElement(Bars));

/** What Tab reaches, in order: each row's name, then each control that can take focus, as test id and name. */
function tabOrder(html: string): string[] {
  const order: string[] = [];
  for (const [tag, name, attrs = ''] of html.matchAll(/<(\w+)([^>]*)>/g)) {
    const attr = (key: string) => new RegExp(`\\s${key}="([^"]*)"`).exec(attrs)?.[1];
    if (attr('role') === 'group') {
      order.push(`row: ${attr('aria-label') ?? ''}`);
      continue;
    }
    // A negative tabindex takes focus from a click or a script, never from Tab.
    if (Number(attr('tabindex')) < 0) continue;
    const button = name === 'button' && !/\sdisabled=""/.test(attrs);
    if (button || attr('tabindex') === '0')
      order.push(`${attr('data-testid') ?? tag}: ${attr('aria-label') ?? ''}`);
  }
  return order;
}

/** HTML's elements with no closing tag (none is in a row today; a cell's depth must not count one as opened). */
const VOID = new Set(['area', 'br', 'col', 'embed', 'hr', 'img', 'input', 'source', 'track', 'wbr']);

/**
 * Each row's cells, the row's own children, as their grid places (column, then row) in the page's order: a cell
 * with none, which the grid would place by its order in the page, is "unplaced" and its opening tag.
 */
function places(html: string): string[][] {
  const rows: string[][] = [];
  let row: string[] | null = null;
  let depth = 0;
  for (const [tag, close = '', name = '', attrs = ''] of html.matchAll(/<(\/?)(\w+)([^>]*)>/g)) {
    if (row === null) {
      if (close === '' && /\srole="group"/.test(attrs)) {
        row = [];
        rows.push(row);
        depth = 0;
      }
      continue;
    }
    if (close !== '') {
      if (depth === 0) row = null;
      else depth -= 1;
      continue;
    }
    if (depth === 0) {
      const classes = /\sclass="([^"]*)"/.exec(attrs)?.[1] ?? '';
      row.push(/(col-span-5 )?col-start-\d row-start-\d/.exec(classes)?.[0] ?? `unplaced: ${tag}`);
    }
    if (!VOID.has(name)) depth += 1;
  }
  return rows;
}

beforeEach(() => {
  holdClock(20_000);
  useMode.setState({ mode: 'pro' });
  useEngine.setState({ state: playing() });
});

afterEach(() => {
  holdClock(null);
  useEngine.setState({ state: null });
});

describe('Tab through the time bars', () => {
  // What the tests below read as Tab's order holds only while this does: a positive tabindex, or something else that
  // takes focus (a link, a field), would put Tab's order apart from the page's.
  it('follows the page’s order: no positive tabindex, and only buttons and tabindex 0 take focus', () => {
    for (const html of [fixedRoom(), wrapped()]) {
      const tabindexes = [...html.matchAll(/\stabindex="([^"]*)"/gi)].map((m) => m[1]);
      expect(tabindexes.length).toBeGreaterThan(0);
      expect(tabindexes.filter((value) => !(Number(value) <= 0))).toEqual([]);
      expect(html).not.toMatch(/<(a|input|select|textarea|summary|iframe)\b|contenteditable|autofocus/i);
    }
  });

  it('in LIVE’s fixed room reaches each row’s ⋯ before its slider, as the row is drawn', () => {
    expect(tabOrder(fixedRoom())).toEqual([
      'row: Time of the background video',
      'time-bar-pause: Pause',
      'video-cc: Video captions: off',
      'time-bar-more: More for Background',
      'time-bar: Time of the background video',
      'row: Time of the sound playing',
      'time-bar-pause: Pause',
      'time-bar-more: More for Sound',
      'time-bar: Time of the sound playing',
    ]);
  });

  it('in the wrapped rows outside LIVE still reaches ⋯ after the slider, where it is drawn', () => {
    expect(tabOrder(wrapped())).toEqual([
      'row: Time of the background video',
      'time-bar-pause: Pause',
      'video-cc: Video captions: off',
      'time-bar: Time of the background video',
      'time-bar-more: More for Background',
      'row: Time of the sound playing',
      'time-bar-pause: Pause',
      'time-bar: Time of the sound playing',
      'time-bar-more: More for Sound',
    ]);
  });

  it('moves no fixed cell: each keeps its definite grid column and row, ⋯ at the head’s end above the slider', () => {
    const html = fixedRoom();
    const cells = places(html);
    expect(cells).toHaveLength(2);
    // Every cell, the row's own children, has its place: the background's row all six (A-B on), the sound's four
    // (no A-B, no CC). One the grid placed by its order in the page would be listed "unplaced" here.
    expect(cells.map((row) => [...row].sort())).toEqual([
      [
        'col-span-5 col-start-1 row-start-2',
        'col-start-1 row-start-1',
        'col-start-2 row-start-1',
        'col-start-3 row-start-1',
        'col-start-4 row-start-1',
        'col-start-5 row-start-1',
      ],
      [
        'col-span-5 col-start-1 row-start-2',
        'col-start-1 row-start-1',
        'col-start-2 row-start-1',
        'col-start-5 row-start-1',
      ],
    ]);
    // Its tooltip's wrapper says the words the pointer is shown, its label (ui/panels/Tooltip.tsx data-tip-words, for the fit
    // sweep: alpha.28 UI pass, P1, review #9); the first row's ⋯ is the background's.
    expect(html).toMatch(
      /<div class="flex col-start-5 row-start-1"><span class="inline-flex" data-tip-words="More for Background"><button[^>]*data-testid="time-bar-more"/,
    );
    // CC at the end of its stretching cell, beside ⋯, never mid-row (alpha.27, ui-live11 on ui-centre11's audit);
    // Simple Mode, with no ⋯, gives it that cell too (col-span-2), at the row's end.
    expect(html).toMatch(
      /<div class="flex col-start-4 row-start-1 justify-self-end">(?:<[^>]*>)*?<button[^>]*data-testid="video-cc"/,
    );
    expect(html).toContain(
      'grid h-17 grid-cols-[1.75rem_5.25rem_2rem_minmax(0,1fr)_auto] grid-rows-[1.75rem_1.75rem]',
    );
  });
});
