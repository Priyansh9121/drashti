import { createElement, type FunctionComponent, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type EngineState, initialEngineState } from '../../../shared/engine/state';
import { useEngine } from '../engine/engine-store';
import type * as EngineStore from '../engine/engine-store';
import { useMode } from '../operator/mode-store';
import type * as ModeStore from '../operator/mode-store';
import { holdClock } from '../render/clock';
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
vi.mock('../operator/mode-store', async (importOriginal) => {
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
    const button = name === 'button' && !/\sdisabled=""/.test(attrs);
    if (button || attr('tabindex') === '0')
      order.push(`${attr('data-testid') ?? tag}: ${attr('aria-label') ?? ''}`);
  }
  return order;
}

/** Each row's cells' grid places (column, then row), in the page's order. */
function places(html: string): string[][] {
  return html
    .split('role="group"')
    .slice(1)
    .map((row) => [...row.matchAll(/(col-span-5 )?col-start-(\d) row-start-(\d)/g)].map((m) => m[0]));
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
    // The background's row has all six cells (A-B on); the sound's has no CC.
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
    expect(html).toMatch(
      /<div class="flex col-start-5 row-start-1"><span class="inline-flex"><button[^>]*data-testid="time-bar-more"/,
    );
    expect(html).toContain(
      'grid h-17 grid-cols-[1.75rem_4.5rem_2rem_minmax(0,1fr)_auto] grid-rows-[1.75rem_1.75rem]',
    );
  });
});
