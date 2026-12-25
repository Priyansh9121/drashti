import type { Size } from '../../../../../shared/screens/scaling';
import type { TransitionReworkPaint } from './transition-rework-types';
import {
  reworkWordAlpha,
  reworkWordCue,
  reworkWordRootCue,
  type ReworkWordCue,
} from './transition-rework-word-entry';
const selector = '[data-rework-word], [data-rework-line]';
interface Layout {
  kind: TransitionReworkPaint['kind'];
  text: string | null;
  width: number;
  height: number;
  units: { node: HTMLElement; cue: ReworkWordCue }[];
}
const layouts = new WeakMap<HTMLElement, Layout>();
export function invalidateReworkWordLayout(root: HTMLElement | null): void {
  if (root) layouts.delete(root);
}
function layout(root: HTMLElement, frame: TransitionReworkPaint, size: Size): Layout | null {
  const old = layouts.get(root),
    text = root.textContent;
  if (old?.kind === frame.kind && old.text === text && old.width === size.width && old.height === size.height)
    return old;
  const nodes = [...root.querySelectorAll<HTMLElement>(selector)];
  if (!nodes.length) return null;
  const boxes = nodes
    .map((node, index) => ({ node, index, rect: node.getBoundingClientRect() }))
    .filter(
      ({ rect }) =>
        [rect.left, rect.top, rect.width, rect.height].every(Number.isFinite) &&
        rect.width > 0 &&
        rect.height > 0,
    );
  if (!boxes.length) return null;
  const { left, right, top, bottom } = boxes.reduce(
    (bounds, { rect }) => ({
      left: Math.min(bounds.left, rect.left),
      right: Math.max(bounds.right, rect.right),
      top: Math.min(bounds.top, rect.top),
      bottom: Math.max(bounds.bottom, rect.bottom),
    }),
    { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity },
  );
  const rows: { centre: number; height: number; left: number; right: number; nodes: Set<HTMLElement> }[] = [];
  for (const { node, rect } of [...boxes].sort(
    (a, b) => a.rect.top - b.rect.top || a.rect.left - b.rect.left,
  )) {
    const centre = rect.top + rect.height / 2;
    let row = rows.find(
      (candidate) => Math.abs(candidate.centre - centre) <= Math.min(candidate.height, rect.height) * 0.45,
    );
    if (!row) {
      row = { centre, height: rect.height, left: rect.left, right: rect.right, nodes: new Set() };
      rows.push(row);
    }
    row.left = Math.min(row.left, rect.left);
    row.right = Math.max(row.right, rect.right);
    row.nodes.add(node);
  }
  rows.sort((a, b) => a.centre - b.centre);
  const units = boxes.map(({ node, index, rect }) => {
    const rowIndex = rows.findIndex((row) => row.nodes.has(node)),
      row = rows[rowIndex];
    const cx = rect.left + rect.width / 2,
      cy = rect.top + rect.height / 2;
    return {
      node,
      cue: reworkWordCue(frame.kind, {
        index,
        x: (cx - left) / Math.max(1, right - left),
        y: (cy - top) / Math.max(1, bottom - top),
        row: Math.max(0, rowIndex),
        rows: rows.length,
        lineX: row ? (cx - row.left) / Math.max(1, row.right - row.left) : 0.5,
      }),
    };
  });
  const result = { kind: frame.kind, text, width: size.width, height: size.height, units };
  layouts.set(root, result);
  return result;
}
/** Existing native layout and show clock only. No word translate, clipping, glyph replacement or scheduler. */
export function paintReworkWordEntries(
  root: HTMLElement | null,
  frame: TransitionReworkPaint,
  size: Size,
): boolean {
  if (!root) return false;
  const measured = layout(root, frame, size);
  if (!measured) return false;
  const alphas = measured.units.map(({ cue }) => reworkWordAlpha(cue, frame.wordProgress));
  // The parent also carries native dynamic text without markers. Normalize children so opacity is applied exactly once.
  const envelope = alphas.reduce(
    (maximum, alpha) => Math.max(maximum, alpha),
    reworkWordAlpha(reworkWordRootCue(frame.kind), frame.wordProgress),
  );
  root.style.opacity = String(envelope);
  measured.units.forEach(({ node }, index) => {
    node.style.opacity = String(envelope > 0 ? (alphas[index] ?? 0) / envelope : 0);
  });
  return true;
}
export function restoreReworkWordEntries(root: HTMLElement | null): void {
  if (!root) return;
  for (const unit of root.querySelectorAll<HTMLElement>(selector)) unit.style.opacity = '1';
}
