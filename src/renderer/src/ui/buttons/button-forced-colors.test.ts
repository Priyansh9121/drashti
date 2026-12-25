import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { ButtonSize, ButtonVariant } from './Button';
import { Button, buttonClass, IconButton } from './Button';
import { ChevronDown } from '../drawing/icons';

/*
 * A button that can't be pressed, in a contrast theme (Windows' forced colours; alpha.27, ui3-help-rail's N1 on the
 * Tools rail's steps, the lead's ruling (b): every button). Outside forced colours a disabled button fades to 40 % (the
 * primary draws its own quiet look at full strength instead). In forced colours the system draws a button in the
 * theme's own colours, and GrayText is the theme's colour for what can't be used: at 40 % it is fainter than the theme
 * chose it to be read. So there every disabled button is GrayText, its words and its edge, at full strength: it still
 * reads as disabled, in the theme's own disabled colour, and stays legible. Tailwind puts the forced-colors variant
 * after disabled in the built sheet, so these win over a variant's own disabled look, and only in forced colours; the
 * words and edge are important, so they win over the unlayered rules too (splitter's L1, the header's Audience and
 * Stage: tests/rules/look/colours-and-movement/button-forced-colors-header.test.ts).
 * Read from the class names and from what React draws, with no page (tests/e2e/access-for-all/a11y-gaps.spec.ts reads the window).
 */

const VARIANTS: readonly ButtonVariant[] = [
  'primary',
  'strong',
  'secondary',
  'ghost',
  'danger',
  'live',
  'warning',
];
const SIZES: readonly ButtonSize[] = ['sm', 'md', 'lg', 'xl', 'xxl'];
/** Its words and edge important: unlayered rules colour some buttons (the header's), and they beat any utility that isn't. */
const FORCED_DISABLED = [
  'forced-colors:disabled:opacity-100',
  'forced-colors:disabled:text-[GrayText]!',
  'forced-colors:disabled:border-[GrayText]!',
];

/** The class names of the first <button> in `html`. */
const classesOf = (html: string): string[] =>
  (/<button[^>]*class="([^"]*)"/u.exec(html)?.[1] ?? '').split(/\s+/u);

describe('a disabled button in forced colours is the system’s GrayText at full strength', () => {
  it('every variant at every size, by its class names', () => {
    for (const variant of VARIANTS)
      for (const size of SIZES)
        expect(buttonClass(variant, size).split(/\s+/u), `${variant} ${size}`).toEqual(
          expect.arrayContaining(FORCED_DISABLED),
        );
  });

  it('a Button and an IconButton that cannot be pressed, show controls too, as React draws them', () => {
    for (const variant of VARIANTS)
      for (const instant of [false, true]) {
        const button = renderToStaticMarkup(
          createElement(Button, { variant, instant, disabled: true }, 'Placeholder'),
        );
        expect(button).toMatch(/<button[^>]*disabled=""/u);
        expect(classesOf(button), `Button ${variant}${instant ? ', a show control' : ''}`).toEqual(
          expect.arrayContaining(FORCED_DISABLED),
        );
        const icon = renderToStaticMarkup(
          createElement(IconButton, {
            variant,
            instant,
            icon: ChevronDown,
            label: 'Placeholder',
            disabled: true,
          }),
        );
        expect(icon).toMatch(/<button[^>]*disabled=""/u);
        expect(classesOf(icon), `IconButton ${variant}${instant ? ', a show control' : ''}`).toEqual(
          expect.arrayContaining(FORCED_DISABLED),
        );
      }
  });

  it('outside forced colours a disabled button looks as it did', () => {
    for (const variant of VARIANTS) {
      const classes = buttonClass(variant).split(/\s+/u);
      expect(classes, `${variant}: fades when it can't be pressed`).toContain('disabled:opacity-40');
      expect(
        classes.filter((c) => /GrayText|opacity-100/u.test(c) && !c.startsWith('forced-colors:disabled:')),
        `${variant}: nothing new outside forced colours`,
      ).toEqual(variant === 'primary' ? ['disabled:opacity-100'] : []);
    }
    expect(buttonClass('primary').split(/\s+/u)).toEqual(
      expect.arrayContaining(['disabled:text-faint', 'disabled:border-line-strong', 'disabled:opacity-100']),
    );
  });
});
