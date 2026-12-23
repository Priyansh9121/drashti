import { createElement } from 'react';
import { cx } from './cx';
import { Check } from './icons';
import './choice.css';

/*
 * One choice card (alpha.28 UI pass, P6; reports/ui29/audit/tools.md X4 and O5). There were six ways to say "this
 * one is chosen": a thicker edge, a badge after the name, bold words (which widened them, so a name was cut again and
 * the chips after it moved sideways), a hover that changed only the words' colour, and none at all. Now one card:
 * - at rest, the look's field edge on its second panel, at the look's own corner;
 * - pointed at, its fill a step warmer with a lit top edge and a crisp lower edge (Sutra's buttons), only where a
 *   pointer can hover;
 * - pressed, Sutra's sink;
 * - chosen, a 2 px ring in the accent drawn INSIDE its edge, and a tick in a slot the card always holds (ChosenMark),
 *   so choosing changes no size and no word.
 * The looks of these states are ui/choice.css's, keyed on the marks given here, so each Layout can draw its own
 * (Rekha's underline). Spread onto the card's own button: `<button {...choiceCard(chosen, 'flex flex-col p-2')}>`.
 */

/** The card at rest: its edge (one pixel, whatever its state), its fill and its corner. */
const CARD = 'border border-field bg-panel-2 text-left';
/** A card's corner, or a chip's (a row of small choices: the Lower Thirds studio's backdrops and words). */
const CORNER = { card: 'rounded-lg', chip: 'rounded-md' } as const;

export function choiceCard(
  chosen: boolean,
  className?: string,
  shape: keyof typeof CORNER = 'card',
): {
  className: string;
  'data-choice-card': '';
  'data-key31': 'quiet';
  'data-chosen': 'true' | undefined;
} {
  return {
    className: cx(CORNER[shape], CARD, className),
    'data-choice-card': '',
    // In the approved colours it is a low key, and a full one once it is chosen (styles/buttons31.css).
    'data-key31': 'quiet',
    'data-chosen': chosen ? 'true' : undefined,
  };
}

/**
 * The tick in a chosen card, in a slot every card holds (AP3): a long name is cut at the same place chosen or not.
 * "Chosen" is said with it for a screen reader. In a contrast theme the tick's stroke is the theme's text colour, and
 * the card's edge its highlight (ui/choice.css), so the choice is told by more than colour there too.
 */
export function ChosenMark({ chosen }: { chosen: boolean }) {
  return createElement(
    'span',
    { 'data-chosen-mark': '', className: 'flex w-4 shrink-0 items-center justify-center text-accent' },
    chosen
      ? [
          createElement(Check, { key: 'tick', size: 14, strokeWidth: 2.5, 'aria-hidden': true }),
          createElement('span', { key: 'words', className: 'sr-only' }, 'Chosen'),
        ]
      : null,
  );
}
