import { useEffect, useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';

/*
 * The keyboard's place in the Library's lists as rows are deleted (alpha.31, the owner's walk). The row that had it goes
 * with what was deleted, and it fell to the Library as a whole (ui/dialogs/focus-keeper.ts): the next Tab began again from the
 * tabs, and a second Delete did nothing. Now it goes to the next row, or to the one before when the last one went, in
 * the same commit that draws the list without the row, before the focus keeper looks (two frames on). Only while it was
 * in the Library and is lost: never taken from where the operator has gone since. Its ring is always drawn there, after
 * a mouse too: one more Delete takes that row, and nothing else on it says so.
 */

/** The row the keyboard goes to once `from` went: the next one still there, else the nearest before it. */
export function rowAfter(before: readonly string[], now: readonly string[], from: string): string | null {
  const at = before.indexOf(from);
  if (at < 0) return null;
  const still = new Set(now);
  return (
    before.slice(at + 1).find((id) => still.has(id)) ??
    before.slice(0, at).findLast((id) => still.has(id)) ??
    null
  );
}

/**
 * The Delete key in one of the lists: `remove` is given the row it takes, or nothing for the chosen ones. Never what is
 * not shown as chosen. The row with the keyboard, with all the chosen ones when it is one of them; one that is not only
 * while its ring is drawn (`ringed`), so never one a right click left the keyboard on, nor one a Cmd or Ctrl click just
 * took out of the chosen ones (`anchorId`, the last one clicked). Otherwise the chosen ones, and with none chosen
 * nothing: not what the middle shows either, whose row may be out of sight.
 */
export function deleteKey(
  target: EventTarget,
  { marked, anchorId, ringed }: { marked: readonly string[]; anchorId: string | null; ringed: boolean },
  remove: (row?: string) => void,
): void {
  const row = rowOf(target);
  if (row !== null && (marked.includes(row) || (ringed && row !== anchorId))) remove(row);
  else if (marked.length > 0) remove();
}

const rowOf = (el: unknown): string | null =>
  el instanceof HTMLElement
    ? (el.closest<HTMLElement>('[data-structure-row]')?.getAttribute('data-structure-row') ?? null)
    : null;

/** Where the keyboard was last: on a row of the list, elsewhere in the Library (Delete over the list), or not in it. */
export type Held = { readonly row: string | null } | null;

/** The keyboard came to `el`. The focus keeper's own place for it says nothing: where it was before that counts. */
export function heldAt(el: unknown, within: HTMLElement | null, was: Held): Held {
  if (!(el instanceof HTMLElement) || !within) return null;
  if (el.hasAttribute('data-focus-kept')) return was;
  return within.contains(el) ? { row: rowOf(el) } : null;
}

/** The list is drawn as `now`, after `before`: the keyboard to the row it goes to, if it went with one. */
export function keepRowPlace(
  list: HTMLElement | null,
  held: Held,
  before: readonly string[],
  now: readonly string[],
): void {
  if (!list || !held) return;
  const active = document.activeElement;
  const lost =
    active === null ||
    active === document.body ||
    // After a box drawn over the rows the list itself has it.
    active === list ||
    (active.hasAttribute('data-focus-kept') && active.contains(list));
  if (!lost) return;
  const still = new Set(now);
  const from = held.row ?? before.find((id) => !still.has(id));
  if (from === undefined || still.has(from)) return;
  const next = rowAfter(before, now, from);
  if (next === null) return;
  // It has the place of the one that went, in view already.
  list
    .querySelector<HTMLElement>(`[data-structure-row="${CSS.escape(next)}"] [data-row-main]`)
    ?.focus({ preventScroll: true, focusVisible: true });
}

/**
 * Keeps the keyboard's place in one list of the Library: `within` the part of the window it is in, `rowIds` its rows in
 * order (one array while they stay the same). The ref says whether what has the keyboard shows its ring, as it was before
 * a key now going down: that key itself draws it on what a mouse left the keyboard on.
 */
export function useRowPlace(
  within: RefObject<HTMLElement | null>,
  list: RefObject<HTMLElement | null>,
  rowIds: readonly string[],
): RefObject<boolean> {
  const held = useRef<Held>(null);
  const ringed = useRef(false);
  const drawn = useRef(rowIds);
  useEffect(() => {
    const look = () => {
      ringed.current = document.activeElement?.matches(':focus-visible') ?? false;
    };
    const came = (e: FocusEvent) => {
      held.current = heldAt(e.target, within.current, held.current);
      look();
    };
    document.addEventListener('focusin', came, true);
    document.addEventListener('keyup', look, true);
    return () => {
      document.removeEventListener('focusin', came, true);
      document.removeEventListener('keyup', look, true);
    };
  }, [within]);
  useLayoutEffect(() => {
    const before = drawn.current;
    drawn.current = rowIds;
    if (before !== rowIds) keepRowPlace(list.current, held.current, before, rowIds);
  }, [list, rowIds]);
  return ringed;
}
