// eslint-disable-next-line no-restricted-imports -- only this test: a style sheet comes empty to a unit test any other way
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  type Icon,
} from '../drawing/icons';
import { TurningChevron } from '../panels/TurningChevron';

const css = readFileSync('src/renderer/src/ui/movement/arrows.css', 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '');

type Point = readonly [number, number];
/** The strokes a picture is drawn with, whichever end each starts from, in one order. */
const strokes = (paths: readonly (readonly Point[])[]) =>
  paths
    .flatMap((path) => path.slice(1).map((to, i) => [path[i] ?? to, to]))
    .map((line) => line.map((point) => point.map((n) => String(Math.round(n * 100) / 100 + 0)).join(',')))
    .map((line) => line.sort().join(' '))
    .sort();
/** The corners of a path of straight lines. */
function corners(d: string): Point[] {
  let at: Point = [0, 0];
  const points: Point[] = [];
  for (const [, letter = '', rest = ''] of d.matchAll(/([a-z])([^a-z]*)/giu)) {
    const from: Point = letter === letter.toLowerCase() ? at : [0, 0];
    const numbers = [...rest.matchAll(/-?\d+(?:\.\d+)?/gu)].map(Number);
    let here = from;
    while (numbers.length > 0) {
      const x = 'Vv'.includes(letter) ? at[0] : here[0] + (numbers.shift() ?? 0);
      const y = 'Hh'.includes(letter) ? at[1] : here[1] + (numbers.shift() ?? 0);
      at = [x, y];
      if (letter === letter.toLowerCase()) here = at;
      points.push(at);
    }
  }
  return points;
}
const drawing = (icon: Icon | typeof TurningChevron, props: object) => {
  const markup = renderToStaticMarkup(createElement(icon as Icon, props));
  return { markup, paths: [...markup.matchAll(/ d="([^"]+)"/gu)].map((m) => corners(m[1] ?? '')) };
};
/** What the sheet says of a fold's shape: a place, a length or an angle, for its first arm or its second. */
const told = (shape: string, name: string, second = false) => {
  const from = css.indexOf(`&${shape} {`, css.indexOf('svg[data-fold-chevron] {'));
  const values = [
    ...css.slice(from, css.indexOf('\n  }\n', from)).matchAll(new RegExp(`${name}: ([^;]+);`, 'gu')),
  ].map((m) => m[1] ?? '');
  return ((second ? values.at(-1) : values[0]) ?? '0').split(' ').map(Number.parseFloat);
};

describe('a fold’s arrow', () => {
  it.each([
    ['right', '.lucide-chevron-right', ChevronRight, ChevronDown],
    ['down', '.lucide-chevron-down', ChevronDown, ChevronUp],
    ['up', '.lucide-arrow-up', ArrowUp, ArrowDown],
    ['aside', "[data-fold-chevron='aside']", ChevronRight, ChevronLeft],
  ] as const)(
    'that points %s is the library’s own picture, and with its arms swung the other one',
    (from, shape, shut, open) => {
      const { paths } = drawing(TurningChevron, { open: false, from });
      expect(strokes(paths)).toEqual(strokes(drawing(shut, {}).paths));
      const [x = 0, y = 0] = told(from === 'aside' ? '.lucide-chevron-right' : shape, 'transform-origin');
      const [right = 0] = told(shape, '--hinge-x');
      const [down = 0] = told(shape, '--hinge-y');
      const swung = paths.map((path, arm) => {
        // A shaft stands.
        if (arm > 1) return path;
        const turn = ((told(shape, '--arm', arm === 1)[0] ?? 0) * Math.PI) / 180;
        return path.map(([px, py]): Point => [
          x + (px - x) * Math.cos(turn) - (py - y) * Math.sin(turn) + right,
          y + (px - x) * Math.sin(turn) + (py - y) * Math.cos(turn) + down,
        ]);
      });
      expect(strokes(swung)).toEqual(strokes(drawing(open, {}).paths));
    },
  );

  it('takes its time only where its press may move it', () => {
    expect(drawing(TurningChevron, { open: true }).markup).toMatch(/data-turning="".*data-open=""/u);
    expect(drawing(TurningChevron, { open: true, turning: false }).markup).not.toContain('data-turning');
  });
});

it('no arrow takes its time by key, with motion off, reduced, or in a contrast theme; none longer than a step', () => {
  const at = css.indexOf('@media (prefers-reduced-motion: no-preference) and (forced-colors: none) {');
  const moving = css.slice(at, css.indexOf('\n}\n', at));
  expect(moving).toContain("html[data-console-motion30='on'] body:not([data-by-key])");
  expect(moving).toContain('svg[data-fold-chevron][data-turning]');
  const arrows = css.slice(0, css.indexOf('body:is(.operator, .editor) [data-help-link-words30]'));
  expect(arrows.replace(moving, '')).not.toMatch(/transition|animation/u);
  expect(css).not.toMatch(/animation|infinite|will-change/u);
  for (const [, ms] of css.matchAll(/(\d+)ms/gu)) expect([120, 200]).toContain(Number(ms));
});
