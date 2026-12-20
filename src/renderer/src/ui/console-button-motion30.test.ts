// This unit reads the actual CSS contract; no Node API is bundled into the UI.
// eslint-disable-next-line no-restricted-imports
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { Button, IconButton } from './Button';
import { Play } from './icons';
const css = readFileSync(new URL('./console-button-motion30.css', import.meta.url), 'utf8');
it('keeps the public press target still and gives only private words/icons, never a picture', () => {
  const active = css.match(/[^{}]*:active[^{}]*\{([^{}]*)\}/g) ?? [];
  expect(active).toHaveLength(1);
  expect(active[0]).toMatch(/>\s*:is\(\s*\[data-console-label30]/);
  expect(active[0]).toContain(':not([data-a11y-picture] *)');
  expect(active[0]).toContain('var(--a30-press-scale)');
  expect(active[0]).toContain('var(--a30-press)');
  expect(css).toContain('prefers-reduced-motion: no-preference');
  expect(css).toContain('forced-colors: none');
  expect(css).toContain("html[data-console-motion30='on']");
  expect(css).toContain('transition: transform var(--a30-move) var(--a30-spring)');
});
it('the ring and shine are inert private transform/opacity paint', () => {
  for (const name of ['console-shine30', 'console-ring30', 'console-work30']) {
    const start = css.indexOf('@keyframes ' + name);
    expect(start).toBeGreaterThan(0);
    const animation = /^[\s\S]*?\n}/.exec(css.slice(start))?.[0] ?? '';
    expect(animation).not.toMatch(/(?:^|[;{]\s*)(?:width|height|margin|background-position|filter)\s*:/);
  }
  expect(css).toContain('pointer-events: none');
  expect(css).toContain('var(--a30-ring-x), var(--a30-ring-y)');
});
it('reserves original and Done words together from idle, without announcing a fictional completion', () => {
  const html = renderToStaticMarkup(
    createElement(Button, { workState: 'idle', children: 'Import', 'aria-label': 'Import files' }),
  );
  expect(html).toContain('data-console-work-label30=""');
  expect(html).toContain('<span aria-hidden="true">Done</span>');
  expect(html).not.toContain('data-done');
  expect(html).not.toContain('data-console-ring30');
  expect(html).toContain('aria-label="Import files"');
});
it('unknown busy paint differs from a measured real zero, while icon controls keep their own accessible name', () => {
  const unknown = renderToStaticMarkup(createElement(Button, { workState: 'busy', children: 'Export' }));
  const zero = renderToStaticMarkup(
    createElement(Button, { workState: 'busy', workProgress: 0, children: 'Export' }),
  );
  expect(unknown).toContain('data-console-work30="unknown"');
  expect(zero).toContain('data-console-work30="known"');
  expect(zero).toContain('transform:scaleX(0)');
  const icon = renderToStaticMarkup(
    createElement(IconButton, { icon: Play, label: 'Play', workState: 'busy' }),
  );
  expect(icon).toContain('aria-label="Play"');
  expect(icon).toContain('aria-busy="true"');
  expect(icon).not.toContain('data-console-ring30');
});
