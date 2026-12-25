import type { PipPlace } from '../../../../shared/engine/state';
import { PIP_CORNER_NAMES, PIP_SIZE_NAMES } from '../../../../shared/pip/pip';

/*
 * What Picture in Picture's window (pip/PipWindow.tsx) and the practice show's dialog (PipDialog.tsx) share, worked out
 * as pure functions: what can go in the box, what they start on, and the line saying what is up. They were made for its
 * panel beside LIVE (alpha.27, pipux10), which the window replaced; the drawer's room below was too, and is now kept for
 * the tools' tallest panel (drawer-gutter.ts).
 */

/** What the box can hold, as the window names it (the engine's PipSource kinds). */
export type PanelKind = 'input' | 'media' | 'slides';

/** The three choices, the camera first: what a volunteer most often wants small. */
export const PANEL_KINDS: readonly { id: PanelKind; label: string; line: string }[] = [
  { id: 'input', label: 'Camera', line: 'A camera or a capture input on this computer.' },
  {
    id: 'media',
    label: 'Picture or video',
    line: 'From Media in the Library. A video plays without sound.',
  },
  {
    id: 'slides',
    label: 'The slides',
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
 * What it starts on: the last thing put in the box this run while there is one of it, else a camera, else a
 * picture or video. Never the slides by itself (the dialog's start until alpha.27, the least expected: the slide goes
 * small and the main picture shows only the background). Nothing to show: nothing chosen.
 */
export function startKind({ last, ...counts }: Counts & { last: PanelKind | null }): PanelKind | null {
  if (last !== null && has(last, counts)) return last;
  if (has('input', counts)) return 'input';
  if (has('media', counts)) return 'media';
  return null;
}

/** Where the box is and its size, in words: "bottom right, Medium". */
export function placeWords(place: PipPlace): string {
  const where = place.corner === null ? 'where it was dragged' : PIP_CORNER_NAMES[place.corner].toLowerCase();
  return `${where}, ${PIP_SIZE_NAMES[place.size].label}`;
}

/** The line saying what is up: what is in the box, swapped or not, then where and how big. */
export function boxLine(name: string, place: PipPlace, swapped: boolean): string {
  // The box's name as a line's start: "the slides" (render/pip-box/pip.ts pipName) as "The slides".
  const named = name.charAt(0).toUpperCase() + name.slice(1);
  const what = swapped ? `${named}, swapped: it is big, the background is small` : named;
  return `${what} · ${placeWords(place)}`;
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
 * The drawer's is the only bar: LIVE's room (live-rest, LiveColumn.tsx) keeps none of its own, as it never scrolls
 * (GA28b: with a bar's room kept there too, Chat was a bar narrower while LIVE stood, pip-panel.spec.ts's one-width
 * test, and the tools a bar inside LIVE's picture, look-depth.spec.ts).
 * `bar` is asked for only where that room is kept: the first time, it lays the whole window out.
 */
export function gutterWhileScrolling(standing: boolean, short: boolean, bar: () => number): number {
  return standing || !short ? 0 : bar();
}
