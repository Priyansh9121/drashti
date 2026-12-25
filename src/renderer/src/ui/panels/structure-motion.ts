import { consoleLayout30 } from '../../motion/console/console-pointer-bindings';
import { consoleFlipRows30, consoleRowTops30 } from '../../motion/console/console-row-flip';
import { beginConsoleNativeDrag30, type NativeDragGesture30 } from '../../motion/console/console-native-drag';
import { useLayoutEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import type { FoldMove } from './fold';
import { clipInside, newMotionNow, whenArrived } from './fold';
import {
  animateMotion,
  duration,
  easing,
  leave,
  motionTargetSafe,
  motionOff,
  rowTops,
  settleRow,
  slideRows,
} from '../movement/motion';

/**
 * Hover can still describe the previous layout during a React layout effect. In particular, removing the
 * Library button raises the sheet's container under a stationary pointer. Keep the physical point so its
 * final box can be checked before paint, without waiting for another pointer event or rendering frame.
 */
export function trackStructuralPointer(target: EventTarget): {
  over: (box: { left: number; right: number; top: number; bottom: number }) => boolean;
  stop: () => void;
} {
  let point: { x: number; y: number } | null = null;
  const moved = (event: Event) => {
    const e = event as PointerEvent;
    point =
      e.pointerType !== 'touch' && Number.isFinite(e.clientX) && Number.isFinite(e.clientY)
        ? { x: e.clientX, y: e.clientY }
        : null;
  };
  const clear = () => {
    point = null;
  };
  // Out of the window, the pointer leaves the page's root (review N1 of s60-motion): the window hears that pointerleave
  // in its capture phase only, as it is never a pointer event's target and pointerleave does not bubble. Removing a
  // hovered child sends pointerout with no related target too, but the pointer stays put, still over the root.
  const left = (event: Event) => {
    if (event.target === document.documentElement) clear();
  };
  target.addEventListener('pointermove', moved, { capture: true, passive: true });
  target.addEventListener('pointerover', moved, { capture: true, passive: true });
  target.addEventListener('pointerleave', left, { capture: true, passive: true });
  target.addEventListener('blur', clear);
  return {
    over: (box) =>
      point !== null &&
      point.x >= box.left &&
      point.x < box.right &&
      point.y >= box.top &&
      point.y < box.bottom,
    stop: () => {
      clear();
      target.removeEventListener('pointermove', moved, { capture: true });
      target.removeEventListener('pointerover', moved, { capture: true });
      target.removeEventListener('pointerleave', left, { capture: true });
      target.removeEventListener('blur', clear);
    },
  };
}

const stationaryPointer = typeof window === 'undefined' ? null : trackStructuralPointer(window);

/** The Library stays non-modal; focus and removal happen immediately, only its inert exit copy remains. */
export function useSheetMotion(aside: boolean): readonly [RefObject<HTMLElement | null>, FoldMove | null] {
  const ref = useRef<HTMLElement>(null);
  const [arrival, setArrival] = useState(newMotionNow);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || arrival === null) return;
    const done = () => setArrival(null);
    if (consoleLayout30(node.ownerDocument)) {
      node.removeAttribute('data-structure');
      done();
      return;
    }
    const stop = whenArrived(node, done, duration('dur-panel') + 200);
    const settle = () => {
      node.removeAttribute('data-structure');
      for (const animation of node.getAnimations()) animation.cancel();
      done();
    };
    // Its existing, stationary container already knows about a pointer there before this section mounts.
    if (
      aside ||
      stationaryPointer?.over((node.parentElement ?? node).getBoundingClientRect()) ||
      node.matches(':hover') ||
      node.parentElement?.matches(':hover')
    )
      settle();
    node.addEventListener('pointerenter', settle, true);
    node.addEventListener('pointerdown', settle, true);
    node.addEventListener('keydown', settle, true);
    return () => {
      stop();
      node.removeEventListener('pointerenter', settle, true);
      node.removeEventListener('pointerdown', settle, true);
      node.removeEventListener('keydown', settle, true);
    };
  }, [arrival, aside]);
  // In development StrictMode (operator/main.tsx) rehearses an unmount as the sheet first mounts: this cleanup, then
  // the effect again, before paint. The effect takes away the exit copy that rehearsal made over the open sheet
  // (review N7 of s60-motion). In production the effect runs once and the cleanup once, as the sheet goes.
  const rehearsed = useRef<Element | null>(null);
  useLayoutEffect(() => {
    rehearsed.current?.remove();
    rehearsed.current = null;
    const node = ref.current;
    return () => {
      const move = newMotionNow();
      if (!node || node.dataset['aside'] === 'true' || move === null || !motionTargetSafe(node)) return;
      const box = node.getBoundingClientRect();
      const last = document.body.lastElementChild;
      leave(node, move === 'calm' ? 'fold' : 'sheet', {
        clip: clipInside(box, { width: innerWidth, height: innerHeight }),
        background: getComputedStyle(node).backgroundColor,
        pace: 'sheet',
      });
      // Only leave()'s own exit copy, as transient-motion.ts names it: never another element that came last in
      // <body> in that moment (review N1 of N21, U12).
      const copy = document.body.lastElementChild;
      if (copy !== null && copy !== last && copy.hasAttribute('data-leaving-host')) rehearsed.current = copy;
    };
  }, []);
  return [ref, arrival];
}

/**
 * Compare data membership, not virtual rows mounting while scrolling. Read every old/final box before starting a
 * move. A view change starts a fresh snapshot; it never sweeps one view's rows into another view's positions.
 * `layout`, a virtual list's own row layout (its rows' heights): with it, the rows are measured only when the members,
 * the view or that layout change, never on a render a scroll alone made, and `ids` the same array needs no walk (review S3
 * of s60-motion). Their places are kept in the list, where a scroll does not move them; a row first drawn by a scroll
 * since has no old place, and settles where it is. Without one, every render measures, as before.
 */
export function useListMotion(
  ref: RefObject<HTMLElement | null>,
  ids: readonly string[],
  view: string,
  attribute = 'data-structure-row',
  layout?: object,
): void {
  const previous = useRef<{
    list: HTMLElement;
    view: string;
    ids: readonly string[];
    order: string;
    members: Set<string>;
    tops: Map<string, number>;
    at: number;
    layout: object | undefined;
  } | null>(null);
  useLayoutEffect(() => {
    const list = ref.current;
    if (!list) {
      previous.current = null;
      return;
    }
    if (motionOff()) {
      previous.current = null;
      return;
    }
    const before = previous.current;
    const same = before?.list === list && before.view === view;
    const order = same && before.ids === ids ? before.order : JSON.stringify(ids);
    if (same && layout !== undefined && before.layout === layout && before.order === order) {
      before.ids = ids;
      return;
    }
    const at = list.getBoundingClientRect().top;
    const consoleLayout = consoleLayout30(list.ownerDocument);
    const tops = consoleLayout ? consoleRowTops30(list, attribute) : rowTops(list, attribute);
    previous.current = { list, view, ids, order, members: new Set(ids), tops, at, layout };
    const move = newMotionNow();
    if (move === null || !same || before.order === order) return;
    // Measured where the list then lay in the window: as far again as it has moved since.
    const by = at - before.at;
    const priorTops = by === 0 ? before.tops : new Map([...before.tops].map(([id, top]) => [id, top + by]));
    if (consoleLayout && consoleFlipRows30(list, attribute, priorTops)) return;
    slideRows(list, attribute, priorTops);
    for (const row of list.querySelectorAll<HTMLElement>(`[${attribute}]`)) {
      const id = row.getAttribute(attribute) ?? '';
      if (before.members.has(id)) continue;
      if (move === 'calm' || !motionTargetSafe(row) || list.matches(':hover, :focus-within')) {
        settleRow(row);
        continue;
      }
      animateMotion(
        row,
        [
          { opacity: 0, transform: 'translateY(var(--rise-arrive))' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: duration('dur-arrive'), easing: easing('ease-out') },
        {
          allowed: () => newMotionNow() === 'lively',
          scope: list,
        },
      );
    }
  });
}

/** A fixed mark on its target's box as it is now; false when the target has no box to outline. */
function fit(mark: HTMLElement, target: HTMLElement): boolean {
  const box = target.getBoundingClientRect();
  if (box.width <= 0 || box.height <= 0) return false;
  Object.assign(mark.style, {
    left: `${String(box.left)}px`,
    top: `${String(box.top)}px`,
    width: `${String(box.width)}px`,
    height: `${String(box.height)}px`,
  });
  return true;
}

/** An inert solid edge, never a clone/player or a moving hit target. */
function feedback(target: HTMLElement, kind: 'lift' | 'drop' | 'settle'): HTMLElement | null {
  const move = newMotionNow();
  if (move === null || target.closest('body.output') !== null) return null;
  const mark = document.createElement('span');
  if (!fit(mark, target)) return null;
  mark.inert = true;
  mark.setAttribute('aria-hidden', 'true');
  mark.dataset['structureFeedback'] = kind;
  mark.className = 'pointer-events-none fixed z-40 rounded-md border border-accent';
  mark.style.opacity = kind === 'drop' ? '0.35' : '0';
  document.body.append(mark);
  const spatial = move === 'lively';
  const from: Keyframe = { opacity: kind === 'settle' ? 0.35 : 0 };
  const to: Keyframe = { opacity: kind === 'settle' ? 0 : 0.35 };
  if (spatial && kind === 'lift') {
    from['transform'] = 'none';
    to['transform'] = 'translateY(calc(var(--lift) * -1))';
  }
  if (spatial && kind === 'settle') {
    from['transform'] = 'scale(1.01)';
    to['transform'] = 'none';
  }
  animateMotion(
    mark,
    [from, to],
    {
      duration: duration(kind === 'settle' ? 'dur-move' : 'dur-hover'),
      easing: easing(kind === 'settle' ? 'ease-out' : 'ease-glide'),
    },
    {
      allowed: () => newMotionNow() === move,
      done: () => {
        if (kind !== 'drop') mark.remove();
      },
    },
  );
  return mark;
}

/** Native dragging keeps the source's size and position. Lift, target and settle belong to decoration alone. */
export function beginDragFeedback(source: HTMLElement, gesture?: NativeDragGesture30): () => void {
  const stopConsole = beginConsoleNativeDrag30(source, gesture);
  const lift = stopConsole ? null : feedback(source, 'lift');
  let drop: HTMLElement | null = null;
  let target: HTMLElement | null = null;
  // Over the open playlist's rows, no mark (alpha.28 UI pass, audit middle J4): the drop line between two rows says
  // where the drop lands (ui/lists/drop-line.css), and an outline round the row under the pointer (a deck: its name and every
  // slide, often taller than the list) said "into" it. Its empty list, and a playlist in the left list, keep theirs.
  const targetOf = (event: DragEvent) => {
    const at =
      event.target instanceof Element
        ? event.target.closest<HTMLElement>(
            '[data-item-row], [data-testid="playlist-node"], [data-testid="playlist-items"]',
          )
        : null;
    if (!at || at.hasAttribute('data-item-row')) return null;
    // Nor the list itself while rows are in it (a28-review-ui #6): the pointer in a gap between two rows, or in the
    // padding round them, would blink the whole list's mark on at each gap. The list is the target only while empty.
    if (at.getAttribute('data-testid') === 'playlist-items' && at.querySelector('[data-item-row]'))
      return null;
    return at;
  };
  // The mark stays on its target's box as it is now (review N6 of s60-motion): a list Chromium scrolls under the drag
  // near its edge (any scroll, heard in the window's capture phase), or rows that moved as the drag went on over them.
  const refit = () => {
    if (drop && target) fit(drop, target);
  };
  // Heard after every handler on its way (the window's bubble phase): only a target that takes the drop, cancelling its
  // dragover, is marked, never one that refuses the drag (a playlist in the left list, for a playlist's own items).
  const over = (event: DragEvent) => {
    const next = event.defaultPrevented ? targetOf(event) : null;
    if (next === target) {
      refit();
      return;
    }
    target = next;
    drop?.remove();
    drop = next ? feedback(next, 'drop') : null;
  };
  // Heard before every handler (the window's capture phase): over anything but the marked target, its mark goes at
  // once. A place that takes the drag and stops its dragover there (Music's, a wallpaper's) never reaches `over`, and
  // left the last target's mark behind as a second, false drop mark (Y04, alpha.27).
  const elsewhere = (event: DragEvent) => {
    if (targetOf(event) === target) return;
    target = null;
    drop?.remove();
    drop = null;
  };
  // A drop comes only where its last dragover was taken. Heard before its target's handler, which may stop it.
  // Dropped by a playlist's row, the item lands beside it, not in its box: the list edges that item as it arrives
  // (useListMotion, settleRow), so the row is not outlined here (review N6 of s60-motion).
  const landed = (event: DragEvent) => {
    target = targetOf(event);
    drop?.remove();
    drop = null;
    if (target && !target.hasAttribute('data-item-row')) feedback(target, 'settle');
  };
  window.addEventListener('dragover', elsewhere, true);
  window.addEventListener('dragover', over);
  window.addEventListener('drop', landed, true);
  window.addEventListener('scroll', refit, { capture: true, passive: true });
  return () => {
    stopConsole?.();
    lift?.remove();
    drop?.remove();
    window.removeEventListener('dragover', elsewhere, true);
    window.removeEventListener('dragover', over);
    window.removeEventListener('drop', landed, true);
    window.removeEventListener('scroll', refit, true);
  };
}
