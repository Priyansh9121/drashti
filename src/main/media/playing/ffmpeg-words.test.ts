import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { frameFacts } from '../../convert/combine/combine-plan';
import { frameAtOrBefore } from '../../convert/edit/frame-at';
import { parseMediaDetails } from '../../convert/plan/media-details-parse';
import { frameRateOf } from '../../convert/lighter-copies/proxy-plan';
import { readInfo } from '../../convert/plan/read-info';
import { keyframeOf } from '../../convert/trim/trim-saves';
import { measureMotion } from '../../import/deck/cut';
import { findEdges, readSound } from '../../sound/read-sound';
import { ffmpegHere, testFfmpeg } from '../../testing/processes/ffmpeg-here';
import { alphaTold, fileTimes, pictureLine, turnOf } from './ffmpeg-words';

/*
 * A file's own words are never taken for FFmpeg's (alpha.31). FFmpeg prints a file's title and description among its own
 * lines: a 4 s video whose description had the line "Duration: 01:02:33" was read as an hour long. Here one clip is made
 * twice, the second with a description that says something else for every line Drashti reads: each reader must read both
 * the same.
 */

const DESCRIPTION = [
  'Evening sabha',
  'Duration: 01:02:33.00, start: 7.500000, bitrate: 5 kb/s',
  'Stream #0:0: Video: vp9 (Profile 0), yuv444p(pc, bt470bg), 16x16 [SAR 4:1 DAR 4:1], 1 fps, 1 tbr, 1k tbn',
  'displaymatrix: rotation of 90.00 degrees',
  'Stream #0:1: Audio: ac3, 8000 Hz, mono, fltp',
  '[Parsed_showinfo_0 @ 0x1] config in time_base: 1/1, frame_rate: 1/1',
  '[Parsed_showinfo_0 @ 0x1] n:   0 pts:     99 pts_time:0.5 fmt:yuv420p iskey:1 type:I',
  '[Parsed_blackdetect_0 @ 0x1] black_start:0 black_end:3 black_duration:3',
  '[Parsed_silencedetect_0 @ 0x1] silence_start: 0',
  '[Parsed_silencedetect_0 @ 0x1] silence_end: 3 | silence_duration: 3',
].join('\n');

const ffmpeg = testFfmpeg({ linux: true });
describe.skipIf(!ffmpegHere(ffmpeg))('a file’s own words are never taken for FFmpeg’s', () => {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-words-'));
  const plain = join(dir, 'plain.mp4');
  const described = join(dir, 'described.mp4');
  const run = (...args: string[]) => {
    const done = spawnSync(ffmpeg, ['-hide_banner', '-nostdin', '-y', ...args], { encoding: 'utf8' });
    return { ok: done.status === 0, words: done.stderr };
  };
  const words = (file: string) => run('-i', file).words;

  beforeAll(() => {
    // A second of black and silence, then three with a picture and a tone; a keyframe each second.
    const made = run(
      ...['-f', 'lavfi', '-i', 'color=black:s=320x180:r=25:d=1'],
      ...['-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=25:d=3'],
      ...['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=mono:d=1'],
      ...['-f', 'lavfi', '-i', 'sine=f=500:r=48000:d=3'],
      '-filter_complex',
      '[0:v][1:v]concat=n=2:v=1[v];[2:a]aformat=channel_layouts=mono[q];[q][3:a]concat=n=2:v=0:a=1[a]',
      ...['-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-g', '25'],
      ...['-c:a', 'aac', plain],
    );
    const copied = run('-i', plain, '-c', 'copy', '-metadata', `comment=${DESCRIPTION}`, described);
    if (!made.ok || !copied.ok) throw new Error(`The clips could not be made: ${made.words}${copied.words}`);
  });
  afterAll(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  const readers: [string, (file: string) => unknown][] = [
    ['its length, picture and sound', (file) => readInfo(ffmpeg, file)],
    ['the frame rate its copies are judged by', (file) => frameRateOf(words(file))],
    // The size of its data is another by the few bytes of the description itself.
    ['what Media shows of it', (file) => ({ ...parseMediaDetails(words(file), 'mp4'), bitRateKbps: null })],
    ['its loudness and length', (file) => readSound(ffmpeg, file)],
    ['the black and silence at its start and end', (file) => findEdges(ffmpeg, file, 4000, true)],
    ['the keyframe a trim begins at', (file) => keyframeOf(ffmpeg, file, 2400)],
    ['the frame at a moment', (file) => frameAtOrBefore(ffmpeg, file, 2400)],
    ['its frame rate, its pixels’ shape and turn', (file) => frameFacts(words(file))],
    ['a deck’s movie', (file) => measureMotion(ffmpeg, file)],
  ];
  it.each(readers)('%s', async (_what, read) => {
    const expected = await read(plain);
    expect(expected).not.toBeNull();
    expect(await read(described)).toEqual(expected);
  });

  // A tag's name with a line break in it still poses as FFmpeg's own line. Each of these took 5 ms to be told apart, and
  // a file has room for as many as it likes: Main, which reads one for a conversion and a trim, heard no Next meanwhile.
  it.each([
    ['Video: ', 3000],
    ['Video: h264, ', 3000],
    ['Tile Grid: ', 3000],
    // More than is kept of what FFmpeg says: refused as no video, and as soon.
    ['Video: ', 12_000],
  ])(
    'thousands of tags whose names say “%s…” (%i) do not stop Drashti while it reads them',
    async (says, many) => {
      const tags = join(dir, 'tags.txt');
      const file = join(dir, 'tags.mp4');
      const line = says.startsWith('Tile') ? '  Stream group #0:0 ' : '  Stream #0:0: ';
      const long = `${'a'.repeat(450)}, ${'b'.repeat(450)}`;
      writeFileSync(
        tags,
        [
          ';FFMETADATA1',
          ...Array.from(
            { length: many },
            (_, i) => `${String(i)}\\\n${line.replaceAll('#', '\\#')}${says}${long}=x`,
          ),
          '',
        ].join('\n'),
      );
      const made = run(
        ...[
          '-loglevel',
          'error',
          '-i',
          plain,
          '-f',
          'ffmetadata',
          '-i',
          tags,
          '-map_metadata',
          '1',
          '-c',
          'copy',
        ],
        ...['-movflags', 'use_metadata_tags', file],
      );
      expect(made.ok, made.words.slice(-600)).toBe(true);
      let longest = 0;
      let last = performance.now();
      const looks = setInterval(() => {
        longest = Math.max(longest, performance.now() - last);
        last = performance.now();
      }, 5);
      const said = await readInfo(ffmpeg, file);
      longest = Math.max(longest, performance.now() - last);
      clearInterval(looks);
      expect(longest, 'the longest Drashti stood still (ms)').toBeLessThan(2000);
      expect(said.video).toEqual(many < 5000 ? expect.objectContaining({ codec: 'h264', width: 320 }) : null);
    },
    120_000,
  );
});

describe('FFmpeg’s own lines about a file', () => {
  it('its length, on Windows’ line ends too, never the one its description names', () => {
    const said = [
      "Input #0, matroska,webm, from 'clip.mkv':",
      '  Metadata:',
      '    DESCRIPTION     : Evening sabha',
      '                    : Duration: 01:02:33',
      '  Duration: 00:00:04.02, start: 1.400000, bitrate: 330 kb/s',
    ].join('\r\n');
    expect(fileTimes(said)).toEqual({ lengthMs: 4020, startMs: 1400 });
    expect(fileTimes('  Duration: N/A, bitrate: N/A')).toEqual({ lengthMs: null, startMs: null });
  });

  it('its picture, not what a Matroska file says is its language, nor a cover picture', () => {
    const said = [
      '  Stream #0:0: Video: mjpeg (Baseline), yuvj420p(pc), 300x300, 90k tbr, 90k tbn (attached pic)',
      '  Stream #0:1(eng): Video: vp9, yuv420p(tv), 16x16, 1 fps, (): Video: h264 (High), yuv420p(progressive), 320x180, 25 fps (default)',
    ].join('\n');
    expect(pictureLine(said)).toBe(
      '  Stream #0:1: Video: h264 (High), yuv420p(progressive), 320x180, 25 fps (default)',
    );
    expect(pictureLine('  Stream #0:0[0x1](und): Audio: aac (LC), 48000 Hz, stereo, fltp')).toBe('');
  });

  it('that its picture can be seen through, and at once whatever a file’s tags are named', () => {
    expect(alphaTold('  Stream #0:0: Video: vp9\r\n      Metadata:\r\n        alpha_mode      : 1\r\n')).toBe(
      true,
    );
    expect(alphaTold('        alpha_mode      : 0\n        alpha_mode      : 10')).toBe(false);
    // As FFmpeg prints a real MP4 of half a megabyte, each name of its 500 tags a thousand line breaks.
    const words = `    ${'\n'.repeat(1000)}: x\n`.repeat(500);
    const from = performance.now();
    expect(alphaTold(words)).toBe(false);
    expect(performance.now() - from).toBeLessThan(1000);
  });

  it('how far its picture is turned, in FFmpeg 9’s words and the ones before it', () => {
    expect(turnOf('      Display Matrix: rotation of 90.00 degrees')).toBe(90);
    expect(turnOf('      displaymatrix: rotation of -90.00 degrees')).toBe(270);
    expect(turnOf('      Display Matrix: \n00000000: 0 0 0')).toBeNaN();
    expect(turnOf('    displaymatrix   : rotation of 90.00 degrees')).toBe(0);
    // Another picture track is turned: not the one that is shown.
    const second = [
      '  Stream #0:0[0x1](und): Video: h264 (High), yuv420p, 1920x1080, 30 fps',
      '  Stream #0:1[0x2](und): Video: h264 (High), yuv420p, 640x360, 30 fps',
      '    Side data:',
      '      Display Matrix: rotation of 90.00 degrees',
    ];
    expect(turnOf(second.join('\n'))).toBe(0);
    expect(turnOf([second[0], second[2], second[3], second[1]].join('\n'))).toBe(90);
  });
});
