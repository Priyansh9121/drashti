import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { IMAGE_EXTENSIONS, VIDEO_EXTENSIONS } from '../../../shared/video-and-sound/media';
import type { MediaInfo } from '../../convert/plan/plan';
import { readInfo } from '../../convert/plan/read-info';
import { measureMotion } from '../../import/deck/cut';
import { PreviewMaker } from '../../network/pictures/previews';
import { renditionArgs, RenditionMaker } from '../../network/pictures/renditions';
import { ffmpegHere, testFfmpeg } from '../../testing/processes/ffmpeg-here';
import {
  type LibraryKind,
  libraryInput,
  PICTURE_READERS,
  SOUND_READERS,
  VIDEO_READERS,
} from './ffmpeg-input';

/*
 * What FFmpeg may read a library file as (security NET-12 / PROC-4): only as a picture, a video or a sound of the
 * kinds Drashti takes, never as a list of other files (concat…), which would have the phones' previews and the
 * devices' pictures show another file on this computer. Every picture and video extension Drashti takes is still
 * read: a sample of each, made here (by the FFmpeg under test, the HEIC fixture, or by hand where a build may have no
 * encoder for it). Every sound extension, and the operator's own reads, are in ffmpeg-reads.test.ts (X04).
 */

const ffmpeg = testFfmpeg({ linux: true });

describe('a library file’s FFmpeg input (security NET-12 / PROC-4)', () => {
  it('is a file read only as a picture, a video or a sound, never by a reader that opens other files', () => {
    const choices: [LibraryKind, ...LibraryKind[]][] = [
      ['image'],
      ['video'],
      ['audio'],
      ['video', 'audio'],
      ['image', 'video', 'audio'],
    ];
    for (const kinds of choices) {
      const input = libraryInput(...kinds);
      expect(input.slice(0, 2)).toEqual(['-protocol_whitelist', 'file']);
      expect(input[2]).toBe('-format_whitelist');
      for (const reader of ['concat', 'hls', 'dash', 'imf', 'tty', 'data', 'lavfi', 'image2pipe'])
        expect(input[3]?.split(','), `${kinds.join(' or ')}: ${reader}`).not.toContain(reader);
    }
    expect(libraryInput('image')[3]).toBe(PICTURE_READERS.join(','));
    expect(libraryInput('video')[3]).toBe(VIDEO_READERS.join(','));
    expect(libraryInput('audio')[3]).toBe(SOUND_READERS.join(','));
    // More than one kind: each reader once.
    const any = libraryInput('image', 'video', 'audio')[3]?.split(',') ?? [];
    expect(any).toEqual([...new Set(any)]);
    expect(new Set(any)).toEqual(new Set([...PICTURE_READERS, ...VIDEO_READERS, ...SOUND_READERS]));
  });

  it('is what a device’s picture of a library file is made with', () => {
    for (const kind of ['image', 'video'] as const) {
      const args = renditionArgs({ path: '/media/a', kind }, 640, '/out/a.part.jpg');
      const at = args.indexOf('-format_whitelist');
      expect(at).toBeGreaterThan(1);
      expect(args.slice(at - 2, at + 2)).toEqual(libraryInput(kind));
      expect(at).toBeLessThan(args.indexOf('-i'));
    }
  });
});

/** FFmpeg's own test picture, clip or sound, made here. */
function make(args: string[]): void {
  const r = spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', ...args]);
  if (r.status !== 0) throw new Error(`${args.join(' ')}: ${r.stderr.toString()}`);
}

/** A 2x2 RGB Photoshop picture, uncompressed (FFmpeg reads PSD but cannot write one). */
function psd(file: string): void {
  const head = Buffer.alloc(26);
  head.write('8BPS', 0, 'latin1');
  head.writeUInt16BE(1, 4);
  head.writeUInt16BE(3, 12);
  head.writeUInt32BE(2, 14);
  head.writeUInt32BE(2, 18);
  head.writeUInt16BE(8, 22);
  head.writeUInt16BE(3, 24);
  // No colour-mode data, image resources or layers (three empty lengths); then raw (0) planes, red, green, blue.
  const sections = Buffer.alloc(12);
  const raw = Buffer.from([0, 0]);
  const planes = Buffer.from([255, 0, 0, 0, 0, 255, 0, 0, 0, 0, 255, 0]);
  writeFileSync(file, Buffer.concat([head, sections, raw, planes]));
}

/** A 1x1 lossless WebP (a build may have no WebP encoder). */
function webp(file: string): void {
  writeFileSync(file, Buffer.from('UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==', 'base64'));
}

/** An AVIF picture, by whichever AV1 encoder this FFmpeg has. */
function avif(file: string): void {
  const encoders = spawnSync(ffmpeg, ['-hide_banner', '-encoders']).stdout.toString();
  const av1 = ['libaom-av1', 'libsvtav1', 'librav1e'].find((e) => encoders.includes(` ${e} `));
  if (!av1) throw new Error('This FFmpeg has no AV1 encoder, so no AVIF sample can be made here.');
  make(['-f', 'lavfi', '-i', 'testsrc=size=64x64:rate=1', '-frames:v', '1', '-c:v', av1, '-f', 'avif', file]);
}

/** The reader FFmpeg reads `file` with when told to read a library file of this kind, or why it would not. */
function readerOf(kind: 'image' | 'video', file: string): string {
  const r = spawnSync(ffmpeg, ['-hide_banner', ...libraryInput(kind), '-i', file]);
  const said = r.stderr.toString();
  return /^Input #0, (.+), from /mu.exec(said)?.[1] ?? `not read: ${said.trim()}`;
}

describe.skipIf(!ffmpegHere(ffmpeg))('with the FFmpeg under test', () => {
  let dir = '';
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'drashti-ffmpeg-input-'));
    // Other files on this computer, and lists naming them under a picture's and a video's name.
    make(['-f', 'lavfi', '-i', 'testsrc=size=64x36:rate=1', '-frames:v', '1', join(dir, 'private.png')]);
    make([
      ...['-f', 'lavfi', '-i', 'testsrc=size=64x36:rate=10', '-t', '1'],
      ...['-c:v', 'mpeg2video', join(dir, 'private.ts')],
    ]);
    writeFileSync(join(dir, 'list.jpg'), 'ffconcat version 1.0\nfile private.png\n');
    writeFileSync(join(dir, 'list.mp4'), 'ffconcat version 1.0\nfile private.ts\n');
    writeFileSync(join(dir, 'list.mov'), 'ffconcat version 1.0\nfile private.ts\n');
  });
  afterAll(() => {
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  });

  it('makes no preview or device picture of another file named by a list with a picture’s or a video’s name', async () => {
    const previews = new PreviewMaker(join(dir, 'previews'), ffmpeg);
    expect(await previews.get('a', { path: join(dir, 'list.jpg'), kind: 'image' })).toBeNull();
    expect(await previews.get('b', { path: join(dir, 'list.mp4'), kind: 'video' })).toBeNull();
    const sized = new RenditionMaker(join(dir, 'sized'), ffmpeg);
    expect(await sized.get('a', { path: join(dir, 'list.jpg'), kind: 'image' }, 320)).toBeNull();
    expect(await sized.get('b', { path: join(dir, 'list.mp4'), kind: 'video' }, 320)).toBeNull();
  }, 60_000);

  it('cuts no deck movie that is a list of other files', async () => {
    await expect(measureMotion(ffmpeg, join(dir, 'list.mov'))).rejects.toThrow('could not read the movie');
  }, 60_000);

  it('still reads a picture and a video of every extension Drashti takes, under a sequence’s name too', async () => {
    const picture = ['-f', 'lavfi', '-i', 'testsrc=size=64x48:rate=1', '-frames:v', '1'];
    const video = ['-f', 'lavfi', '-i', 'testsrc=size=64x48:rate=10', '-t', '0.5'];
    const heic = (file: string): void => {
      copyFileSync(join('tests', 'fixtures', 'media', 'placeholder.heic'), file);
    };
    const pictures: Record<string, string[] | ((file: string) => void)> = {
      jpg: [],
      jpeg: [],
      png: [],
      gif: [],
      bmp: [],
      tif: [],
      tiff: [],
      heic,
      heif: heic,
      webp,
      avif,
      jfif: ['-c:v', 'mjpeg', '-f', 'image2'],
      jpe: ['-c:v', 'mjpeg', '-f', 'image2'],
      pjpeg: ['-c:v', 'mjpeg', '-f', 'image2'],
      pjp: ['-c:v', 'mjpeg', '-f', 'image2'],
      apng: ['-f', 'apng'],
      ico: [],
      tga: [],
      psd,
      jp2: ['-c:v', 'jpeg2000', '-f', 'image2'],
      j2k: ['-c:v', 'jpeg2000', '-f', 'image2'],
    };
    const videos: Record<string, string[]> = {
      mp4: [...video, '-c:v', 'mpeg4'],
      m4v: [...video, '-c:v', 'mpeg4', '-f', 'mp4'],
      mov: [...video, '-c:v', 'mpeg4'],
      qt: [...video, '-c:v', 'mpeg4', '-f', 'mov'],
      avi: [...video, '-c:v', 'mpeg4'],
      wmv: [...video, '-c:v', 'wmv2'],
      mkv: [...video, '-c:v', 'mpeg4'],
      mpg: [...video, '-c:v', 'mpeg2video'],
      mpeg: [...video, '-c:v', 'mpeg2video'],
      webm: [...video, '-c:v', 'libvpx-vp9', '-deadline', 'realtime'],
      mts: [...video, '-c:v', 'mpeg2video', '-f', 'mpegts'],
      m2ts: [...video, '-c:v', 'mpeg2video', '-f', 'mpegts'],
      '3gp': [...video, '-c:v', 'mpeg4'],
      '3g2': [...video, '-c:v', 'mpeg4'],
      flv: [...video],
      f4v: [...video, '-c:v', 'libx264', '-pix_fmt', 'yuv420p'],
      // Ogg as a build without Theora writes it: the reader is the same.
      ogv: ['-f', 'lavfi', '-i', 'sine=d=0.5', '-c:a', 'flac', '-f', 'ogg'],
      ts: [...video, '-c:v', 'mpeg2video'],
      m2t: [...video, '-c:v', 'mpeg2video', '-f', 'mpegts'],
      vob: [...video, '-c:v', 'mpeg2video', '-f', 'vob'],
      mxf: [...video, '-c:v', 'mpeg2video', '-r', '25'],
      dv: ['-f', 'lavfi', '-i', 'testsrc=size=720x480:rate=30000/1001', '-t', '0.2', '-pix_fmt', 'yuv411p'],
      asf: [...video, '-c:v', 'wmv2'],
      divx: [...video, '-c:v', 'mpeg4', '-f', 'avi'],
      rm: [...video, '-c:v', 'rv10'],
      rmvb: [...video, '-c:v', 'rv20', '-f', 'rm'],
    };
    // Every extension Drashti takes has a sample here.
    expect(Object.keys(pictures).sort()).toEqual([...IMAGE_EXTENSIONS].sort());
    expect(Object.keys(videos).sort()).toEqual([...VIDEO_EXTENSIONS].sort());
    const read: Record<string, string> = {};
    for (const [ext, how] of Object.entries(pictures)) {
      const file = join(dir, `sample.${ext}`);
      if (typeof how === 'function') how(file);
      else make([...picture, ...how, file]);
      read[ext] = readerOf('image', file);
    }
    for (const [ext, how] of Object.entries(videos)) {
      const file = join(dir, `sample.${ext}`);
      make([...how, file]);
      read[ext] = readerOf('video', file);
    }
    expect(Object.entries(read).filter(([, reader]) => reader.startsWith('not read'))).toEqual([]);
    // Named as a numbered sequence (N09), beside a file that name numbers: import still reads the file itself, as it
    // reads it under its own name, never the other file (picture-sequence.test.ts has the reads one by one).
    const other = join(dir, 'other.png');
    make(['-f', 'lavfi', '-i', 'color=c=blue:s=16x16', '-frames:v', '1', other]);
    const seen = (info: MediaInfo) => JSON.stringify({ video: info.video, audio: info.audio });
    const differ: string[] = [];
    for (const ext of Object.keys(read)) {
      const named = join(dir, `sequence-${ext}`, `Seq%03d.${ext}`);
      mkdirSync(dirname(named));
      copyFileSync(join(dir, `sample.${ext}`), named);
      copyFileSync(other, join(dirname(named), `Seq000.${ext}`));
      const [own, asSequence] = await Promise.all([
        readInfo(ffmpeg, join(dir, `sample.${ext}`)),
        readInfo(ffmpeg, named),
      ]);
      if (seen(asSequence) !== seen(own)) differ.push(`${ext}: ${seen(asSequence)}, not ${seen(own)}`);
    }
    expect(differ).toEqual([]);
  }, 120_000);
});
