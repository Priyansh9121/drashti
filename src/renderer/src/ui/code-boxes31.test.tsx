import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  DROPS31,
  onTick31,
  outline31,
  swelling31,
  swellMs31,
  together31,
  togetherMs31,
} from '../motion/code-drops31';
import { figure31, placeOf31, read31, TICK31, tokenLetter31 } from './code-figures31';
import { CodeBoxes31, CodeShown31 } from './CodeBoxes31';
import { Field } from './Field';

/*
 * A code in boxes (alpha.31, the owner's recording of 25 Dec): what is typed or pasted is read a letter at a time, one
 * real field lies over a drawing of what it holds, and its boxes come out of the field and go into the tick as drops.
 */

describe('what is typed in a place for a code', () => {
  it('is read in our figures, the Gujarati and the Devanagari ones, without what stands between them', () => {
    expect(read31('482 917', figure31)).toBe('482917');
    expect(read31('૪૮૨-૯૧૭', figure31)).toBe('482917');
    expect(read31('४८२९१७\n', figure31)).toBe('482917');
    expect(read31('Code: 48a2', figure31)).toBe('482');
  });

  it('is read as an access token’s letters, however it was pasted', () => {
    const whole = 'ABCD1234EFGH5678JKMN90PQRSTV';
    for (const pasted of [
      whole,
      whole.toLowerCase(),
      'ABCD-1234-EFGH-5678-JKMN-90PQ-RSTV',
      'abcd 1234 efgh 5678\njkmn 90pq rstv\r\n',
      'ABCD–1234–EFGH–5678–JKMN–90PQ–RSTV',
    ])
      expect(read31(pasted, tokenLetter31), pasted).toBe(whole);
    // The token has no O, I or L: they are its nought and its one (shared/access-protocol.ts).
    expect(read31('oIl', tokenLetter31)).toBe('011');
  });

  it('finds where a letter of the boxes stands in what was typed', () => {
    expect(placeOf31('ABCD-EFGH', 3, tokenLetter31)).toBe(3);
    expect(placeOf31('ABCD-EFGH', 4, tokenLetter31)).toBe(5);
    expect(placeOf31('ABCD-EFGH', 8, tokenLetter31)).toBe(9);
    expect(placeOf31('', 0, figure31)).toBe(0);
  });
});

const draw = (props: Partial<Parameters<typeof CodeBoxes31>[0]>) =>
  renderToStaticMarkup(
    <Field label="Code" error={props.invalid ? 'Wrong.' : null}>
      <CodeBoxes31 boxes={6} reads={figure31} value="" onChange={() => undefined} {...props} />
    </Field>,
  );
const count = (html: string, part: RegExp) => html.match(part)?.length ?? 0;

describe('the boxes', () => {
  it('are a drawing over which one real field lies, tied to its label and its words', () => {
    const html = draw({ value: '482 9', invalid: true });
    expect(count(html, /<input\b/gu)).toBe(1);
    const field = /<input[^>]*>/u.exec(html)?.[0] ?? '';
    const id = /<label for="([^"]+)"/u.exec(html)?.[1] ?? '-';
    expect(field).toContain(`id="${id}"`);
    expect(field).toContain('value="482 9"');
    expect(field).toContain('aria-invalid="true"');
    expect(field).toContain('aria-describedby=');
    expect(html).toMatch(/<span aria-hidden="true" data-code-boxes31="">/u);
    expect(count(html, /data-code-box31=/gu)).toBe(6);
    expect(count(html, /data-code-cell31="empty"/gu)).toBe(2);
  });

  it('are a field until it is entered or holds something', () => {
    expect(draw({})).not.toContain('data-open');
    expect(draw({ value: '4' })).toContain('data-open=""');
  });

  it('hold an access token in seven fours, in capitals, the field’s words left as they were typed', () => {
    const html = draw({ boxes: 7, size: 4, reads: tokenLetter31, value: 'abcd-ef' });
    expect(count(html, /data-code-box31=/gu)).toBe(7);
    expect(count(html, /data-code-cell31=/gu)).toBe(28);
    expect([...html.matchAll(/data-code-cell31=""[^>]*>(.)</gu)].map((m) => m[1]).join('')).toBe('ABCDEF');
    expect(html).toContain('value="abcd-ef"');
  });

  it('keep the keyboard while the answer is waited for, and show the tick for a yes alone', () => {
    const waiting = draw({ value: '482917', state: 'waiting' });
    expect(waiting).toMatch(/<input[^>]*readOnly=""/u);
    expect(waiting).toMatch(/<input[^>]*aria-busy="true"/u);
    expect(waiting).not.toContain('disabled');
    expect(waiting).not.toContain('data-code-tick31');
    expect(draw({ value: '482917', invalid: true })).not.toContain('data-code-tick31');
    expect(draw({ value: '482917', state: 'taken' })).toContain('data-code-tick31');
  });

  it('show a code to be typed elsewhere, read out figure by figure', () => {
    const html = renderToStaticMarkup(<CodeShown31 code="482917" data-testid="shown" />);
    expect(html).toContain('role="img" aria-label="4 8 2 9 1 7"');
    expect(html.replace(/<[^>]+>/gu, '')).toBe('482917');
    expect(html).not.toContain('<input');
  });
});

const row = { w: 335, h: 64, r: 6 };
const places = Array.from({ length: 6 }, (_, i) => ({ x: 24 + i * 57, w: 47, h: 63, r: 10 }));
/** Every number of a path, as points. */
const points = (path: string) => {
  const n = (path.match(/-?\d+(?:\.\d+)?/gu) ?? []).map(Number);
  return n.flatMap((x, i) => (i % 2 === 0 ? [[x, n[i + 1] ?? NaN] as const] : []));
};
const parts = (path: string) => path.match(/M/gu)?.length ?? 0;

describe('the drops', () => {
  it('begin as the field, are joined on their way, and end as the boxes, apart', () => {
    const first = points(swelling31(places, row, 0));
    expect(Math.min(...first.map(([x]) => x))).toBeCloseTo(0.5, 0);
    expect(Math.max(...first.map(([x]) => x))).toBeCloseTo(334.5, 0);
    expect(parts(swelling31(places, row, DROPS31.thread + 40))).toBe(1);
    const last = swelling31(places, row, 2 * swellMs31(6));
    expect(parts(last)).toBe(6);
    const xs = points(last).map(([x]) => x);
    expect(Math.min(...xs)).toBeCloseTo(0.5, 0);
    expect(Math.max(...xs)).toBeCloseTo(24 + 5 * 57 + 23.5, 0);
  });

  it('never leave the row by more than 2 %, nor draw anything that is no number', () => {
    for (let ms = 0; ms <= swellMs31(6); ms += 7) {
      const path = swelling31(places, row, ms);
      expect(path).not.toMatch(/NaN|Infinity|undefined/u);
      for (const [, y] of points(path)) {
        expect(y).toBeGreaterThanOrEqual(-0.02 * row.h);
        expect(y).toBeLessThanOrEqual(1.02 * row.h);
      }
    }
  });

  it('run together onto the tick, the first at its start and the last at its end', () => {
    expect(onTick31(0)).toEqual([...TICK31[0]]);
    expect(onTick31(1).map(Math.round)).toEqual([...TICK31[2]]);
    const start = together31(places, row, 0);
    expect(parts(start.boxes)).toBe(6);
    expect(start.drops).toBe('');
    expect(start.line).toBe(0);
    const end = together31(places, row, togetherMs31(6));
    expect(end.boxes).toBe('');
    expect(parts(end.drops)).toBe(6);
    expect(end.line).toBe(1);
  });

  it('are over within what one answer may take', () => {
    expect(swellMs31(7)).toBeLessThanOrEqual(600);
    expect(togetherMs31(7)).toBeLessThanOrEqual(900);
  });

  it('say nothing of a row without boxes', () => {
    expect(outline31([], [], 0)).toBe('');
    expect(swelling31([], row, 10)).toBe('');
  });
});
