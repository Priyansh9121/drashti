import { createHash } from 'node:crypto';
import type * as NodeFs from 'node:fs';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CAPTION_TIMING } from '../shared/captions';
import { PACK_FORMAT, PACK_MANIFEST } from '../shared/model-packs';
import { reportReference } from '../shared/report';
import { DEFAULT_APPEARANCE, readAppearance, writeAppearance } from './appearance/appearance-file';
import { ModelPackStore } from './model-packs/store';
import { ReportOutbox } from './report/outbox';
import { readRole, writeRole } from './role';
import {
  readCaptionsSwitch,
  readCaptionsTuning,
  writeCaptionsSwitch,
  writeCaptionsTuning,
} from './speech/captions-switch';
import { readVideoInputs, writeVideoInputs } from './video-inputs/video-inputs-file';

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

  it('the captions switch', () => {
    writeCaptionsSwitch(dir, { on: true, model: 'turbo' });
    flushedBeforeMove(join(dir, 'drashti-captions.json'));
    expect(readCaptionsSwitch(dir, 'win32', 'x64')).toEqual({ on: true, model: 'turbo' });
  });

  it('the captions tuning', () => {
    writeCaptionsTuning(dir, { languageModels: { gu: 'placeholder-gu' }, timing: DEFAULT_CAPTION_TIMING });
    flushedBeforeMove(join(dir, 'drashti-captions-tuning.json'));
    expect(readCaptionsTuning(dir).languageModels).toEqual({ gu: 'placeholder-gu' });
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

  it('the model packs’ list', async () => {
    const licence = Buffer.from('Placeholder MIT licence text, for the tests.');
    const model = Buffer.alloc(4096, 'placeholder gu ');
    const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');
    const manifest = {
      format: PACK_FORMAT,
      version: 1,
      id: 'placeholder-pack',
      name: 'Placeholder models',
      release: '2026.12.1',
      files: [
        {
          name: 'licences/MIT.txt',
          bytes: licence.length,
          sha256: sha(licence),
          licence: 'MIT',
          purpose: ['licence'],
        },
        {
          name: 'captions/gu/model.bin',
          bytes: model.length,
          sha256: sha(model),
          licence: 'MIT',
          purpose: ['captions-gu'],
          model: 'gu-placeholder',
          format: 'whisper-ggml',
          licenceFile: 'licences/MIT.txt',
          attribution: 'Placeholder model gu-placeholder, made by the tests',
        },
      ],
    };
    const source = join(dir, 'Placeholder pack');
    for (const [name, data] of [
      ['licences/MIT.txt', licence],
      ['captions/gu/model.bin', model],
      [PACK_MANIFEST, Buffer.from(JSON.stringify(manifest, null, 2))],
    ] as const) {
      mkdirSync(dirname(join(source, name)), { recursive: true });
      writeFileSync(join(source, name), data);
    }
    const root = join(dir, 'data', 'model-packs');
    const store = new ModelPackStore({
      root,
      log: { info: () => undefined, warn: () => undefined },
      freeBytes: () => Promise.resolve(100 * 1024 ** 3),
      now: () => Date.UTC(2026, 11, 3),
    });
    store.start();
    expect(await store.importPack(source, 'folder')).toMatchObject({ ok: true });
    store.close();
    const list = join(root, 'installed.json');
    flushedBeforeMove(list);
    expect(JSON.parse(readFileSync(list, 'utf8'))).toMatchObject({
      v: 1,
      packs: [{ manifest: { id: 'placeholder-pack' } }],
    });
  });
});
