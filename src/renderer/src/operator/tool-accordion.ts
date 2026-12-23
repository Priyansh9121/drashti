import type { CSSProperties } from 'react';
import { LIVE_BLOCK, SHORT_WINDOW, WHOLE_BOX } from './live-stand';

/*
 * A tool's panel opens right under its own button (alpha.28; the owner, 11 Dec 2026 ~18:27: "opening audio, and all
 * features are as it is, but then i realised audio tab opened underneath. why this logic? doesnt make sense."; his card
 * answer: "Right under its button (Recommended): Audio's panel opens directly below the Audio button and the buttons
 * under it move down. One open at a time; click again to close."). Until then it opened at the foot of the whole list.
 *
 * One grid holds the Tools toolbar and the drawer (ToolRail.tsx). The toolbar is a subgrid over the button rows and,
 * with a tool open, one row more: the room it keeps empty after the open button's row (aria-hidden), which pushes the
 * buttons after it down a row. The drawer, the toolbar's next sibling, lies in that row across every column, so the row
 * is as tall as the open panel: no measuring, the same frame. The toolbar still holds only its buttons (ARIA allows only
 * its items in it), one Tab stop; the panel follows it in the page, as before. Two a row below 1360 px wide and one a row
 * from 1360 and in a column too narrow for two names (ToolRail.tsx): the rows are given for both, as CSS variables, and
 * the grid's own classes pick by the same conditions as its columns.
 */

/**
 * The Tools grid: two a row, one a row from 1360 px wide or in a tools box under 20 rem (ToolRail.tsx). Its 12 px
 * insets go to 4 in a box from 20 to 21 rem (320 to 336 px), so every name keeps its 154 px there: classic scrollbars
 * beside the box (Windows', CI's Mac VM's, a Mac set to always show them) leave it 322 to 336 px at the live column's
 * default (rehearsal 2, a28-ui-tools :20 and :343: one a row at 1280 × 720 on CI's Mac).
 */
export const TOOL_GRID =
  'grid grid-cols-2 gap-1 px-3 py-1 @max-[20rem]/tools:grid-cols-1 min-[1360px]:grid-cols-1 max-[1360px]:@min-[20rem]/tools:@max-[21rem]/tools:px-1';

/** The open panel's insets: across the grid's whole width, undoing whatever insets the grid has there (TOOL_GRID). */
export const TOOL_DRAWER_INSET = '-mx-3 max-[1360px]:@min-[20rem]/tools:@max-[21rem]/tools:-mx-1';

/** The toolbar: a subgrid over the grid's first rows (the buttons', and the room kept for the open panel). */
export const TOOL_BAR_ROWS =
  'col-span-full row-start-1 grid grid-cols-subgrid grid-rows-subgrid [grid-row-end:span_var(--tools-span-2)] @max-[20rem]/tools:[grid-row-end:span_var(--tools-span-1)] min-[1360px]:[grid-row-end:span_var(--tools-span-1)]';

/** The open panel's row: the drawer in the grid, and the room the toolbar keeps empty for it. */
export const TOOL_PANEL_ROW =
  'col-span-full [grid-row:var(--tools-row-2)] @max-[20rem]/tools:[grid-row:var(--tools-row-1)] min-[1360px]:[grid-row:var(--tools-row-1)]';

/** Where things go for `columns` a row: the toolbar's rows, and the drawer's row (1-based grid lines). */
export interface ToolGridPlace {
  /** The rows the toolbar spans: the buttons', and one more (the room) with a tool open. */
  readonly span: number;
  /** The drawer's row: right after the open tool's row, or after the last row with none open (its line). */
  readonly panelRow: number;
}

/** `count` tools, `columns` a row, the tool at `open` (its place in the list) open, or none (-1). */
export function toolGridPlace(count: number, open: number, columns: number): ToolGridPlace {
  const rows = Math.ceil(Math.max(0, count) / columns);
  if (open < 0 || open >= count) return { span: rows, panelRow: rows + 1 };
  return { span: rows + 1, panelRow: Math.floor(open / columns) + 2 };
}

/** The grid's variables for two a row and one a row (TOOL_BAR_ROWS and TOOL_PANEL_ROW read them). */
export function toolGridVars(count: number, open: number): CSSProperties {
  const two = toolGridPlace(count, open, 2);
  const one = toolGridPlace(count, open, 1);
  return {
    '--tools-row-2': two.panelRow,
    '--tools-span-2': two.span,
    '--tools-row-1': one.panelRow,
    '--tools-span-1': one.span,
  } as CSSProperties;
}

/**
 * How far to scroll a box (its top and bottom in view) so an opened tool is in view: its button whole and as much of
 * its panel under it as the box holds, the button never scrolled above the box's top. 0: it is already.
 */
export function revealDelta(
  shown: { top: number; bottom: number },
  box: { top: number; bottom: number },
): number {
  if (shown.top < box.top) return shown.top - box.top;
  if (shown.bottom > box.bottom) return Math.min(shown.bottom - box.bottom, shown.top - box.top);
  return 0;
}

/** The nearest box round `node` that scrolls up and down now, or null. */
export function scrollingBox(node: HTMLElement): HTMLElement | null {
  for (let box = node.parentElement; box; box = box.parentElement) {
    const { overflowY } = getComputedStyle(box);
    if ((overflowY === 'auto' || overflowY === 'scroll') && box.scrollHeight > box.clientHeight) return box;
  }
  return null;
}

/**
 * In a short window under a standing LIVE, the part of an opened tool's panel that LIVE measures (data-live-whole:
 * Chat's newest messages) brought whole into the tools' box, after its button and the top of its panel (the lead, 12
 * Dec 2026, with the owner's rule that a tool's panel opens under its button and is scrolled into view; as Picture in
 * Picture's panel brought its first part). There it is no taller than that box (live-stand.ts), so it fits whole, the
 * button scrolled above it if need be. Only that box scrolls: never the column, and the keyboard stays where it is. In
 * a taller window, or where the whole column scrolls instead (LIVE giving way), nothing changes. What follows the part
 * (Chat's box to type in) comes with it as far as the part stays whole (alpha.31: at 1280 × 720 with a video input
 * chosen, 23 of its 54 px were in sight under the panel's own head).
 */
export function revealWholePart(panel: HTMLElement): void {
  if (typeof matchMedia !== 'function' || !matchMedia(SHORT_WINDOW).matches) return;
  const part = panel.querySelector<HTMLElement>('[data-live-whole]');
  if (!part) return;
  const box = scrollingBox(part);
  if (!box?.hasAttribute(WHOLE_BOX)) return;
  const b = box.getBoundingClientRect();
  const top = b.top + box.clientTop;
  const delta = revealDelta(
    {
      top: part.getBoundingClientRect().top,
      bottom: (part.nextElementSibling ?? part).getBoundingClientRect().bottom,
    },
    { top, bottom: top + box.clientHeight },
  );
  if (delta !== 0) box.scrollTop += delta;
}

/** How far something more to scroll to fades out a box's edge (ui/scroll-edges30.css). */
export const EDGE_FADE_PX = 16;

/**
 * How far down to scroll a box so that what a tool is opened for is in sight, clear of the fade at both its edges where
 * there is room for that, else as far from the one as from the other. 0: it is, or would only be by scrolling up.
 */
export function reachDelta31(
  use: { top: number; bottom: number },
  box: { top: number; bottom: number },
): number {
  const spare = (box.bottom - box.top - (use.bottom - use.top)) / 2;
  const clear = Math.max(0, Math.min(EDGE_FADE_PX, spare));
  if (use.bottom + clear <= box.bottom) return 0;
  return Math.max(0, Math.round(revealDelta({ top: use.top - clear, bottom: use.bottom + clear }, box)));
}

/**
 * The first keys a tool is opened for (data-tool-use31: a message's Show) in sight as it opens, with the field over them
 * that is filled in first (alpha.31: at 1280 × 720 Messages opened on a name and half a line, and both had to be looked
 * for). Only the tool's own box scrolls, so LIVE, the notices and the Sound desk stay; in a room that shows them already,
 * nothing does. The Sound desk's empty row is not lent instead: it is taken back as a sound starts, and the notices' keys
 * and Chat's box to type in would move under the hand.
 */
export function revealToolUse31(panel: HTMLElement): void {
  const keys = panel.querySelector<HTMLElement>('[data-tool-use31]');
  if (!keys) return;
  const box = scrollingBox(keys);
  if (!box?.hasAttribute(WHOLE_BOX)) return;
  const first = keys.parentElement?.querySelector(TYPED_IN) ?? keys;
  const top = box.getBoundingClientRect().top + box.clientTop;
  const delta = reachDelta31(
    { top: first.getBoundingClientRect().top, bottom: keys.getBoundingClientRect().bottom },
    { top, bottom: top + box.clientHeight },
  );
  if (delta !== 0) box.scrollTop += delta;
}

/** Whether those keys and that field are whole in sight in the tool's own box as they are drawn, under its fade too. */
export function seesToolUse31(panel: HTMLElement): boolean {
  const keys = panel.querySelector<HTMLElement>('[data-tool-use31]');
  if (!keys) return false;
  const box = scrollingBox(keys);
  if (!box?.hasAttribute(WHOLE_BOX)) return false;
  const first = keys.parentElement?.querySelector(TYPED_IN) ?? keys;
  const top = box.getBoundingClientRect().top + box.clientTop;
  return (
    first.getBoundingClientRect().top >= top - 0.5 &&
    keys.getBoundingClientRect().bottom <= top + box.clientHeight + 0.5
  );
}

/**
 * What the operator does that makes the scroll theirs (followOpenTool stops at the first). A click alone too: what a
 * screen reader's or Voice Control's press sends, with no press or key before it. Help switched so with QR code open at
 * 1024 × 645 left the follow on, and the next size change scrolled the tools' box 100 px (GA28b's help-switch :456).
 * The click that opens a tool is over before its follow starts (ToolDock.tsx follows from the opening's layout).
 */
const OPERATOR_ACTS = ['wheel', 'pointerdown', 'keydown', 'touchstart', 'click'] as const;

/**
 * Follow an opened tool into view as its panel settles: `reveal` again each time the panel or the tools' box it scrolls
 * in (WHOLE_BOX) changes size, until the operator acts (a wheel, a press, a key, a touch, a click: the scroll is theirs from then)
 * or what it returns is called (the tool closes, or another opens). What a panel holds can arrive after it opens (OSC's
 * state, read from the main process; Chat's messages; the inputs the system lists): brought into view only as it opened,
 * its next frame and its motion's end, a panel that grew between was seen half out of the box until its motion ended
 * (H28's SOLO run at 1280 × 720: OSC's 96 px under the box). A size change is heard before the frame is drawn, so the
 * operator never sees it out of view. Without ResizeObserver, nothing is followed. Never in LIVE's whole column
 * (a28-fix-vcs696): where LIVE gives way and the whole column is the box that scrolls (1024 × 645 with a video's bar and LIVE's rows up), a
 * later size change (Messages' list arriving late, a message made elsewhere) brought the column down with no hand on the
 * window, LIVE's picture, Next and Back and a cued video's Go with it, as the show changed. There a size change brings
 * nothing into view; the operator's own opening still does (ToolDock.tsx), and the tools' own box still follows.
 *
 * `acted` is told at the operator's first act, once (not when what it returns is called): the opening's own reveals, in
 * its next frame and as its motion ends (ToolDock.tsx), bring nothing after it either. Where that frame or that end came
 * late (GA28c to GA28f's help-switch :456 on CI's Mac VM, pro Mode at 1024 × 645), they came after Help's press and
 * scrolled the tools' box by the reveal's distance (Audio 4 px, Lower Thirds 68, QR code 100), against the operator.
 */
export function followOpenTool(
  panel: HTMLElement,
  reveal: () => void,
  events: Pick<Window, 'addEventListener' | 'removeEventListener'> = window,
  acted: () => void = () => undefined,
): () => void {
  if (typeof ResizeObserver !== 'function') {
    const act = () => {
      for (const kind of OPERATOR_ACTS) events.removeEventListener(kind, act, true);
      acted();
    };
    for (const kind of OPERATOR_ACTS) events.addEventListener(kind, act, { capture: true, passive: true });
    return () => {
      for (const kind of OPERATOR_ACTS) events.removeEventListener(kind, act, true);
    };
  }
  // Once stopped, never again: not even a size change already heard when the operator acted.
  let following = true;
  const seen = new ResizeObserver(() => {
    if (following && !holdsLive(scrollingBox(panel))) reveal();
  });
  seen.observe(panel);
  const box = panel.closest(`[${WHOLE_BOX}]`);
  if (box) seen.observe(box);
  // And before its first frame: a size change is heard only as a frame is drawn, and what the panel holds and the box
  // it scrolls in can change in the task that opens it, after its opening's reveal (ToolDock.tsx's layout effect runs
  // before LiveColumn's, which judges whether LIVE stands and so whether the tools' box scrolls). Where no frame came in
  // time (GA28b on CI's Mac VM: a28-ui-tools :343, Audio's panel left 3.5 px under the box at 1512 × 982, the box never
  // scrolled), a change in the page, heard before the task ends, brings it into view where it moved the panel's height,
  // the box it scrolls in or that box's height; a change that moves none of them brings nothing. Only until that first
  // frame, when the ResizeObserver above has them: from then on nothing here reads the page as what a panel shows
  // changes (Timers' time, Chat's messages, many times a second), and only a size change is heard.
  let changes: MutationObserver | null = null;
  let firstFrame = 0;
  if (typeof MutationObserver === 'function') {
    const measure = () => {
      const scroller = scrollingBox(panel);
      return { scroller, panel: panel.getBoundingClientRect().height, view: scroller?.clientHeight ?? 0 };
    };
    let last = measure();
    const observer = new MutationObserver(() => {
      if (!following || changes !== observer) return;
      const now = measure();
      if (now.scroller === last.scroller && now.panel === last.panel && now.view === last.view) return;
      last = now;
      if (!holdsLive(now.scroller)) reveal();
    });
    observer.observe(panel, { childList: true, subtree: true, attributes: true, characterData: true });
    if (box) observer.observe(box, { attributes: true });
    changes = observer;
    if (typeof requestAnimationFrame === 'function')
      firstFrame = requestAnimationFrame(() => {
        firstFrame = 0;
        observer.disconnect();
        changes = null;
      });
  }
  const stop = () => {
    following = false;
    seen.disconnect();
    changes?.disconnect();
    changes = null;
    if (firstFrame !== 0 && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(firstFrame);
    for (const kind of OPERATOR_ACTS) events.removeEventListener(kind, act, true);
  };
  const act = () => {
    stop();
    acted();
  };
  for (const kind of OPERATOR_ACTS) events.addEventListener(kind, act, { capture: true, passive: true });
  return stop;
}

/** Whether `box` holds LIVE's block (live-stand.ts LIVE_BLOCK): LIVE's whole column, as LIVE gives way. */
function holdsLive(box: HTMLElement | null): boolean {
  return box !== null && box.querySelector(`[${LIVE_BLOCK}]`) !== null;
}

/** Scroll the box an opened tool is in so its button and the top of its panel are in view (revealDelta). */
export function revealOpenTool(button: HTMLElement, panel: HTMLElement): void {
  const box = scrollingBox(panel);
  if (!box) return;
  const b = box.getBoundingClientRect();
  const top = b.top + box.clientTop;
  const delta = revealDelta(
    { top: button.getBoundingClientRect().top, bottom: panel.getBoundingClientRect().bottom },
    { top, bottom: top + box.clientHeight },
  );
  if (delta !== 0) box.scrollTop += delta;
}

/** Where an open tool's box stands in the window, how tall what it holds is, and what only the operator's hand sizes. */
export interface ToolStand31 {
  readonly top: number;
  /** The box's own height. */
  readonly high: number;
  readonly tall: number;
  /** The window's size and the column's width. */
  readonly sized: string;
}

/**
 * How far what the open tool holds was pushed down (up: under 0) as LIVE over it took more room or gave it back. What
 * sizes itself by the box (Chat's messages) keeps its foot where it is, so its keys there were not pushed. 0 as the
 * window or the column is sized by hand, and as only what the tool holds grows.
 */
export function toolPush31(was: ToolStand31, now: ToolStand31): number {
  const down = now.top - was.top;
  if (was.sized !== now.sized || Math.abs(down) < 0.5) return 0;
  const fitted = now.tall - was.tall;
  return down + (down > 0 ? Math.min(0, Math.max(-down, fitted)) : Math.max(0, Math.min(-down, fitted)));
}

/**
 * The open tool stays where it is drawn as LIVE over it takes or gives back room (alpha.31): a sound starting gives LIVE
 * its Back 15 s and Forward 15 s, 42 px, and a message's Show went down by as much under the hand about to press it. The
 * tool's own box scrolls by what it was pushed, before any frame, whoever's scroll it is: LIVE, the notices and
 * the Sound desk stand. Where there is not that much to scroll to, `drawer` (what the box scrolls) keeps the room for it
 * at its foot, or at its head, until the tool closes. Nothing in the first two frames: LIVE may give way as a tool opens.
 *
 * `toTop` puts the tool at its box's top as it opened, where it is drawn since. `stands`: since then only LIVE has taken or
 * given back room, and the tool stood. Brought into view again then, before the operator's first act, a message's Show
 * moved by 5 px as a sound started: its room was 10 px lower, and it was put in the middle of that (alpha.31).
 */
export function holdOpenTool31(
  box: HTMLElement,
  drawer: HTMLElement,
  panel: HTMLElement,
): { readonly toTop: () => void; readonly stands: () => boolean; readonly stop: () => void } {
  let head = 0;
  let foot = 0;
  // What the tool was pushed since it opened: where its top is, over the box's.
  let pushed = 0;
  // How far it was scrolled past that as the box last got room at its foot.
  let kept = 0;
  // Where it was scrolled to before the box changed: one that grows cuts the scroll short before anyone hears of it.
  let at = box.scrollTop;
  const place = (to: number) => {
    const holds = drawer.getBoundingClientRect().height - head - foot;
    head = Math.max(0, -to);
    foot = to > 0 ? Math.max(0, to + box.clientHeight - holds) : 0;
    drawer.style.paddingBlock = head + foot > 0 ? `${String(head)}px ${String(foot)}px` : '';
    box.scrollTop = Math.max(0, to);
    at = box.scrollTop;
  };
  const stand = (): ToolStand31 => ({
    top: box.getBoundingClientRect().top,
    high: box.clientHeight,
    // Its own height, whatever its opening movement makes of it.
    tall: panel.offsetHeight,
    sized: `${String(innerWidth)} ${String(innerHeight)} ${String(box.clientWidth)}`,
  });
  let last = stand();
  // Where it stood as it was last brought to its top, and whether LIVE has pushed it since.
  let brought = last;
  let since = false;
  const toTop = () => {
    place(pushed + kept);
    brought = stand();
    since = false;
  };
  const stands = () => {
    const now = stand();
    return (
      since &&
      now.sized === brought.sized &&
      now.tall === brought.tall &&
      // Its box ends where it did: no notice came or went under it.
      Math.abs(now.top + now.high - brought.top - brought.high) < 1
    );
  };
  if (typeof ResizeObserver !== 'function') return { toTop, stands, stop: () => undefined };
  let settled = false;
  const scrolled = () => {
    if (box.getBoundingClientRect().top === last.top && box.clientHeight === last.high) at = box.scrollTop;
  };
  box.addEventListener('scroll', scrolled, { passive: true });
  const hear = () => {
    const was = last;
    const now = stand();
    const push = settled ? toolPush31(was, now) : 0;
    if (was.sized !== now.sized) pushed = kept = 0;
    last = now;
    if (push === 0) {
      // A notice under the tool goes, by itself too: the box grows at its foot, and may have cut the scroll short.
      if (settled && was.sized === now.sized && was.tall === now.tall && was.high < now.high) {
        kept = at - head - pushed;
        place(at - head);
      }
      return;
    }
    pushed += push;
    since = true;
    const cut = box.scrollTop < at && box.scrollTop + box.clientHeight >= box.scrollHeight - 1;
    place((cut ? at : box.scrollTop) - head + push);
  };
  const seen = new ResizeObserver(hear);
  seen.observe(box);
  seen.observe(panel);
  // And at once as a row comes to LIVE or leaves it, before anything in the page can find the tool where that put it.
  const rows = typeof MutationObserver === 'function' ? new MutationObserver(hear) : null;
  for (const lower of box.ownerDocument.querySelectorAll('[data-live-lower]'))
    rows?.observe(lower, { childList: true });
  let frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(() => {
      settled = true;
    });
  });
  return {
    toTop,
    stands,
    stop: () => {
      cancelAnimationFrame(frame);
      seen.disconnect();
      rows?.disconnect();
      box.removeEventListener('scroll', scrolled);
      drawer.style.paddingBlock = '';
    },
  };
}

/** A field to type in: one whose focus Chromium brings into view only as far as its caret shows. */
export const TYPED_IN = 'textarea, input, [contenteditable]:not([contenteditable="false"])';

/**
 * A field to type in that the keyboard gave the focus to in alpha.29's arranged tools' box (ToolDock.tsx's
 * tool-drawer-scroll in Pro Mode), brought whole into that box with its ring's room (app.css :focus-visible's
 * scroll-margin-block). Chromium brings a focused button whole into view, but a field only as far as its caret shows:
 * Chat's message box, its caret on its first line in sight, was left 15 px under the box's foot at 1410 × 900 and its
 * ring cut there (focus-keeper.spec.ts:456, SC-HOVER2). Only that box scrolls, the least that shows the field (its top
 * where it is taller than the box); anything else, or a field seen whole already, moves nothing.
 */
export function revealFocusedField(box: HTMLElement, field: Element): void {
  if (!field.matches(TYPED_IN)) return;
  const margin = getComputedStyle(field);
  const b = box.getBoundingClientRect();
  const top = b.top + box.clientTop;
  const shown = field.getBoundingClientRect();
  const delta = revealDelta(
    {
      top: shown.top - (Number.parseFloat(margin.scrollMarginTop) || 0),
      bottom: shown.bottom + (Number.parseFloat(margin.scrollMarginBottom) || 0),
    },
    { top, bottom: top + box.clientHeight },
  );
  if (delta !== 0) box.scrollTop += delta;
}
