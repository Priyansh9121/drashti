import assert from 'node:assert/strict';
import { BASICS_ARRANGEMENTS } from './ui29-basics-contract';
/** Gross room513px / D,O,Q,T549px; the native conditional37px Quick row consumes it. */
/** QA expectations come from BUILD-SPEC0a/1a/2/5/7 and PARITY-PHOTOS, independent of grid calculations. */
export const QA_ARRANGEMENTS = [
  { id: 'console', tools: 'topbar', minimumFlowHeight: 513 },
  { id: 'night', tools: 'rail', minimumFlowHeight: 513 },
  { id: 'daylight', tools: 'grid', minimumFlowHeight: 513 },
  { id: 'mirror', tools: 'topbar', minimumFlowHeight: 549 },
  { id: 'slides-first', tools: 'topbar', minimumFlowHeight: 513 },
  { id: 'studio', tools: 'rail', minimumFlowHeight: 513 },
  { id: 'big-live', tools: 'topbar', minimumFlowHeight: 513 },
  { id: 'cue-list', tools: 'topbar', minimumFlowHeight: 513 },
] as const;
export const QA_COLOURS = [
  { id: 'black', name: 'Black', base: 'dark' },
  { id: 'white', name: 'White', base: 'light' },
] as const;
export const QA_SIZES = [
  { width: 1024, height: 645 },
  { width: 1280, height: 720 },
] as const;
export const QA_MODES = ['pro', 'simple'] as const;
export const QA_DENSITIES = ['saral', 'ek', 'rekha'] as const;
export const QA_SLOTS = [
  'top',
  'left',
  'middle',
  'live',
  'tool',
  'desk',
  'wallpaper',
  'rail',
  'bar',
] as const;
export const QA_FLOW_MEMORY = 'drashti.ui.panel.sabha-flow.open';
export const QA_BASELINE = 'd516cc4d0a39c50de81651aee58fbd55379af1d5';
export type QaArrangement = (typeof QA_ARRANGEMENTS)[number]['id'];
export type QaColour = (typeof QA_COLOURS)[number];
export type QaMode = (typeof QA_MODES)[number];
export interface QaCell {
  arrangement: QaArrangement;
  colour: QaColour;
  width: number;
  height: number;
  mode: QaMode;
}
export interface QaBox {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface QaParityRow {
  id: string;
  feature: string;
  evidence: string;
  owner: string;
}
export interface QaCoverage {
  journey: string;
  rows: readonly string[];
  mode: QaMode;
  assertions: number;
}
export interface QaPositions {
  bar: QaBox;
  clearAll: QaBox;
  wallpaper: QaBox;
  list: QaBox;
  middle: QaBox;
  live: QaBox;
  desk: QaBox;
  preview: QaBox;
  back: QaBox;
  next: QaBox;
  oops: QaBox;
}
export type QaFlowArrangement = (typeof BASICS_ARRANGEMENTS)[number];
export interface QaFlowColumnRoom {
  column: number;
  quickRow: number;
  pinCount: number;
}
export interface QaFlowRoom extends QaFlowColumnRoom {
  list: number;
  page: number;
  pinnedCut: readonly string[];
}

export function matrixCells(): QaCell[] {
  return QA_ARRANGEMENTS.flatMap(({ id: arrangement }) =>
    QA_COLOURS.flatMap((colour) =>
      QA_SIZES.flatMap((size) => QA_MODES.map((mode) => ({ arrangement, colour, ...size, mode }))),
    ),
  );
}
export function parityRows(markdown: string): QaParityRow[] {
  const found = new Set<string>();
  return markdown
    .split('\n')
    .filter((line) => /^\| P\d{4} \|/u.test(line))
    .map((line) => {
      const cells = line.split(' | ');
      assert.equal(cells.length, 12, 'inventory must retain all eight arrangement columns');
      const id = cells[0]?.slice(2);
      assert(id && !found.has(id), `duplicate inventory id: ${id ?? ''}`);
      found.add(id);
      const [feature, evidence, owner] = cells.slice(1, 4);
      assert(feature && evidence && owner, `${id}: incomplete source evidence`);
      return { id, feature, evidence, owner };
    });
}
export function coverageFaults(
  rows: readonly QaParityRow[],
  coverage: readonly QaCoverage[],
  mode: QaMode,
): string[] {
  const expected = new Set(rows.map((row) => row.id));
  const seen = new Set<string>();
  const faults: string[] = [];
  for (const entry of coverage) {
    if (entry.mode !== mode) continue;
    if (!Number.isInteger(entry.assertions) || entry.assertions < 1) {
      faults.push(`${entry.journey}: no executed assertions`);
      continue;
    }
    for (const id of entry.rows) {
      if (!expected.has(id)) faults.push(`${id}: not in alpha.28 inventory`);
      else seen.add(id);
    }
  }
  for (const id of expected) if (!seen.has(id)) faults.push(`${id}: no runtime journey`);
  return faults;
}
export function flowColumnFaults(id: QaFlowArrangement, room: QaFlowColumnRoom): string[] {
  assert(
    BASICS_ARRANGEMENTS.some((arrangement) => arrangement === id),
    'approved arrangement required',
  );
  const gross = ['mirror', 'stage-cues', 'cross-desk', 'paired-bays'].includes(id) ? 549 : 513;
  const faults: string[] = [];
  const measuredPins = Number.isInteger(room.pinCount) && room.pinCount >= 0;
  if (!measuredPins) faults.push('Quick bar: unmeasured pin count');
  const expectedQuick = measuredPins && room.pinCount > 0 ? 37 : 0;
  const measuredQuick = Number.isFinite(room.quickRow) && room.quickRow === expectedQuick;
  if (!measuredQuick) faults.push(`Quick bar: expected${expectedQuick}px for measured pins`);
  // Missing/oversized/inconsistent evidence never earns extra room.
  const minimum = gross - (measuredPins && measuredQuick ? room.quickRow : 0);
  if (!Number.isFinite(room.column) || room.column < minimum) faults.push(`column: below${minimum}px`);
  return faults;
}
export function flowRoomFaults(id: QaFlowArrangement, room: QaFlowRoom): string[] {
  const faults = flowColumnFaults(id, room);
  if (!Number.isFinite(room.list) || room.list < 96) faults.push('read list: below96px');
  if (!Number.isFinite(room.page) || room.page < 192) faults.push('PDF page: below192px');
  for (const part of room.pinnedCut) faults.push(`pinned clipped: ${part}`);
  return faults;
}
export function positionFaults(
  id: QaArrangement,
  size: { width: number; height: number },
  parts: QaPositions,
): string[] {
  const faults: string[] = [];
  const end = (b: QaBox) => b.y + b.height;
  const right = (b: QaBox) => b.x + b.width;
  const near = (a: number, b: number) => Math.abs(a - b) <= 0.5;
  for (const name of Object.keys(parts) as (keyof QaPositions)[]) {
    const b = parts[name];
    if (
      ![b.x, b.y, b.width, b.height].every(Number.isFinite) ||
      b.width <= 0 ||
      b.height <= 0 ||
      b.x < -0.5 ||
      b.y < -0.5 ||
      right(b) > size.width + 0.5 ||
      end(b) > size.height + 0.5
    )
      faults.push(`${name}: outside viewport`);
  }
  if (parts.bar.height !== 42 || !near(end(parts.bar), size.height)) faults.push('bar: bottom42px');
  if (
    parts.clearAll.y < parts.bar.y ||
    end(parts.clearAll) > end(parts.bar) ||
    parts.clearAll.x < parts.bar.x ||
    right(parts.clearAll) > right(parts.bar)
  )
    faults.push('Clear all: outside bottom strip');
  if (parts.wallpaper.height !== 36 || !near(end(parts.wallpaper), parts.bar.y))
    faults.push('Wallpaper:36px immediately above bottom strip');
  if (parts.clearAll.x < parts.wallpaper.x - 0.5 || right(parts.clearAll) > right(parts.wallpaper) + 0.5)
    faults.push('Wallpaper: above first-column Clear all');
  if (parts.desk.height !== 116 || parts.desk.width < 250) faults.push('Sound: fixed116px/min250px');
  if (!near(end(parts.desk), id === 'mirror' ? parts.wallpaper.y : parts.bar.y))
    faults.push('Sound: column foot');
  for (const name of ['back', 'next', 'oops'] as const)
    if (parts[name].y < end(parts.preview) - 0.5 || end(parts[name]) > parts.bar.y + 0.5)
      faults.push(`${name}: below LIVE`);
  if (right(parts.back) > parts.next.x + 0.5 || right(parts.next) > parts.oops.x + 0.5)
    faults.push('Back/Next/Oops: order');
  if (id === 'mirror' ? parts.list.x < right(parts.middle) - 0.5 : right(parts.list) > parts.middle.x + 0.5)
    faults.push('list: wrong side of slides');
  if (id === 'studio' || id === 'big-live') {
    if (parts.desk.x < right(parts.live) - 0.5) faults.push('Sound: side column');
  } else if (parts.desk.x < parts.live.x - 0.5 || right(parts.desk) > right(parts.live) + 0.5)
    faults.push('Sound: LIVE column');
  return faults;
}
