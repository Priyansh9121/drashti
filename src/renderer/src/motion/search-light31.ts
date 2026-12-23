import { SEARCHES31 } from './answers-bindings31';
import { runEdge31 } from './edge-light31';
import { followShow31, showAsked31 } from './show-asked31';
import { flourish31 } from './showpiece31';

/*
 * A search box given the hand (alpha.31, the owner's twenty, the thirteenth): as it is clicked into, a light in the
 * colour's metal goes once round its edge from where it was clicked, and leaves behind it the clear edge the box has for
 * as long as it is written in (its focus ring, styles/app.css). Every search box of the window, asked nothing itself.
 * For the mouse alone: a box reached by a key, or that a window opens on, has its edge at once.
 */

/** A press this long ago is what gave the box the hand: its own, or its magnifying glass's. */
const HANDED_MS = 400;

export interface Press31 {
  readonly at: number;
  readonly on: Element | null;
}
/** Whether that press gave this box the hand: on the box, or on another part of the same search. */
export function handed31(box: Element, press: Press31, now: number): boolean {
  if (!press.on || now - press.at > HANDED_MS) return false;
  if (press.on === box) return true;
  const search = box.closest("[role='search']");
  return search !== null && search.contains(press.on);
}

export function installSearchLight31(doc: Document): () => void {
  const win = doc.defaultView ?? window;
  let press: Press31 & { readonly x: number } = { at: -Infinity, on: null, x: 0 };
  /** The box that has had its light, until it is left. */
  let lit: Element | null = null;
  let end: (() => void) | null = null;

  const light = (box: HTMLElement) => {
    if (box === lit || !flourish31()) return;
    end?.();
    lit = box;
    const seen = win.getComputedStyle(box);
    const ring = parseFloat(seen.outlineWidth);
    const drawn = seen.outlineStyle !== 'none' && ring > 0;
    const out = drawn ? parseFloat(seen.outlineOffset) + ring : 0;
    const kept = box.style.outlineColor;
    const edge = drawn ? seen.outlineColor : 'var(--color-accent)';
    // The light draws the box's own ring: until it has, that is not there twice.
    if (drawn) box.style.outlineColor = 'transparent';
    end = runEdge31(
      box,
      {
        out,
        round: `${String(parseFloat(seen.borderTopLeftRadius) + Math.max(0, out))}px`,
        from: press.on === box ? press.x - box.getBoundingClientRect().left + out : 0,
        edge,
      },
      () => {
        box.style.outlineColor = kept;
        end = null;
      },
    );
  };
  const pressed = (event: PointerEvent) => {
    const on = event.target instanceof win.Element ? event.target : null;
    if (event.button !== 0) return;
    press = { at: event.timeStamp, on, x: event.clientX };
    // One a window opened on has the hand already, and is clicked into all the same.
    if (on === doc.activeElement && on instanceof win.HTMLElement && on.matches(SEARCHES31)) light(on);
  };
  const given = (event: FocusEvent) => {
    const box = event.target;
    if (box instanceof win.HTMLElement && box.matches(SEARCHES31) && handed31(box, press, event.timeStamp))
      light(box);
  };
  const left = () => {
    lit = null;
    end?.();
  };
  const stopShow = followShow31(() => {
    if (showAsked31()) end?.();
  });
  doc.addEventListener('pointerdown', pressed, { capture: true, passive: true });
  doc.addEventListener('focusin', given, true);
  doc.addEventListener('focusout', left, true);
  return () => {
    left();
    stopShow();
    doc.removeEventListener('pointerdown', pressed, true);
    doc.removeEventListener('focusin', given, true);
    doc.removeEventListener('focusout', left, true);
  };
}
