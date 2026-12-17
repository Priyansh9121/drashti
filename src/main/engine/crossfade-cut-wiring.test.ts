import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * K24c: when the next row cut in because its crossfade's cue was not ready 2 s past the end, Main tells the operator on
 * the existing notice channel and logs the pages it still waited for (sc-rvmaxk-2's job59: nothing pinned the send).
 */
describe('Main tells the operator of a crossfade that came in as a cut (K24c)', () => {
  it('on IPC.app.notice, the engine’s own words, and logs the pages still waited for', () => {
    const index = readFileSync(join(__dirname, '..', 'index.ts'), 'utf8');
    expect(index.split('crossfadeCut:').length, 'wired once').toBe(2);
    const from = index.indexOf('crossfadeCut: ({ text, waiting, error }) => {');
    expect(from).toBeGreaterThan(0);
    const handler = index.slice(from, index.indexOf('\n      },\n', from));
    expect(handler).toContain('sendToOperator(IPC.app.notice, { text });');
    expect(handler).toMatch(/log\.warn\(/u);
    expect(handler).toMatch(/still waiting for \$\{waiting\.join\(', '\) \|\| 'none'\}/u);
    expect(handler).toMatch(/a page said: \$\{error\}/u);
  });
});
