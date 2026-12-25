import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ArrangementGrid, type ArrangementSlots } from '../ArrangementGrid';

/*
 * alpha.29 Pro: the playlists' column is even at both ends, 8 px (the approved mock's list head). The divider after it
 * no longer keeps a 24 px empty end in it (the lead's ruling of 16 Dec, option 2): its target straddles the line, 8 px
 * back over the list's body, which ends 8 px short of the line (arrangement-left.css), and 16 px on, over the start of
 * the slot after the line, which keeps that clear (arrangement-grid.css). At 1024, 1280 and 1512.
 */
afterEach(() => vi.unstubAllGlobals());

const names = ['top', 'left', 'middle', 'live', 'tool', 'desk', 'wallpaper', 'rail', 'bar'] as const;
const slots: ArrangementSlots = Object.fromEntries(
  names.map((name) => [name, `Owned ${name} body`]),
) as unknown as ArrangementSlots;

/** The opening tag of the element with this mark. */
function tag(markup: string, mark: string): string {
  const found = new RegExp(`<div[^>]*${mark}[^>]*>`, 'u').exec(markup)?.[0];
  if (found === undefined) throw new Error(`no ${mark}`);
  return found;
}

describe('the playlists’ column keeps no divider room of its own', () => {
  it.each([1024, 1280, 1512])(
    'at %i: the list has no end gutter, and the middle after its divider keeps its start clear',
    (width) => {
      vi.stubGlobal('window', { innerWidth: width });
      const markup = renderToStaticMarkup(
        createElement(ArrangementGrid, { slots, onColumnResize: () => undefined }),
      );
      const left = tag(markup, 'data-testid="column-left"');
      expect(left).not.toContain('data-arrangement-gutter');
      // The list's body ends 8 px short of the line, as the target straddles it.
      expect(left).toContain('data-arrangement-before-line=""');
      expect(tag(markup, 'data-testid="column-middle"')).toContain('data-arrangement-after-list=""');
      for (const other of [
        'data-testid="column-right"',
        'data-arrangement-slot="desk"',
        'data-arrangement-slot="rail"',
      ])
        expect(tag(markup, other), other).not.toContain('data-arrangement-after-list');
      // The divider after the list keeps its target past its line, and LIVE's does not.
      const list = tag(markup, 'data-arrangement-divider="list"');
      const live = tag(markup, 'data-arrangement-divider="live"');
      expect(list).toContain('data-arrangement-past-line');
      expect(list).toContain('data-zone="left"');
      expect(live).not.toContain('data-arrangement-past-line');
      // The chat card's place takes the middle's clear start back, so the card stays centred on the whole middle
      // (chat-pop.spec.ts), as it takes back the divider's end (arrangement-grid.css): 4 px, all the middle gives.
      expect(tag(markup, 'data-testid="pop-place"')).toContain('margin-inline-start:-4px');
      // Each on its own grid line, after its boundary's tracks: placed by the grid, never by a width in pixels from the
      // window's last resize event (sc-a11y-2, a11y-display:72 on reh1's Mac).
      expect(list).toContain('grid-column-start:2');
      expect(live).toContain('grid-column-start:3');
      for (const divider of [list, live]) expect(divider).toMatch(/left:0(?:px)?[;"]/u);
    },
  );

  it('without resizing (Simple Mode’s own grid has no dividers) nothing is marked', () => {
    vi.stubGlobal('window', { innerWidth: 1280 });
    const markup = renderToStaticMarkup(createElement(ArrangementGrid, { slots }));
    expect(markup).not.toContain('data-arrangement-after-list');
    expect(markup).not.toContain('data-arrangement-gutter');
    expect(markup).not.toContain('data-arrangement-before-line');
  });
});
