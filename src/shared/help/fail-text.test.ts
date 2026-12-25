import { describe, expect, it } from 'vitest';
import { FAIL_TEXT_LINES, FAIL_TEXT_WIDTH, failTextLines } from '../../../tests/e2e/helpers/fail-text';

const ESC = String.fromCharCode(27);

describe('a failed end-to-end attempt said in the log as it ends (FAIL_TEXT, GA29i: three reds with marks only)', () => {
  it('names the test, its try, how it ended and its error, with the colours taken out', () => {
    expect(
      failTextLines({
        where: 'flash-transitions.spec.ts:14',
        title: 'flash safety, alpha.29: every transition at its shortest',
        retry: 0,
        status: 'failed',
        ms: 444_012,
        errors: [
          `Error: ${ESC}[2mexpect(${ESC}[22m${ESC}[31mreceived${ESC}[39m${ESC}[2m).${ESC}[22mtoEqual${ESC}[2m(${ESC}[22m${ESC}[32mexpected${ESC}[39m${ESC}[2m)${ESC}[22m\n\n- Expected  - 0\n+ Received  + 3\r\n`,
        ],
        at: 'tests/e2e/flash/flash-transitions.spec.ts:28',
      }),
    ).toEqual([
      'FAIL_TEXT flash-transitions.spec.ts:14 > flash safety, alpha.29: every transition at its shortest (failed, first try, 444.0 s, at tests/e2e/flash/flash-transitions.spec.ts:28)',
      'FAIL_TEXT   Error: expect(received).toEqual(expected)',
      'FAIL_TEXT   - Expected  - 0',
      'FAIL_TEXT   + Received  + 3',
    ]);
  });

  it('says a retry and a timeout, and every error of the attempt', () => {
    expect(
      failTextLines({
        where: 'a.spec.ts:7',
        title: 'one',
        retry: 1,
        status: 'timedOut',
        ms: 90_000,
        errors: ['Test timeout of 90000ms exceeded.', 'Error: page closed'],
        at: null,
      }),
    ).toEqual([
      'FAIL_TEXT a.spec.ts:7 > one (timedOut, retry #1, 90.0 s)',
      'FAIL_TEXT   Test timeout of 90000ms exceeded.',
      'FAIL_TEXT   Error: page closed',
    ]);
  });

  it(`keeps at most ${String(FAIL_TEXT_LINES)} lines of ${String(FAIL_TEXT_WIDTH)} characters, saying what it left out`, () => {
    const long = 'x'.repeat(FAIL_TEXT_WIDTH + 50);
    const lines = failTextLines({
      where: 'a.spec.ts:7',
      title: 'one',
      retry: 0,
      status: 'failed',
      ms: 1000,
      errors: [
        [long, ...Array.from({ length: FAIL_TEXT_LINES + 4 }, (_, i) => `line ${String(i)}`)].join('\n'),
      ],
      at: null,
    });
    expect(lines).toHaveLength(1 + FAIL_TEXT_LINES + 1);
    expect(lines[1]).toBe(`FAIL_TEXT   ${'x'.repeat(FAIL_TEXT_WIDTH)}...`);
    expect(lines.at(-1)).toBe('FAIL_TEXT   ... and 5 more lines, in the report');
  });

  it('says so when an attempt failed with no error text', () => {
    expect(
      failTextLines({
        where: 'a.spec.ts:7',
        title: 'one',
        retry: 0,
        status: 'interrupted',
        ms: 0,
        errors: [],
        at: null,
      }),
    ).toEqual(['FAIL_TEXT a.spec.ts:7 > one (interrupted, first try, 0.0 s)', 'FAIL_TEXT   (no error text)']);
  });
});
