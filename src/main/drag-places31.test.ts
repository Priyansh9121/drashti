import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

/* Why both words: playlists/drag.ts, dragsOver. */
it('every place a playlist or its rows are dropped on hears a drag come to anything inside it, too', () => {
  const lists = join(__dirname, '../renderer/src/playlists');
  const files = [
    ...readdirSync(lists)
      .filter((name) => name.endsWith('.tsx') && !name.includes('.test.'))
      .map((name) => join(lists, name)),
    join(__dirname, '../renderer/src/operator/Middle.tsx'),
  ];
  const places = files.map((file) => ({ file, text: readFileSync(file, 'utf8') }));
  expect(places.filter(({ text }) => /\bonDragOver(?:=\{|: )/u.test(text)).map(({ file }) => file)).toEqual(
    [],
  );
  expect(places.filter(({ text }) => text.includes('...dragsOver(')).length).toBeGreaterThanOrEqual(4);
});
