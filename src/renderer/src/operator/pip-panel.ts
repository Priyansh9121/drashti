import type { PipPlace } from '../../../shared/engine/state';
import { PIP_CORNER_NAMES, PIP_SIZE_NAMES } from '../../../shared/pip';

/*
 * Picture in Picture's panel beside LIVE (alpha.27, pipux10; the owner, 9 Dec: "it was hard for users to figure out how
 * to use it, even with the guide, a user should be able to use it very easily"), worked out as pure functions: what it
 * starts on, its one button's words and when it can be pressed, the line under it saying why, and the "On the screens
 * now" line. PipPanel.tsx draws them.
 *
 * One rule, said on the panel: WHAT is in the box waits for the button (Show on the screens, or Put this in instead
 * with a box up), so a stray click on a choice never changes the hall; WHERE and the SIZE move a box up at once (and,
 * with none up, are where the next one goes).
 */

/** What the box can hold, as the panel names it (the engine's PipSource kinds). */
export type PanelKind = 'input' | 'media' | 'slides';

/**
 * The three choices, the camera first: what a volunteer most often wants small. `short` is the word on its tile
 * (alpha.27 A, the owner's yes: one short row); `label` stays its name for a screen reader and its tooltip.
 */
export const PANEL_KINDS: readonly { id: PanelKind; label: string; short: string; line: string }[] = [
  { id: 'input', label: 'Camera', short: 'Camera', line: 'A camera or a capture input on this computer.' },
  {
    id: 'media',
    label: 'Picture or video',
    short: 'Picture',
    line: 'From Media in the Library. A video plays without sound.',
  },
  {
    id: 'slides',
    label: 'The slides',
    short: 'Slides',
    line: 'The slides go small; the main picture shows the background.',
  },
];

/** How many of each there are to choose from (null: still looking). */
interface Counts {
  inputs: number | null;
  media: number | null;
}

const has = (kind: PanelKind, { inputs, media }: Counts): boolean =>
  kind === 'slides' || (kind === 'input' ? (inputs ?? 0) > 0 : (media ?? 0) > 0);

/**
 * What the panel starts on: the last thing put in the box this run while there is one of it, else a camera, else a
 * picture or video. Never the slides by itself (the dialog's start until alpha.27, the least expected: the slide goes
 * small and the main picture shows only the background). Nothing to show: nothing chosen.
 */
export function startKind({ last, ...counts }: Counts & { last: PanelKind | null }): PanelKind | null {
  if (last !== null && has(last, counts)) return last;
  if (has('input', counts)) return 'input';
  if (has('media', counts)) return 'media';
  return null;
}

/** Why nothing reaches the hall while practising (rc4 review 9), as the dialog says it. */
export const PRACTICE_LINE =
  'Practice is on: Picture in Picture works the hall’s screens. Stop practising first.';

const SHOW = 'Show on the screens';
const INSTEAD = 'Put this in instead';

/** The panel's one button (null: none, the box up holding what is chosen), whether it can be pressed, and its line. */
export interface PanelAction {
  button: typeof SHOW | typeof INSTEAD | null;
  enabled: boolean;
  /** Null: no line (a box up holding what is chosen: On the screens now says it, alpha.27 A). */
  line: string | null;
}

/**
 * The one button and the line under it: what pressing it does, or why it cannot be pressed now. `same`: the box up
 * holds what is chosen already.
 */
export function panelAction({
  up,
  same,
  practising,
  kind,
  inputs,
  media,
}: Counts & { up: boolean; same: boolean; practising: boolean; kind: PanelKind | null }): PanelAction {
  const button = up ? INSTEAD : SHOW;
  if (practising) return { button: up && same ? null : button, enabled: false, line: PRACTICE_LINE };
  if (up && same) return { button: null, enabled: false, line: null };
  const why = (line: string): PanelAction => ({ button, enabled: false, line });
  if (kind === null) return why('Choose what to show small first.');
  if (kind === 'input' && inputs === null) return why('Looking for cameras…');
  if (kind === 'input' && inputs === 0) return why('No camera yet: add one, or choose a picture or video.');
  if (kind === 'media' && media === null) return why('Looking for pictures and videos…');
  if (kind === 'media' && media === 0)
    return why('No pictures or videos yet: import some in the Library first.');
  return up
    ? { button, enabled: true, line: 'What is on the screens stays until you press Put this in instead.' }
    : {
        button,
        enabled: true,
        line: 'Not on the screens yet: nothing reaches the hall until you press Show on the screens.',
      };
}

/** Where the box is and its size, in words: "bottom right, Medium". */
export function placeWords(place: PipPlace): string {
  const where = place.corner === null ? 'where it was dragged' : PIP_CORNER_NAMES[place.corner].toLowerCase();
  return `${where}, ${PIP_SIZE_NAMES[place.size].label}`;
}

/** The "On the screens now" line: what is in the box, swapped or not, then where and how big. */
export function boxLine(name: string, place: PipPlace, swapped: boolean): string {
  // The box's name as a line's start: "the slides" (render/pip.ts pipName) as "The slides".
  const named = name.charAt(0).toUpperCase() + name.slice(1);
  const what = swapped ? `${named}, swapped: it is big, the background is small` : named;
  return `${what} · ${placeWords(place)}`;
}

/**
 * A row of choices' keys (its corners, sizes and what to show) only when the keyboard put the focus on it
 * (focus-origin.ts, as useKeymap's Space rule): a choice the mouse made keeps the arrows, Home and End the show's
 * (alpha.27, review of pipux10's panel: after a click on Top left, → moved the box on the hall's screens and not the
 * slide). Tabbed to, the arrows move the choice as in any radio group (ui/radio.ts).
 */
export function keyboardOnly<E extends { target: unknown }>(
  byKeyboard: (el: unknown) => boolean,
  keys: (event: E) => void,
): (event: E) => void {
  return (event) => {
    if (byKeyboard(event.target)) keys(event);
  };
}

/**
 * After a drop-down's choice the mouse made, the drop-down lets the focus go, so the show's keys (which a focused
 * drop-down keeps, useKeymap isTyping) work again at once; one the keyboard chose from keeps it.
 */
export function letGoAfterPointer(el: { blur(): void }, byKeyboard: (el: unknown) => boolean): void {
  if (!byKeyboard(el)) el.blur();
}

/** What `thinBarWidth` reads and makes: a page's elements, as much as measuring a probe needs. */
export interface ProbeDocument {
  createElement(tag: 'div'): {
    style: { cssText: string };
    readonly offsetWidth: number;
    readonly clientWidth: number;
    remove(): void;
  };
  body: { appendChild(node: unknown): unknown };
}

let measuredBar: number | null = null;

/**
 * The width a thin scrollbar (app.css: every one is thin) takes from what it scrolls: 0 where scrollbars float over
 * the page (a Mac's, by default), about 11 px on Windows. Measured once, on a hidden probe that always scrolls.
 */
export function thinBarWidth(doc: ProbeDocument): number {
  if (measuredBar !== null) return measuredBar;
  const probe = doc.createElement('div');
  probe.style.cssText = [
    'position:absolute',
    'top:-9999px',
    'left:-9999px',
    'width:100px',
    'height:50px',
    'overflow-y:scroll',
    'scrollbar-width:thin',
    'visibility:hidden',
  ].join(';');
  doc.body.appendChild(probe);
  measuredBar = Math.max(0, probe.offsetWidth - probe.clientWidth);
  probe.remove();
  return measuredBar;
}

/**
 * The scrollers around a panel under LIVE that keep a bar's room while LIVE stands, whether they overflow or not
 * (scrollbar-gutter: stable), and that scroll nothing while the whole column scrolls: LIVE's room (live-rest) and the
 * rail's drawer (tool-drawer-scroll). LIVE's scroller (live-scroll) keeps its own either way, so it is not counted.
 */
export const BARS_KEPT_WHILE_STANDING = 2;

/**
 * The room the panel leaves at its right while LIVE does not stand (alpha.27, pipux10, found naming the panel in
 * live-stand.ts for review11). In a short window, while LIVE stands, the rail's drawer always scrolls the panel (some 600 px in a
 * drawer of 400 at most), so its scrollbar takes `bar` from the panel's width; while the whole column scrolls instead,
 * the drawer does not, and the panel would be that much wider. Its first part (data-live-whole) wraps by its width, so
 * its height, and with it LiveColumn's verdict (live-stand.ts), could change with the verdict itself, round and round.
 * The same room as the scrollbar keeps the panel's width, and so its first part's height, one and the same either way.
 * Only in a short window (live-stand.ts SHORT_WINDOW), the one where the verdict is judged by that height
 * (wholeFitsUnderLive): in a taller one it never is, so where LIVE gives way there for another reason (the notices
 * taking the room under it), the room kept would only be empty, about 11 px at the panel's right on Windows (review12's
 * E1, alpha.27).
 * Since GA28 rehearsal 2 (a25-rail-drawer :330) LIVE's room keeps a bar's room too while LIVE stands, whether it
 * overflows or not (live-rest, LiveColumn.tsx), as the drawer does (tool-drawer-scroll, ToolDock.tsx): so the room
 * kept is both bars' (BARS_KEPT_WHILE_STANDING). With one only, Chat's messages were 11 px narrower while LIVE stood
 * than while the column scrolled, on CI's Mac VM (GA28b, pip-panel.spec.ts's one-width test).
 */
export function gutterWhileScrolling(standing: boolean, short: boolean, bar: number): number {
  return standing || !short ? 0 : bar * BARS_KEPT_WHILE_STANDING;
}
