import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  AS_THE_COLOUR,
  SWITCH_NAMES,
  SWITCH_STYLES,
  type ChosenSwitches,
} from '../../../shared/appearance/switches/switches';
import { Toggle } from '../ui/buttons/Toggle';
import { firstSwitches, SwitchesChoice } from './SwitchesChoice';

/* Switches in the Appearance window (alpha.31): a first row over the colours, and what a switch is stays as it was. */

const CHOSEN: readonly ChosenSwitches[] = [AS_THE_COLOUR, ...SWITCH_STYLES];
const cards = (html: string) =>
  [...html.matchAll(/<button\b([^>]*role="radio"[^>]*)>/gu)].map((m) => ({
    style: /data-switches-choice="([a-z-]+)"/u.exec(m[1] ?? '')?.[1],
    chosen: m[1]?.includes('aria-checked="true"'),
    stop: m[1]?.includes('tabindex="0"'),
  }));

describe('Switches in the Appearance window', () => {
  it('opens with one row, the chosen one always in it and the only Tab stop', () => {
    for (const chosen of CHOSEN) {
      const shown = cards(renderToStaticMarkup(createElement(SwitchesChoice, { chosen, colours: 'glass' })));
      expect(shown.map((c) => c.style)).toEqual([...firstSwitches(chosen)]);
      expect(shown).toHaveLength(4);
      expect(shown.filter((c) => c.chosen).map((c) => c.style)).toEqual([chosen]);
      expect(shown.filter((c) => c.stop).map((c) => c.style)).toEqual([chosen]);
    }
  });

  it('says each one’s name, and has a button for all of them', () => {
    const html = renderToStaticMarkup(createElement(SwitchesChoice, { chosen: 'tide', colours: 'glass' }));
    expect(firstSwitches('tide')).toEqual([AS_THE_COLOUR, 'plain', 'glass', 'tide']);
    for (const style of ['plain', 'glass', 'tide'] as const)
      expect(html).toContain(`>${SWITCH_NAMES[style]}<`);
    expect(html).toMatch(/aria-expanded="false"[^>]*>(?:<[^>]+>)*All 13 switches/u);
  });
});

describe('As the colour', () => {
  it('is the first card, chosen while none is, and says and shows which the colour has', () => {
    for (const colours of ['glass', 'plain'] as const) {
      const html = renderToStaticMarkup(createElement(SwitchesChoice, { chosen: AS_THE_COLOUR, colours }));
      expect(cards(html).map((card) => [card.style, card.chosen])).toEqual([
        [AS_THE_COLOUR, true],
        ['plain', false],
        ['glass', false],
        ['ink', false],
      ]);
      expect(html.replace(/<[^>]+>/gu, '')).toContain(`As the colour (${SWITCH_NAMES[colours]})Chosen`);
    }
  });
});

describe('a switch', () => {
  it('is Plain until the page says another, with the same role, state and words in every one', () => {
    const html = renderToStaticMarkup(
      createElement(Toggle, { checked: true, onChange: () => undefined, label: 'Placeholder switch' }),
    );
    expect(html).toContain('role="switch"');
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain('data-toggle-track=""');
    expect(html).not.toContain('data-switch-face');
    expect(html).toContain('>Placeholder switch<');
  });

  it('keeps the first row at four, whatever a later list holds', () => {
    const lengths = CHOSEN.map((chosen) => new Set(firstSwitches(chosen)).size);
    expect(new Set(lengths)).toEqual(new Set([4]));
  });
});
