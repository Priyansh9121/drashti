import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type * as PairPageModule from './PairPage';

/*
 * The pairing page in the UI pass (alpha.28, P7; audit 6 P8, P9, P10, P11), drawn as a phone opens it with no code in
 * its address: the how-to before the field, as steps a new volunteer reads before typing; the phone's one field shape;
 * a problem said with its icon as well as its colour; a pairing done said in the success tone. Placeholder names only.
 */

let page: typeof PairPageModule;

beforeAll(async () => {
  // The page reads its address once, as it loads (a code from the QR code, or why it was sent back here).
  vi.stubGlobal('location', { hash: '', search: '', pathname: '/pair' });
  page = await import('./PairPage');
});

const draw = () => renderToStaticMarkup(createElement(page.PairPage));

describe('the pairing page (alpha.28 UI pass, P7)', () => {
  it('says how to pair before the field, as three numbered steps (audit 6 P9: a new volunteer needs it before typing)', () => {
    const html = draw();
    const steps = /<ol[^>]*data-testid="pair-steps"[^>]*>([\s\S]*?)<\/ol>/u.exec(html);
    expect(steps).not.toBeNull();
    expect(steps?.[1]?.match(/<li\b/gu)).toHaveLength(3);
    expect(html.indexOf('data-testid="pair-steps"')).toBeLessThan(html.indexOf('data-testid="pair-code"'));
    for (const words of ['Phones, then Pair a device', 'A code works once, for two minutes', 'same Wi-Fi'])
      expect(steps?.[1], words).toContain(words);
  });

  it('draws the code’s field in the phone’s one field shape: the field radius, the big code’s 64 px', () => {
    const field = /data-testid="pair-code"[^>]*class="([^"]*)"/u.exec(draw())?.[1] ?? '';
    expect(field).toMatch(/(^| )rounded-md( |$)/u);
    expect(field).toMatch(/(^| )h-16( |$)/u);
  });

  it('says a problem with its icon as well as its colour, announced at once (audit 6 P11)', () => {
    const html = renderToStaticMarkup(createElement(page.PairProblem, { problem: 'Placeholder problem.' }));
    expect(html).toMatch(/<p[^>]*role="alert"[^>]*data-problem="true"[^>]*><svg[^>]*aria-hidden="true"/u);
    expect(html).toContain('text-danger-fg');
    expect(html).toContain('Placeholder problem.');
  });

  it('says a pairing done in the success tone, with its tick (audit 6 P8)', () => {
    const html = renderToStaticMarkup(
      createElement(page.PairDone, { done: { name: 'Placeholder Phone', kind: 'remote' } }),
    );
    expect(html).toMatch(/<div role="status"[^>]*data-notice="true"[^>]*class="[^"]*\bbg-success-bg\b/u);
    expect(html).toContain('<svg');
    expect(html).toContain('Paired as Remote “Placeholder Phone”. Opening…');
  });
});
