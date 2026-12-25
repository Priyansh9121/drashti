import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  deckVideoValues,
  HEVC_SAID,
  hevcAnswerSaid,
  newestLogCopy,
  newestLogCopyNumber,
  outputStartValues,
} from '../../e2e/decks/p-deck';
import { warmUpEndLine, warmUpLine } from '../../../src/main/outputs/warm-up/warm-up-choice';
import { phaseLine, windowStartLine } from '../../../src/main/app/start-phases';
import { watchdogLine } from '../../../src/main/app/selftest/watchdog';

/** A log copy's line as Drashti's log writes it (log.ts write): its time, its level, what it says. */
const line = (at: string, said: string, level = 'info') => `${at} [${level}] ${said}`;
const OUTPUT = 'output "Main Hall"';
const CHIP = { gpu_compositing: 'enabled' };

describe('P8’s evidence: how the restarted output started, from its log copy (P_EVIDENCE_V1)', () => {
  it('times each step from the log’s first line, on the same clock as when allShow began', () => {
    const text = [
      line('2026-12-09T01:00:00.000Z', 'Start: the main process running at 120 ms'),
      line('2026-12-09T01:00:01.500Z', 'Opening output "Main Hall" on Display 2 (1920x1080 @ 60 Hz)'),
      line('2026-12-09T01:00:03.000Z', warmUpLine(OUTPUT, CHIP)),
      // Shown after the output opened: in front of a windowed output (macp10). Main's own line makers, so a change in
      // their words fails here first.
      line('2026-12-09T01:00:04.200Z', phaseLine('operator window shown', 0)),
      line(
        '2026-12-09T01:00:04.900Z',
        windowStartLine({ access: 4000, mode: 4100, keys: 4200, info: 4300, drawn: 4800 }, 0),
      ),
      line('2026-12-09T01:00:11.000Z', warmUpEndLine(OUTPUT, { how: 'cap', ms: 8012, at: 0 })),
      line('2026-12-09T01:00:15.000Z', 'This computer plays HEVC video'),
      line('2026-12-09T01:00:17.250Z', 'Start: output "Main Hall" first painted revision 7 at 17370 ms'),
      '',
    ].join('\n');
    expect(outputStartValues(text, Date.parse('2026-12-09T01:00:20.000Z'))).toEqual({
      readFrom: 20000,
      opened: 1500,
      told: ['chip', 3000],
      ended: ['cap', 8000, null, 11000],
      painted: 17250,
      operatorShown: 4200,
      operatorDrawn: 4900,
      hevcAnswered: 15000,
      ends: 1,
      outputHung: 0,
      gpuStopped: 0,
      lines: 8,
    });
  });

  it('reads every way a warm-up ends, and every word on how an output draws, as the log says them', () => {
    const ended = (end: Parameters<typeof warmUpEndLine>[1]) => {
      const read = outputStartValues(line('2026-12-09T01:00:00.000Z', warmUpEndLine(OUTPUT, end)), 0);
      return read === 'none' ? read : read.ended;
    };
    expect(ended({ how: 'drawn', ms: 1234, at: 0 })).toEqual(['drawn', 1200, null, 0]);
    expect(ended({ how: 'unseen', ms: 300, at: 0 })).toEqual(['unseen', 300, null, 0]);
    expect(ended({ how: 'error', ms: 2000, at: 0 })).toEqual(['error', 2000, null, 0]);
    expect(ended({ how: 'cut', ms: 900, at: 0, why: 'no-gpu' })).toEqual(['cut', 900, 'no-gpu', 0]);
    expect(ended({ how: 'cut', ms: 900, at: 0, why: 'stage' })).toEqual(['cut', 900, 'stage', 0]);
    expect(ended({ how: 'cut', ms: 900, at: 0, why: 'other' })).toEqual(['cut', 900, 'other', 0]);
    const told = (status: unknown, stage?: boolean) => {
      const said = warmUpLine(OUTPUT, status, stage ? 'stage' : undefined);
      const read = outputStartValues(line('2026-12-09T01:00:00.000Z', said), 0);
      return read === 'none' ? read : read.told?.[0];
    };
    expect(told(CHIP)).toBe('chip');
    expect(told({ gpu_compositing: 'disabled_software' })).toBe('none');
    expect(told({})).toBe('unclear');
    expect(told(CHIP, true)).toBe('stage');
  });

  it('keeps the first of each, counts the rest, and leaves out every other page and window', () => {
    const text = [
      line('2026-12-09T01:00:00.000Z', 'Start: the main process running at 90 ms'),
      line('2026-12-09T01:00:01.000Z', warmUpLine('the stream page', CHIP)),
      line('2026-12-09T01:00:02.000Z', warmUpEndLine('the stream page', { how: 'drawn', ms: 500, at: 0 })),
      line('2026-12-09T01:00:04.000Z', warmUpEndLine(OUTPUT, { how: 'drawn', ms: 700, at: 0 })),
      line('2026-12-09T01:00:05.000Z', watchdogLine({ window: OUTPUT, kind: 'unresponsive', at: 0 }), 'warn'),
      line(
        '2026-12-09T01:00:06.000Z',
        watchdogLine({ window: 'operator', kind: 'unresponsive', at: 0 }),
        'warn',
      ),
      line('2026-12-09T01:00:07.000Z', watchdogLine({ window: OUTPUT, kind: 'responsive', at: 0 })),
      line(
        '2026-12-09T01:00:08.000Z',
        'A GPU process stopped (crashed, code 5); Chromium restarts it by itself.',
        'warn',
      ),
      line('2026-12-09T01:00:09.000Z', warmUpEndLine(OUTPUT, { how: 'cap', ms: 8000, at: 0 })),
      'a line with no time, as a stack’s continuation has',
    ].join('\n');
    const read = outputStartValues(text, Number.NaN);
    expect(read).not.toBe('none');
    if (read === 'none') return;
    expect(read.told).toBeNull();
    expect(read.ended).toEqual(['drawn', 700, null, 4000]);
    expect(read.ends).toBe(2);
    expect(read.outputHung).toBe(1);
    expect(read.gpuStopped).toBe(1);
    expect(read.lines).toBe(9);
    expect(read.readFrom).toBeNull();
    expect(read.opened).toBeNull();
    expect(read.painted).toBeNull();
    expect(read.operatorShown).toBeNull();
    expect(read.operatorDrawn).toBeNull();
    expect(read.hevcAnswered).toBeNull();
  });

  it('keeps the operator window’s first show and drawing, and no other window’s or phase’s', () => {
    const text = [
      line('2026-12-09T01:00:00.000Z', phaseLine('the main process running', 0)),
      line('2026-12-09T01:00:01.000Z', phaseLine('operator window loaded', 0)),
      line('2026-12-09T01:00:02.000Z', 'Start: operator window shown at 1900 ms, again'),
      line('2026-12-09T01:00:03.000Z', phaseLine('operator window shown', 0)),
      line(
        '2026-12-09T01:00:04.000Z',
        windowStartLine({ access: 1, mode: 2, keys: 3, info: 4, drawn: 3500 }, 0),
      ),
      line('2026-12-09T01:00:05.000Z', phaseLine('operator window shown', 0)),
      line(
        '2026-12-09T01:00:06.000Z',
        windowStartLine({ access: 1, mode: 2, keys: 3, info: 4, drawn: 5500 }, 0),
      ),
    ].join('\n');
    const read = outputStartValues(text, 0);
    expect(read).not.toBe('none');
    if (read === 'none') return;
    expect(read.operatorShown).toBe(3000);
    expect(read.operatorDrawn).toBe(4000);
    expect(read.lines).toBe(7);
  });

  it('says none when no line has a time, and never carries a name, a display or a path', () => {
    expect(outputStartValues('', 0)).toBe('none');
    expect(outputStartValues('no time here\nnor here', 0)).toBe('none');
    const said = JSON.stringify(
      outputStartValues(
        [
          line('2026-12-09T01:00:00.000Z', 'Opening output "Secret Hall" on DELL U2720Q (3840x2160 @ 60 Hz)'),
          line('2026-12-09T01:00:01.000Z', warmUpLine('output "Secret Hall"', CHIP)),
          line(
            '2026-12-09T01:00:02.000Z',
            warmUpEndLine('output "Secret Hall"', { how: 'drawn', ms: 10, at: 0 }),
          ),
        ].join('\n'),
        0,
      ),
    );
    expect(said).not.toMatch(/Secret|DELL|3840|enabled/u);
  });
});

describe('P8’s wait: the relaunched start’s answer on HEVC, its GPU process ready (macp11)', () => {
  it('says none until a line says the answer, then the first answer said', () => {
    const before = [
      line('2026-12-09T01:00:00.000Z', 'Start: operator window loaded at 1385 ms'),
      line(
        '2026-12-09T01:00:01.000Z',
        'The other kinds of HEVC on this computer: Main 10 plays; 4:2:2, 4:4:4 and 12-bit play',
      ),
      'This computer plays HEVC video',
      line('2026-12-09T01:00:02.000Z', 'Asked: This computer plays HEVC video?'),
    ];
    expect(hevcAnswerSaid('')).toBeNull();
    expect(hevcAnswerSaid(before.join('\n'))).toBeNull();
    for (const [kind, words] of HEVC_SAID) {
      const level = kind === 'untold' ? 'warn' : 'info';
      const text = [...before, line('2026-12-09T01:00:15.000Z', words, level)].join('\n');
      expect(hevcAnswerSaid(text), kind).toBe(kind);
      expect(outputStartValues(text, 0), kind).toMatchObject({ hevcAnswered: 15000 });
    }
    const both = [
      line('2026-12-09T01:00:15.000Z', 'This computer cannot play HEVC video: imports convert it by itself'),
      line('2026-12-09T01:00:16.000Z', 'This computer plays HEVC video'),
    ].join('\n');
    expect(hevcAnswerSaid(both)).toBe('cannot');
  });

  it('waits for Main’s own words: each is said in main/index.ts as the wait reads it', () => {
    const index = readFileSync(join(__dirname, '../../../src/main/index.ts'), 'utf8');
    for (const [kind, words] of HEVC_SAID) expect(index, kind).toContain(`'${words}'`);
  });
});

describe('P8’s evidence: the newest start’s log copy in the test’s folder', () => {
  let dir: string | null = null;
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    dir = null;
  });

  it('reads the highest drashti-<n>.log, at most the bytes asked', () => {
    dir = mkdtempSync(join(tmpdir(), 'p-deck-'));
    writeFileSync(join(dir, 'drashti-1.log'), 'first start\n');
    writeFileSync(join(dir, 'drashti-2.log'), 'second start\n');
    writeFileSync(join(dir, 'drashti-10.log'), 'tenth start\n');
    writeFileSync(join(dir, 'drashti-x.log'), 'not a copy\n');
    writeFileSync(join(dir, 'trace.zip'), 'not a log\n');
    expect(newestLogCopy(dir)).toBe('tenth start\n');
    expect(newestLogCopy(dir, 5)).toBe('tenth');
  });

  it('is empty with no copy, or no folder', () => {
    dir = mkdtempSync(join(tmpdir(), 'p-deck-'));
    expect(newestLogCopy(dir)).toBe('');
    expect(newestLogCopy(join(dir, 'gone'))).toBe('');
  });

  it('numbers the newest copy: 0 with none, 2 or more after a start again (P8’s wait reads only a relaunch’s)', () => {
    dir = mkdtempSync(join(tmpdir(), 'p-deck-'));
    expect(newestLogCopyNumber(dir)).toBe(0);
    expect(newestLogCopyNumber(join(dir, 'gone'))).toBe(0);
    writeFileSync(join(dir, 'drashti-1.log'), 'first start\n');
    writeFileSync(join(dir, 'drashti-x.log'), 'not a copy\n');
    expect(newestLogCopyNumber(dir)).toBe(1);
    writeFileSync(join(dir, 'drashti-2.log'), 'second start\n');
    expect(newestLogCopyNumber(dir)).toBe(2);
  });
});

describe('P9’s evidence: the deck video’s state when its poll gave up (P_EVIDENCE_V1)', () => {
  it('names each number, to 3 places, and keeps nulls', () => {
    expect(deckVideoValues([1, 1, 0, 6.0001, 7.12345, 6, 4, 1, null, 6, 1, 320, 180])).toEqual({
      paused: 1,
      ended: 1,
      seeking: 0,
      t: 6,
      sinceClick: 7.123,
      duration: 6,
      ready: 4,
      network: 1,
      error: null,
      buffered: 6,
      rate: 1,
      w: 320,
      h: 180,
    });
  });

  it('anything else is "bad"', () => {
    expect(deckVideoValues(null)).toBe('bad');
    expect(deckVideoValues('late')).toBe('bad');
    expect(deckVideoValues([1, 0, 0])).toBe('bad');
    expect(deckVideoValues([1, 0, 0, 'x', 1, 6, 4, 1, null, 6, 1, 320, 180])).toBe('bad');
    expect(deckVideoValues([1, 0, 0, Number.NaN, 1, 6, 4, 1, null, 6, 1, 320, 180])).toBe('bad');
    expect(deckVideoValues({ paused: 1 })).toBe('bad');
  });
});
