import type { ReactElement } from 'react';
import { describe, expect, it } from 'vitest';
import { Trash2 } from '../../ui/drawing/icons';
import { rowClass } from '../../ui/lists/ListRow';
import { CARD_UNDER_MOUSE, RowAction } from '../../ui/buttons/RowDelete';

/*
 * The middle column's states in every look (alpha.28 UI pass, P3; audit middle M1, M2, J2). White draws
 * panel, panel-2 and panel-3 in one colour, so a state drawn in panel-2 or panel-3 alone did not show
 * there: a pointed-at row, a marked one, a chosen one. Each state now takes the look's state colours (Depth's
 * --state-*, a mix of the look's own colours), panel-2 or panel-3 only where a window draws no Depth. The slide rows,
 * the slide grid and the editor's canvas are read from their source in tests/rules/look/lists-and-live/middle-look.test.ts; tests/e2e reads
 * what the window draws.
 */

/** A bare panel-2 or panel-3 fill (with or without a state), the colour White cannot tell from its panel. */
const BARE_PANEL_FILL = /(?:^|\s)(?:[a-z-]+:)*bg-panel-[23](?:\s|$)/u;

describe('a list row’s states (audit middle M1, M2)', () => {
  const states = {
    plain: rowClass({}),
    chosen: rowClass({ selected: true }),
    marked: rowClass({ marked: true }),
    drop: rowClass({ dropTarget: true }),
  };

  it('draws every state in the look’s state colours, never a bare panel-2 or panel-3', () => {
    for (const [state, cls] of Object.entries(states)) expect(cls, state).not.toMatch(BARE_PANEL_FILL);
    expect(states.chosen).toContain('bg-(--state-fill,var(--color-panel-3))');
    expect(states.drop).toContain('bg-(--state-fill,var(--color-panel-3))');
    expect(states.marked).toContain('bg-(--state-hover,var(--color-panel-2))');
    expect(states.plain).toContain('hover:bg-(--state-hover,var(--color-panel-2))');
  });

  it('shows a press as a step deeper in every state', () => {
    for (const [state, cls] of Object.entries(states))
      expect(cls, state).toContain('active:bg-(--state-press,var(--color-panel-3))');
  });
});

describe('a deck card’s trash (audit middle J2)', () => {
  /** The class the trash's IconButton gets from a RowAction with these props. */
  const classOf = (shownWith?: string): string => {
    const action = RowAction({
      icon: Trash2,
      label: 'Remove “Placeholder deck” from the playlist',
      chosen: false,
      onPress: () => undefined,
      testId: 'row-delete',
      ...(shownWith === undefined ? {} : { shownWith }),
    }) as ReactElement<{ children: ReactElement<{ className: string }> }>;
    return action.props.children.props.className;
  };

  it('shows only while the card itself is pointed at, never while one of its slides is', () => {
    expect(classOf(CARD_UNDER_MOUSE)).not.toContain('group-hover:visible');
    expect(classOf(CARD_UNDER_MOUSE)).toContain('group-has-[>[data-testid=playlist-item]:hover]:visible');
  });

  it('keeps every other row’s trash showing while its row is pointed at', () => {
    expect(classOf()).toContain('group-hover:visible');
  });
});
