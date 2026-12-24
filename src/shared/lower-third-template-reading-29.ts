import type { SceneRect29, SceneWords29, TemplateScene29 } from './lower-third-template-types-29';
import { shownLines } from './lower-third-words';

export interface TemplateReadingWord29 {
  source: SceneWords29;
  text: string;
  follows: string | null;
  height: number;
}
export interface TemplateReadingGround29 {
  source: SceneRect29;
  follows: string | null;
}
export interface TemplateReadingLayout29 {
  words: readonly TemplateReadingWord29[];
  grounds: readonly TemplateReadingGround29[];
  overset: boolean;
}

/** Native measured heights only. No glyph-width estimate, clock, font or asset factory is used. */
export function templateReadingLayout29(
  scene: TemplateScene29,
  lines: readonly string[],
  measured: ReadonlyMap<string, number> = new Map(),
): TemplateReadingLayout29 | null {
  if (
    ![scene.width, scene.height].every(Number.isFinite) ||
    scene.width <= 0 ||
    scene.height <= 0 ||
    lines.length > 3 ||
    [...measured.values()].some((value) => !Number.isFinite(value) || value < 0)
  )
    return null;
  const text = shownLines(lines);
  if (text.length === 0) return null;
  const nodes = new Map(scene.nodes.map((node) => [node.id, node]));
  if (nodes.size !== scene.nodes.length) return null;
  const sourceWords = scene.nodes
    .filter((node): node is SceneWords29 => node.kind === 'text')
    .sort((a, b) => a.slot - b.slot);
  if (sourceWords.length === 0 || new Set(sourceWords.map((word) => word.slot)).size !== sourceWords.length)
    return null;
  const selected: TemplateReadingWord29[] = [];
  const floors = new Map<string, TemplateReadingGround29>();
  const bases = new Map<string, SceneRect29>();
  let anchor = 0;
  for (let slot = 0; slot < text.length; slot++) {
    let word = sourceWords.find((node) => node.slot === slot),
      follows: string | null = null;
    if (!word) {
      const last = selected.at(-1),
        prior = selected.at(-2);
      if (!last) return null;
      const lastFloor = bases.get(last.source.ground),
        priorFloor = prior ? bases.get(prior.source.ground) : undefined;
      if (!lastFloor) return null;
      const groundId = `native-extra-ground-${String(slot)}`,
        wordId = `native-extra-words-${String(slot)}`;
      if (nodes.has(groundId) || nodes.has(wordId) || floors.has(groundId)) return null;
      const gap = priorFloor
        ? Math.max(0, lastFloor.y - priorFloor.y - priorFloor.height)
        : Math.ceil(last.source.lineHeight / 16) * 4;
      const dy = lastFloor.height + gap;
      const floor = { ...lastFloor, id: groundId, y: lastFloor.y + dy };
      word = { ...last.source, id: wordId, slot: slot as 0 | 1 | 2, ground: groundId, y: last.source.y + dy };
      follows = last.source.id;
      bases.set(groundId, floor);
      floors.set(groundId, { source: { ...floor }, follows });
    } else {
      const floor = nodes.get(word.ground);
      if (floor?.kind !== 'rect' || floor.role !== 'opaque-reading-ground') return null;
      bases.set(floor.id, floor);
      if (!floors.has(floor.id)) floors.set(floor.id, { source: { ...floor }, follows: null });
      anchor = Math.max(anchor, floor.y + floor.height);
    }
    const value = text[slot];
    if (value === undefined) return null;
    selected.push({
      source: { ...word },
      text: value,
      follows,
      height: Math.max(word.height, measured.get(word.id) ?? word.height),
    });
  }
  for (const item of selected) {
    const base = bases.get(item.source.ground),
      ground = floors.get(item.source.ground);
    if (!base || !ground) return null;
    const padding = base.y + base.height - item.source.y - item.source.height;
    const height = Math.max(ground.source.height, item.source.y - base.y + item.height + padding);
    ground.source = { ...ground.source, height };
  }
  const ordered = [...floors.values()].sort((a, b) => a.source.y - b.source.y || a.source.x - b.source.x);
  const shifts = new Map<string, number>();
  for (let i = 0; i < ordered.length; i++) {
    const current = ordered[i];
    if (!current) return null;
    const base = bases.get(current.source.id);
    if (!base) return null;
    let dy = 0;
    for (const previous of ordered.slice(0, i)) {
      const before = bases.get(previous.source.id);
      if (!before) return null;
      if (base.x >= before.x + before.width || base.x + base.width <= before.x) continue;
      const gap = base.y - before.y - before.height;
      // Preserve designed baseline intersections; only growth in a prior disjoint row pushes this row.
      if (gap < 0) continue;
      dy = Math.max(dy, previous.source.y + previous.source.height + gap - base.y);
    }
    shifts.set(base.id, dy);
    current.source = { ...current.source, y: base.y + dy };
  }
  const bottom = Math.max(...ordered.map((item) => item.source.y + item.source.height));
  const lift = Math.max(0, bottom - anchor);
  for (const ground of ordered) ground.source = { ...ground.source, y: ground.source.y - lift };
  for (const word of selected)
    word.source = { ...word.source, y: word.source.y + (shifts.get(word.source.ground) ?? 0) - lift };
  const overset = ordered.some(
    ({ source: floor }) =>
      floor.x < 0 ||
      floor.y < 0 ||
      floor.x + floor.width > scene.width ||
      floor.y + floor.height > scene.height,
  );
  return { words: selected, grounds: ordered, overset };
}
