import { useEffect, useState } from 'react';

/*
 * How the remote is laid out (Session 18): tabs on a phone; on a tablet held upright (or a narrow window), the
 * playlist or the library beside the show; held sideways (or a wide window), the live picture, the notes and Next
 * beside the slides. A phone held sideways (844 × 390, say) is as wide as a small tablet but far too short for its
 * columns, Back and Next and a header: it keeps a phone's tabs (Session 54, D5 review; until then it took the
 * upright tablet's columns, its middle a sliver), with Back, Next and the tabs at its side instead of under the middle
 * (alpha.21, the fit pass: under it they left a middle about 150 px high, too short for the live picture).
 */

export type RemoteLayout = 'phone' | 'sideways' | 'wide' | 'landscape';

export const WIDE = '(min-width: 768px)';
export const LANDSCAPE = '(min-width: 1000px) and (orientation: landscape)';
/** A window this short is a phone held sideways (the shortest tablet is 744 CSS pixels each way). */
export const SHORT = '(max-height: 500px)';

/** The layout for the page's media queries as they answer now. */
export function layoutFor(matches: (query: string) => boolean): RemoteLayout {
  if (matches(SHORT)) return 'sideways';
  return matches(LANDSCAPE) ? 'landscape' : matches(WIDE) ? 'wide' : 'phone';
}

/** What typingIn reads of the element with the focus. */
export interface Focused {
  tagName: string;
  type?: string;
  readOnly?: boolean;
  disabled?: boolean;
  isContentEditable?: boolean;
}

/** Inputs the on-screen keyboard never writes in: buttons, boxes to tick, sliders, pickers of a file or a colour. */
const NOT_TYPED = new Set([
  'button',
  'checkbox',
  'color',
  'file',
  'hidden',
  'image',
  'radio',
  'range',
  'reset',
  'submit',
]);

/**
 * Whether the person is typing: the element with the focus is a field the on-screen keyboard writes in (a text box of
 * any kind, a text area, editable words), so on a phone the keyboard is up or coming.
 */
export function typingIn(focused: Focused | null): boolean {
  if (!focused || focused.readOnly === true || focused.disabled === true) return false;
  const tag = focused.tagName.toUpperCase();
  if (tag === 'TEXTAREA') return true;
  if (tag === 'INPUT') return !NOT_TYPED.has((focused.type ?? 'text').toLowerCase());
  return focused.isContentEditable === true;
}

/** Where the remote is laid out, and the window's width then. */
export interface LaidOut {
  layout: RemoteLayout;
  width: number;
}

/**
 * The layout as the window changes (owner, 11 Dec 2026, alpha.28: "when connected a remote device, i cant type name in
 * chat to start"). While the person types, a change that leaves the width as it was is the on-screen keyboard coming
 * or going: a browser that makes the page shorter under it (some apps' own browsers, older Android browsers) left an
 * upright phone about 330 px high, which SHORT took for a phone held sideways, so the page was laid out again under
 * the finger and the field, its words and the keyboard went at each try. The layout stays until the typing ends (the
 * window's next change then is followed); a phone turned, a new width, is followed at once. Unchanged, the same.
 */
export function nextLayout(was: LaidOut, now: LaidOut, typing: boolean): LaidOut {
  if (now.width === was.width && (typing || now.layout === was.layout)) return was;
  return now;
}

/** The layout now, again as the window changes size or is turned (never under the keyboard: nextLayout). */
export function useLayout(): RemoteLayout {
  // The page's own width: the keyboard and a pinch-zoom leave it as it is, a phone turned changes it.
  const read = (): LaidOut => ({
    layout: layoutFor((query) => matchMedia(query).matches),
    width: document.documentElement.clientWidth,
  });
  const [laid, setLaid] = useState(read);
  useEffect(() => {
    const queries = [LANDSCAPE, WIDE, SHORT].map((q) => matchMedia(q));
    const on = () => {
      // Read as the window changed, not when React takes the change.
      const now = read();
      const typing = typingIn(document.activeElement);
      setLaid((was) => nextLayout(was, now, typing));
    };
    for (const q of queries) q.addEventListener('change', on);
    // Every change of size, not only those a query answers differently: the width stays the page's own, and a change
    // held while typing is taken as the keyboard goes.
    window.addEventListener('resize', on);
    return () => {
      for (const q of queries) q.removeEventListener('change', on);
      window.removeEventListener('resize', on);
    };
  }, []);
  return laid.layout;
}
