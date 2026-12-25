import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { SOUND_EXTENSIONS } from '../../../shared/video-and-sound/media';
import { PLAIN_VIDEO_EDIT } from '../../../shared/video-and-sound/video-edit';
import { clipExportArgs } from '../../convert/clips/clip-export-plan';
import { combinePlan, combineReadArgs, type CombineInput } from '../../convert/combine/combine-plan';
import { type ConvertService, preparationInfoArgs } from '../../convert/plan/convert-service';
import { editPlan } from '../../convert/edit/edit-plan';
import { frameAtOrBefore } from '../../convert/edit/frame-at';
import { convertArgs, type MediaInfo } from '../../convert/plan/plan';
import { proxyArgs } from '../../convert/lighter-copies/proxy-plan';
import { readInfo } from '../../convert/plan/read-info';
import { keyframeArgs, trimArgs } from '../../convert/trim/trim';
import { queueTrimCopy } from '../../convert/trim/trim-copy';
import { analysisInput } from '../../convert/edit/video-analysis';
import { makeDeckMedia } from '../../import/testing/make-deck';
import { findEdges, readSound } from '../../sound/read-sound';
import { ffmpegHere, testFfmpeg } from '../../testing/processes/ffmpeg-here';
import { blurArgs } from '../pictures/blurred';
import { PICTURE_READERS, SOUND_READERS, VIDEO_READERS } from './ffmpeg-input';
import { readWithFfmpeg } from './media-details';
import { savePictureArgs } from '../pictures/save-picture';
import { writeFrame } from '../pictures/snapshot';

/*
 * Every FFmpeg read the operator starts of a library file, or of a file on its way in (the lead's X04, alpha.27;
 * n-review-s60-hardening.md S1): the same input options as the phones' previews and the devices' pictures
 * (ffmpeg-input.ts, NET-12 / PROC-4). Files only, and read only by the readers of the kinds Drashti takes: a "video",
 * "sound" or "picture" that is really a list of other files (FFmpeg's concat, HLS, DASH…) is refused, never read as
 * the files it names. Converting, trimming, editing, exporting a clip, combining, a snapshot, a blurred or saved
 * picture, Media information, a sound's loudness, Trim black and silence and a video's analysis are each checked
 * here; a deck's own media, a video and every sound Drashti takes still read.
 */

const READERS = { image: PICTURE_READERS, video: VIDEO_READERS, audio: SOUND_READERS } as const;
type Kind = keyof typeof READERS;

/** Each input of an FFmpeg command: its file and the options before its `-i` (back to the input before it). */
function inputsOf(args: readonly string[]): { file: string; options: string[] }[] {
  const inputs: { file: string; options: string[] }[] = [];
  let from = 0;
  args.forEach((arg, i) => {
    if (arg !== '-i') return;
    inputs.push({ file: args[i + 1] ?? '', options: args.slice(from, i) });
    from = i + 2;
  });
  return inputs;
}

/** The value given to `option` among an input's options, or null. */
function valueOf(options: readonly string[], option: string): string | null {
  const at = options.lastIndexOf(option);
  return at < 0 ? null : (options[at + 1] ?? null);
}

/** That every input of `args` is a file read only by the readers of `kinds`, and that `files` are its inputs. */
function expectLibraryReads(args: readonly string[], files: readonly string[], kinds: readonly Kind[]): void {
  const inputs = inputsOf(args);
  expect(inputs.map((input) => input.file)).toEqual(files);
  const readers = [...new Set(kinds.flatMap((kind) => READERS[kind]))].sort();
  for (const input of inputs) {
    expect(valueOf(input.options, '-protocol_whitelist'), `${input.file}: files only`).toBe('file');
    expect(
      (valueOf(input.options, '-format_whitelist') ?? '').split(',').sort(),
      `${input.file}: read only as ${kinds.join(' or ')}`,
    ).toEqual(readers);
  }
}

const VIDEO_INFO: MediaInfo = {
  container: 'mov,mp4,m4a,3gp,3g2,mj2',
  durationMs: 3000,
  video: { codec: 'h264', pixFmt: 'yuv420p', width: 320, height: 180, still: false },
  audio: { codec: 'aac' },
};
const PICTURE_INFO: MediaInfo = {
  container: 'mov,mp4,m4a,3gp,3g2,mj2',
  durationMs: null,
  video: { codec: 'hevc', pixFmt: 'yuv420p', width: 320, height: 180, still: true },
  audio: null,
};
const SOUND_INFO: MediaInfo = { container: 'asf', durationMs: 3000, video: null, audio: { codec: 'wmav2' } };
const combineInput = (file: string): CombineInput => ({
  file,
  info: VIDEO_INFO,
  words: [
    "Input #0, mov,mp4,m4a,3gp,3g2,mj2, from 'placeholder.mp4':",
    '  Duration: 00:00:03.00, start: 0.000000, bitrate: 83 kb/s',
    '  Stream #0:0[0x1](und): Video: h264 (High) (avc1 / 0x31637661), yuv420p(progressive), 320x180 [SAR 1:1 DAR 16:9], 4 kb/s, 25 fps, 25 tbr, 12800 tbn (default)',
  ].join('\n'),
});

describe('the operator’s FFmpeg reads of a library file (the lead’s X04): files only, by its kind’s readers', () => {
  it('a picture: its blurred copy and a picture saved with its edits', () => {
    expectLibraryReads(blurArgs('/media/a.jpg', '/blurred/a.jpg'), ['/media/a.jpg'], ['image']);
    expectLibraryReads(
      savePictureArgs('/media/a.heic', '/out/a.jpg', null, true),
      ['/media/a.heic'],
      ['image'],
    );
  });

  it('a video: Trim’s keyframes and cut, an edit, a clip (one part or several), a combine, an analysis, a preparation', () => {
    expectLibraryReads(keyframeArgs('/media/a.mp4', 1000), ['/media/a.mp4'], ['video']);
    expectLibraryReads(trimArgs('/media/a.mp4', '/out/a.mp4', 0, 1000), ['/media/a.mp4'], ['video']);
    const edit = editPlan({
      file: '/media/a.mp4',
      recipe: PLAIN_VIDEO_EDIT,
      info: VIDEO_INFO,
      identity: 'a',
    });
    expectLibraryReads(edit.args('/out/a.mp4'), ['/media/a.mp4'], ['video']);
    const clip = {
      source: '/media/a.mp4',
      startMs: 0,
      endMs: 2000,
      shape: 'source',
      info: VIDEO_INFO,
    } as const;
    expectLibraryReads(clipExportArgs(clip, '/out/a.mp4'), ['/media/a.mp4'], ['video']);
    const parts = [
      { startMs: 0, endMs: 500 },
      { startMs: 1000, endMs: 1500 },
    ];
    expectLibraryReads(
      clipExportArgs({ ...clip, endMs: 1500, parts }, '/out/b.mp4'),
      ['/media/a.mp4', '/media/a.mp4'],
      ['video'],
    );
    const combined = combinePlan([combineInput('/media/a.mp4'), combineInput('/media/b.mp4')]);
    // Each piece it is made in opens only the chosen files; reading one lists its start and its end.
    for (const piece of combined.pieces)
      expectLibraryReads(
        piece.args('/out/c.mp4', 'libx264', 1),
        piece.from.map((at) => ['/media/a.mp4', '/media/b.mp4'][at] ?? ''),
        ['video'],
      );
    expect(new Set(combined.pieces.flatMap((piece) => piece.from))).toEqual(new Set([0, 1]));
    expectLibraryReads(combineReadArgs('/media/a.mp4'), ['/media/a.mp4', '/media/a.mp4'], ['video']);
    expectLibraryReads(analysisInput('/media/a.mp4'), ['/media/a.mp4'], ['video']);
    expectLibraryReads(preparationInfoArgs('/media/a.mp4'), ['/media/a.mp4'], ['video']);
  });

  it('a conversion, by what it makes: a picture from a picture, a video from a video, a sound from a sound or a video', () => {
    expectLibraryReads(
      convertArgs('jpeg', '/in/a.heic', '/out/a.jpg', PICTURE_INFO),
      ['/in/a.heic'],
      ['image'],
    );
    expectLibraryReads(convertArgs('mp4', '/in/a.avi', '/out/a.mp4', VIDEO_INFO), ['/in/a.avi'], ['video']);
    expectLibraryReads(
      convertArgs('m4a', '/in/a.wma', '/out/a.m4a', SOUND_INFO),
      ['/in/a.wma'],
      ['video', 'audio'],
    );
  });

  // They take a conversion's input options through convertArgs: pinned, so that a later change to either keeps them.
  it('a smaller playing copy and a trim’s exact copy (hardening’s N1)', () => {
    const large: MediaInfo = {
      ...VIDEO_INFO,
      video: { codec: 'h264', pixFmt: 'yuv420p', width: 3840, height: 2160, still: false },
    };
    const slow = { logicalCores: 2, softwareVideo: false };
    expectLibraryReads(proxyArgs('/media/a.mp4', '/out/a.mp4', large, slow), ['/media/a.mp4'], ['video']);
    const saveCopy = vi.fn<ConvertService['saveCopy']>(() => ({
      id: 'copy',
      done: Promise.resolve({ ok: true, copy: null }),
    }));
    for (const alpha of [false, true]) {
      saveCopy.mockClear();
      const trim = { path: '/media/a.mp4', name: 'A', info: VIDEO_INFO, alpha, startMs: 250, endMs: 650 };
      queueTrimCopy({ saveCopy }, trim, '/work');
      const copy = saveCopy.mock.calls[0]?.[3];
      expectLibraryReads(copy?.args('/out/.part.mp4') ?? [], ['/media/a.mp4'], ['video']);
    }
  });

  // A VP8 or VP9 video with alpha is read by libvpx (their own decoders leave out WebM's alpha plane): an
  // input option of its own beside libraryInput's, pinned so that neither drops it (review3, hardening's N1).
  it('a smaller playing copy and a trim’s exact copy of a VP8 or VP9 video with alpha', () => {
    const slow = { logicalCores: 2, softwareVideo: false };
    const saveCopy = vi.fn<ConvertService['saveCopy']>(() => ({
      id: 'copy',
      done: Promise.resolve({ ok: true, copy: null }),
    }));
    const decoders: string[] = [];
    for (const codec of ['vp9', 'vp8']) {
      const info: MediaInfo = {
        container: 'matroska,webm',
        durationMs: 3000,
        video: { codec, pixFmt: 'yuva420p', width: 3840, height: 2160, still: false },
        audio: { codec: 'opus' },
      };
      saveCopy.mockClear();
      queueTrimCopy(
        { saveCopy },
        { path: '/media/a.webm', name: 'A', info, startMs: 250, endMs: 650 },
        '/work',
      );
      const reads = {
        'smaller copy': proxyArgs('/media/a.webm', '/out/a.webm', info, slow),
        trim: saveCopy.mock.calls[0]?.[3]?.args('/out/.part.webm') ?? [],
      };
      for (const [read, args] of Object.entries(reads)) {
        expectLibraryReads(args, ['/media/a.webm'], ['video']);
        decoders.push(`${codec} ${read}: ${String(valueOf(inputsOf(args)[0]?.options ?? [], '-c:V:0'))}`);
      }
    }
    expect(decoders).toEqual([
      'vp9 smaller copy: libvpx-vp9',
      'vp9 trim: libvpx-vp9',
      'vp8 smaller copy: libvpx',
      'vp8 trim: libvpx',
    ]);
  });
});

const ffmpeg = testFfmpeg({ linux: true });

/** FFmpeg's own test picture, clip or sound, made here. */
function make(args: string[]): void {
  const r = spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', ...args]);
  if (r.status !== 0) throw new Error(`${args.join(' ')}: ${r.stderr.toString()}`);
}

/** An AMR-NB sound by hand (a build may have no AMR encoder): its first bytes, then ten 12.2 kbit/s frames. */
function amr(file: string): void {
  writeFileSync(
    file,
    Buffer.concat([
      Buffer.from('#!AMR\n', 'latin1'),
      ...Array.from({ length: 10 }, () => Buffer.from([0x3c, ...new Array<number>(31).fill(0)])),
    ]),
  );
}

/** A Monkey's Audio 3.99 sound by hand (FFmpeg reads APE but cannot write it): its descriptor, header and one frame. */
function ape(file: string): void {
  const data = Buffer.alloc(16);
  const descriptor = Buffer.alloc(52);
  descriptor.write('MAC ', 0, 'latin1');
  descriptor.writeUInt16LE(3990, 4);
  // Descriptor, header and seek table lengths; no WAV header; the data's length.
  descriptor.writeUInt32LE(52, 8);
  descriptor.writeUInt32LE(24, 12);
  descriptor.writeUInt32LE(4, 16);
  descriptor.writeUInt32LE(data.length, 24);
  const header = Buffer.alloc(24);
  // Compression level 2000, 73728 blocks a frame, 100 in the last (only) frame, 16-bit mono at 44.1 kHz.
  header.writeUInt16LE(2000, 0);
  header.writeUInt32LE(73728, 4);
  header.writeUInt32LE(100, 8);
  header.writeUInt32LE(1, 12);
  header.writeUInt16LE(16, 16);
  header.writeUInt16LE(1, 18);
  header.writeUInt32LE(44100, 20);
  const seek = Buffer.alloc(4);
  seek.writeUInt32LE(52 + 24 + 4, 0);
  writeFileSync(file, Buffer.concat([descriptor, header, seek, data]));
}

/**
 * A 3 s video with its sound, its first second black and silent: what a snapshot, a trim's frame, Media information,
 * its loudness and Trim black and silence (which finds that second) each read.
 */
function edged(codecs: string[], file: string): void {
  make([
    ...['-f', 'lavfi', '-i', 'color=c=black:s=64x36:r=10:d=1'],
    ...['-f', 'lavfi', '-i', 'testsrc=size=64x36:rate=10:duration=2'],
    ...['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=mono:d=1'],
    ...['-f', 'lavfi', '-i', 'sine=f=440:r=48000:d=2'],
    '-filter_complex',
    '[0:v][1:v]concat=n=2:v=1:a=0[v];[2:a][3:a]concat=n=2:v=0:a=1[a]',
    ...['-map', '[v]', '-map', '[a]', ...codecs, file],
  ]);
}

describe.skipIf(!ffmpegHere(ffmpeg))('with the FFmpeg under test', () => {
  let dir = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'drashti-ffmpeg-reads-'));
    // Other files on this computer, and lists naming them under a video's, a sound's and a picture's name.
    make(['-f', 'lavfi', '-i', 'testsrc=size=64x36:rate=1', '-frames:v', '1', join(dir, 'private.png')]);
    edged(['-c:v', 'mpeg2video', '-c:a', 'mp2'], join(dir, 'private.ts'));
    make(['-f', 'lavfi', '-i', 'sine=d=2', join(dir, 'private.wav')]);
    writeFileSync(join(dir, 'list.mp4'), 'ffconcat version 1.0\nfile private.ts\n');
    writeFileSync(join(dir, 'list.mp3'), 'ffconcat version 1.0\nfile private.wav\n');
    writeFileSync(join(dir, 'list.jpg'), 'ffconcat version 1.0\nfile private.png\n');
    // A real video with its sound.
    edged(['-c:v', 'mpeg4', '-c:a', 'aac'], join(dir, 'video.mp4'));
  });
  afterAll(() => {
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  });

  it('reads no other file named by a list with a video’s name', async () => {
    const list = join(dir, 'list.mp4');
    const info = await readInfo(ffmpeg, list);
    expect
      .soft([info.container, info.video, info.audio], 'what an import or a conversion reads')
      .toEqual([null, null, null]);
    expect
      .soft((await readWithFfmpeg(ffmpeg, list))?.text ?? '', 'Media information')
      .not.toMatch(/^Input #0/mu);
    expect.soft(await writeFrame(ffmpeg, list, 0, join(dir, 'snapshot.png')), 'a snapshot').toBe(false);
    // At 100 ms: a list's own times put a later point past the read's end, which finds nothing for another reason.
    expect.soft(await frameAtOrBefore(ffmpeg, list, 100), 'a snapshot’s or a trim’s frame').toBeNull();
    expect.soft(await findEdges(ffmpeg, list, 3000, true), 'Trim black and silence').toBeNull();
    expect.soft((await readSound(ffmpeg, list)).audio, 'its sound’s loudness').toBe(false);
  }, 60_000);

  it('reads no other file named by a list with a sound’s or a picture’s name', async () => {
    const sound = join(dir, 'list.mp3');
    expect.soft((await readInfo(ffmpeg, sound)).audio, 'a sound at import').toBeNull();
    expect.soft((await readSound(ffmpeg, sound)).audio, 'its loudness').toBe(false);
    expect
      .soft((await readWithFfmpeg(ffmpeg, sound))?.text ?? '', 'Media information')
      .not.toMatch(/^Input #0/mu);
    expect.soft((await readInfo(ffmpeg, join(dir, 'list.jpg'))).video, 'a picture at import').toBeNull();
  }, 60_000);

  it('still reads a deck’s own media and a video, wherever they are read', async () => {
    const deck = join(dir, 'deck');
    makeDeckMedia(ffmpeg, deck);
    for (const name of ['pic1.png', 'poster1.png', 'speaker.png'])
      expect((await readInfo(ffmpeg, join(deck, name))).video, name).not.toBeNull();
    for (const name of ['clip1.mp4', 'clip2.mp4']) {
      const info = await readInfo(ffmpeg, join(deck, name));
      expect([info.video !== null, info.audio !== null], name).toEqual([true, true]);
      expect((await readSound(ffmpeg, join(deck, name))).audio, name).toBe(true);
    }
    for (const name of ['tone.m4a', 'chime.wav']) {
      expect((await readInfo(ffmpeg, join(deck, name))).audio, name).not.toBeNull();
      expect((await readSound(ffmpeg, join(deck, name))).audio, name).toBe(true);
    }
    const video = join(dir, 'video.mp4');
    expect((await readWithFfmpeg(ffmpeg, video))?.text ?? '').toMatch(/^Input #0, mov,mp4/mu);
    expect(await writeFrame(ffmpeg, video, 500, join(dir, 'snapshot.png'))).toBe(true);
    expect(await frameAtOrBefore(ffmpeg, video, 500)).not.toBeNull();
    expect(
      (await findEdges(ffmpeg, video, 3000, true))?.startMs,
      'its black, silent second',
    ).toBeGreaterThanOrEqual(900);
  }, 120_000);

  it('still reads a sound of every extension Drashti takes, at import, in Media information and for its loudness', async () => {
    const sine = ['-f', 'lavfi', '-i', 'sine=d=0.5:sample_rate=48000'];
    const sounds: Record<string, string[] | ((file: string) => void)> = {
      mp3: [],
      wav: [],
      aif: [],
      aiff: [],
      m4a: [],
      aac: ['-c:a', 'aac', '-f', 'adts'],
      flac: [],
      ogg: ['-c:a', 'flac'],
      oga: ['-c:a', 'flac', '-f', 'ogg'],
      opus: ['-c:a', 'opus', '-strict', '-2'],
      wma: ['-c:a', 'wmav2'],
      mka: [],
      ac3: [],
      eac3: [],
      dts: ['-c:a', 'dca', '-strict', '-2'],
      caf: [],
      amr,
      ape,
      wv: [],
      mp2: ['-c:a', 'mp2'],
      au: [],
      aifc: ['-f', 'aiff'],
      m4b: ['-c:a', 'aac', '-f', 'ipod'],
      weba: ['-c:a', 'opus', '-strict', '-2', '-f', 'webm'],
      m4r: ['-c:a', 'aac', '-f', 'ipod'],
      mpa: ['-c:a', 'mp2', '-f', 'mp2'],
      ra: ['-c:a', 'ac3', '-f', 'rm'],
    };
    // Every extension Drashti takes has a sample here.
    expect(Object.keys(sounds).sort()).toEqual([...SOUND_EXTENSIONS].sort());
    const unread: string[] = [];
    for (const [ext, how] of Object.entries(sounds)) {
      const file = join(dir, `sound.${ext}`);
      if (typeof how === 'function') how(file);
      else make([...sine, ...how, file]);
      if ((await readInfo(ffmpeg, file)).audio === null) unread.push(`${ext}: at import`);
      if (!((await readWithFfmpeg(ffmpeg, file))?.text ?? '').includes('Input #0'))
        unread.push(`${ext}: details`);
      // APE's hand-made frame has no sound to measure; FFmpeg still opens it.
      if (ext !== 'ape' && !(await readSound(ffmpeg, file)).audio) unread.push(`${ext}: loudness`);
    }
    expect(unread).toEqual([]);
  }, 180_000);
});
