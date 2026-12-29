// eslint-disable-next-line no-restricted-imports -- only this test: a style sheet comes empty to a unit test any other way
import { readdirSync, readFileSync } from 'node:fs';
// eslint-disable-next-line no-restricted-imports -- as above
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * A row taken out of a playlist gives every row after it another place. A style that asks for the attribute that says
 * the place, though it wants any row, has the browser style all that is in all those rows again: 2,500 elements, and a
 * tenth of a second on an older Mac, at each delete, each Undo and each row added (alpha.33).
 */
const ROOT = resolve('src/renderer/src');

describe('the styles of a list’s rows', () => {
  it('ask for nothing that changes with a row’s place', () => {
    const sheets = readdirSync(ROOT, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.css'));
    expect(sheets.length).toBeGreaterThan(20);
    const asks = sheets.filter((f) =>
      /\[(?:data-item-index|data-row-number|aria-posinset)\b/u.test(readFileSync(join(ROOT, f), 'utf8')),
    );
    expect(asks).toEqual([]);
  });
});
