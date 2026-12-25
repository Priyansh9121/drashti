import { runInNewContext } from 'node:vm';
import { transpile } from 'typescript';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * K24c: when the next row cut in because its crossfade's cue was not ready 2 s past the end, Main tells the operator on
 * the existing notice channel and logs the pages it still waited for (sc-rvmaxk-2's job59: nothing pinned the send).
 */
describe('Main tells the operator of a crossfade that came in as a cut (K24c)', () => {
  it('on IPC.app.notice, the engine’s own words, and logs the pages still waited for', () => {
    const index = readFileSync(join(__dirname, '..', '..', 'index.ts'), 'utf8');
    expect(index.split('crossfadeCut:').length, 'wired once').toBe(2);
    const from = index.indexOf('crossfadeCut: ({ text, waiting, error }) => {');
    expect(from).toBeGreaterThan(0);
    const handler = index.slice(from, index.indexOf('\n      },\n', from));
    expect(handler).toContain('tellOperator(text);');
    expect(handler).toMatch(/log\.warn\(/u);
    expect(handler).toMatch(/still waiting for \$\{waiting\.join\(', '\) \|\| 'none'\}/u);
    expect(handler).toMatch(/a page said: \$\{error\}/u);
  });
});

it.each(['live', 'loading', 'missing'] as const)(
  'delivers the cut notice exactly once when operator is %s',
  (state) => {
    const index = readFileSync(join(__dirname, '..', '..', 'index.ts'), 'utf8');
    const handlerAt = index.indexOf('crossfadeCut: ({ text, waiting, error }) => {');
    const handler = index.slice(
      index.indexOf('{', index.indexOf('=>', handlerAt)) + 1,
      index.indexOf('\n      },', handlerAt),
    );
    const tellAt = index.indexOf('const tellOperator = (text: string) => {');
    const tell = index.slice(tellAt, index.indexOf('\n  };', tellAt) + 5);
    const delivered: string[] = [];
    const logs: string[] = [];
    const scope = {
      operatorAsked: state === 'live',
      operatorWindow: { webContents: { isCrashed: () => false } },
      pageAlive: () => state !== 'missing',
      startNotice: null,
      sendToOperator: (_channel: string, data: { text: string }) => delivered.push(data.text),
      IPC: { app: { notice: 'notice' } },
      log: { warn: (text: string) => logs.push(text) },
      CROSSFADE_HOLD_MS: 2000,
      text: 'Cut warning',
      waiting: ['hall'],
      error: 'frame failed',
    };
    runInNewContext(transpile(tell + '\n' + handler), scope);
    expect(logs).toHaveLength(1);
    expect(logs[0]).toContain('still waiting for hall; a page said: frame failed');
    if (state !== 'live') {
      expect(delivered).toEqual([]);
      expect(scope.startNotice).toBe('Cut warning');
      const readAt = index.indexOf('handle(IPC.app.startNotice,');
      const readEnd = index.indexOf('\n  });', readAt);
      const readBody = index.slice(index.indexOf('=> {', readAt) + 4, readEnd);
      const readScope = {
        ...scope,
        fromOperator: () => true,
        e: {},
        playlistTrims: { reportInterrupted: () => null },
        startNoticeTaken: false,
      };
      const read = (): unknown => runInNewContext(transpile('(() => {' + readBody + '})()'), readScope);
      expect(read()).toBe('Cut warning');
      expect(read()).toBeNull();
    } else {
      expect(delivered).toEqual(['Cut warning']);
      expect(scope.startNotice).toBeNull();
    }
  },
);
