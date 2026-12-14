import { describe, expect, it } from 'vitest';
import { PRO_TOOL_IDS } from './tool-dock-state';
import { toolChipCaption, toolRailKey, toolRailPartition } from './tool-rail-layout';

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
