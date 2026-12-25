import './follow-light.css';
import { end31, layer31, play31, standOver31 } from '../../motion/answers/answers';
import { CONSOLE_MOTION30, CONSOLE_OUT30 } from '../../motion/console/console-motion';
import { followShow31, showAsked31 } from '../../motion/showpieces/show-asked';
import { flourish31 } from '../../motion/showpieces/showpiece';
import { handMotion31 } from '../buttons/use-console-motion';

/*
 * The light that goes with the mouse (alpha.31, the owner's film of a glass side panel, 25 Dec): among choices that stand
 * under or beside each other, the one pointed at lies under a pane of glass, and going from one to the next the pane slides
 * there, a breath behind the mouse. Once there it is the row's own ground again (follow-light.css draws both the
 * same), so nothing lies over the page while the mouse is still, and a list that scrolls or changes under it shows what
 * it always did. The row's icon comes forward a touch.
 *
 * One part for the whole window. What a list says:
 *   data-follow31                 on what holds the choices, a column or a row of them;
 *   data-follow31="keys"          where they are keys with a face of their own: the light only passes over them;
 *   data-follow-row31             on a choice that is no row of ListRow's (.d-row), a menu's or a help list's.
 *   data-follow31-live            where it goes there while something is live too.
 * A place with a ground of its own (the top bar) sets --follow31, --follow31-edge and --follow31-round on the list, and paints
 * its rows pointed at with them while the list has no data-following31. Not while anything is live, unless the list says so,
 * for a key, or without Lively (motion/showpieces/showpiece.ts): then the ground alone changes, at once.
 */
const SINK_MS = 80;
const GLIDE31: KeyframeAnimationOptions = { duration: CONSOLE_MOTION30.hover, easing: CONSOLE_OUT30 };

const LIST31 = '[data-follow31]';
const ROW31 = ".d-row, [role^='menuitem'], [data-help-text-link30], [data-follow-row31]";
/** One that has a ground of its own already: the light sinks into it. */
const LIT31 =
  "[aria-current]:not([aria-current='false']), [aria-selected='true'], [data-chosen], [data-live], .text-danger, .list-row-selected, .list-row-marked, .list-row-drop";
/** One that cannot be chosen, or that changes the screens: it gives no such answer. */
const OUT31 = ":disabled, [aria-disabled='true'], [data-show-control], [data-show-control] *";
/** What the light is made of, as its list has it. */
const PAINTS31 = ['--follow31', '--follow31-edge'] as const;

export type Box31 = Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>;

/** The part of a row that is in sight in its list. Null where none is. */
export function inSight31(row: Box31, ...ports: readonly Box31[]): Box31 | null {
  let { left, top } = row;
  let right = left + row.width;
  let bottom = top + row.height;
  for (const port of ports) {
    left = Math.max(left, port.left);
    top = Math.max(top, port.top);
    right = Math.min(right, port.left + port.width);
    bottom = Math.min(bottom, port.top + port.height);
  }
  return right - left > 1 && bottom - top > 1
    ? { left, top, width: right - left, height: bottom - top }
    : null;
}

/** The same of a row as it stands: in its list, in what holds that, and in what it scrolls in between. */
function seen31(row: HTMLElement, list: HTMLElement): Box31 | null {
  const ports: Box31[] = [];
  for (let at = row.parentElement; at; at = at.parentElement) {
    if (at.contains(list) || at.scrollHeight > at.clientHeight + 1) ports.push(at.getBoundingClientRect());
    if (at === list.parentElement) break;
  }
  return inSight31(row.getBoundingClientRect(), ...ports);
}

/** What draws a thing that stands at `to` where `from` is: transform alone, so nothing is laid out on the way. */
export const from31 = (from: Box31, to: Box31): string =>
  `translate(${String(from.left - to.left)}px, ${String(from.top - to.top)}px) scale(${String(
    from.width / to.width,
  )}, ${String(from.height / to.height)})`;

interface Pointed31 {
  readonly row: HTMLElement;
  readonly list: HTMLElement;
}
/** The row under the pointer, and its list: none for one that is off, a show control, or a key beside the row. */
export function rowAt31(target: Element | null): Pointed31 | null {
  const list = target?.closest<HTMLElement>(LIST31);
  const row = target?.closest<HTMLElement>(ROW31);
  return list && row && list.contains(row) && !row.matches(OUT31) ? { row, list } : null;
}

const liveToo31 = (list: HTMLElement): boolean => list.dataset['follow31Live'] !== undefined;
/** It may move there now. */
const goes31 = (list: HTMLElement): boolean =>
  flourish31() || (liveToo31(list) && handMotion31(list.ownerDocument));

export function installFollowLight(doc: Document): () => void {
  const win = doc.defaultView ?? window;
  let at: Pointed31 | null = null;
  /** Where the mouse was at the last look: a row that comes to stand under a still one is no movement of the hand. */
  let still = { x: NaN, y: NaN };
  let pane: HTMLSpanElement | null = null;
  let goes: Animation | null = null;
  /** The list it is on its way in: its rows leave their ground to it meanwhile. */
  let under: HTMLElement | null = null;

  const end = () => {
    const [was, glass] = [goes, pane];
    goes = pane = null;
    if (was) end31(was);
    glass?.remove();
    under?.removeAttribute('data-following31');
    under = null;
  };
  const glide = (from: HTMLElement, { row: to, list }: Pointed31) => {
    const stands = seen31(to, list);
    const starts = pane?.getBoundingClientRect() ?? seen31(from, list);
    end();
    if (!stands || !starts) return;
    const glass = layer31('follow', list);
    standOver31(glass, stands);
    const seen = win.getComputedStyle(list);
    for (const paint of PAINTS31) glass.style.setProperty(paint, seen.getPropertyValue(paint));
    glass.style.borderRadius =
      seen.getPropertyValue('--follow31-round') || win.getComputedStyle(to).borderRadius;
    doc.body.append(glass);
    pane = glass;
    under = list;
    const own = list.dataset['follow31'] === 'keys' || to.matches(LIT31);
    list.setAttribute('data-following31', '');
    goes = play31(glass, [{ transform: from31(starts, stands) }, { transform: 'none' }], GLIDE31, () => {
      if (pane !== glass) return;
      if (!own) {
        end();
        return;
      }
      list.removeAttribute('data-following31');
      goes = play31(glass, [{ opacity: 1 }, { opacity: 0 }], { duration: SINK_MS, fill: 'forwards' }, () => {
        if (pane === glass) end();
      });
    });
  };
  /** The one row pointed at: its icon comes forward, where movements may play at all. */
  const point = (now: Pointed31 | null, moves: boolean) => {
    if (at?.row !== now?.row) at?.row.removeAttribute('data-followed31');
    at = now;
    if (now && moves) now.row.setAttribute('data-followed31', '');
  };

  const over = (event: PointerEvent) => {
    const moved = event.clientX !== still.x || event.clientY !== still.y;
    still = { x: event.clientX, y: event.clientY };
    const on = event.target instanceof win.Element ? event.target : null;
    const now = rowAt31(on);
    if (now?.row === at?.row) return;
    const was = at;
    if (!now) {
      // Between two rows of its list it waits for the next; anywhere else it is over.
      if (on && was?.list.contains(on)) return;
      point(null, false);
      end();
      return;
    }
    const moves = moved && event.pointerType === 'mouse' && event.buttons === 0 && goes31(now.list);
    point(now, moves);
    if (moves && was?.list === now.list && was.row.isConnected) glide(was.row, now);
    else end();
  };
  const gone = () => {
    point(null, false);
    end();
  };
  const stopShow = followShow31(() => {
    if (!showAsked31() || (at && liveToo31(at.list))) return;
    at?.row.removeAttribute('data-followed31');
    end();
  });
  const quiet = { capture: true, passive: true };
  doc.addEventListener('pointerover', over, quiet);
  doc.addEventListener('pointerdown', end, quiet);
  doc.addEventListener('scroll', end, quiet);
  win.addEventListener('keydown', end, quiet);
  doc.documentElement.addEventListener('pointerleave', gone);
  return () => {
    gone();
    stopShow();
    doc.removeEventListener('pointerover', over, true);
    doc.removeEventListener('pointerdown', end, true);
    doc.removeEventListener('scroll', end, true);
    win.removeEventListener('keydown', end, true);
    doc.documentElement.removeEventListener('pointerleave', gone);
  };
}
