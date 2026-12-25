import { describe, expect, it, vi } from 'vitest';
import { BUILT_IN_PIP_LAYOUTS, DEFAULT_PIP_LAYOUT_ID } from '../../../shared/pip/pip-layouts';
import {
  BUILT_IN_LAYOUT_OPTIONS,
  CLASSIC_ONLY,
  CLASSIC_PIP_LAYOUT_ID,
  layoutsBridge,
  layoutsView,
  showsPlace,
} from './pip-layouts-seam';

/*
 * The Picture in Picture window's one seam to P10's layouts (alpha.28; a28-ui-pipl owns shared/pip/pip-layouts.ts, the
 * engine's layoutId and the editor; its API is at the top of reports/ui29/HANDOVER-pipl.md). The window reads the
 * layouts and chooses one, and opens the editor, only through this; with no such bridge on its page (before the two
 * join) it offers the classic box alone, Slides big, speaker small, and nothing to edit.
 */

const fullBridge = () => ({
  place: vi.fn(),
  layouts: vi.fn(),
  chooseLayout: vi.fn(),
  openLayoutEditor: vi.fn(),
  onLayoutsChanged: vi.fn(),
});

describe('the window’s seam to the PiP layouts (P10)', () => {
  it('names the three built-in layouts by P10’s ids and names, the classic box first', () => {
    expect(BUILT_IN_LAYOUT_OPTIONS.map((o) => [o.id, o.name])).toEqual([
      ['slides-big', 'Slides big, speaker small'],
      ['side-by-side', 'Side by side'],
      ['speaker-big', 'Speaker big, slides small'],
    ]);
    expect(CLASSIC_PIP_LAYOUT_ID).toBe('slides-big');
  });

  it('finds the layouts’ bridge only when all four of P10’s methods are on the page', () => {
    const bridge = fullBridge();
    expect(layoutsBridge(bridge)).toBe(bridge);
    for (const missing of ['layouts', 'chooseLayout', 'openLayoutEditor', 'onLayoutsChanged'] as const) {
      const partial: Record<string, unknown> = fullBridge();
      partial[missing] = undefined;
      expect(layoutsBridge(partial), missing).toBeNull();
    }
    // Today's page: pip.place alone.
    expect(layoutsBridge({ place: vi.fn() })).toBeNull();
    for (const nothing of [undefined, null, 'pip', 3]) expect(layoutsBridge(nothing)).toBeNull();
  });

  it('without the bridge: the classic box alone, chosen, nothing to edit', () => {
    expect(CLASSIC_ONLY).toEqual({
      options: [{ id: 'slides-big', name: 'Slides big, speaker small' }],
      chosenId: 'slides-big',
      canEdit: false,
      // The classic box's shape alone (the preview's, owner look 11 Dec).
      layouts: [BUILT_IN_PIP_LAYOUTS[0]],
    });
  });

  it('with the bridge: the built-ins, then the operator’s own (never a built-in twice), the chosen one, and Edit layouts…', () => {
    const own = [
      { id: 'own-1', name: 'Placeholder layout', background: '#000000', boxes: [] },
      { id: 'side-by-side', name: 'A stray copy', background: '#000000', boxes: [] },
    ];
    const view = layoutsView({ own, chosenId: 'own-1' });
    expect(view.options.map((o) => [o.id, o.name])).toEqual([
      ['slides-big', 'Slides big, speaker small'],
      ['side-by-side', 'Side by side'],
      ['speaker-big', 'Speaker big, slides small'],
      ['own-1', 'Placeholder layout'],
    ]);
    expect(view.chosenId).toBe('own-1');
    expect(view.canEdit).toBe(true);
    // Only the id and the name reach the window's picker.
    expect(Object.keys(view.options[3] ?? {}).sort()).toEqual(['id', 'name']);
    // A chosen id it does not know (removed meanwhile): the classic box.
    expect(layoutsView({ own: [], chosenId: 'gone' }).chosenId).toBe('slides-big');
  });

  it('shows the corners and sizes for the classic box only (P10: every other layout places its boxes itself)', () => {
    expect(showsPlace('slides-big')).toBe(true);
    expect(showsPlace('side-by-side')).toBe(false);
    expect(showsPlace('own-1')).toBe(false);
  });
});

describe('the seam joined to P10 (the pip/pipl join)', () => {
  it('offers P10’s own built-ins and classic box, never a copy that can drift', () => {
    expect(BUILT_IN_LAYOUT_OPTIONS).toEqual(BUILT_IN_PIP_LAYOUTS.map(({ id, name }) => ({ id, name })));
    expect(CLASSIC_PIP_LAYOUT_ID).toBe(DEFAULT_PIP_LAYOUT_ID);
  });
});
