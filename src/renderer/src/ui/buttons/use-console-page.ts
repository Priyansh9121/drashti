import { useLayoutEffect, useRef, type RefObject } from 'react';
import { consoleLayout30 } from '../../motion/console/console-pointer-bindings';
import { CONSOLE_MOTION30, CONSOLE_OUT30 } from '../../motion/console/console-motion';
import { retargetConsole30 } from '../../motion/console/console-transition';
import { leaveOperatorPaint } from '../../motion/operator/operator-owner';
import { foldsBack31, pourIn31, wipeIn31 } from '../../motion/showpieces/pour';
import { leave } from '../movement/motion';
import { consolePointerMotion30, useConsoleMotion30 } from './use-console-motion';
const pages = new WeakMap<Document, Map<string, number>>();
/** How far a page comes from its side: enough to say which one, and less where every frame is drawn slowly. */
export function consolePageDirection30(before: number, after: number, perf?: string): number {
  const far = perf === 'light' || perf === 'minimal' ? 18 : 32;
  return after > before ? far : -far;
}
export function enterConsolePage30(node: HTMLElement, group: string, order: number): void {
  const doc = node.ownerDocument;
  if (
    !consoleLayout30(doc) ||
    !doc.body.matches('.operator,.editor,[data-console-private30]') ||
    doc.body.matches('.output,.web,.program')
  )
    return;
  const memory = pages.get(doc) ?? new Map<string, number>();
  pages.set(doc, memory);
  const before = memory.get(group);
  memory.set(group, order);
  if (memory.size > 128) {
    const first = memory.keys().next().value;
    if (first) memory.delete(first);
  }
  if (before === order) return;
  // The Library and the Sabha flow come out of their own button, where nothing was open in their place.
  if (group === 'library-flow' && before === undefined && pourIn31(node, { only: true })) return;
  retargetConsole30(
    node,
    { transform: 'none', opacity: '1' },
    { duration: CONSOLE_MOTION30.page, easing: CONSOLE_OUT30 },
    consolePointerMotion30(),
    {
      transform: `translateX(${consolePageDirection30(before ?? (order === 0 ? 1 : 0), order, doc.documentElement.dataset['perf'])}px)`,
      opacity: '0',
    },
  );
}
/**
 * Only the private incoming page moves; no show-control or output subtree is a target. Shut, it leaves as a dialog does
 * (alpha.31: until then what lay under it was there from one frame to the next), unless the group's other page takes its
 * place, whose own arrival is the answer then (`replaced`).
 */
export function useConsolePage30(
  ref: RefObject<HTMLElement | null>,
  group: string,
  order: number,
  replaced: () => boolean,
): void {
  const enabled = useConsoleMotion30();
  const other = useRef(replaced);
  useLayoutEffect(() => {
    const node = ref.current;
    const taken = other.current;
    return () => {
      if (!node || taken()) return;
      // Shut, it is nobody's last page: opened again it comes as it did the first time, not in one frame.
      pages.get(node.ownerDocument)?.delete(group);
      if (!consolePointerMotion30()) return;
      const folds = foldsBack31(node, node, 'its own button');
      if (folds) leave(node, 'sheet', undefined, undefined, folds);
      else leaveOperatorPaint(node, 'page');
    };
  }, [ref, group]);
  useLayoutEffect(() => {
    if (ref.current) enterConsolePage30(ref.current, group, order);
  }, [ref, group, order, enabled]);
}

/** Existing segmented pages reuse their actual DOM order; their labels and targets remain stationary. */
export function useConsoleTabPage30(ref: RefObject<HTMLElement | null>, group: string, id: string): void {
  const last = useRef<{ id: string; order: number } | null>(null);
  const enabled = useConsoleMotion30();
  useLayoutEffect(() => {
    const node = ref.current,
      doc = node?.ownerDocument;
    if (
      !node ||
      !doc ||
      !consoleLayout30(doc) ||
      !doc.body.matches('.operator,.editor,[data-console-private30]') ||
      doc.body.matches('.output,.web,.program')
    )
      return;
    const tab = doc.getElementById(`${group}-tab-${id}`),
      list = tab?.closest('[role="tablist"]');
    const order = tab && list ? [...list.querySelectorAll('[role="tab"]')].indexOf(tab) : 0;
    const before = last.current;
    last.current = { id, order };
    if (!before || before.id === id) return;
    const from = consolePageDirection30(before.order, order, doc.documentElement.dataset['perf']);
    if (enabled && wipeIn31(node, from)) return;
    retargetConsole30(
      node,
      { transform: 'none', opacity: '1' },
      { duration: CONSOLE_MOTION30.page, easing: CONSOLE_OUT30 },
      enabled && consolePointerMotion30(),
      { transform: `translateX(${from}px)`, opacity: '0' },
    );
  }, [ref, group, id, enabled]);
}
