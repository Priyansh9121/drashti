import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { DetailsRow } from '../../media/playing/media-details';
import { Leftovers } from '../../system/leftovers';
import { VideoAnalysisService } from './video-analysis';
import { copyRequests } from './video-copy-files';

/*
 * The small lists beside the videos Drashti makes (alpha.33), on a Windows PC whose virus scanner reads each new file for a
 * moment: the lighter copies that are ready, the clips asked for, the previews asked for, the FFmpegs that run. Each is
 * kept a moment later; before, a lighter copy hours in the making was thrown away, "Check free space".
 */
const refused = vi.hoisted(() => ({ left: 0 }));
vi.mock(import('node:fs'), async (original) => {
  const actual = await original();
  return {
    ...actual,
    renameSync: (from, to) => {
      if (refused.left-- > 0) throw Object.assign(new Error('Placeholder: held.'), { code: 'EPERM' });
      actual.renameSync(from, to);
    },
  };
});

const platform = Object.getOwnPropertyDescriptor(process, 'platform') ?? {};
let dir = '';
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-lists-'));
  Object.defineProperty(process, 'platform', { ...platform, value: 'win32' });
  refused.left = 2;
});
afterEach(() => {
  Object.defineProperty(process, 'platform', platform);
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

it('keeps the list of lighter copies and of clips asked for', () => {
  const list = copyRequests(join(dir, 'video-proxies.json'));
  list.save([{ mediaId: 'placeholder' }]);
  expect(list.load()).toEqual([{ mediaId: 'placeholder' }]);
});

it('takes a video’s preview that is asked for', () => {
  const row = {
    ...{ id: 'm', kind: 'video', name: 'Placeholder clip.mp4', path: 'clip.mp4', sha256: 'a'.repeat(64) },
    ...{ missing: false, deleted: false, durationMs: 1000 },
  } as unknown as DetailsRow;
  const analysis = new VideoAnalysisService({
    mediaDir: dir,
    row: () => row,
    conversions: {
      saveCopy: () => ({ id: 'job', done: new Promise(() => undefined) }),
      cancelFile: () => true,
    },
  });
  expect(analysis.get('m')).toMatchObject({ ok: true, analysis: { state: 'waiting', message: null } });
  expect(JSON.parse(readFileSync(join(dir, 'video-analysis', 'requests.json'), 'utf8'))).toHaveLength(1);
});

it('writes down an FFmpeg that runs', async () => {
  const said: string[] = [];
  const leftovers = new Leftovers({
    file: join(dir, 'started-programs.json'),
    facts: () => Promise.resolve(new Map([[42, { startedAt: 1, path: 'C:\\Placeholder\\ffmpeg.exe' }]])),
    log: (_level, message) => said.push(message),
  });
  await leftovers.started(42, 'conversion');
  expect(leftovers.entries()).toHaveLength(1);
  expect(said).toEqual([]);
});
