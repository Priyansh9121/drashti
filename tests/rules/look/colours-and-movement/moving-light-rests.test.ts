import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

it('a colour’s moving light rests on a computer that draws slowly, as soon as the window knows of it', () => {
  const read = (name: string) =>
    readFileSync(join(import.meta.dirname, '../../../../src/renderer/src/appearance', name), 'utf8');
  expect(read('LookMotion.tsx')).toMatch(/attributeFilter: \[[^\]]*'data-perf',/u);
  expect(read('MovingLight.tsx')).toContain("const moving = now === 'moving' && !weak;");
});
