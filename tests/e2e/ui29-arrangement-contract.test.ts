import { describe, expect, it } from 'vitest';
import {
  QA_ARRANGEMENTS,
  QA_COLOURS,
  QA_FLOW_MEMORY,
  QA_SIZES,
  coverageFaults,
  flowRoomFaults,
  matrixCells,
  parityRows,
  positionFaults,
  type QaPositions,
} from './ui29-arrangement-contract';

const row =
  '| P0004 | Audio More / A-B | markers/PlayingBars.tsx:175; disabled=a \\|\\| b | 9 live + 10 sound | — | — | — | — | — | — | — | — |';
const rows = [
  {
    id: 'P0004',
    feature: 'Audio More / A-B',
    evidence: 'markers/PlayingBars.tsx:175; disabled=a \\|\\| b',
    owner: '9 live + 10 sound',
  },
];
const consoleParts = (): QaPositions => ({
  bar: { x: 0, y: 603, width: 1024, height: 42 },
  clearAll: { x: 6, y: 607, width: 212, height: 32 },
  wallpaper: { x: 0, y: 567, width: 224, height: 36 },
  list: { x: 0, y: 54, width: 224, height: 513 },
  middle: { x: 224, y: 54, width: 500, height: 549 },
  live: { x: 724, y: 54, width: 300, height: 433 },
  desk: { x: 724, y: 487, width: 300, height: 116 },
  preview: { x: 734, y: 80, width: 280, height: 158 },
  back: { x: 734, y: 260, width: 75, height: 30 },
  next: { x: 815, y: 260, width: 130, height: 30 },
  oops: { x: 951, y: 260, width: 65, height: 30 },
});
describe('QA matrix and feature-evidence guards', () => {
  it('registers every A-H x Black/White x CI/owner size x Pro/Simple cell once', () => {
    const cells = matrixCells();
    expect(cells).toHaveLength(64);
    expect(new Set(cells.map((c) => JSON.stringify(c))).size).toBe(64);
    for (const a of QA_ARRANGEMENTS)
      for (const colour of QA_COLOURS)
        for (const size of QA_SIZES)
          for (const mode of ['pro', 'simple'])
            expect(
              cells.filter(
                (c) =>
                  c.arrangement === a.id &&
                  c.colour.id === colour.id &&
                  c.width === size.width &&
                  c.height === size.height &&
                  c.mode === mode,
              ),
            ).toHaveLength(1);
  });
  it('keeps the binding F far-right rail and the original flow memory key', () => {
    expect(QA_ARRANGEMENTS.find((a) => a.id === 'studio')?.tools).toBe('rail');
    expect(QA_FLOW_MEMORY).toBe('drashti.ui.panel.sabha-flow.open');
  });
  it('retains exact baseline evidence and escaped pipes when reading inventory rows', () => {
    expect(parityRows('# title\n' + row)).toEqual(rows);
  });
  it('rejects duplicate inventory ids instead of silently losing a feature', () => {
    expect(() => parityRows(row + '\n' + row)).toThrow(/duplicate/iu);
  });
  it('rejects a damaged eight-arrangement table', () => {
    expect(() => parityRows('| P0004 | feature | source | owner | — |')).toThrow(/eight/iu);
  });
  it('never counts an unmapped inventory row as runtime PASS', () => {
    expect(coverageFaults(rows, [], 'pro')).toContain('P0004: no runtime journey');
  });
  it('requires real executed assertions, not an empty journey or the other mode', () => {
    expect(
      coverageFaults(rows, [{ journey: 'audio', rows: ['P0004'], mode: 'pro', assertions: 0 }], 'pro'),
    ).toContain('audio: no executed assertions');
    expect(
      coverageFaults(rows, [{ journey: 'audio', rows: ['P0004'], mode: 'simple', assertions: 4 }], 'pro'),
    ).toContain('P0004: no runtime journey');
  });
  it('rejects claims for unknown inventory ids', () => {
    expect(
      coverageFaults(rows, [{ journey: 'audio', rows: ['P9999'], mode: 'pro', assertions: 1 }], 'pro'),
    ).toContain('P9999: not in alpha.28 inventory');
  });
  it('accepts a covered row only after a real journey supplies assertions in the same mode', () => {
    expect(
      coverageFaults(rows, [{ journey: 'audio', rows: ['P0004'], mode: 'pro', assertions: 4 }], 'pro'),
    ).toEqual([]);
  });
});
describe('fixed placement and flow-floor guards', () => {
  it('accepts the independently specified Console geometry', () => {
    expect(positionFaults('console', QA_SIZES[0], consoleParts())).toEqual([]);
  });
  it.each([
    'bar',
    'clearAll',
    'wallpaper',
    'list',
    'middle',
    'live',
    'desk',
    'preview',
    'back',
    'next',
    'oops',
  ] as const)('rejects %s outside the viewport', (part) => {
    const p = consoleParts();
    p[part].x = -4;
    expect(positionFaults('console', QA_SIZES[0], p)).toContain(`${part}: outside viewport`);
  });
  it('requires the actual 116px/min250 desk and bottom-only 42px clears', () => {
    const p = consoleParts();
    p.desk.height = 115;
    p.desk.width = 249;
    p.bar.height = 41;
    p.clearAll.y = 560;
    const f = positionFaults('console', QA_SIZES[0], p);
    expect(f).toContain('Sound: fixed116px/min250px');
    expect(f).toContain('bar: bottom42px');
    expect(f).toContain('Clear all: outside bottom strip');
  });
  it('rejects a wallpaper row moved away from the first-column clears', () => {
    const p = consoleParts();
    p.wallpaper.x = 300;
    expect(positionFaults('console', QA_SIZES[0], p)).toContain('Wallpaper: above first-column Clear all');
  });
  it('rejects show controls above LIVE or in another order', () => {
    const p = consoleParts();
    p.back.y = 55;
    p.next.x = 730;
    const f = positionFaults('console', QA_SIZES[0], p);
    expect(f).toContain('back: below LIVE');
    expect(f).toContain('Back/Next/Oops: order');
  });
  it.each(QA_ARRANGEMENTS)(
    '$id keeps its exact minimum column room and original 96/192 reading floors',
    (a) => {
      expect(
        flowRoomFaults(a.id, {
          column: a.minimumFlowHeight,
          quickRow: 0,
          pinCount: 0,
          list: 96,
          page: 192,
          pinnedCut: [],
        }),
      ).toEqual([]);
      const f = flowRoomFaults(a.id, {
        column: a.minimumFlowHeight - 1,
        quickRow: 0,
        pinCount: 0,
        list: 95.9,
        page: 191.9,
        pinnedCut: ['flow-next'],
      });
      expect(f).toContain(`column: below${a.minimumFlowHeight}px`);
      expect(f).toContain('read list: below96px');
      expect(f).toContain('PDF page: below192px');
      expect(f).toContain('pinned clipped: flow-next');
    },
  );
});

describe('Main final 54px-header budget from BUILD-SPEC1a 14Dec12:4x', () => {
  it('accepts exactly513px in every non-mirrored layout and requires549px only in D', () => {
    for (const id of [
      'console',
      'night',
      'daylight',
      'slides-first',
      'studio',
      'big-live',
      'cue-list',
    ] as const) {
      const room = { quickRow: 0, pinCount: 0, list: 96, page: 192, pinnedCut: [] };
      expect(flowRoomFaults(id, { column: 513, ...room })).toEqual([]);
      expect(flowRoomFaults(id, { column: 512, ...room })).toContain('column: below513px');
    }
    expect(
      flowRoomFaults('mirror', { column: 548, quickRow: 0, pinCount: 0, list: 96, page: 192, pinnedCut: [] }),
    ).toContain('column: below549px');
  });
});
