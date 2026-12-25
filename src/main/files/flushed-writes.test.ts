import type * as NodeFs from 'node:fs';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { reportReference } from '../../shared/help/report';
import { DEFAULT_APPEARANCE, readAppearance, writeAppearance } from '../appearance/appearance-file';
import { ReportOutbox } from '../report/outbox';
import { readRole, writeRole } from '../app/role';
import { readVideoInputs, writeVideoInputs } from '../video-inputs/video-inputs-file';

/*
 * pairsafe27 SHOULD-5: a settings file kept by writing it whole beside itself and then moving it into place has its
 * bytes on the disk before the move (as state-file.ts writePrivateState does). Without that, a power cut can reach the
 * disk with the move but not the bytes, and the file is left short or empty: the appearance, the video inputs, the
 * captions' switch and tuning, the role, a report kept for sending, or the model packs' list. Each row watches the
 * real writer through node:fs: the file moved into place was written with flush, before its move, and holds what was
 * kept. Placeholder names only.
 */

interface Step {
  op: 'write' | 'rename';
  path: string;
  to?: string;
  flush?: boolean;
}
const seen = vi.hoisted(() => ({ steps: [] as Step[] }));
vi.mock('node:fs', async (original) => {
  const fs = await original<typeof NodeFs>();
  return {
    ...fs,
    writeFileSync: (...args: Parameters<typeof fs.writeFileSync>) => {
      const [file, , options] = args;
      if (typeof file === 'string')
        seen.steps.push({
          op: 'write',
          path: file,
          flush: typeof options === 'object' && options !== null && options.flush === true,
        });
      fs.writeFileSync(...args);
    },
    renameSync: (...args: Parameters<typeof fs.renameSync>) => {
      seen.steps.push({ op: 'rename', path: String(args[0]), to: String(args[1]) });
      fs.renameSync(...args);
    },
  };
});

const made: string[] = [];
let dir = '';
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-flushed-'));
  made.push(dir);
  seen.steps.length = 0;
});
afterEach(() => {
  for (const d of made.splice(0))
    rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

/** The file moved into place at `file` was written with flush (on the disk), before that move. */
function flushedBeforeMove(file: string): void {
  const move = seen.steps.findLastIndex((s) => s.op === 'rename' && s.to === file);
  expect(move, `${basename(file)} is moved into place`).toBeGreaterThanOrEqual(0);
  const beside = seen.steps[move]?.path ?? '';
  const write = seen.steps.slice(0, move).findLastIndex((s) => s.op === 'write' && s.path === beside);
  expect(write, `${basename(beside)} is written before it is moved`).toBeGreaterThanOrEqual(0);
  expect(
    seen.steps[write]?.flush,
    `${basename(beside)} is on the disk (flush) before it is moved to ${basename(file)}`,
  ).toBe(true);
}

describe('a settings file written beside itself is on the disk before it is moved into place (pairsafe27 SHOULD-5)', () => {
  it('the appearance', () => {
    const kept = { ...DEFAULT_APPEARANCE, motion: 'off' as const };
    writeAppearance(dir, kept);
    flushedBeforeMove(join(dir, 'drashti-appearance.json'));
    expect(readAppearance(dir, () => undefined).motion).toBe('off');
  });

  it('the video inputs', () => {
    const input = {
      id: 'input-1',
      name: 'Placeholder input',
      device: 'Placeholder camera',
      fit: 'fit' as const,
    };
    writeVideoInputs(dir, [input]);
    flushedBeforeMove(join(dir, 'drashti-video-inputs.json'));
    expect(readVideoInputs(dir, () => undefined)).toEqual([input]);
  });

  it('the role', () => {
    writeRole(dir, 'node');
    flushedBeforeMove(join(dir, 'drashti-role.json'));
    expect(readRole(dir)).toBe('node');
  });

  it('a report kept for sending', () => {
    const outbox = new ReportOutbox({
      dir,
      send: () => Promise.reject(new Error('not sent in this test')),
      canSend: () => false,
      onAir: () => false,
      now: () => Date.UTC(2026, 11, 3),
      setTimer: () => () => undefined,
      changed: () => undefined,
      reached: () => undefined,
      log: () => undefined,
    });
    const id = 'f'.repeat(32);
    const reference = reportReference(id);
    outbox.prepared({
      id,
      reference,
      prepared: Date.UTC(2026, 11, 3),
      subject: `Drashti problem: Placeholder (${reference})`,
      text: 'Placeholder text as reviewed.',
      call: { id, written: Date.UTC(2026, 11, 3), from: 'pro', features: [], files: [] },
    });
    const file = join(dir, id, 'report.json');
    flushedBeforeMove(file);
    expect(JSON.parse(readFileSync(file, 'utf8'))).toMatchObject({
      id,
      reference,
      state: { kind: 'prepared' },
    });
  });
});
