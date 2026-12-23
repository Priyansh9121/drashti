import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { declarationsOf, styleRulesOf } from './testing/window-style-rules';

const read = (path: string) => readFileSync(new URL(`../renderer/src/${path}`, import.meta.url), 'utf8');
const value = (body = '', name = '') =>
  declarationsOf(body).find((one) => one.property === name)?.value ?? '';

it('what a tool scrolls clear of is the fade its box is drawn with', () => {
  const fade = /EDGE_FADE_PX = (\d+);/u.exec(read('operator/tool-accordion.ts'))?.[1] ?? 'none';
  expect(read('ui/scroll-edges30.css')).toContain(`--edge-bottom30: ${fade}px;`);
});

it('Import… has its icon’s room as its neighbours’ icons have theirs, in a small window too', () => {
  const small = styleRulesOf('styles/look31.css', read('styles/look31.css')).filter(({ media }) =>
    media.some((one) => one.includes('max-width: 1199px')),
  );
  const body = (part: string) =>
    small.find(({ selectors }) => selectors.some((one) => one.includes(part)))?.body;
  const icon = 16;
  expect(parseFloat(value(body('.today-quick-menu'), 'margin-inline')) * 2 + icon).toBe(
    parseFloat(value(body('.today-quick .today-icon'), 'width')),
  );
});
