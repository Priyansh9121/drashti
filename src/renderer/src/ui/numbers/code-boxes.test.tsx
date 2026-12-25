import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  DROPS,
  onTick,
  outlineOf,
  swelling,
  swellMs,
  together,
  togetherMs,
} from '../../motion/showpieces/code-drops';
import { asFigure, asTokenLetter, keptOf, MOST_TYPED, placeOf, readTyped, TICK } from './code-figures';
import { CodeBoxes, CodeShown } from './CodeBoxes';
import { Field } from '../panels/Field';

/*
 * A code in boxes (alpha.31, the owner's recording of 25 Dec): what is typed or pasted is read a letter at a time, one
 * real field lies over a drawing of what it holds, and its boxes come out of the field and go into the tick as drops.
 */

describe('what is typed in a place for a code', () => {
  it('is read in our figures, the Gujarati and the Devanagari ones, without what stands between them', () => {
    expect(readTyped('482 917', asFigure)).toBe('482917');
    expect(readTyped('૪૮૨-૯૧૭', asFigure)).toBe('482917');
    expect(readTyped('४८२९१७\n', asFigure)).toBe('482917');
    expect(readTyped('Code: 48a2', asFigure)).toBe('482');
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
      expect(readTyped(pasted, asTokenLetter), pasted).toBe(whole);
    // The token has no O, I or L: they are its nought and its one (shared/access/access-protocol.ts).
    expect(readTyped('oIl', asTokenLetter)).toBe('011');
  });

  it('keeps a token pasted with words round it, and the letters there is room for as they are typed', () => {
    const token = 'ABCD-1234-EFGH-5678-JKMN-90PQ-RSTV';
    const kept = (typed: string, had = 0) => keptOf(typed, 7, 4, asTokenLetter, had);
    for (const pasted of [
      token,
      ` ${token}\n`,
      `Token: ${token}`,
      `Your one-time token:\n\n    ${token}\n\nIn Drashti, choose I Have a Token, then type your Gmail and this token.`,
      `(${token}), and once more: ${token}.`,
    ])
      expect(kept(pasted), pasted).toBe(token);
    expect(kept(`Token: ${token.replaceAll('-', '')}`)).toBe(token.replaceAll('-', ''));
    // As it was typed, and one letter too many.
    expect(kept('abcd 1234 ef')).toBe('abcd 1234 ef');
    expect(kept(`${token}X`, 28)).toBe(token);
  });

  it('never makes another token of words and a token: what is no token stays whole, to be refused', () => {
    const kept = (typed: string) => readTyped(keptOf(typed, 7, 4, asTokenLetter, 0), asTokenLetter);
    for (const pasted of [
      'Token: ABCD 1234 EFGH 5678 JKMN 90PQ RSTV',
      'ABCD-1234-EFGH-5678-JKMN-90PQ-RSTV or BBCD-1234-EFGH-5678-JKMN-90PQ-RSTV',
      'ABCD-1234-EFGH-5678-JKMN-90PQ-RSTV-WXYZ',
      'XABCD-1234-EFGH-5678-JKMN-90PQ-RSTV-9',
    ])
      expect(kept(pasted).length, pasted).toBeGreaterThan(28);
    // Six figures in a message are its first six, as ever.
    expect(readTyped(keptOf('Your code: 482 917, until 10:30', 6, 1, asFigure, 0), asFigure)).toBe('482917');
  });

  it('clears a paste too long for it at the next key, and never cuts it to a token nobody meant', () => {
    const kept = (typed: string, had: number) => keptOf(typed, 7, 4, asTokenLetter, had);
    const long = 'Token: ABCD 1234 EFGH 5678 JKMN 90PQ RSTV';
    expect(kept(long, 0)).toBe(long);
    // Backspace, a letter more, or a few taken out of it: still too long.
    for (const next of [long.slice(0, -1), `${long}7`, long.slice(3)]) expect(kept(next, 33), next).toBe('');
    // A token pasted over it, and the word before it taken out by hand, are what the person meant.
    expect(kept('ABCD-1234-EFGH-5678-JKMN-90PQ-RSTV', 33)).toBe('ABCD-1234-EFGH-5678-JKMN-90PQ-RSTV');
    expect(kept(long.slice(7), 33)).toBe(long.slice(7));
  });

  it('reads no more than the first thousand letters of a paste', () => {
    let read = 0;
    const counted = (letter: string) => {
      read += 1;
      return asTokenLetter(letter);
    };
    expect(keptOf('A'.repeat(10_000_000), 7, 4, counted, 0)).toHaveLength(MOST_TYPED);
    expect(read).toBeLessThanOrEqual(2 * MOST_TYPED);
  });

  it('finds where a letter of the boxes stands in what was typed', () => {
    expect(placeOf('ABCD-EFGH', 3, asTokenLetter)).toBe(3);
    expect(placeOf('ABCD-EFGH', 4, asTokenLetter)).toBe(5);
    expect(placeOf('ABCD-EFGH', 8, asTokenLetter)).toBe(9);
    expect(placeOf('', 0, asFigure)).toBe(0);
  });
});

const draw = (props: Partial<Parameters<typeof CodeBoxes>[0]>) =>
  renderToStaticMarkup(
    <Field label="Code" error={props.invalid ? 'Wrong.' : null}>
      <CodeBoxes boxes={6} reads={asFigure} value="" onChange={() => undefined} {...props} />
    </Field>,
  );
const count = (html: string, part: RegExp) => html.match(part)?.length ?? 0;

describe('the boxes', () => {
  it('are a drawing over which one real field lies, tied to its label and its words', () => {
    const html = draw({ value: '482 9', invalid: true });
    expect(count(html, /<input\b/gu)).toBe(1);
    const field = /<input[^>]*>/u.exec(html)?.[0] ?? '';
    const id = /<label [^>]*\bfor="([^"]+)"/u.exec(html)?.[1] ?? '-';
    expect(field).toContain(`id="${id}"`);
    expect(field).toContain('value="482 9"');
    expect(field).toContain('aria-invalid="true"');
    expect(field).toContain('aria-describedby=');
    expect(html).toMatch(/<span aria-hidden="true" data-code-boxes="">/u);
    expect(count(html, /data-code-box=/gu)).toBe(6);
    expect(count(html, /data-code-cell="empty"/gu)).toBe(2);
  });

  it('are a field until it is entered or holds something', () => {
    expect(draw({})).not.toContain('data-open');
    expect(draw({ value: '4' })).toContain('data-open=""');
  });

  it('hold an access token in seven fours, in capitals, the field’s words left as they were typed', () => {
    const html = draw({ boxes: 7, size: 4, reads: asTokenLetter, value: 'abcd-ef' });
    expect(count(html, /data-code-box=/gu)).toBe(7);
    expect(count(html, /data-code-cell=/gu)).toBe(28);
    expect([...html.matchAll(/data-letter="(.)"/gu)].map((m) => m[1]).join('')).toBe('ABCDEF');
    expect(html).toContain('value="abcd-ef"');
  });

  it('keep the keyboard while the answer is waited for, and show the tick for a yes alone', () => {
    const waiting = draw({ value: '482917', state: 'waiting' });
    expect(waiting).toMatch(/<input[^>]*readOnly=""/u);
    expect(waiting).toMatch(/<input[^>]*aria-busy="true"/u);
    expect(waiting).not.toContain('disabled');
    expect(waiting).not.toContain('data-code-tick');
    expect(draw({ value: '482917', invalid: true })).not.toContain('data-code-tick');
    expect(draw({ value: '482917', state: 'taken' })).toContain('data-code-tick');
  });

  it('show a code to be typed elsewhere, read out figure by figure', () => {
    const html = renderToStaticMarkup(<CodeShown code="482917" data-testid="shown" />);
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
    const first = points(swelling(places, row, 0).edge);
    expect(Math.min(...first.map(([x]) => x))).toBeCloseTo(0.5, 0);
    expect(Math.max(...first.map(([x]) => x))).toBeCloseTo(334.5, 0);
    expect(parts(swelling(places, row, DROPS.begin + DROPS.apart * 2).edge)).toBe(1);
    const last = swelling(places, row, 2 * swellMs(6)).edge;
    expect(parts(last)).toBe(6);
    const xs = points(last).map(([x]) => x);
    expect(Math.min(...xs)).toBeCloseTo(0.5, 0);
    expect(Math.max(...xs)).toBeCloseTo(24 + 5 * 57 + 23.5, 0);
  });

  it('never leave the row by more than 2 %, nor draw anything that is no number', () => {
    for (let ms = 0; ms <= swellMs(6); ms += 7) {
      const { edge: path, lights } = swelling(places, row, ms);
      expect(lights.every((light) => light >= 0 && light <= 1)).toBe(true);
      expect(path).not.toMatch(/NaN|Infinity|undefined/u);
      for (const [, y] of points(path)) {
        expect(y).toBeGreaterThanOrEqual(-0.02 * row.h);
        expect(y).toBeLessThanOrEqual(1.02 * row.h);
      }
    }
  });

  it('part one after another, each with a light in its gap that is out at the end', () => {
    const brightest = [0, 1, 2, 3, 4].map((gap) => {
      const lit = Array.from({ length: 700 }, (_, ms) => swelling(places, row, ms).lights[gap] ?? 0);
      return lit.indexOf(Math.max(...lit));
    });
    expect([...brightest].sort((a, b) => a - b)).toEqual(brightest);
    expect(new Set(brightest).size).toBe(5);
    expect(Math.max(...swelling(places, row, swellMs(6)).lights)).toBeLessThan(0.01);
  });

  it('run together onto the tick, the first at its start and the last at its end', () => {
    expect(onTick(0)).toEqual([...TICK[0]]);
    expect(onTick(1).map(Math.round)).toEqual([...TICK[2]]);
    const start = together(places, row, 0);
    expect(parts(start.boxes)).toBe(6);
    expect(start.drops).toBe('');
    expect(start.line).toBe(0);
    const end = together(places, row, togetherMs(6));
    expect(end.boxes).toBe('');
    expect(parts(end.drops)).toBe(6);
    expect(end.line).toBe(1);
  });

  it('are over within what one answer may take', () => {
    expect(swellMs(7)).toBeLessThanOrEqual(900);
    expect(togetherMs(7)).toBeLessThanOrEqual(900);
  });

  it('say nothing of a row without boxes', () => {
    expect(outlineOf([], [], 0)).toBe('');
    expect(swelling([], row, 10)).toEqual({ edge: '', lights: [] });
  });
});
