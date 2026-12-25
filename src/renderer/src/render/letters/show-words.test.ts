import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { contrastRatio, over, WORDS_CONTRAST_AIM } from '../../../../shared/words/contrast';
import { DEFAULT_TIMER_LOOK } from '../../../../shared/messages-and-timers/timer-look';
import { Calm } from '../timer/AudienceTimer';
import { LABEL, SHOW_GLASS } from './show-words';
import { LABEL_FOOT } from '../timer-shows/kit';

describe('the dark glass round the words over a show whose time stands in it', () => {
  it('keeps them at 7 to 1 over plain white, in their usual colour and in the bright ones an operator takes', () => {
    for (const glass of SHOW_GLASS.dark) {
      const [r = 0, g = 0, b = 0, there = 0] = (glass.match(/[\d.]+/gu) ?? []).map(Number);
      const dark = `#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}`;
      for (const words of [DEFAULT_TIMER_LOOK.labelColor, '#ffffff', '#f5a524', '#8ec5ff', '#7ddc9a'])
        expect(contrastRatio(words, over(dark, there, '#ffffff')), words).toBeGreaterThanOrEqual(
          WORDS_CONTRAST_AIM,
        );
    }
  });

  it('is a pill with the same light on its edge, and no smudge: nothing of it fades out', () => {
    const drawn = (glass: boolean) =>
      renderToStaticMarkup(
        createElement(Calm, { color: '#ffffff', glass, children: 'Placeholder begins in' }),
      );
    expect(drawn(false)).toContain('mask-image');
    const pill = drawn(true);
    expect(pill).not.toContain('mask');
    for (const ink of [...SHOW_GLASS.dark, ...SHOW_GLASS.rim]) expect(pill).toContain(ink);
    expect(pill).toContain('Placeholder begins in');
  });

  it('ends, with its edge, above the glass of the time, however long its words are', () => {
    // Its two rows at their largest, and as much of a row as it reaches past them (AudienceTimer.tsx, PILL).
    const foot = LABEL.top + LABEL.inGlass + 0.24 * LABEL.size;
    expect(foot).toBeLessThan(LABEL_FOOT - 0.01);
  });
});
