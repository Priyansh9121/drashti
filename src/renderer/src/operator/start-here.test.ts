import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { StartHere } from './StartHere';

/*
 * Start here's step 3 in a whole sentence (alpha.27 A, the owner's screenshot map, 9 Dec): it read "A display
 * plugged in shows the audience picture, the next the stage", a sentence with its verb left out. Its card at
 * 1024 × 645 is small-window.spec's and first-start.spec's.
 */
describe('Start here', () => {
  it('says step 3 in a whole sentence: the first extra screen shows the audience picture; the next shows the stage', () => {
    const html = renderToStaticMarkup(createElement(StartHere));
    const steps = html.split('data-testid="start-step"').slice(1);
    expect(steps).toHaveLength(3);
    expect(steps[2]).toContain('The screens set themselves');
    // Like steps 1 and 2, no full stop (the lead, 9 Dec).
    expect(steps[2]).toContain(
      '>The first extra screen shows the audience picture; the next shows the stage</span>',
    );
    expect(html).not.toContain('the next the stage');
  });
});
