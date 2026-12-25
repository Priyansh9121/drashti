import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { declarationsOf, styleRulesOf } from '../../../../src/main/testing/style-rules/window-style-rules';

const read = (path: string) =>
  readFileSync(new URL(`../../../../src/renderer/src/${path}`, import.meta.url), 'utf8');
const value = (body = '', name = '') =>
  declarationsOf(body).find((one) => one.property === name)?.value ?? '';

it('what a tool scrolls clear of is the fade its box is drawn with', () => {
  const fade = /EDGE_FADE_PX = (\d+);/u.exec(read('operator/tools/tool-accordion.ts'))?.[1] ?? 'none';
  expect(read('ui/lists/scroll-edges.css')).toContain(`--edge-bottom30: ${fade}px;`);
});

it('Import… has its icon’s room as its neighbours’ icons have theirs, in a small window too', () => {
  const inSmall = (media: readonly string[]) => media.some((one) => one.includes('max-width: 1199px'));
  const all = styleRulesOf('styles/look.css', read('styles/look.css'));
  const room = (small: boolean) =>
    all.find(
      ({ selectors, body, media }) =>
        inSmall(media) === small &&
        selectors.some((one) => one.includes('.today-quick-menu')) &&
        value(body, 'margin-inline') !== '',
    )?.body;
  const icon = 16;
  const wide = styleRulesOf('operator/today/layout-today.css', read('operator/today/layout-today.css')).find(
    ({ selectors }) => selectors.includes('.today-icon'),
  );
  expect(value(wide?.body, 'width')).toBe('2rem');
  expect(parseFloat(value(room(false), 'margin-inline')) * 2 + icon).toBe(32);
  const small = all.find(
    ({ selectors, media }) =>
      inSmall(media) && selectors.some((one) => one.includes('.today-quick .today-icon')),
  );
  expect(parseFloat(value(room(true), 'margin-inline')) * 2 + icon).toBe(
    parseFloat(value(small?.body, 'width')),
  );
});
