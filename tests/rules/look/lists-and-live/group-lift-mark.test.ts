import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const renderer = join(__dirname, '../../../../src/renderer/src');
const mark = /setAttribute\('(data-[a-z]+31)', ''\)/u.exec(
  readFileSync(join(renderer, 'motion/cards/group-lift.ts'), 'utf8'),
)?.[1];

it('the mark of what steps aside in a group is its own: no other sheet draws on it', () => {
  // Shared with a row in the hand, Today's chips were hollow and dashed as long as they were pointed at.
  expect(mark).toBeDefined();
  const sheets = globSync('**/*.css', { cwd: renderer }).filter((file) =>
    readFileSync(join(renderer, file), 'utf8').includes(`[${String(mark)}]`),
  );
  expect(sheets.map((file) => file.replaceAll('\\', '/'))).toEqual(['motion/cards/group-lift.css']);
});
