import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LiveColumn } from './LiveColumn';

/*
 * The sections under LIVE in the Depth look (look-depth.css, the default look): each section is a soft rounded row, a
 * gap apart, by the rule `[data-testid='live-rest'] > div > *`. So the rest's own root (App.tsx's and SimpleApp.tsx's
 * `divide-y` div) must be live-rest's direct child, and its children the sections. A box of LiveColumn's own between
 * them (alpha.25 rows2 × Chat's first shape, the review's M1) gives the section paint to the one root and none to
 * the sections, while look-depth.spec.ts, reading the same selector, still finds the one root painted. Placeholder
 * markup only.
 */

const DEPTH_SECTIONS = "[data-testid='live-rest'] > div > *";

function drawn(): string {
  return renderToStaticMarkup(
    createElement(LiveColumn, {
      still: createElement('div', { 'data-placeholder-still': '' }),
      rest: createElement(
        'div',
        { 'data-placeholder-root': '', className: 'divide-y divide-line' },
        createElement('section', { 'data-placeholder-section': 'one' }),
        createElement('section', { 'data-placeholder-section': 'two' }),
      ),
    }),
  );
}

/** The opening tag of the element right inside the one marked `data-testid="${id}"`. */
function firstInside(html: string, id: string): string | null {
  const at = html.indexOf(`data-testid="${id}"`);
  if (at < 0) return null;
  const open = html.indexOf('>', at);
  const next = /^<[^>]*>/u.exec(html.slice(open + 1));
  return next?.[0] ?? null;
}

describe('LiveColumn, the sections under LIVE in Depth', () => {
  it('Depth still styles the sections by live-rest > div > *', () => {
    const css = readFileSync(join(__dirname, '../styles/look-depth.css'), 'utf8');
    expect(css).toContain(`:root[data-window-look='depth'] ${DEPTH_SECTIONS} {`);
  });

  it('puts the rest’s own root right inside live-rest, so each section is one of live-rest > div > *', () => {
    const html = drawn();
    expect(firstInside(html, 'live-rest')).toBe('<div data-placeholder-root="" class="divide-y divide-line">');
    // The sections right inside that root, as the rule reaches them.
    expect(firstInside(html.replace('data-placeholder-root=""', 'data-testid="rest-root"'), 'rest-root')).toBe(
      '<section data-placeholder-section="one">',
    );
  });
});
