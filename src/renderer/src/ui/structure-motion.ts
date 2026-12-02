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
  rowTops,
  settleRow,
  slideRows,
} from './motion';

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
  const outside = (event: Event) => {
    // Removing a hovered child can also send pointerout with no related target; the pointer stayed put.
    if (event.target === target && (event as PointerEvent).relatedTarget === null) clear();
  };
  target.addEventListener('pointermove', moved, { capture: true, passive: true });
  target.addEventListener('pointerover', moved, { capture: true, passive: true });
  target.addEventListener('pointerout', outside, { capture: true });
  target.addEventListener('pointerleave', clear);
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
      target.removeEventListener('pointerout', outside, { capture: true });
      target.removeEventListener('pointerleave', clear);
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
  useLayoutEffect(() => {
    const node = ref.current;
    return () => {
      const move = newMotionNow();
      if (!node || node.dataset['aside'] === 'true' || move === null || !motionTargetSafe(node)) return;
      const box = node.getBoundingClientRect();
      leave(node, move === 'calm' ? 'fold' : 'sheet', {
        clip: clipInside(box, { width: innerWidth, height: innerHeight }),
        background: getComputedStyle(node).backgroundColor,
      });
    };
  }, []);
  return [ref, arrival];
}

/**
 * Compare data membership, not virtual rows mounting while scrolling. Read every old/final box before starting a
 * move. A view change starts a fresh snapshot; it never sweeps one view's rows into another view's positions.
 */
export function useListMotion(
  ref: RefObject<HTMLElement | null>,
  ids: readonly string[],
  view: string,
  attribute = 'data-structure-row',
  // A virtual list's own row layout (taken, not yet used: every render measures its rows).
  _layout?: object,
): void {
  const previous = useRef<{
    list: HTMLElement;
    view: string;
    order: string;
    ids: Set<string>;
    tops: Map<string, number>;
  } | null>(null);
  useLayoutEffect(() => {
    const list = ref.current;
    if (!list) {
      previous.current = null;
      return;
    }
    const before = previous.current;
    const order = JSON.stringify(ids);
    const tops = rowTops(list, attribute);
    previous.current = { list, view, order, ids: new Set(ids), tops };
    if (before?.list !== list || before.view !== view || before.order === order) return;
    const move = newMotionNow();
    if (move === null) return;
    slideRows(list, attribute, before.tops);
    for (const row of list.querySelectorAll<HTMLElement>(`[${attribute}]`)) {
      const id = row.getAttribute(attribute) ?? '';
      if (before.ids.has(id)) continue;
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

/** An inert solid edge, never a clone/player or a moving hit target. */
function feedback(target: HTMLElement, kind: 'lift' | 'drop' | 'settle'): HTMLElement | null {
  const move = newMotionNow();
  if (move === null || target.closest('body.output') !== null) return null;
  const box = target.getBoundingClientRect();
  if (box.width <= 0 || box.height <= 0) return null;
  const mark = document.createElement('span');
  mark.inert = true;
  mark.setAttribute('aria-hidden', 'true');
  mark.dataset['structureFeedback'] = kind;
  mark.className = 'pointer-events-none fixed z-40 rounded-md border border-accent';
  Object.assign(mark.style, {
    left: `${String(box.left)}px`,
    top: `${String(box.top)}px`,
    width: `${String(box.width)}px`,
    height: `${String(box.height)}px`,
    opacity: kind === 'drop' ? '0.35' : '0',
  });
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
export function beginDragFeedback(source: HTMLElement): () => void {
  const lift = feedback(source, 'lift');
  let drop: HTMLElement | null = null;
  let target: HTMLElement | null = null;
  const targetOf = (event: DragEvent) =>
    event.target instanceof Element
      ? event.target.closest<HTMLElement>(
          '[data-item-row], [data-testid="playlist-node"], [data-testid="playlist-items"]',
        )
      : null;
  // Heard after every handler on its way (the window's bubble phase): only a target that takes the drop, cancelling its
  // dragover, is marked, never one that refuses the drag (a playlist in the left list, for a playlist's own items).
  const over = (event: DragEvent) => {
    const next = event.defaultPrevented ? targetOf(event) : null;
    if (next === target) return;
    target = next;
    drop?.remove();
    drop = next ? feedback(next, 'drop') : null;
  };
  // A drop comes only where its last dragover was taken. Heard before its target's handler, which may stop it.
  const landed = (event: DragEvent) => {
    target = targetOf(event);
    drop?.remove();
    drop = null;
    if (target) feedback(target, 'settle');
  };
  window.addEventListener('dragover', over);
  window.addEventListener('drop', landed, true);
  return () => {
    lift?.remove();
    drop?.remove();
    window.removeEventListener('dragover', over);
    window.removeEventListener('drop', landed, true);
  };
}
