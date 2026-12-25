import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { APPROVED_COLOURS_30, litLine } from '../../../../shared/appearance/colours/approved-look';
import { contrastRatio } from '../../../../shared/words/contrast';
import { LineFigure } from '../drawing/LineFigure';
import { EmptyState } from '../panels/States';
import type { Figure } from './iso';
import { viewOf } from './iso';

/*
 * The line figures of the empty places (alpha.31): drawings from points in space that answer the mouse once.
 */
const DRAWN = import.meta.glob<{ figure: Figure }>(['./*.ts', '!./iso.ts', '!./*.test.ts'], { eager: true });
const WRITTEN = import.meta.glob<string>(['./*.ts', '!./*.test.ts'], {
  query: '?raw',
  import: 'default',
  eager: true,
});
const files = Object.keys(DRAWN);
const load = (file: string): Figure => {
  const drawn = DRAWN[file];
  if (!drawn) throw new Error(`No figure in ${file}`);
  return drawn.figure;
};
const numbers = (d: string) => (d.match(/-?\d+(?:\.\d+)?/gu) ?? []).map(Number);
const WAY = [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1];

describe('the line figures', () => {
  it('are eleven, each its own small file', () => {
    expect(files).toHaveLength(11);
    for (const file of files) expect(new TextEncoder().encode(WRITTEN[file]).length, file).toBeLessThan(4096);
  });

  it.each(files)('%s keeps its strokes on the way, one of them lit, and moves', (file) => {
    const figure = load(file);
    const kinds = figure(0).map(({ ink, tone }) => `${ink} ${tone}`);
    expect(kinds.filter((kind) => kind.startsWith('gold')).length).toBeGreaterThan(0);
    for (const t of WAY) {
      expect(
        figure(t).map(({ ink, tone }) => `${ink} ${tone}`),
        String(t),
      ).toEqual(kinds);
      for (const { d } of figure(t)) expect(d).toMatch(/^M-?\d[\d. L-]*Z?$/u);
    }
    expect(figure(1)).not.toEqual(figure(0));
  });

  it.each(files)('%s stays on its paper, wherever it is on the way', (file) => {
    const figure = load(file);
    const [left = 0, top = 0, wide = 0, high = 0] = viewOf(figure).split(' ').map(Number);
    for (const t of WAY)
      for (const { d } of figure(t))
        for (const [i, at] of numbers(d).entries()) {
          const [from, long] = i % 2 === 0 ? [left, wide] : [top, high];
          expect(at, `${String(t)} ${d}`).toBeGreaterThanOrEqual(from);
          expect(at, `${String(t)} ${d}`).toBeLessThanOrEqual(from + long);
        }
  });

  it('are unseen by a screen reader, and stand where the icon’s tile did', () => {
    const html = renderToStaticMarkup(
      createElement(EmptyState, {
        figure: createElement(LineFigure, { name: 'shelf' }),
        title: 'No playlists yet',
      }),
    );
    expect(html).toMatch(
      /data-empty=""[^>]*><span aria-hidden="true" data-empty-tile="" data-line-figure="shelf">/u,
    );
    expect(html.replace(/<[^>]+>/gu, '')).toBe('No playlists yet');
  });
});

describe('the lit line', () => {
  it('is seen on every ground a drawing stands on, in every colour', () => {
    for (const { id, t } of APPROVED_COLOURS_30)
      for (const ground of [t.bg, t.s1])
        expect(contrastRatio(litLine(t), ground), id).toBeGreaterThanOrEqual(3);
  });

  it('is the accent wherever that has a colour, and gold in White Onyx, whose accent is black', () => {
    const paints = (id: string) => {
      const found = APPROVED_COLOURS_30.find((colour) => colour.id === id);
      if (!found) throw new Error(id);
      return found.t;
    };
    expect(litLine(paints('s76'))).toBe(paints('s76').ac);
    expect(litLine(paints('s81'))).toBe('#ab8300');
    // The two simple colours have no metal and no light.
    for (const id of ['s01', 's02']) expect(litLine(paints(id))).toBe(paints(id).ac);
  });
});
