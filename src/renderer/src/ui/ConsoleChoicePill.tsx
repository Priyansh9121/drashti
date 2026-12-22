import { trackConsoleAnimation30 } from '../motion/console-transition30';
import { useCallback, useLayoutEffect, useRef } from 'react';
import { choicePlan30, pillFrames30, type ChoiceRect30 } from '../motion/console-choice-motion30';
import { consolePointerMotion30, useConsoleMotion30 } from './use-console-motion30';
import './console-choice-motion30.css';
const remembered = new WeakMap<Document, Map<string, ChoiceRect30>>();
interface ChoiceSurface30 {
  documentElement?: { dataset?: DOMStringMap };
  body?: { matches?: (selector: string) => boolean };
}
export function consoleChoicePaintOwned30(
  surface: ChoiceSurface30 = typeof document === 'undefined' ? {} : document,
): boolean {
  const root = surface.documentElement,
    body = surface.body;
  if (!root?.dataset || typeof body?.matches !== 'function') return false;
  return (
    root.dataset['arrangement'] === 'console' &&
    body.matches('.operator,.editor,[data-console-private30]') &&
    !body.matches('.output,.web,.program')
  );
}
/** One inert painted pill; the original controls, hit boxes and commands stay in their native layout. */
export function ConsoleChoicePill({
  group,
  value,
  selected = '[aria-selected="true"]',
  frames = pillFrames30,
}: {
  group: string;
  value: string;
  selected?: string;
  /** How it goes from one place to the next: a tab's pill, or the mode's knob. */
  frames?: typeof pillFrames30;
}) {
  const pill = useRef<HTMLSpanElement>(null),
    animation = useRef<Animation | null>(null),
    last = useRef<ChoiceRect30 | null>(null);
  const enabled = useConsoleMotion30();
  const measure = useCallback(
    (move: boolean) => {
      const node = pill.current,
        host = node?.parentElement,
        on = host?.querySelector<HTMLElement>(selected);
      if (!node || !host || !on) return;
      const rect = on.getBoundingClientRect(),
        box = host.getBoundingClientRect();
      const target = { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
      if (
        last.current &&
        Object.keys(target).every(
          (k) => target[k as keyof ChoiceRect30] === last.current?.[k as keyof ChoiceRect30],
        )
      )
        return;
      const memory = remembered.get(node.ownerDocument) ?? new Map<string, ChoiceRect30>();
      remembered.set(node.ownerDocument, memory);
      const from = last.current ? node.getBoundingClientRect() : memory.get(group);
      animation.current?.cancel();
      node.style.left = `${rect.left - box.left - host.clientLeft}px`;
      node.style.top = `${rect.top - box.top - host.clientTop}px`;
      node.style.width = `${rect.width}px`;
      node.style.height = `${rect.height}px`;
      last.current = target;
      memory.set(group, target);
      if (memory.size > 128) {
        const first = memory.keys().next().value;
        if (first) memory.delete(first);
      }
      const plan = choicePlan30('pill', enabled && consolePointerMotion30());
      if (move && from && plan && from.width > 0 && target.width > 0)
        animation.current = trackConsoleAnimation30(node.animate(frames(from, target), plan));
    },
    [enabled, frames, group, selected],
  );
  useLayoutEffect(() => {
    measure(true);
    if (!enabled) animation.current?.cancel();
  }, [value, enabled, measure]);
  useLayoutEffect(() => {
    const node = pill.current,
      host = node?.parentElement;
    if (!node || !host) return;
    const observer = new ResizeObserver(() => measure(false));
    observer.observe(host);
    void node.ownerDocument.fonts.ready.then(() => {
      if (node.isConnected) measure(false);
    });
    return () => {
      observer.disconnect();
      const rect = node.getBoundingClientRect();
      remembered
        .get(node.ownerDocument)
        ?.set(group, { left: rect.left, top: rect.top, width: rect.width, height: rect.height });
      animation.current?.cancel();
    };
  }, [group, measure]);
  if (!consoleChoicePaintOwned30()) return null;
  return <span ref={pill} data-console-choice-pill="" aria-hidden="true" />;
}
