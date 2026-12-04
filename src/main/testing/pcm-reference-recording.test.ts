import { afterEach, expect, it } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readFlv } from '../../../tests/e2e/stream-helpers';

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

it('video, AAC configuration and incomplete packets cannot establish incoming sound coverage', () => {
  const root = mkdtempSync(join(tmpdir(), 'pcm-reference-'));
  roots.push(root);
  const file = join(root, 'recording.flv');
  const header = Buffer.from([70, 76, 86, 1, 5, 0, 0, 0, 9, 0, 0, 0, 0]);
  const tag = (type: number, time: number, data: number[]) => {
    const h = Buffer.alloc(11);
    h[0] = type;
    h.writeUIntBE(data.length, 1, 3);
    h.writeUIntBE(time, 4, 3);
    return Buffer.concat([h, Buffer.from(data), Buffer.alloc(4)]);
  };
  const audio = tag(8, 2000, [0xaf, 1, 0]);
  const video = tag(9, 5000, [0x17, 1]);
  const config = tag(8, 6000, [0xaf, 0, 0x11, 0x90]);
  const incomplete = tag(8, 7000, [0xaf, 1, 0]).subarray(0, 12);
  writeFileSync(file, Buffer.concat([header, audio, video, config, incomplete]));
  expect(readFlv(file)).toMatchObject({ durationMs: 6000, audioDurationMs: 2000, audioFrames: 1 });
});
