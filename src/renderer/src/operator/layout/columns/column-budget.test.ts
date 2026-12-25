import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { COLUMN_SPLITTER_SPACE, Splitter } from '../../../ui/panels/Splitter';
import { Columns, leftColumnStart } from '../Layout';

/*
 * The columns' room (alpha.27, U03 and N19: the ui1-depth review's F4 and F6), Layout.tsx's half: the widths its
 * arithmetic gives the columns at 1280, 1024 and 1008 (the narrowest window Drashti allows: 1024 wide, 1008 inside
 * Windows' frame), with the columns at their first sizes, and the edge it keeps for the column divider's 25 px
 * target: the left column's and the middle's last 24 px (pr-6), which the chat card's place reaches back over (-mr-6).
 * What Depth does with that edge is read from the stylesheets, from these same widths, in
 * tests/rules/look/top-bar-and-tools/depth-column-budget.test.ts (a renderer's tests have no Node, and a stylesheet imported raw is empty here).
 */

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Columns as Layout.tsx draws them in a window this wide (placeholder parts; the middle a main). */
function columns(width: number) {
  vi.stubGlobal('window', { innerWidth: width });
  return renderToStaticMarkup(
    createElement(Columns, {
      left: 'Placeholder left',
      middle: createElement('main', null, 'Placeholder middle'),
      right: 'Placeholder right',
    }),
  );
}

/** The classes and width of the one element with this test id. */
function tag(markup: string, id: string) {
  const all = [...markup.matchAll(new RegExp(`<div([^>]*data-testid="${id}"[^>]*)>`, 'gu'))];
  expect(all, id).toHaveLength(1);
  const attributes = all[0]?.[1] ?? '';
  // Its width first in its style, and the left column's start after it (leftColumnStart).
  const width = /style="width:(\d+)px[;"]/u.exec(attributes)?.[1];
  const start = /style="width:\d+px;padding-left:(\d+)(?:px)?"/u.exec(attributes)?.[1];
  return {
    classes: (/class="([^"]*)"/u.exec(attributes)?.[1] ?? '').split(' '),
    width: width === undefined ? null : Number(width),
    start: start === undefined ? 0 : Number(start),
  };
}

const WIDTHS = [1280, 1024, 1008] as const;
/**
 * The boxes (left, middle, right) Layout.tsx gives the columns at each width, written once, here: the stylesheet half,
 * tests/rules/look/top-bar-and-tools/depth-column-budget.test.ts, reads them from this file's source.
 */
const BOXES = {
  // alpha.28 UI (Direction A): 1 px dividers, not 20 px each, give 38 px back: the middle at 1280, the right column at
  // its full 380 and the playlists 316 at 1280 (292 of content), giving way first in the smallest windows (their least, 242,
  // keeps 218 of content; at 1008 the live column has 364).
  1280: [316, 582, 380],
  1024: [242, 400, 380],
  1008: [242, 400, 364],
} as const;

describe('the columns’ room (U03), Layout.tsx’s half', () => {
  it('Layout.tsx gives the columns these widths, the window’s least included', () => {
    const boxes = WIDTHS.map((w) => {
      const markup = columns(w);
      const left = tag(markup, 'column-left').width ?? 0;
      const right = tag(markup, 'column-right').width ?? 0;
      return [left, w - left - right - 2 * COLUMN_SPLITTER_SPACE, right];
    });
    expect(boxes).toEqual(WIDTHS.map((w) => BOXES[w]));
  });

  it('keeps the left column’s and the middle’s last 24 px for the column divider, and the left column’s start as wide where it has the room; the chat card’s place reaches back over them', () => {
    const markup = columns(1280);
    expect(tag(markup, 'column-left').classes).toContain('pr-6');
    expect(tag(markup, 'column-left').classes).not.toContain('pl-6');
    expect(tag(markup, 'column-left').classes).not.toContain('px-6');
    expect(tag(markup, 'column-middle').classes).toContain('pr-6');
    expect(tag(markup, 'column-right').classes).not.toContain('pr-6');
    expect(tag(markup, 'pop-place').classes).toContain('-mr-6');
    expect(markup).toMatch(/data-testid="column-middle"[^>]*><main>/u);
  });

  it('gives the left column a start as wide as the divider’s 24 px where it has the room, so what it holds runs evenly to both edges, and none at its least, so its content keeps the 218 px it had there (the owner, 11 Dec 2026: “the space on the left side is uneven”)', () => {
    // At 1280 (316): 24 px each side; at 1024 and 1008 (242, the least): none at its start, 218 px of content as before.
    expect(WIDTHS.map((w) => tag(columns(w), 'column-left').start)).toEqual([24, 0, 0]);
    for (const w of WIDTHS) {
      const left = tag(columns(w), 'column-left');
      expect(
        (left.width ?? 0) - left.start - 24,
        `${String(w)}: the left column's content`,
      ).toBeGreaterThanOrEqual(218);
    }
    // Between: given back a pixel at a time, never under 218 px of content, even (24 px) from 266.
    expect([242, 243, 254, 265, 266, 316, 520].map(leftColumnStart)).toEqual([0, 1, 12, 23, 24, 24, 24]);
    for (let w = 242; w <= 520; w++)
      expect(w - leftColumnStart(w) - 24, String(w)).toBeGreaterThanOrEqual(218);
  });
});

/*
 * The live column's default by the window's width (alpha.28 UI P3b, Direction A): 420 in a window 1400 px wide or more,
 * 380 below. Nothing stored, or the stored null ("the default", what Enter and a double-click on its splitter keep),
 * follows the window; a width the operator chose stays his in every window, shown clamped where it has no room.
 */
describe('the live column’s default follows the window’s width (P3b)', () => {
  /** Columns in a window this wide with this stored under the live column's key (undefined: nothing stored). */
  function stored(width: number, value: string | undefined) {
    const store = new Map<string, string>(value === undefined ? [] : [['drashti.ui.layout.right', value]]);
    vi.stubGlobal('window', {
      innerWidth: width,
      localStorage: { getItem: (key: string) => store.get(key) ?? null, setItem: () => undefined },
    });
    return renderToStaticMarkup(
      createElement(Columns, {
        left: 'Placeholder left',
        middle: createElement('main', null, 'Placeholder middle'),
        right: 'Placeholder right',
      }),
    );
  }
  const live = (markup: string) => ({ width: tag(markup, 'column-right').width });

  it('is 420 from 1400 px wide and 380 below, with nothing stored and with the stored default (null)', () => {
    for (const value of [undefined, 'null'])
      expect(
        [1399, 1400, 1512, 1920].map((w) => live(stored(w, value)).width),
        `stored ${String(value)}`,
      ).toEqual([380, 420, 420, 420]);
  });

  it('keeps a width the operator chose in every window, the default no longer', () => {
    expect([1280, 1400, 1512].map((w) => live(stored(w, '380')).width)).toEqual([380, 380, 380]);
    expect([1280, 1512].map((w) => live(stored(w, '500')).width)).toEqual([500, 500]);
  });

  it('gives the playlists and the middle their room beside it at 1400 and 1512', () => {
    for (const [w, boxes] of [
      [1400, [316, 662, 420]],
      [1512, [316, 774, 420]],
    ] as const) {
      const markup = stored(w, undefined);
      const left = tag(markup, 'column-left').width ?? 0;
      const right = tag(markup, 'column-right').width ?? 0;
      expect([left, w - left - right - 2 * COLUMN_SPLITTER_SPACE, right]).toEqual(boxes);
    }
  });
});

describe('the column splitter’s geometry is asked for, never taken from the orientation (N19)', () => {
  const handle = (props: { orientation?: 'vertical' | 'horizontal'; variant?: 'column' }) =>
    renderToStaticMarkup(
      createElement(Splitter, {
        value: 240,
        onChange: () => undefined,
        min: 160,
        max: 480,
        defaultValue: 240,
        label: 'Resize placeholder',
        ...props,
      }),
    );

  it('only a splitter asked to be a column’s has the column target; Layout’s two are', () => {
    expect(handle({ variant: 'column' })).toContain('splitter-column-target');
    expect(handle({})).not.toContain('splitter-column-target');
    expect(handle({ orientation: 'horizontal' })).not.toContain('splitter-column-target');
    expect(columns(1280).match(/splitter-column-target/gu)).toHaveLength(2);
  });

  it('the gallery’s example keeps the 4 px (pr-1) its column splitter reaches over', () => {
    const [gallery = ''] = Object.values(
      import.meta.glob<string>('../../../gallery/Gallery.tsx', {
        query: '?raw',
        import: 'default',
        eager: true,
      }),
    );
    const section = /function SplitterSection\(\) \{[\s\S]*?\n\}\n/u.exec(gallery)?.[0] ?? '';
    const panel = /<div style=\{\{ width \}\} className="([^"]*)"/u.exec(section)?.[1]?.split(' ') ?? [];
    expect(section).toContain('variant="column"');
    expect(panel, 'the example panel').toContain('pr-1');
  });
});
