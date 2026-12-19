import { describe, expect, it } from 'vitest';
import { ARRANGEMENT_IDS } from '../../../shared/appearance/arrangements';
import { arrangementChoices, arrangementGrid } from './arrangement-grid';

/*
 * alpha.30's "no reductions" guard, the operator window's side (owner, 19 Dec 2026: "no reductions in any features or
 * layouts or colours, anything"). Every arrangement alpha.29 (6a023b2b65) shipped, by name, letter and words, and its
 * whole grid at the widths an operator window takes: from 1024 (the narrowest, where every arrangement is approved)
 * through the 1280 where each reaches its wide columns, and a full HD window. Its colours are pinned by Main's own
 * inventory (src/main/no-reductions-inventory.test.ts). Any change fails here, by arrangement and width.
 */

const WIDTHS = [1024, 1100, 1152, 1280, 1440, 1920] as const;

describe('alpha.30 no reductions: every arrangement keeps its layout', () => {
  it('pins every arrangement, its words and its grid at every width', async () => {
    const lines = arrangementChoices().map(
      (a) => `choice ${a.id} = ${JSON.stringify({ letter: a.letter, name: a.name, words: a.words })}`,
    );
    for (const id of ARRANGEMENT_IDS)
      for (const width of WIDTHS)
        lines.push(`grid ${id} @${width} = ${JSON.stringify(arrangementGrid(id, width))}`);
    await expect(`${lines.join('\n')}\n`).toMatchFileSnapshot('./__inventory__/layouts.txt');
  });
});
