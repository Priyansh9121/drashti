import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import * as icons from '../../../../src/renderer/src/ui/drawing/icons';
import { declarationsOf, styleRulesOf } from '../../../../src/main/testing/style-rules/window-style-rules';

/*
 * Icons that say what they do (alpha.31, styles/icon-moves.css). The sheet names an icon's parts by their place in
 * Lucide's drawing: these tests hold which part that is, so a newer Lucide that draws one in another order is found here.
 */
const FILE = 'styles/icon-moves.css';
const css = readFileSync(new URL(`../../../../src/renderer/src/${FILE}`, import.meta.url), 'utf8');
const rules = styleRulesOf(FILE, css);
const said = rules.flatMap((r) => declarationsOf(r.body));

/** Each icon's drawing, part by part, by its Lucide class. */
const drawn = new Map(
  Object.values(icons).flatMap((shape) => {
    if (typeof shape === 'function') return [];
    const html = renderToStaticMarkup(createElement(shape));
    const name = /class="lucide (lucide-[\w-]+)/u.exec(html)?.[1];
    return name ? [[name, [...html.matchAll(/<(?!svg|\/)[^>]+>/gu)].map(([part]) => part)] as const] : [];
  }),
);
const named = new Set(css.match(/(?<=\.)lucide-[\w-]+/gu));

describe('icons that say what they do', () => {
  it('names only icons Drashti has, and parts they have', () => {
    expect(named.size).toBeGreaterThan(60);
    for (const name of named) expect(drawn.has(name), name).toBe(true);
    for (const { selectors } of rules)
      for (const selector of selectors) {
        const names = selector.match(/(?<=\.)lucide-[\w-]+/gu) ?? [];
        for (const [, at] of selector.matchAll(/:nth-child\((\d+)\)/gu))
          for (const name of names)
            expect(drawn.get(name)?.[Number(at) - 1], `${selector}: no such part in ${name}`).toBeDefined();
      }
  });

  it.each([
    ['timer', 1, 'x1="10"', 'its button'],
    ['timer', 2, 'x2="15"', 'its hand'],
    ['clock', 2, 'M12 6v6l4 2', 'its hands'],
    ['list-music', 4, 'M21 16V5', 'the note’s stem'],
    ['list-music', 5, '<circle', 'the note’s head'],
    ['keyboard-music', 6, 'M6 12v4', 'the first key'],
    ['keyboard-music', 9, 'M18 12v4', 'the last key'],
    ['sliders-horizontal', 3, 'M14 3v4', 'the top knob'],
    ['sliders-horizontal', 4, 'M16 17v4', 'the low knob'],
    ['sliders-horizontal', 8, 'M8 10v4', 'the middle knob'],
    ['radio', 1, 'a6 6', 'a near arc'],
    ['radio', 2, 'a10 10', 'a far arc'],
    ['radio', 3, 'a10 10', 'a far arc'],
    ['radio', 4, 'a6 6', 'a near arc'],
    ['wifi', 1, 'M12 20h.01', 'the dot'],
    ['wifi', 2, 'a15 15', 'the far arc'],
    ['volume-2', 3, 'a9 9', 'the far wave'],
    ['smartphone', 3, 'transform="scale(0)"', 'its call, seen only as it moves'],
    ['message-circle', 2, 'transform="scale(0)"', 'the first dot, seen only as it moves'],
    ['message-square', 2, 'transform="scale(0)"', 'the first dot, seen only as it moves'],
    ['picture-in-picture-2', 2, 'width="10"', 'the small picture'],
    ['download', 1, 'M12 15V3', 'the arrow’s line'],
    ['download', 3, 'm7 10', 'the arrow’s head'],
    ['import', 2, 'm8 11', 'the arrow’s head'],
    ['upload', 2, 'm17 8', 'the arrow’s head'],
    ['link-2', 1, 'M9 17', 'the left half'],
    ['link-2', 2, 'M15 7', 'the right half'],
    ['book-open', 2, 'M20.001 19', 'the pages'],
    ['presentation', 2, 'M21 3v11', 'the board'],
    ['trash', 4, 'M3 6h18', 'the lid'],
    ['trash', 5, 'M8 6V4', 'the lid’s handle'],
    ['folder-plus', 1, 'M12 10v6', 'the plus'],
    ['file-plus', 3, 'M9 15h6', 'the plus'],
    ['list-plus', 4, 'M18 9v6', 'the plus'],
    ['user-plus', 3, 'x1="19"', 'the plus'],
    ['copy-plus', 3, 'x="8"', 'the sheet in front'],
    ['copy', 1, 'x="8"', 'the sheet in front'],
    ['folder-sync', 2, 'M12 10v4h4', 'the arrows, from here on'],
    ['screen-share', 4, 'm17 8 5-5', 'the arrow, from here on'],
    ['tablet-smartphone', 1, 'x="3"', 'the phone'],
    ['tablet-smartphone', 3, 'M8 18h.01', 'its button'],
    ['scan-eye', 5, '<circle', 'the eye, from here on'],
    ['wand-sparkles', 3, 'M5 6v4', 'the first star, from here on'],
    ['sparkles', 2, 'M20 2v4', 'the first small one, from here on'],
    ['users', 2, 'M16 3.128', 'the second head'],
    ['log-out', 1, 'm16 17', 'the arrow’s head'],
    ['mic', 2, 'a7 7', 'the arc'],
    ['layers', 1, 'M12.83 2.18', 'the top sheet'],
    ['crop', 1, 'M6 2v14', 'the left corner'],
    ['blend', 1, 'cx="15"', 'the right one'],
    ['skip-forward', 2, 'M6.029', 'the arrow'],
    ['skip-back', 1, 'M17.971', 'the arrow'],
    ['step-forward', 1, 'M10.029', 'the arrow'],
    ['calendar-days', 1, 'M8 2v', 'a ring'],
    ['square-pen', 2, 'M18.375', 'the pen'],
    ['file-text', 3, 'M10 9H8', 'the first line'],
    ['list-ordered', 1, 'M11 5h10', 'the first line'],
    ['film', 3, 'M3 7.5h4', 'a hole of its edge'],
    ['film', 5, 'M3 16.5h4', 'a hole of its edge'],
    ['film', 7, 'M17 7.5h4', 'a hole of its edge, from here on'],
    ['hard-drive', 1, 'M10 16h.01', 'a light'],
    ['hard-drive', 4, 'M6 16h.01', 'a light'],
  ])('%s: part %i (%s) is %s', (name, at, holds) => {
    expect(drawn.get(`lucide-${name}`)?.[at - 1]).toContain(holds);
  });

  it('leaves the hidden lines unseen at rest, and the drawing as Lucide has it', () => {
    for (const [name, own] of [
      ['smartphone', 2],
      ['message-circle', 1],
      ['message-square', 1],
    ] as const) {
      const parts = drawn.get(`lucide-${name}`) ?? [];
      expect(parts.length).toBeGreaterThan(own);
      expect(parts.map((part) => part.includes('transform="scale(0)"'))).toEqual(
        parts.map((_, i) => i >= own),
      );
    }
    expect(renderToStaticMarkup(createElement(icons.Smartphone))).toContain('aria-hidden="true"');
  });

  it('takes 300 ms at most with its wait, as every answer to a press', () => {
    const times = (property: string) =>
      said.filter((d) => d.property === property).map((d) => Number(d.value));
    const [usual = NaN, ...longer] = times('--lasts');
    expect(usual).toBe(220);
    expect(longer.length).toBeGreaterThan(5);
    for (const ms of longer) expect(ms).toBe(300);
    expect(usual + Math.max(...times('--after'))).toBeLessThanOrEqual(300);
    // What waits takes the usual time.
    const partsOf = (property: string) =>
      rules
        .filter((r) => declarationsOf(r.body).some((d) => d.property === property && d.value !== '0'))
        .flatMap((r) => r.selectors)
        .filter((selector) => !selector.startsWith(':where'))
        .flatMap((selector) => selector.match(/(?<=\.)lucide-[\w-]+/gu) ?? []);
    const waits = new Set(partsOf('--after'));
    expect(partsOf('--lasts').filter((name) => waits.has(name))).toEqual([]);
  });

  it('says place, size and turn alone, in the three ways there are, and only of an icon that was asked to', () => {
    const own = said.filter((d) => d.property.startsWith('--'));
    expect(new Set(own.map((d) => d.property))).toEqual(
      new Set(['--moves', '--m', '--s', '--r', '--lasts', '--after']),
    );
    expect(new Set(own.filter((d) => d.property === '--moves').map((d) => d.value))).toEqual(
      new Set(['none', 'from', 'out', 'round']),
    );
    // What plays them is motion/answers/icon-moves.ts.
    expect(css).not.toMatch(/animation|transition|@keyframes/u);
    for (const { selectors } of rules) for (const s of selectors) expect(s).toContain('[data-moves]');
  });

  it('never takes an icon away: nothing fades, and only what is not there at rest begins at no size', () => {
    expect(css).not.toContain('opacity');
    const none = rules.filter((r) =>
      declarationsOf(r.body).some((d) => d.property === 'scale' && d.value === '0'),
    );
    expect(none.flatMap((r) => r.selectors).join()).toMatch(
      /^\.lucide-smartphone[^,]+,:is\(\.lucide-message-circle, \.lucide-message-square\)[^,]+$/u,
    );
    const sizes = said.filter((d) => d.property === '--s' && d.value !== 'none');
    expect(sizes.length).toBeGreaterThan(5);
    for (const { value } of sizes)
      for (const size of value.split(' ')) expect(Number(size)).toBeGreaterThan(0);
  });
});
