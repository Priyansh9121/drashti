import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { ConvertService, KEEP_FREE_BYTES } from '../../../src/main/convert/plan/convert-service';
import { openDatabase } from '../../../src/main/db/base/database';
import { SoundRecording } from '../../../src/main/stream/sound/sound-recording';
import { StreamPipeline } from '../../../src/main/stream/worker/pipeline';
import type { WorkerStatus } from '../../../src/main/stream/worker/protocol';

const GIB = 1024 ** 3;
const cases = [
  { free: 1.96 * GIB, said: '1.9' },
  { free: 1.5 * GIB, said: '1.5' },
  { free: 1, said: '0.0' },
  { free: -1, said: '0.0' },
];

describe('the free figure in a keeps-2-GB refusal (B23)', () => {
  it('Convert gives the lower tenth, keeps exact tenths and never says negative zero', () => {
    const dir = mkdtempSync(join(tmpdir(), 'drashti-round-convert-'));
    const db = openDatabase(join(dir, 'drashti.sqlite'));
    const source = join(dir, 'Placeholder clip.mp4');
    writeFileSync(source, Buffer.alloc(4096));
    let free = 0;
    const service = new ConvertService({
      db,
      mediaDir: dir,
      ffmpegPath: () => null,
      busy: () => null,
      freeBytes: () => free,
      changed: () => undefined,
      libraryChanged: () => undefined,
      log: () => undefined,
    });
    try {
      for (const row of cases) {
        free = row.free;
        expect(service.trimSpaceProblem(source, dir, 4000, 1000)).toBe(
          `This cut needs about 1.5 KB, and only ${row.said} GB is free on this drive (Drashti keeps 2 GB free). Free up some space, then save it again.`,
        );
      }
    } finally {
      service.close();
      db.close();
      rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    }
  });

  it('Sound recording gives the lower tenth, keeps exact tenths and never says negative zero', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'drashti-round-sound-'));
    try {
      for (const row of cases) {
        const notice = vi.fn();
        const recording = new SoundRecording({
          now: () => 0,
          freeBytes: () => Promise.resolve(row.free),
          keepFree: KEEP_FREE_BYTES,
          changed: () => undefined,
          notice,
        });
        recording.start(dir);
        await recording.stop();
        expect(notice).toHaveBeenCalledExactlyOnceWith(
          `Sound recording stopped: only ${row.said} GB is free on that drive, and Drashti keeps 2 GB free.`,
        );
      }
    } finally {
      rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    }
  });

  it('Stream recording gives the lower tenth, keeps exact tenths and never says negative zero', () => {
    const seen: { value: WorkerStatus | null } = { value: null };
    let free = 0;
    const pipeline = new StreamPipeline({
      status: (status) => {
        seen.value = status;
      },
      log: () => undefined,
      freeBytes: () => free,
    });
    for (const row of cases) {
      free = row.free;
      pipeline.record(join(tmpdir(), 'Placeholder refused.mkv'), KEEP_FREE_BYTES);
      expect(seen.value?.recording.message).toBe(
        `The recording stopped: only ${row.said} GB is free on that drive, and Drashti keeps 2 GB free. The stream goes on.`,
      );
    }
  });
});
