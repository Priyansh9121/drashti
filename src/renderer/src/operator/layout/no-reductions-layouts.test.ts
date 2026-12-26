import { describe, expect, it } from 'vitest';
import { arrangementGrid, CONSOLE_CHOICE } from './arrangement-grid';

/*
 * The owner chose Console alone on 20 December. Pin its words and complete grid at all six existing widths.
 * Main's inventory separately pins the approved paints and legacy data retained for saved settings.
 */

const WIDTHS = [1024, 1100, 1152, 1280, 1440, 1920] as const;

describe('alpha.30 owner-approved Console keeps its layout', () => {
  it('pins Console, its words and its grid at every width', async () => {
    const { id, letter, name, words } = CONSOLE_CHOICE;
    const lines = [`choice ${id} = ${JSON.stringify({ letter, name, words })}`];
    for (const width of WIDTHS)
      lines.push(`grid ${id} @${width} = ${JSON.stringify(arrangementGrid(width))}`);
    await expect(`${lines.join('\n')}\n`).toMatchFileSnapshot('../__inventory__/layouts.txt');
  });
});
