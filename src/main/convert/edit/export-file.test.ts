import { mkdir, mkdtemp, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { lstatSync, renameSync, writeFileSync, type BigIntStats } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { exportedNotice } from '../../../shared/library/export-file';
import { exportMediaFile } from './export-file';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'drashti-export-file-'));
});

describe('Export… of a finished audio copy', () => {
  it('retains a completed audio export when final source authority refuses, even if its metadata still matches', async () => {
    const root = await realpath(dir),
      source = join(root, 'source.m4a'),
      destination = join(root, 'exported.m4a');
    const bytes = Buffer.from('Placeholder completed audio export');
    await writeFile(source, bytes);
    let lookups = 0;
    const result = await exportMediaFile(
      {
        video: () => null,
        media: () => {
          lookups += 1;
          return lookups === 3 ? null : { kind: 'audio', path: source, name: 'Placeholder audio.m4a' };
        },
        pickDest: () => Promise.resolve(destination),
      },
      'audio',
    );
    expect(lookups).toBe(3);
    expect(result.ok).toBe(false);
    expect(await readFile(destination)).toEqual(bytes);
    expect(await readFile(source)).toEqual(bytes);
  });

  it('preserves newer bytes written in place on its destination inode before a final authority refusal', async () => {
    const root = await realpath(dir),
      source = join(root, 'source.m4a'),
      destination = join(root, 'exported.m4a');
    const bytes = Buffer.from('Placeholder owned source'),
      sentinel = Buffer.alloc(bytes.length, 83);
    await writeFile(source, bytes);
    let lookups = 0;
    let observed: { before: BigIntStats; after: BigIntStats } | undefined;
    const result = await exportMediaFile(
      {
        video: () => null,
        media: () => {
          lookups += 1;
          if (lookups === 3) {
            const before = lstatSync(destination, { bigint: true });
            writeFileSync(destination, sentinel);
            const after = lstatSync(destination, { bigint: true });
            observed = { before, after };
            return null;
          }
          return { kind: 'audio', path: source, name: 'Placeholder source.m4a' };
        },
        pickDest: () => Promise.resolve(destination),
      },
      'audio',
    );
    expect(observed).toBeDefined();
    if (!observed) throw new Error('The final authority check did not reach the output mutation.');
    expect([observed.after.dev, observed.after.ino, observed.after.size]).toEqual([
      observed.before.dev,
      observed.before.ino,
      observed.before.size,
    ]);
    expect(result.ok).toBe(false);
    expect(await readFile(destination)).toEqual(sentinel);
    expect(await readFile(source)).toEqual(bytes);
  });
  it('never removes a replacement destination when the source changes after copying', async () => {
    const root = await realpath(dir),
      source = join(root, 'source.m4a'),
      destination = join(root, 'exported.m4a');
    const sentinel = join(root, 'sentinel.m4a'),
      replacement = join(root, 'source-replacement.m4a');
    await writeFile(source, 'Placeholder owned source');
    await writeFile(sentinel, 'Placeholder unrelated sentinel');
    await writeFile(replacement, 'Placeholder replacement source');
    let lookups = 0;
    const result = await exportMediaFile(
      {
        video: () => null,
        media: () => {
          lookups += 1;
          if (lookups === 3) {
            renameSync(sentinel, destination);
            renameSync(replacement, source);
          }
          return { kind: 'audio', path: source, name: 'Placeholder source.m4a' };
        },
        pickDest: () => Promise.resolve(destination),
      },
      'audio',
    );
    expect(result.ok).toBe(false);
    expect(await readFile(destination, 'utf8')).toBe('Placeholder unrelated sentinel');
    expect(await readFile(source, 'utf8')).toBe('Placeholder replacement source');
  });
  it('exports the real audio kind byte for byte with its M4A extension and collision-safe name', async () => {
    const source = join(await realpath(dir), 'source.m4a'),
      out = join(dir, 'Downloads');
    await mkdir(out);
    await writeFile(source, 'Placeholder finished owned audio bytes');
    const chosen = join(out, 'Placeholder audio');
    await writeFile(`${chosen}.m4a`, 'Placeholder existing external audio');
    const video = vi.fn(() => null),
      pickDest = vi.fn(() => Promise.resolve(chosen));
    const result = await exportMediaFile(
      { video, media: () => ({ kind: 'audio', path: source, name: 'Placeholder own audio' }), pickDest },
      'audio-copy',
    );
    expect(result).toEqual({ ok: true, path: `${chosen} (2).m4a` });
    expect(video).not.toHaveBeenCalled();
    expect(pickDest).toHaveBeenCalledExactlyOnceWith('Placeholder own audio.m4a', 'audio');
    expect(await readFile(`${chosen} (2).m4a`)).toEqual(await readFile(source));
    expect(await readFile(`${chosen}.m4a`, 'utf8')).toBe('Placeholder existing external audio');
  });

  it('refuses an audio replaced at the same owned path during the native chooser', async () => {
    const source = join(await realpath(dir), 'source.m4a');
    await writeFile(source, 'Placeholder finished owned audio');
    const result = await exportMediaFile(
      {
        video: () => null,
        media: () => ({ kind: 'audio', path: source, name: 'Placeholder audio.m4a' }),
        pickDest: async () => {
          const replacement = join(dir, 'replacement.m4a');
          await writeFile(replacement, 'Placeholder changed owned audio');
          await rename(replacement, source);
          return join(dir, 'exported.m4a');
        },
      },
      'audio-copy',
    );
    expect(result).toEqual({ ok: false, message: 'That audio is no longer in Media to export.' });
    await expect(readFile(join(dir, 'exported.m4a'))).rejects.toMatchObject({ code: 'ENOENT' });
    expect(await readFile(source, 'utf8')).toBe('Placeholder changed owned audio');
  });
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

describe('Export… of a finished video (alpha.22)', () => {
  it('copies the file byte for byte where chosen, never over one there, and the original stays', async () => {
    const source = join(dir, 'abc.mp4');
    await writeFile(source, 'placeholder trimmed bytes');
    const out = join(dir, 'Downloads');
    await mkdir(out);
    const deps = {
      video: (id: string) => (id === 'cut' ? { path: source, name: 'Placeholder trimmed.mp4' } : null),
      pickDest: (name: string) => Promise.resolve(join(out, name)),
    };
    const first = await exportMediaFile(deps, 'cut');
    expect(first).toEqual({ ok: true, path: join(out, 'Placeholder trimmed.mp4') });
    expect(await readFile(join(out, 'Placeholder trimmed.mp4'), 'utf8')).toBe('placeholder trimmed bytes');
    const second = await exportMediaFile(deps, 'cut');
    expect(second).toEqual({ ok: true, path: join(out, 'Placeholder trimmed (2).mp4') });
    expect(await readFile(source, 'utf8')).toBe('placeholder trimmed bytes');
    expect(exportedNotice(join(out, 'Placeholder trimmed (2).mp4'))).toBe(
      'Exported “Placeholder trimmed (2).mp4” to Downloads.',
    );
  });

  it('does nothing when the dialog is closed, and says so when the video is gone', async () => {
    let asked = 0;
    const closed = await exportMediaFile(
      {
        video: () => ({ path: join(dir, 'x.mp4'), name: 'Placeholder.mp4' }),
        pickDest: () => {
          asked++;
          return Promise.resolve(null);
        },
      },
      'cut',
    );
    expect(closed).toEqual({ ok: true, path: null });
    expect(asked).toBe(1);
    expect(
      await exportMediaFile({ video: () => null, pickDest: () => Promise.resolve(null) }, 'cut'),
    ).toEqual({
      ok: false,
      message: 'That video is no longer in Media to export.',
    });
  });

  it('offers a name every computer takes: what Windows refuses in a file’s name, or reads as a folder, is an underscore', async () => {
    const source = join(dir, 'abc.mp4');
    await writeFile(source, 'placeholder trimmed bytes');
    const pickDest = vi.fn(() => Promise.resolve(null));
    for (const [name, offered] of [
      ['Placeholder 7:30', 'Placeholder 7_30.mp4'],
      ['Who? | "Placeholder" <1>*.mp4', 'Who_ _ _Placeholder_ _1__.mp4'],
      ['Placeholder 25/12 \\ evening.mp4', 'Placeholder 25_12 _ evening.mp4'],
      ['aux.mp4', '_aux.mp4'],
      ['નમૂનો.mp4', 'નમૂનો.mp4'],
    ] as const) {
      await exportMediaFile({ video: () => ({ path: source, name }), pickDest }, 'cut');
      expect(pickDest).toHaveBeenLastCalledWith(offered);
    }
  });

  it('keeps the file’s own type: its extension is added when the name chosen does not end with it (the save-trim review nit)', async () => {
    // The save dialog has no filters, so a name typed without ".mp4" saved a file without an extension.
    const source = join(dir, 'abc.mp4');
    await writeFile(source, 'placeholder trimmed bytes');
    const out = join(dir, 'Downloads');
    await mkdir(out);
    const offered: string[] = [];
    let typed = 'Placeholder typed';
    const deps = {
      video: (id: string) => (id === 'cut' ? { path: source, name: 'Placeholder renamed' } : null),
      pickDest: (name: string) => {
        offered.push(name);
        return Promise.resolve(join(out, typed));
      },
    };
    // A video renamed in Media without its extension is offered with it.
    expect(await exportMediaFile(deps, 'cut')).toEqual({
      ok: true,
      path: join(out, 'Placeholder typed.mp4'),
    });
    expect(offered).toEqual(['Placeholder renamed.mp4']);
    expect(await readFile(join(out, 'Placeholder typed.mp4'), 'utf8')).toBe('placeholder trimmed bytes');
    // A dot in the name is not its type.
    typed = 'Placeholder talk 1.5';
    expect(await exportMediaFile(deps, 'cut')).toEqual({
      ok: true,
      path: join(out, 'Placeholder talk 1.5.mp4'),
    });
    // Its own extension, in any case, is kept as typed; another one has the file's own added.
    typed = 'Placeholder upper.MP4';
    expect(await exportMediaFile(deps, 'cut')).toEqual({
      ok: true,
      path: join(out, 'Placeholder upper.MP4'),
    });
    typed = 'Placeholder other.mov';
    expect(await exportMediaFile(deps, 'cut')).toEqual({
      ok: true,
      path: join(out, 'Placeholder other.mov.mp4'),
    });
    // A free name beside one already there, as before.
    typed = 'Placeholder typed';
    expect(await exportMediaFile(deps, 'cut')).toEqual({
      ok: true,
      path: join(out, 'Placeholder typed (2).mp4'),
    });
  });
});
