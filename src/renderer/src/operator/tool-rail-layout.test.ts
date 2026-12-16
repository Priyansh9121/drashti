import { describe, expect, it } from 'vitest';
import { PRO_TOOL_IDS } from './tool-dock-state';
import {
  pointerMarkStays,
  toolbarTakes,
  toolChipCaption,
  toolRailKey,
  toolRailPartition,
} from './tool-rail-layout';

describe('canonical tool rail layout decisions', () => {
  it.each([
    ['stage', 'Stage'],
    ['lower-thirds', 'Lower 3rds'],
    ['video-inputs', 'Video in'],
    ['qr-code', 'QR'],
    ['midi', 'MIDI'],
    ['osc', 'OSC'],
  ] as const)('uses the approved short %s chip caption inside the fixed header row', (id, caption) => {
    expect(toolChipCaption(id)).toBe(caption);
  });
  it('folds only QR, MIDI and OSC in compact topbar, keeping exact eligible order and input unchanged', () => {
    const eligible = Object.freeze([...PRO_TOOL_IDS]);
    const result = toolRailPartition(eligible, 'topbar', true);
    expect(result.overflow).toEqual(['qr-code', 'midi', 'osc']);
    expect(result.visible).toEqual(eligible.filter((id) => !result.overflow.includes(id)));
    expect(eligible).toEqual(PRO_TOOL_IDS);
  });
  it('does not invent absent tools in the overflow', () => {
    expect(toolRailPartition(['audio', 'osc'], 'topbar', true)).toEqual({
      visible: ['audio'],
      overflow: ['osc'],
    });
  });
  it.each(['rail', 'grid', 'topbar'] as const)(
    'keeps every tool in the expanded %s renderer',
    (placement) => {
      expect(toolRailPartition(PRO_TOOL_IDS, placement, false)).toEqual({
        visible: PRO_TOOL_IDS,
        overflow: [],
      });
    },
  );
  it.each(['rail', 'grid'] as const)('never folds %s even when the window is compact', (placement) => {
    expect(toolRailPartition(PRO_TOOL_IDS, placement, true)).toEqual({ visible: PRO_TOOL_IDS, overflow: [] });
  });
  it.each([
    ['ArrowLeft', 'ArrowUp'],
    ['ArrowRight', 'ArrowDown'],
    ['ArrowUp', 'ArrowUp'],
    ['ArrowDown', 'ArrowDown'],
    ['Home', 'Home'],
    ['End', 'End'],
    [' ', null],
    ['Escape', null],
  ] as const)('normalizes %s without a show command', (key, expected) => {
    expect(toolRailKey(key)).toBe(expected);
  });
});

/*
 * K31 (bh-opui, 17 Dec; the K22 and K25 class): alpha.29's tools toolbar took ← and → too (toolRailKey), so a tool
 * clicked mid-sabha kept them, and → was no longer Next slide as it was in alpha.28. A tool a pointer focused leaves
 * them to the show until the keyboard leaves it; reached by Tab, the toolbar roves with them. ↑, ↓, Home and End as
 * before.
 */
describe('the tools toolbar leaves ← and → to the show after a click (K31)', () => {
  it('a pointer-focused tool leaves ← and → to the window; reached by Tab they rove; ↑, ↓, Home and End stay', () => {
    for (const key of ['ArrowLeft', 'ArrowRight']) {
      expect(toolbarTakes(key, true), `${key} after a click`).toBe(false);
      expect(toolbarTakes(key, false), `${key} reached by Tab`).toBe(true);
    }
    for (const key of ['ArrowUp', 'ArrowDown', 'Home', 'End']) {
      expect(toolbarTakes(key, true), `${key} after a click`).toBe(true);
      expect(toolbarTakes(key, false), `${key} reached by Tab`).toBe(true);
    }
  });
  it('the click mark stays as the window loses the focus or a dialog takes it, and goes elsewhere in the window', () => {
    const within = (part: string) => ({
      closest: (selector: string) => (selector.split(', ').includes(part) ? {} : null),
    });
    const inDialog = within('[aria-modal="true"]');
    const inMenu = within('[role="menu"]');
    const elsewhere = { closest: () => null };
    expect(pointerMarkStays(elsewhere, false), 'Cmd+Tab away').toBe(true);
    expect(pointerMarkStays(null, false), 'Cmd+Tab away, nothing focused').toBe(true);
    expect(pointerMarkStays(inDialog, true), 'into the keys sheet').toBe(true);
    expect(pointerMarkStays(inMenu, true), 'into More’s menu').toBe(true);
    expect(pointerMarkStays(elsewhere, true), 'Tab or a click elsewhere').toBe(false);
    expect(pointerMarkStays(null, true), 'a click on nothing focusable').toBe(false);
  });
});
