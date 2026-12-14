import { describe, expect, it } from 'vitest';
import { BASICS_ARRANGEMENTS } from './ui29-basics-contract';
import { flowRoomFaults } from './ui29-arrangement-contract';

// Main's corrected gross/net ruling: the original conditional37px Quick row consumes column room.
// These are independent QA expectations, not copied product grid calculations or measured App results.
const budgets = BASICS_ARRANGEMENTS.map((id) => ({
  id,
  gross: (['mirror', 'stage-cues', 'cross-desk', 'paired-bays'] as readonly string[]).includes(id)
    ? 549
    : 513,
}));

describe('all20 native flow budgets preserve the original reading/pinned limits', () => {
  it.each(budgets)('$id retains gross room without pins', ({ id, gross }) => {
    const room = { column: gross, quickRow: 0, pinCount: 0, list: 96, page: 192, pinnedCut: [] };
    expect(flowRoomFaults(id, room)).toEqual([]);
    expect(flowRoomFaults(id, { ...room, column: gross - 1 })).toContain(`column: below${gross}px`);
  });

  it.each(budgets)('$id deducts only the actual37px row and keeps96/192/whole pinned', ({ id, gross }) => {
    const net = gross - 37;
    const room = { column: net, quickRow: 37, pinCount: 2, list: 96, page: 192, pinnedCut: [] };
    expect(flowRoomFaults(id, room)).toEqual([]);
    const faults = flowRoomFaults(id, {
      ...room,
      column: net - 1,
      list: 95.9,
      page: 191.9,
      pinnedCut: ['flow-next'],
    });
    expect(faults).toContain(`column: below${net}px`);
    expect(faults).toContain('read list: below96px');
    expect(faults).toContain('PDF page: below192px');
    expect(faults).toContain('pinned clipped: flow-next');
  });

  it.each([
    { quickRow: Number.NaN, pinCount: 2 },
    { quickRow: Number.POSITIVE_INFINITY, pinCount: 2 },
    { quickRow: -1, pinCount: 2 },
    { quickRow: 38, pinCount: 2 },
    { quickRow: 36, pinCount: 2 },
    { quickRow: 0, pinCount: 2 },
    { quickRow: 37, pinCount: 0 },
    { quickRow: 37, pinCount: -1 },
    { quickRow: 37, pinCount: 0.5 },
    { quickRow: 37, pinCount: Number.NaN },
  ])('rejects unmeasured or inconsistent Quick-row evidence %#', (quick) => {
    expect(
      flowRoomFaults('console', { column: 513, list: 96, page: 192, pinnedCut: [], ...quick }).length,
    ).toBeGreaterThan(0);
  });
});
