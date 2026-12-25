import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const renderer = join(__dirname, '../../../../src/renderer/src');

it('what plays only while the show is off hears of the stream and a recording too, never of the engine alone', () => {
  // What flourish31 and showpiece31 ask knows of all three: heard of the engine alone, a card leant on as one went on air.
  const deaf = globSync(['**/*.ts', '**/*.tsx'], { cwd: renderer }).filter((file) => {
    const code = readFileSync(join(renderer, file), 'utf8');
    return /\b(?:flourish31|showpiece31)\(\)/u.test(code) && code.includes('useEngine.subscribe(');
  });
  expect(deaf.map((file) => file.replaceAll('\\', '/')).sort()).toEqual([]);
});
