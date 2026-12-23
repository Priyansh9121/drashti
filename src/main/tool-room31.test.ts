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
  const inSmall = (media: readonly string[]) => media.some((one) => one.includes('max-width: 1199px'));
  const all = styleRulesOf('styles/look31.css', read('styles/look31.css'));
  const room = (small: boolean) =>
    all.find(
      ({ selectors, body, media }) =>
        inSmall(media) === small &&
        selectors.some((one) => one.includes('.today-quick-menu')) &&
        value(body, 'margin-inline') !== '',
    )?.body;
  const icon = 16;
  const wide = styleRulesOf('operator/layout-today.css', read('operator/layout-today.css')).find(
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
