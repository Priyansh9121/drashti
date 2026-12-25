import type { ReactElement } from 'react';
import { describe, expect, it } from 'vitest';
import { ChosenMark, choiceCard } from './choice';
import { INSET_CARD, LIST_CARD, insetCard, listCard } from '../lists/cards';

/*
 * The dialogs' shared parts (alpha.28 UI pass, audit/tools.md X2 and X4): one choice card and one inset card,
 * where there were six looks for "this one is chosen" and five radii for "a group of settings in a box". Unit tests
 * run without a page, so what is checked here is what each part gives its element: the same box chosen or not
 * (choosing never resizes a card or makes its words bold), and the marks the style sheets key on (ui/buttons/choice.css,
 * the Layouts' sheets).
 */

describe('a choice card (X4)', () => {
  it('is the same box chosen or not: only data-chosen differs, so choosing moves nothing', () => {
    const rest = choiceCard(false);
    const chosen = choiceCard(true);
    expect(chosen.className).toBe(rest.className);
    expect(rest['data-choice-card']).toBe('');
    expect(chosen['data-choice-card']).toBe('');
    expect(rest['data-chosen']).toBeUndefined();
    expect(chosen['data-chosen']).toBe('true');
  });

  it('never goes bold, and its edge is one pixel whatever its state (the ring is drawn inside it)', () => {
    const { className } = choiceCard(true);
    expect(className).not.toMatch(/\bfont-(?:bold|semibold|medium)\b/u);
    expect(className).not.toMatch(/\bborder-[2-8]\b/u);
    expect(className).toMatch(/(?:^| )border(?: |$)/u);
    // The look's own corner (never Tailwind's fixed 4 px), the look's own field edge and fill.
    expect(className).toMatch(/(?:^| )rounded-lg(?: |$)/u);
    expect(className).toMatch(/(?:^| )border-field(?: |$)/u);
    expect(className).toMatch(/(?:^| )bg-panel-2(?: |$)/u);
  });

  it('a chip is the same, at a control’s corner', () => {
    expect(choiceCard(true, 'h-7', 'chip').className).toBe(choiceCard(false, 'h-7', 'chip').className);
    expect(choiceCard(false, 'h-7', 'chip').className).toMatch(/^rounded-md /u);
    expect(choiceCard(false, 'h-7', 'chip').className).not.toMatch(/\brounded-lg\b/u);
  });

  it('keeps the caller’s own layout classes after its own', () => {
    expect(choiceCard(false, 'flex flex-col gap-2 p-2').className).toMatch(/ flex flex-col gap-2 p-2$/u);
  });
});

describe('the chosen mark (AP3)', () => {
  type Mark = ReactElement<{ 'data-chosen-mark'?: string; className?: string; children?: unknown }>;
  it('holds the same room chosen or not, so a long name is cut the same either way', () => {
    const rest = ChosenMark({ chosen: false }) as Mark;
    const chosen = ChosenMark({ chosen: true }) as Mark;
    expect(rest.props.className).toBe(chosen.props.className);
    expect(rest.props.className).toMatch(/\bshrink-0\b/u);
    expect(rest.props.className).toMatch(/\bw-4\b/u);
    expect(rest.props['data-chosen-mark']).toBe('');
    expect(rest.props.children).toBeFalsy();
    expect(chosen.props.children).toBeTruthy();
  });
});

describe('an inset card (X2)', () => {
  it('is one box at one radius, marked for the Layouts', () => {
    expect(INSET_CARD).toBe('rounded-lg border border-line bg-panel-2 p-3');
    expect(insetCard()).toEqual({ className: INSET_CARD, 'data-inset-card': '' });
    expect(insetCard('space-y-2').className).toBe(`${INSET_CARD} space-y-2`);
    // One that sets its own padding has none of the card's.
    expect(insetCard('px-3 py-2', false).className).toBe(
      'rounded-lg border border-line bg-panel-2 px-3 py-2',
    );
  });

  it('a list card is the same box, its rows ruled', () => {
    expect(LIST_CARD).toBe('divide-y divide-line rounded-lg border border-line bg-panel-2');
    expect(listCard('text-sm')).toEqual({ className: `${LIST_CARD} text-sm`, 'data-list-card': '' });
  });
});
