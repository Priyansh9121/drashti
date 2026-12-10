import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { COLUMN_SPLITTER_SPACE, Splitter } from '../ui/Splitter';
import { Columns } from './Layout';

/*
 * The columns' room (alpha.27, U03 and N19: the ui1-depth review's F4 and F6), Layout.tsx's half: the widths its
 * arithmetic gives the columns at 1280, 1024 and 1008 (the narrowest window Drashti allows: 1024 wide, 1008 inside
 * Windows' frame), with the columns at their first sizes, and the edge it keeps for the column divider's 25 px
 * target: the left column's and the middle's last 24 px (pr-6), which the chat card's place reaches back over (-mr-6).
 * What Depth does with that edge is read from the stylesheets, from these same widths, in
 * src/main/depth-column-budget.test.ts (a renderer's tests have no Node, and a stylesheet imported raw is empty here).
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
  const width = /style="width:(\d+)px"/u.exec(attributes)?.[1];
  return {
    classes: (/class="([^"]*)"/u.exec(attributes)?.[1] ?? '').split(' '),
    width: width === undefined ? null : Number(width),
  };
}

const WIDTHS = [1280, 1024, 1008] as const;
/**
 * The boxes (left, middle, right) Layout.tsx gives the columns at each width, written once, here: the stylesheet half,
 * src/main/depth-column-budget.test.ts, reads them from this file's source.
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

  it('keeps the left column’s and the middle’s last 24 px for the column divider; the chat card’s place reaches back over them', () => {
    const markup = columns(1280);
    expect(tag(markup, 'column-left').classes).toContain('pr-6');
    expect(tag(markup, 'column-middle').classes).toContain('pr-6');
    expect(tag(markup, 'column-right').classes).not.toContain('pr-6');
    expect(tag(markup, 'pop-place').classes).toContain('-mr-6');
    expect(markup).toMatch(/data-testid="column-middle"[^>]*><main>/u);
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
      import.meta.glob<string>('../gallery/Gallery.tsx', { query: '?raw', import: 'default', eager: true }),
    );
    const section = /function SplitterSection\(\) \{[\s\S]*?\n\}\n/u.exec(gallery)?.[0] ?? '';
    const panel = /<div style=\{\{ width \}\} className="([^"]*)"/u.exec(section)?.[1]?.split(' ') ?? [];
    expect(section).toContain('variant="column"');
    expect(panel, 'the example panel').toContain('pr-1');
  });
});
