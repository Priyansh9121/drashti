import { describe, expect, it } from 'vitest';
import { EDGE_FADE_PX, reachDelta31, revealDelta, toolGridPlace, toolGridVars } from './tool-accordion';

/*
 * A tool's panel right under its own button (the owner, 11 Dec 2026: "Right under its button (Recommended)"): the rows
 * the toolbar spans and the drawer's row, two a row and one a row, and how far an opened tool's box scrolls.
 */

describe('the Tools grid’s rows', () => {
  it('puts the panel in the row after its button’s, and the toolbar over the buttons’ rows and that room', () => {
    // Ten Pro tools, two a row: five rows.
    expect(toolGridPlace(10, 0, 2)).toEqual({ span: 6, panelRow: 2 });
    expect(toolGridPlace(10, 1, 2)).toEqual({ span: 6, panelRow: 2 });
    expect(toolGridPlace(10, 4, 2)).toEqual({ span: 6, panelRow: 4 });
    expect(toolGridPlace(10, 9, 2)).toEqual({ span: 6, panelRow: 6 });
    // One a row: ten rows.
    expect(toolGridPlace(10, 0, 1)).toEqual({ span: 11, panelRow: 2 });
    expect(toolGridPlace(10, 4, 1)).toEqual({ span: 11, panelRow: 6 });
    expect(toolGridPlace(10, 9, 1)).toEqual({ span: 11, panelRow: 11 });
    // Simple Mode's three (Audio and two chosen), two a row: the last alone in its row.
    expect(toolGridPlace(3, 2, 2)).toEqual({ span: 3, panelRow: 3 });
  });

  it('with none open, the toolbar over the buttons’ rows alone and the line in the row after the last', () => {
    expect(toolGridPlace(10, -1, 2)).toEqual({ span: 5, panelRow: 6 });
    expect(toolGridPlace(10, -1, 1)).toEqual({ span: 10, panelRow: 11 });
    expect(toolGridPlace(1, -1, 2)).toEqual({ span: 1, panelRow: 2 });
    // A tool not in the list is none open.
    expect(toolGridPlace(10, 10, 2)).toEqual({ span: 5, panelRow: 6 });
  });

  it('gives both as the grid’s variables', () => {
    expect(toolGridVars(10, 4)).toEqual({
      '--tools-row-2': 4,
      '--tools-span-2': 6,
      '--tools-row-1': 6,
      '--tools-span-1': 11,
    });
  });
});

describe('an opened tool brought into view', () => {
  const box = { top: 100, bottom: 400 };
  it('scrolls nothing when its button and panel are in view', () => {
    expect(revealDelta({ top: 120, bottom: 390 }, box)).toBe(0);
  });
  it('scrolls down to show its panel whole, never past its button', () => {
    expect(revealDelta({ top: 300, bottom: 500 }, box)).toBe(100);
    // Taller than the box: its button at the box's top.
    expect(revealDelta({ top: 300, bottom: 900 }, box)).toBe(200);
  });
  it('scrolls up to its button when it is above the box', () => {
    expect(revealDelta({ top: 60, bottom: 200 }, box)).toBe(-40);
  });
});

it('a tool opens with what it is opened for in sight, clear of its box’s faded edges where there is room', () => {
  // In sight already, whole and clear: nothing scrolls.
  expect(reachDelta31({ top: 90, bottom: 164 }, { top: 0, bottom: 200 })).toBe(0);
  // Under the foot: brought up, clear of the fade.
  expect(reachDelta31({ top: 190, bottom: 264 }, { top: 0, bottom: 200 })).toBe(264 + EDGE_FADE_PX - 200);
  // Messages at 1280 × 720: a room of about 100 px for 74, so 13 over them and 13 under.
  expect(reachDelta31({ top: 98, bottom: 172 }, { top: 0, bottom: 100 })).toBe(85);
  // A room smaller than they are: from their top, which is filled in first.
  expect(reachDelta31({ top: 98, bottom: 172 }, { top: 0, bottom: 60 })).toBe(98);
  // Never up.
  expect(reachDelta31({ top: -40, bottom: 34 }, { top: 0, bottom: 200 })).toBe(0);
});
