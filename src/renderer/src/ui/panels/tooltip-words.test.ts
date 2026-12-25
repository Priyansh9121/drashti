import { createElement } from 'react';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Tooltip } from './Tooltip';

/*
 * A tooltip's words, said on its element's wrapper for the fit sweep (tests/e2e/helpers/seeing/fit-sweep.ts; review #9 of the alpha.28
 * UI pass, REVIEW-ui.md): a status bar item cut with "…" is read whole on hover in the window's own tooltip since P1
 * (audit topbar S3), no longer in a title, and the sweep, which looks for a title, said it was cut and never shown
 * whole. Only words the pointer is shown, as plain text: a keyboard-only tip's are left out (its element's own title
 * shows them under the pointer), and so are ones that are more than words.
 */

const wrapper = (props: { content: ReactNode; pointer?: boolean }): string => {
  const markup = renderToStaticMarkup(
    createElement(Tooltip, {
      ...props,
      children: createElement(
        'button',
        { type: 'button', 'aria-describedby': undefined },
        'Placeholder Mixer offline',
      ),
    }),
  );
  return markup.slice(0, markup.indexOf('>') + 1);
};

describe('a tooltip’s words on its wrapper', () => {
  it('are said there, whole, for words shown under the pointer', () => {
    expect(wrapper({ content: 'Placeholder Mixer offline · Open the screens dashboard' })).toContain(
      'data-tip-words="Placeholder Mixer offline · Open the screens dashboard"',
    );
  });

  it('are not said for a tip shown on keyboard focus only, nor for one that is more than words', () => {
    expect(wrapper({ content: 'Placeholder Mixer offline', pointer: false })).not.toContain('data-tip-words');
    expect(wrapper({ content: createElement('strong', null, 'Placeholder Mixer offline') })).not.toContain(
      'data-tip-words',
    );
  });
});
