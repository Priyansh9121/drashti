import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LinkService, type LinkWorker } from './link-service';
import type { FromWorker, ToWorker } from './protocol';

const LINK = 'https://www.youtube.com/watch?v=AAAAAAAAAAA';
const TRACKS = [
  { language: 'en', source: 'en', kind: 'creator' as const },
  { language: 'en', source: 'en-orig', kind: 'automatic' as const },
];
const SRT = '1\n00:00:00,000 --> 00:00:01,000\nPlaceholder caption\n';

function setup(
  learning?: string,
  preferences = true,
  learningFree?: number,
  mark?: (file: string) => Promise<unknown>,
) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'drashti-caption-files-')));
  const folder = join(root, 'Saved');
  mkdirSync(folder);
  const workers: { messages: ToWorker[]; send(message: FromWorker): void }[] = [];
  const imported: string[][] = [];
  const logs: string[] = [];
  const prefs = { enabled: true, folder: learning ?? null };
  const service = new LinkService({
    spawn: (): LinkWorker => {
      let hear = (_message: FromWorker): void => undefined;
      const messages: ToWorker[] = [];
      workers.push({ messages, send: (message) => hear(message) });
      return {
        post: (message) => messages.push(message),
        onMessage: (fn) => {
          hear = fn;
        },
        onExit: () => undefined,
        kill: () => undefined,
      };
    },
    onAir: () => false,
    freeBytes: () => 100 * 1024 ** 3,
    freeBytesAsync: (folder) =>
      Promise.resolve(folder === learning && learningFree !== undefined ? learningFree : 100 * 1024 ** 3),
    defaultFolder: folder,
    lastFolder: { get: () => folder, set: () => undefined },
    captionPreferences: preferences
      ? { get: () => prefs, set: (value) => Object.assign(prefs, value) }
      : undefined,
    pickFolder: () => Promise.resolve(join(root, 'Chosen captions')),
    importFiles: (paths) => {
      imported.push(paths);
      return Promise.resolve({ ok: true, runId: 'placeholder-run' });
    },
    changed: () => undefined,
    log: (_level, message) => logs.push(message),
    record: join(root, 'record.json'),
    workDir: join(root, 'work'),
    maxHeight: { get: () => 1080, set: () => undefined },
    youtubeLaunch: () => ({
      ok: true,
      launch: { command: 'placeholder', prefix: [], env: {}, deno: 'placeholder', ffmpeg: 'placeholder' },
    }),
    route: { testOrigin: null, guard: true },
    ...(mark ? { markFromInternet: mark } : {}),
  });
  return { root, folder, workers, imported, logs, prefs, service };
}

async function until(check: () => boolean) {
  const end = Date.now() + 5000;
  while (!check() && Date.now() < end) await new Promise((resolve) => setTimeout(resolve, 10));
  expect(check()).toBe(true);
}

async function start(h: ReturnType<typeof setup>, audio = false, captions = true, name = 'Chosen') {
  h.service.look('youtube', LINK);
  const details = {
    title: 'Placeholder title',
    id: 'AAAAAAAAAAA',
    channel: 'Placeholder channel',
    uploadDate: '20261119',
    duration: 12,
    heights: [{ height: 1080, bytes: 1000 }],
    soundBytes: 1000,
    captions: TRACKS,
  };
  h.workers[0]?.send({ type: 'yt-looked', details });
  expect(h.service.start(LINK, audio, false, { name, captions }).ok).toBe(true);
  await until(() => h.workers.some((w) => w.messages.some((m) => m.type === 'yt-download')));
  const worker = h.workers.find((w) => w.messages.some((m) => m.type === 'yt-download'));
  const command = worker?.messages.find((m) => m.type === 'yt-download');
  if (command?.type !== 'yt-download' || !worker) throw new Error('No YouTube download');
  mkdirSync(command.workDir, { recursive: true });
  const file = join(command.workDir, audio ? 'download.mp3' : 'download.mp4');
  writeFileSync(file, 'placeholder media');
  const files = TRACKS.map((track, i) => {
    const caption = join(command.workDir, `placeholder-${String(i)}.srt`);
    writeFileSync(caption, SRT);
    return { ...track, file: caption };
  });
  return { worker, command, file, files };
}

function finish(run: Awaited<ReturnType<typeof start>>, failed = false) {
  run.worker.send({
    type: 'yt-downloaded',
    file: run.file,
    bytes: 17,
    captions: failed ? run.files.slice(0, 1) : run.files,
    captionFailures: failed ? TRACKS.slice(1) : [],
  });
}

describe('caption files and the learning copy', () => {
  it('keeps service-close cleanup busy, then permits a fresh same-link operation without stale status', async () => {
    let release: (() => void) | undefined;
    const h = setup(undefined, true, undefined, (file) => {
      if (basename(file) === 'download.mp3')
        return new Promise<void>((resolve) => {
          release = resolve;
        });
      return Promise.resolve();
    });
    try {
      finish(await start(h, true));
      await until(() => release !== undefined);
      h.service.close();
      expect(h.service.start(LINK, true, false).ok).toBe(false);
      expect(h.service.reset().ok).toBe(false);
      release?.();
      await until(() => h.service.view().phase === 'stopped');
      expect(h.service.start(LINK, true, false, { name: 'Fresh same-link download' }).ok).toBe(true);
      const current = h.service.view();
      await Promise.resolve();
      await Promise.resolve();
      expect(h.service.view()).toEqual(current);
      expect(current.phase).toBe('looking');
      expect(h.imported).toEqual([]);
    } finally {
      release?.();
      h.service.close();
    }
  });

  it.each(['finish', 'source-removed'] as const)(
    'preserves a sidecar replacement created during its mark on %s and still imports valid media',
    async (outcome) => {
      let folder = '';
      let replaced = false;
      const sentinel = 'operator-owned caption replacement';
      const h = setup(undefined, true, undefined, (file) => {
        if (basename(file) === 'placeholder-0.srt') {
          writeFileSync(join(folder, 'Chosen.en.srt'), sentinel);
          replaced = true;
          if (outcome === 'source-removed') rmSync(file);
        }
        return Promise.resolve(true);
      });
      folder = h.folder;
      try {
        finish(await start(h, true));
        await until(() => h.service.view().phase === 'done');
        expect(replaced).toBe(true);
        expect(existsSync(join(h.folder, 'Chosen.en.srt'))).toBe(true);
        expect(readFileSync(join(h.folder, 'Chosen.en.srt'), 'utf8')).toBe(sentinel);
        expect(h.service.view().captions?.failed).toContain('en');
        expect(readFileSync(join(h.folder, 'Chosen.en.auto.srt'), 'utf8')).toBe(SRT);
        expect(h.imported).toEqual([[join(h.folder, 'Chosen.mp3')]]);
      } finally {
        h.service.close();
      }
    },
  );

  it.each([false, true])(
    'saves captions beside the media and a manifest in the learning folder (audio %s)',
    async (audio) => {
      const h = setup();
      try {
        const run = await start(h, audio);
        expect(run.command).toMatchObject({ captions: TRACKS });
        finish(run);
        await until(() => h.service.view().phase === 'done');
        const media = join(h.folder, audio ? 'Chosen.mp3' : 'Chosen.mp4');
        const learning = join(h.folder, 'Captions', 'Chosen [AAAAAAAAAAA]');
        expect(readFileSync(join(h.folder, 'Chosen.en.srt'), 'utf8')).toBe(SRT);
        expect(readFileSync(join(h.folder, 'Chosen.en.auto.srt'), 'utf8')).toBe(SRT);
        expect(readFileSync(join(learning, 'Chosen.en.srt'), 'utf8')).toBe(SRT);
        expect(readFileSync(join(learning, 'Chosen.en.auto.srt'), 'utf8')).toBe(SRT);
        expect(JSON.parse(readFileSync(join(learning, 'captions.json'), 'utf8'))).toMatchObject({
          id: 'AAAAAAAAAAA',
          link: LINK,
          title: 'Placeholder title',
          channel: 'Placeholder channel',
          uploadDate: '20261119',
          duration: 12,
          files: [
            { file: 'Chosen.en.srt', language: 'en', kind: 'creator' },
            { file: 'Chosen.en.auto.srt', language: 'en', kind: 'automatic' },
          ],
        });
        expect(h.imported).toEqual([[media]]);
        expect(h.logs.join('\n')).not.toContain('Chosen');
        expect(h.logs.join('\n')).not.toContain(LINK);
        expect(h.logs.join('\n')).not.toContain('Placeholder title');
      } finally {
        h.service.close();
      }
    },
  );

  it('keeps the video and adjacent captions when the chosen learning folder is gone, without recreating it', async () => {
    const missing = join(mkdtempSync(join(tmpdir(), 'drashti-missing-captions-')), 'Disconnected');
    const h = setup(missing);
    try {
      finish(await start(h));
      await until(() => h.service.view().phase === 'done');
      expect(existsSync(join(h.folder, 'Chosen.en.srt'))).toBe(true);
      expect(existsSync(missing)).toBe(false);
      expect(h.service.view()).toMatchObject({ captions: { learningSkipped: true } });
    } finally {
      h.service.close();
    }
  });

  it('chooses a new media stem when a sidecar exists, and never replaces that sidecar', async () => {
    const h = setup();
    writeFileSync(join(h.folder, 'Chosen.en.srt'), 'existing placeholder');
    try {
      finish(await start(h));
      await until(() => h.service.view().phase === 'done');
      expect(readFileSync(join(h.folder, 'Chosen.en.srt'), 'utf8')).toBe('existing placeholder');
      expect(existsSync(join(h.folder, 'Chosen (2).mp4'))).toBe(true);
      expect(readFileSync(join(h.folder, 'Chosen (2).en.auto.srt'), 'utf8')).toBe(SRT);
    } finally {
      h.service.close();
    }
  });

  it('reports a failed language while the video and other captions succeed', async () => {
    const h = setup();
    try {
      finish(await start(h), true);
      await until(() => h.service.view().phase === 'done');
      expect(existsSync(join(h.folder, 'Chosen.mp4'))).toBe(true);
      expect(h.service.view()).toMatchObject({ captions: { failed: ['en (automatic)'] } });
    } finally {
      h.service.close();
    }
  });

  it('Stop removes every hidden media/caption file and creates no learning copy', async () => {
    const h = setup();
    try {
      await start(h);
      expect(h.service.stop().ok).toBe(true);
      await until(() => readdirSync(h.folder).length === 0);
      expect(h.imported).toEqual([]);
      expect(h.service.view()).toMatchObject({ phase: 'stopped', saved: null });
    } finally {
      h.service.close();
    }
  });

  it('keeps learning-folder and caption choices as drafts on Cancel, then remembers them on Download', async () => {
    const h = setup();
    try {
      const chosen = join(h.root, 'Chosen captions');
      mkdirSync(chosen);
      await h.service.pickFolder('captions');
      expect(h.prefs.folder).toBeNull();
      h.service.reset();
      expect(h.service.view().captionsFolder).toBe(join(h.folder, 'Captions'));
      await h.service.pickFolder('captions');
      const run = await start(h, false, false);
      expect(run.command.captions).toEqual([]);
      finish(run);
      await until(() => h.service.view().phase === 'done');
      expect(h.prefs).toEqual({ enabled: false, folder: chosen });
      expect(readdirSync(h.folder)).toEqual(['Chosen.mp4']);
      h.service.reset();
      expect(h.service.view()).toMatchObject({ downloadCaptions: false, captionsFolder: chosen });
    } finally {
      h.service.close();
    }
  });

  it('never recreates an explicitly picked learning folder, even without a preference store', async () => {
    const h = setup(undefined, false);
    try {
      await h.service.pickFolder('captions');
      finish(await start(h));
      await until(() => h.service.view().phase === 'done');
      expect(existsSync(join(h.root, 'Chosen captions'))).toBe(false);
      expect(h.service.view()).toMatchObject({ captions: { learningSkipped: true } });
    } finally {
      h.service.close();
    }
  });

  it('keeps the complete saved name and video id in a long learning-folder name', async () => {
    const h = setup();
    const name = `Placeholder ${'x'.repeat(180)}`;
    try {
      finish(await start(h, false, true, name));
      await until(() => h.service.view().phase === 'done');
      const learning = join(h.folder, 'Captions', `${name} [AAAAAAAAAAA]`);
      expect(existsSync(join(learning, 'captions.json'))).toBe(true);
      expect(readFileSync(join(learning, `${name}.en.srt`), 'utf8')).toBe(SRT);
    } finally {
      h.service.close();
    }
  });

  it('counts the manifest as well as SRT copies when keeping 2 GB free on the learning drive', async () => {
    const learning = mkdtempSync(join(tmpdir(), 'drashti-learning-space-'));
    const h = setup(learning, true, 2 * 1024 ** 3 + 2 * Buffer.byteLength(SRT));
    try {
      finish(await start(h));
      await until(() => h.service.view().phase === 'done');
      expect(h.service.view()).toMatchObject({ captions: { learningSkipped: true } });
      expect(existsSync(join(h.folder, 'Chosen.en.srt'))).toBe(true);
      expect(readdirSync(learning)).toEqual([]);
    } finally {
      h.service.close();
    }
  });
});

/*
 * U19: the caption files a link saves, and their learning copies, carry Windows' mark of a file from the internet as
 * the video does (X07, B): each caption before it takes its name. A mark that cannot be written never fails a save.
 */
describe('caption files marked as from the internet (U19)', () => {
  it('marks each caption before it takes its name, and each learning copy', async () => {
    const marked: { path: string; there: boolean }[] = [];
    const h = setup(undefined, true, undefined, (file) => {
      marked.push({ path: file, there: existsSync(file) });
      return Promise.resolve(true);
    });
    try {
      const run = await start(h);
      finish(run);
      await until(() => h.service.view().phase === 'done');
      const learning = join(h.folder, 'Captions', 'Chosen [AAAAAAAAAAA]');
      expect(marked.map((m) => m.path)).toEqual([
        run.file,
        ...run.files.map((f) => f.file),
        join(learning, 'Chosen.en.srt'),
        join(learning, 'Chosen.en.auto.srt'),
      ]);
      expect(
        marked.filter((m) => !m.there),
        'each there when it is marked',
      ).toEqual([]);
    } finally {
      h.service.close();
    }
  });

  it('saves the captions and their learning copies all the same when their marks cannot be written', async () => {
    const h = setup(undefined, true, undefined, () =>
      Promise.reject(new Error('Placeholder: no streams on this disk')),
    );
    try {
      const run = await start(h);
      finish(run);
      await until(() => h.service.view().phase === 'done');
      const learning = join(h.folder, 'Captions', 'Chosen [AAAAAAAAAAA]');
      for (const file of [
        join(h.folder, 'Chosen.en.srt'),
        join(h.folder, 'Chosen.en.auto.srt'),
        join(learning, 'Chosen.en.srt'),
        join(learning, 'Chosen.en.auto.srt'),
      ])
        expect(existsSync(file), file).toBe(true);
      expect(h.service.view().captions?.failed).toEqual([]);
    } finally {
      h.service.close();
    }
  });
});
