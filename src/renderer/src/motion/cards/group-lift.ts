import { consolePointerEnabled30 } from '../console/console-pointer-bindings';
import { followShow31 } from '../showpieces/show-asked';
import { flourish31 } from '../showpieces/showpiece';
import './group-lift.css';

/*
 * People, phones or screens that stand together (alpha.31, the owner's twenty, 8): the one pointed at rises and its
 * neighbours step aside, less the further off they stand. `data-group-lift31` on what holds them; each child is one, or,
 * where a row has buttons, what is marked `data-lift-face31` in it moves and the buttons keep their place.
 *
 * Which one is pointed at is read from where they stand at rest, so one that has risen from under the pointer does not
 * fall and rise again. While something is live they all stand still, as every showpiece does (motion/showpieces/showpiece.ts).
 */
export const GROUP_LIFT31 = { rise: 9, aside: [0, 12, 6, 2], ms: 200 } as const;

export interface Stood31 {
  left: number;
  top: number;
  width: number;
  height: number;
}
const middle = (r: Stood31) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
const tenth = (n: number) => Math.round(n * 10) / 10 + 0;

/** Where each one goes, with `on` pointed at: up, or straight away from it by how many places off it stands. */
export function groupPlaces31(all: readonly Stood31[], on: number): { x: number; y: number }[] {
  const from = all[on];
  if (!from) return all.map(() => ({ x: 0, y: 0 }));
  const centre = middle(from);
  const away = all.map((r) => {
    const m = middle(r);
    return { x: m.x - centre.x, y: m.y - centre.y, far: Math.hypot(m.x - centre.x, m.y - centre.y) };
  });
  const nearest = Math.min(...away.filter((_, i) => i !== on).map((a) => a.far));
  return away.map((a, i) => {
    if (i === on) return { x: 0, y: -GROUP_LIFT31.rise };
    const by = GROUP_LIFT31.aside[Math.round(a.far / Math.max(1, nearest))] ?? 0;
    return { x: tenth((a.x / Math.max(1, a.far)) * by), y: tenth((a.y / Math.max(1, a.far)) * by) };
  });
}

/** A step as far as the row has room for it: words that move in their own row never cross its edge (1 px of line). */
export function keptInRow31(
  step: { x: number; y: number },
  face: Stood31,
  row: Stood31,
): { x: number; y: number } {
  const kept = (by: number, before: number, after: number) =>
    Math.max(-Math.max(0, before - 1), Math.min(Math.max(0, after - 1), by)) + 0;
  return {
    x: kept(step.x, face.left - row.left, row.left + row.width - face.left - face.width),
    y: kept(step.y, face.top - row.top, row.top + row.height - face.top - face.height),
  };
}

const GROUP = '[data-group-lift31]';
const FACE = '[data-lift-face31]';

export function installGroupLift31(doc: Document): () => void {
  const win = doc.defaultView;
  if (!win) return () => undefined;
  let group: HTMLElement | null = null;
  /** `whole`: it moves itself, and not what is in it. */
  let members: { faces: { node: HTMLElement; at: DOMRect }[]; at: DOMRect; whole: boolean }[] = [];
  let on = -1;
  const moved = new Set<HTMLElement>();

  const rest = (node: HTMLElement) => {
    node.style.removeProperty('translate');
    node.removeAttribute('data-stepped31');
    moved.delete(node);
  };
  const letGo = (now = false) => {
    group = null;
    members = [];
    on = -1;
    for (const node of [...moved]) {
      if (now) {
        rest(node);
        continue;
      }
      node.style.translate = '0px';
      void Promise.allSettled(node.getAnimations().map((a) => a.finished)).then(() => {
        if (node.style.translate === '0px') rest(node);
      });
    }
  };
  /** Where it stands: one still on its way back from before, not where it is drawn. */
  const stands = (node: HTMLElement) => {
    const at = node.getBoundingClientRect();
    const [x = 0, y = 0] = win.getComputedStyle(node).translate.split(' ').map(Number.parseFloat);
    return new win.DOMRect(at.x - (x || 0), at.y - (y || 0), at.width, at.height);
  };
  const take = (next: HTMLElement) => {
    letGo();
    group = next;
    members = [...next.children]
      .filter((child): child is HTMLElement => child instanceof win.HTMLElement && child.offsetHeight > 0)
      .map((child) => {
        const inner = [...child.querySelectorAll<HTMLElement>(FACE)];
        return {
          faces: (inner.length > 0 ? inner : [child]).map((node) => ({ node, at: stands(node) })),
          at: stands(child),
          whole: inner.length === 0,
        };
      });
  };
  const pointed = (event: PointerEvent) => {
    const target = event.target instanceof win.Element ? event.target : null;
    const next = target?.closest<HTMLElement>(GROUP) ?? null;
    if (next === null && group === null) return;
    const may = consolePointerEnabled30(doc) && flourish31();
    if (!next || event.pointerType !== 'mouse' || event.buttons !== 0 || !may) {
      letGo();
      return;
    }
    if (next !== group) take(next);
    if (members.length < 2) return;
    const { clientX: x, clientY: y } = event;
    const now = members.findIndex(({ at }) => x >= at.left && x <= at.right && y >= at.top && y <= at.bottom);
    // Between two of them the last one keeps its place; the group's own edge lets go (pointerout).
    if (now === -1 || now === on) return;
    on = now;
    const places = groupPlaces31(
      members.map((m) => m.at),
      on,
    );
    members.forEach(({ faces, at: row, whole }, i) => {
      for (const { node, at } of faces) {
        const step = places[i] ?? { x: 0, y: 0 };
        const { x: left, y: up } = whole ? step : keptInRow31(step, at, row);
        if (!moved.has(node)) {
          if (left === 0 && up === 0) continue;
          node.style.translate = '0px';
          node.getBoundingClientRect();
          node.setAttribute('data-stepped31', '');
          moved.add(node);
        }
        node.style.translate = `${String(left)}px ${String(up)}px`;
      }
    });
  };
  const out = (event: PointerEvent) => {
    const to = event.relatedTarget;
    if (group && (!(to instanceof win.Node) || !group.contains(to))) letGo();
  };
  const stop = () => {
    letGo(true);
  };
  const watching = new win.MutationObserver(() => {
    if (!consolePointerEnabled30(doc)) stop();
  });
  watching.observe(doc.documentElement, {
    attributes: true,
    attributeFilter: ['data-console-motion30', 'data-console-pointer30', 'data-arrangement'],
  });
  const stopShow = followShow31(() => {
    if (group && !flourish31()) letGo();
  });
  const passive = { capture: true, passive: true } as const;
  doc.addEventListener('pointermove', pointed, passive);
  doc.addEventListener('pointerout', out, passive);
  doc.addEventListener('scroll', stop, passive);
  win.addEventListener('blur', stop);
  win.addEventListener('resize', stop);
  return () => {
    stop();
    watching.disconnect();
    stopShow();
    doc.removeEventListener('pointermove', pointed, true);
    doc.removeEventListener('pointerout', out, true);
    doc.removeEventListener('scroll', stop, true);
    win.removeEventListener('blur', stop);
    win.removeEventListener('resize', stop);
  };
}
