import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
const css = readFileSync(new URL('../renderer/src/ui/console-button-motion30.css', import.meta.url), 'utf8');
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
