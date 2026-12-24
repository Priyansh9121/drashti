import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SWITCH_NAMES, SWITCH_STYLES, type SwitchStyle } from '../../../shared/appearance/switches';
import { Toggle } from '../ui/Toggle';
import { firstSwitches, SwitchesChoice } from './SwitchesChoice';

/* Switches in the Appearance window (alpha.31): a first row over the colours, and what a switch is stays as it was. */

const cards = (html: string) =>
  [...html.matchAll(/<button\b([^>]*role="radio"[^>]*)>/gu)].map((m) => ({
    style: /data-switches-choice="([a-z-]+)"/u.exec(m[1] ?? '')?.[1],
    chosen: m[1]?.includes('aria-checked="true"'),
    stop: m[1]?.includes('tabindex="0"'),
  }));

describe('Switches in the Appearance window', () => {
  it('opens with one row, the chosen one always in it and the only Tab stop', () => {
    for (const chosen of SWITCH_STYLES) {
      const shown = cards(renderToStaticMarkup(createElement(SwitchesChoice, { chosen })));
      expect(shown.map((c) => c.style)).toEqual([...firstSwitches(chosen)]);
      expect(shown).toHaveLength(4);
      expect(shown.filter((c) => c.chosen).map((c) => c.style)).toEqual([chosen]);
      expect(shown.filter((c) => c.stop).map((c) => c.style)).toEqual([chosen]);
    }
  });

  it('says each one’s name, and has a button for all of them', () => {
    const html = renderToStaticMarkup(createElement(SwitchesChoice, { chosen: 'tide' }));
    for (const style of firstSwitches('tide')) expect(html).toContain(`>${SWITCH_NAMES[style]}<`);
    expect(html).toMatch(/aria-expanded="false"[^>]*>(?:<[^>]+>)*All 13 switches/u);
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
    const lengths = SWITCH_STYLES.map((style: SwitchStyle) => new Set(firstSwitches(style)).size);
    expect(new Set(lengths)).toEqual(new Set([4]));
  });
});
