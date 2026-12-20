import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LAYER_CLEARS } from './layer-clears';
import { LayerBar } from './LayerBar';

/*
 * The layer clears in words (alpha.27, the owner on 9 Dec: "give full name rather than just symbols. T for slide then
 * full Slide, and for all"): with nothing up (or before the show's state is known), each clear shows its icon and its
 * word, Slide, Background, Audio and Messages, not its icon alone; its key stays in its tooltip. Its name, read out,
 * holds the word it shows (WCAG 2.5.3, label in name). Simple Mode's three (Slide, Background, Audio) too.
 */

const bar = (simple: boolean): string =>
  renderToStaticMarkup(createElement(LayerBar, { platform: 'darwin', run: () => undefined, simple }));

/** The whole button named this, from its opening tag to its end (the bar's buttons hold no buttons). */
const buttonNamed = (markup: string, name: string): string => {
  const found = new RegExp(`<button[^>]*aria-label="${name}"[^>]*>.*?</button>`, 'su').exec(markup)?.[0];
  if (!found) throw new Error(`No button named ${name}`);
  return found;
};

describe('the layer clears with nothing up: their icons and their words', () => {
  for (const simple of [false, true])
    it(`${simple ? 'Simple' : 'Pro'} Mode: each dimmed clear shows its word beside its icon, no key`, () => {
      const markup = bar(simple);
      const clears = LAYER_CLEARS.filter((c) => !simple || c.layer !== 'messages');
      expect(clears.map((c) => c.label)).toEqual(
        simple ? ['Slide', 'Background', 'Audio'] : ['Slide', 'Background', 'Audio', 'Messages'],
      );
      for (const { label } of clears) {
        const name = `Clear ${label.toLowerCase()}`;
        const button = buttonNamed(markup, name);
        // Dimmed, as nothing is up.
        expect(button, label).toContain('data-dimmed="true"');
        expect(button, label).not.toContain('data-lit');
        // Its word in sight, in a plain span (not hidden, not for a screen reader alone), after its icon.
        expect(button, label).toContain(
          `<span data-console-label30="" data-console-motion-paint30="">${label}</span>`,
        );
        expect(button.indexOf('<svg'), label).toBeGreaterThan(-1);
        expect(button.indexOf('<svg'), label).toBeLessThan(
          button.indexOf(`<span data-console-label30="" data-console-motion-paint30="">${label}</span>`),
        );
        const opening = button.slice(0, button.indexOf('>') + 1);
        expect(opening, label).not.toMatch(/class="[^"]*\b(?:invisible|sr-only|hidden)\b/u);
        // Its key in its tooltip only.
        expect(button, label).not.toContain('<kbd');
        // Its name holds the word it shows (label in name, case aside).
        expect(name.toLowerCase(), label).toContain(label.toLowerCase());
      }
      if (simple) expect(markup).not.toContain('aria-label="Clear messages"');
    });
});
