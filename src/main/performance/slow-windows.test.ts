import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

/**
 * A window whose movements may play knows whether its computer is slow (alpha.31): the big ones ask <html data-perf>
 * (motion/showpieces/showpiece.ts), which stands there only where the page follows it (render/warm-up/capability.ts). The slide editor,
 * Picture in Picture and the messages' and timers' windows did not, and played on an old Mac what the main window left out.
 */
it('every window that tells its movements of the show follows how much the computer can draw', () => {
  const renderer = join(import.meta.dirname, '../../renderer/src');
  const windows = readdirSync(renderer, { recursive: true, encoding: 'utf8' })
    .map((name) => name.replaceAll('\\', '/'))
    .filter((name) => name.endsWith('main.tsx'))
    .map((name) => ({ name, source: readFileSync(join(renderer, name), 'utf8') }))
    .filter(({ source }) => /^tellShow(?:Up|On)31\(\);$/mu.test(source));
  expect(windows.map(({ name }) => name).sort()).toEqual([
    'editor/window/main.tsx',
    'lower-thirds/studio/main.tsx',
    'operator/main.tsx',
    'pip/main.tsx',
    'tools/main.tsx',
  ]);
  for (const { name, source } of windows) expect(source, name).toMatch(/^followCapability\(\);$/mu);
  // The operator window alone asks WebGL anew: it empties what an earlier run kept, and the others take its answer.
  const empties = windows.filter(({ source }) => source.includes('KEPT_WEBGL'));
  expect(empties.map(({ name }) => name)).toEqual(['operator/main.tsx']);
  expect(empties[0]?.source).toMatch(/^writePersisted\(KEPT_WEBGL, null\);\nfollowCapability\(\);$/mu);
});
