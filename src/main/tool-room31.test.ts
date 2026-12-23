import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { EDGE_FADE_PX, reachDelta31 } from '../renderer/src/operator/tool-accordion';
import { declarationsOf, styleRulesOf } from './testing/window-style-rules';

const read = (path: string) => readFileSync(new URL(`../renderer/src/${path}`, import.meta.url), 'utf8');
const value = (body = '', name = '') =>
  declarationsOf(body).find((one) => one.property === name)?.value ?? '';

it('a tool opens with what it is opened for in sight, clear of its box’s faded edges where there is room', () => {
  expect(read('ui/scroll-edges30.css')).toContain(`--edge-bottom30: ${String(EDGE_FADE_PX)}px;`);
  // In sight already, whole and clear: nothing scrolls.
  expect(reachDelta31({ top: 90, bottom: 164 }, { top: 0, bottom: 200 })).toBe(0);
  // Under the foot: brought up, clear of the fade.
  expect(reachDelta31({ top: 190, bottom: 264 }, { top: 0, bottom: 200 })).toBe(264 + EDGE_FADE_PX - 200);
  // Messages at 1280 × 720: a room of about 100 px for 74, so 13 over them and 13 under.
  expect(reachDelta31({ top: 98, bottom: 172 }, { top: 0, bottom: 100 })).toBe(85);
  // A room smaller than they are: from their top, which is filled in first.
  expect(reachDelta31({ top: 98, bottom: 172 }, { top: 0, bottom: 60 })).toBe(98);
  // Never up.
  expect(reachDelta31({ top: -40, bottom: 34 }, { top: 0, bottom: 200 })).toBe(0);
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
