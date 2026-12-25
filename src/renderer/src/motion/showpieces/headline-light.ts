/*
 * The light in Today's greeting (alpha.31, the owner's photo of 23 Dec): the metal its letters are drawn in has two soft
 * lights, and while the mouse is over Today's upper part one of them lies under the hand, as light on brushed gold. It is
 * the same metal moved along, so every place of it reads as it did when it stood still (metalWords31,
 * shared/appearance/colours/approved-look.ts). The letters keep their place; operator/today/layout-today.css draws it and eases it.
 *
 * It has no listener of its own: motion/console/console-pointer-bindings.ts, which hears the mouse, says where it is.
 */

/** Today's upper part, and the words in it that wear the metal. */
const UPPER = '[data-headline-light31]';
const WORDS = '[data-today-greeting]';
/** Where the two lights stand in the metal, in letters' heights from its start (headline-light.test.ts works them out). */
export const LIGHTS31 = [1.59, 6.17] as const;

/** The light nearest to a hand `at` letters' heights from the words' start: that one goes with it. */
export const nearestLight31 = (at: number): number =>
  Math.abs(at - LIGHTS31[0]) <= Math.abs(at - LIGHTS31[1]) ? LIGHTS31[0] : LIGHTS31[1];

export interface HeadlineLight31 {
  /** The mouse is on `target`; null while no flourish may play. */
  follow: (target: Element | null, clientX: number) => void;
  /** Back to its still place. */
  back: () => void;
}

export function headlineLight31(
  win: Pick<Window, 'requestAnimationFrame' | 'cancelAnimationFrame' | 'getComputedStyle'>,
  boxOf: (node: Element) => Pick<DOMRect, 'left'>,
): HeadlineLight31 {
  let lit: { words: HTMLElement; size: number; light: number | null } | null = null;
  let x = 0;
  let frame = 0;
  const back = () => {
    win.cancelAnimationFrame(frame);
    frame = 0;
    lit?.words.removeAttribute('data-lit31');
    lit?.words.style.removeProperty('--light31');
    lit = null;
  };
  const draw = () => {
    frame = 0;
    if (!lit) return;
    const at = (x - boxOf(lit.words).left) / lit.size;
    lit.light ??= nearestLight31(at);
    lit.words.setAttribute('data-lit31', '');
    lit.words.style.setProperty('--light31', `${(at - lit.light).toFixed(3)}em`);
  };
  const follow = (target: Element | null, clientX: number) => {
    const words = target?.closest(UPPER)?.querySelector<HTMLElement>(WORDS);
    // While its words unfold each wears its own part of the metal (WordReveal.tsx): the light waits for the last.
    if (!words || words.querySelector('.word31')) {
      back();
      return;
    }
    if (words !== lit?.words) {
      back();
      const size = Number.parseFloat(win.getComputedStyle(words).fontSize);
      if (!(size > 0)) return;
      lit = { words, size, light: null };
    }
    x = clientX;
    frame ||= win.requestAnimationFrame(draw);
  };
  return { follow, back };
}
