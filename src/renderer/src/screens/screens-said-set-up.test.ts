import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SET_UP_STAGE } from '../../../shared/screens/screen-switches';
import { SET_UP_STAGE_PARTS, SetUpStageWords } from './ScreensSaid';

/*
 * Set up Stage screen… on Stage's line (Pro Mode) gives way to "Set up…" in a narrow place for the notices (alpha.29's
 * arranged LIVE column at 300 px: SC-RUN3 FIT-1024-HEADER, SC-HOVER3); its name stays the whole (aria-label: the e2e
 * specs status-bar-still and stage-switch hold it), and so do its words in the page.
 */

describe('Stage’s line’s Set up Stage screen… in a narrow place', () => {
  it('its parts are its whole words, in order', () => {
    expect(SET_UP_STAGE_PARTS.join('')).toBe(SET_UP_STAGE);
  });

  it('keeps all its words in the page; only the middle gives way, in the notices’ place under 400 px', () => {
    const words = renderToStaticMarkup(createElement(SetUpStageWords));
    expect(words.replace(/<[^>]+>/gu, '')).toBe(SET_UP_STAGE);
    expect(words).toBe('<span>Set up<span class="@max-[400px]/notices:hidden"> Stage screen</span>…</span>');
  });
});
