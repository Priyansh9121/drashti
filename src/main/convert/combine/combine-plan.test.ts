import { join, sep } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { libraryInput } from '../../media/playing/ffmpeg-input';
import { COMBINE_MOST } from '../../../shared/video-and-sound/video-copies';
import {
  type CombineChoice,
  combinedName,
  combineJoin,
  combineJoins,
  combineList,
  combinePlan,
  type CombinePlan,
  frameFacts,
  type CombineInput,
  PIECE_S,
} from './combine-plan';
import type { MediaInfo } from '../plan/plan';

// These videos are made up: there is no file whose matrices could be read (combine-real.test.ts has real ones).
vi.mock('../making/mp4-mirror', () => ({ shownMirrored: (file: string) => file.includes('mirrored') }));

/** What FFmpeg says reading a placeholder video (its first stream lines, as `ffmpeg -i` prints them). */
function words(size: string, rate: string, extra = ''): string {
  return [
    "Input #0, mov,mp4,m4a,3gp,3g2,mj2, from 'placeholder.mp4':",
    '  Duration: 00:00:03.00, start: 0.000000, bitrate: 83 kb/s',
    `  Stream #0:0[0x1](und): Video: h264 (High) (avc1 / 0x31637661), yuv420p(progressive), ${size}, 4 kb/s, ${rate} fps, ${rate} tbr, 12800 tbn (default)`,
    extra,
  ].join('\n');
}
function input(
  file: string,
  { width = 320, height = 180, durationMs = 3000, audio = true, pixFmt = 'yuv420p', still = false } = {},
  text = words(`${String(width)}x${String(height)} [SAR 1:1 DAR 16:9]`, '25'),
): CombineInput {
  const info: MediaInfo = {
    container: 'mov,mp4,m4a,3gp,3g2,mj2',
    durationMs,
    video: { codec: 'h264', pixFmt, width, height, still },
    audio: audio ? { codec: 'aac' } : null,
  };
  return { file, info, words: text };
}
/**
 * The packets a video's reading lists: a keyframe every `gap` pictures at 25 a second, `long` seconds of them; and of
 * those the fresh starts (all of them, unless `fresh` says how many).
 */
function listed(
  long: number,
  { gap = 25, start = 0, fresh = Infinity } = {},
): NonNullable<CombineInput['packets']> {
  const all = Array.from({ length: long * 25 }, (_, n) => {
    const at = start + n / 25;
    return { pts: at, dts: at, key: n % gap === 0 };
  });
  const keys = all.filter((p) => p.key).slice(0, fresh);
  const first = (list: typeof all) => list.filter((p) => p.pts < 12);
  const last = (list: typeof all) => list.filter((p) => p.pts >= long - 12);
  return [first(all), last(all), first(keys), last(keys)];
}
const whole = (file: string, seconds = 3, more: Parameters<typeof listed>[1] = {}): CombineInput => ({
  ...input(file, { durationMs: seconds * 1000 }),
  packets: listed(seconds, more),
});
const argsOf = (plan: CombinePlan) => plan.pieces.map((piece) => piece.args('/work/out', 'libx264', 2));
const filterOf = (args: string[]) => args[args.indexOf('-filter_complex') + 1] ?? '';
const opened = (args: string[]) => args.flatMap((arg, i) => (arg === '-i' ? [args[i + 1]] : []));
/** What it is made of, in order: which video, how, and [start, end) in the new video. */
const made = (plan: CombinePlan) =>
  plan.pieces
    .filter((piece) => piece.kind !== 'sound')
    .map(({ kind, from, startS, lengthS }) => [
      ...[kind, from.join('+')],
      ...[startS, startS + lengthS].map((s) => Number(s.toFixed(3))),
    ]);
const dissolve = { transition: 'dissolve', transitionMs: 1000 } as const;

describe('combinePlan: what is copied and what is made', () => {
  it('copies videos that already fit, whole, where a cut joins them: nothing is encoded but the sound', () => {
    const plan = combinePlan([whole('/media/a.mp4'), whole('/media/b.mp4', 30), whole('/media/c.mp4')]);
    expect(made(plan)).toEqual([
      ['copy', '0', 0, 3],
      ['copy', '1', 3, 33],
      ['copy', '2', 33, 36],
    ]);
    expect(plan.pieces.filter((piece) => piece.kind === 'sound')).toHaveLength(1);
    expect(plan.lengthMs).toBe(36_000);
  });

  it('copies one cut without encoding up to its last keyframe: its last picture stands past the length its file says (x5)', () => {
    // What a download or a cutting tool leaves: 10.04 s of pictures, and 10 s said.
    const cut: CombineInput = { ...whole('/media/a.mp4', 10), packets: listed(10) };
    const [, end] = cut.packets ?? [];
    end?.splice(-1, 1, { pts: 10, dts: 9.96, key: false });
    expect(made(combinePlan([cut, whole('/media/b.mp4', 10)]))).toEqual([
      ['copy', '0', 0, 9],
      ['make', '0', 9, 10],
      ['copy', '1', 10, 20],
    ]);
  });

  it('makes only what a dissolve covers, from the keyframe before it to the one after it', () => {
    const plan = combinePlan([whole('/media/a.mp4', 10), whole('/media/b.mp4', 10)], dissolve);
    expect(made(plan)).toEqual([
      ['copy', '0', 0, 9],
      ['make', '0+1', 9, 10],
      ['copy', '1', 10, 19],
    ]);
    // Keyframes 4 s apart: from the last one before it (8 s) to the first after it in the next (4 s).
    const far = combinePlan(
      [whole('/media/a.mp4', 10, { gap: 100 }), whole('/media/b.mp4', 10, { gap: 100 })],
      dissolve,
    );
    expect(made(far)).toEqual([
      ['copy', '0', 0, 8],
      ['make', '0+1', 8, 13],
      ['copy', '1', 13, 19],
    ]);
  });

  it('begins a copy only at H.264’s own fresh start: a keyframe that leans on the one before is none (x5)', () => {
    // An open GOP, as some cameras write: a keyframe each second, and only the very first is a fresh start.
    const open = whole('/media/b.mp4', 10, { fresh: 1 });
    expect(
      made(combinePlan([whole('/media/a.mp4', 10), open], dissolve)).map(([kind, from]) => [kind, from]),
    ).toEqual([
      ['copy', '0'],
      ['make', '0+1'],
    ]);
    // With a plain cut too: only what is known to be good is copied.
    expect(made(combinePlan([whole('/media/a.mp4', 10), open])).at(-1)?.[0]).toBe('make');
  });

  it('makes one that differs: size, codec, pixels, colours, a turn, or not read whole', () => {
    const text = (size: string, more = '') => words(`${size} [SAR 1:1 DAR 16:9]`, '25', more);
    const other = (change: Partial<CombineInput>) =>
      made(combinePlan([whole('/media/a.mp4'), { ...whole('/media/b.mp4'), ...change }])).at(-1)?.[0];
    expect(other({})).toBe('copy');
    const info = whole('').info;
    const picture = info.video ?? { codec: '', pixFmt: '', width: 0, height: 0, still: false };
    const [start, end, ...fresh] = listed(3);
    const cases: Partial<CombineInput>[] = [
      { info: { ...info, video: { ...picture, width: 640, height: 360 } }, words: text('640x360') },
      { info: { ...info, video: { ...picture, codec: 'hevc' } } },
      { info: { ...info, video: { ...picture, pixFmt: 'yuv420p10le' } } },
      { info: { ...info, video: { ...picture, interlaced: true } } },
      { words: words('320x180 [SAR 1:1 DAR 16:9]', '30') },
      { info: { ...info, container: 'matroska,webm' } },
      { info: { ...info, container: 'mpegts' } },
      { words: text('320x180').replace('(High)', '(High 4:4:4 Predictive)') },
      { words: text('320x180').replace('yuv420p(progressive)', 'yuv420p(pc, bt709)') },
      { words: text('320x180').replace('yuv420p(progressive)', 'yuv420p(tv, smpte170m)') },
      { words: text('320x180', '      Display Matrix: rotation of 180.00 degrees') },
      { words: text('320x180', '      Display Matrix: rotation of -90.00 degrees') },
      { words: words('320x180 [SAR 4:3 DAR 64:27]', '25') },
      { packets: undefined },
      { packets: [[], [], [], []] },
      // A phone's trimmed video: its first pictures are hidden, or none of them is a keyframe.
      { packets: listed(3, { start: -0.4 }) },
      { packets: [start.slice(1), end, ...fresh] },
    ];
    for (const change of cases) expect(other(change), JSON.stringify(change).slice(0, 200)).toBe('make');
  });

  it('copies one phone’s videos, all held the same way, with the turn they say; turned otherwise, they are made upright', () => {
    const held = (turn: number, file = '/media/phone.mp4'): CombineInput => ({
      ...whole(file),
      words: words(
        '320x180 [SAR 1:1 DAR 16:9]',
        '25',
        `      Display Matrix: rotation of ${String(turn)}.00 degrees`,
      ),
    });
    const same = combinePlan([held(-90), held(-90)]);
    expect(same).toMatchObject({ width: 320, height: 180, turn: 270 });
    expect(made(same).map(([kind]) => kind)).toEqual(['copy', 'copy']);
    const other = combinePlan([held(-90), held(90)]);
    expect(other).toMatchObject({ width: 180, height: 320, turn: 0 });
    expect(made(other).map(([kind]) => kind)).toEqual(['make', 'make']);
    expect(argsOf(other).flat()).not.toContain('-noautorotate');
    // One of a front camera, mirrored: the words of its file are the same.
    const front = combinePlan([held(-90), held(-90, '/media/mirrored.mp4')]);
    expect(front).toMatchObject({ width: 180, height: 320, turn: 0 });
    expect(argsOf(front).flat()).not.toContain('-noautorotate');
    // The slow way: nothing copied, all of it upright, each sound from its own file's start.
    const slow = combinePlan([held(-90), held(-90)], undefined, true);
    expect(slow).toMatchObject({ width: 180, height: 320, turn: 0, heard: [], seen: [] });
    expect(made(slow).map(([kind]) => kind)).toEqual(['make', 'make']);
  });

  it('shares what it makes out in pieces, never ending one inside a transition', () => {
    const long = (file: string) => input(file, { durationMs: 50_000, width: 640 }, words('640x180', '25'));
    const plan = combinePlan([input('/media/a.mp4', { durationMs: 20_500 }), long('/media/b.mp4')], dissolve);
    const pieces = made(plan);
    expect(pieces.map(([, , from]) => from)[0]).toBe(0);
    for (const [n, [, , from, to]] of pieces.entries()) {
      // Each begins where the one before ends, none is much longer than a piece, and none ends within 19.5 to 20.5 s.
      if (n > 0) expect(from).toBe(pieces[n - 1]?.[3]);
      expect(Number(to) - Number(from)).toBeLessThanOrEqual(PIECE_S * 1.5);
      expect(Number(to) > 19.5 && Number(to) < 20.5).toBe(false);
    }
    expect(pieces[0]?.[1]).toBe('0+1');
    expect(pieces.at(-1)?.[3]).toBe(plan.lengthMs / 1000);
  });

  it('makes a film with one keyframe, at its start, in one go: in pieces, each would be read from there (secread5)', () => {
    const other = (gap: number): CombineInput => ({
      ...input('/media/b.mp4', { width: 640, height: 360, durationMs: 100_000 }),
      packets: listed(100, { gap }),
    });
    const [first, last] = [whole('/media/a.mp4', 10), whole('/media/c.mp4', 50, { fresh: 0 })];
    expect(made(combinePlan([first, other(100_000), last]))).toEqual([
      ['copy', '0', 0, 10],
      ['make', '1', 10, 110],
      ['make', '2', 110, 130],
      ['make', '2', 130, 160],
    ]);
    // Dissolving into the next: up to where that one stands alone.
    expect(made(combinePlan([first, other(100_000), last], dissolve)).slice(1)).toEqual([
      ['make', '0+1+2', 9, 109],
      ['make', '2', 109, 129],
      ['make', '2', 129, 158],
    ]);
    // Any other in pieces, as before.
    expect(made(combinePlan([first, other(250)]))).toHaveLength(6);
  });

  it('says which pieces are larger than 4K, in what they read or make: those are made one at a time (secread5)', () => {
    const large = (width: number, height: number) =>
      combinePlan([input('/media/a.mp4'), input('/media/b.mp4', { width, height })]).pieces.map(
        (piece) => piece.large,
      );
    expect(large(3840, 2160)).toEqual([undefined, false, false]);
    expect(large(5120, 2880)).toEqual([undefined, false, true]);
  });

  it('names a piece by what it holds, so the same one is never made twice and another file never takes it', () => {
    const names = (sha256: string) =>
      combinePlan([{ ...whole('/media/a.mp4'), sha256 }, whole('/media/b.mp4')], dissolve).pieces.map(
        (p) => p.name,
      );
    expect(names('one')).toEqual(names('one'));
    expect(names('one')[1]).not.toBe(names('two')[1]);
    for (const name of names('one')) expect(name).toMatch(/^[0-9a-f]{32}\.(?:mp4|aac)$/u);
  });

  it('opens only the chosen files, each as a library file, and joins only its own pieces, by bare names', () => {
    const plan = combinePlan(
      [whole('/media/a.mp4', 10), input('/media/b.mp4', { width: 640 }), whole('/media/c.mp4', 10)],
      dissolve,
    );
    const files = new Set(['/media/a.mp4', '/media/b.mp4', '/media/c.mp4']);
    for (const args of argsOf(plan)) {
      expect(args.some((arg) => arg.includes('concat:'))).toBe(false);
      for (const [i, arg] of args.entries())
        if (arg === '-i') {
          expect(files.has(args[i + 1] ?? '')).toBe(true);
          const own = args.slice(args.slice(0, i).lastIndexOf('-i') + 1, i);
          expect(own.join(' ')).toContain(libraryInput('video').join(' '));
        }
    }
    // Only the pieces in its own folder, whatever stands in that folder's name.
    const list = combineList(plan.pieces, "/work/it's #1");
    expect(list).not.toContain('media');
    // Windows' backslash too stands as it is between the quotes (combine-real.test.ts has FFmpeg read such a list).
    const slash = sep === '\\' ? '\\\\' : '/';
    const address = ['', 'work', String.raw`it'\\''s #1`, String.raw`[0-9a-f]{32}\.mp4`].join(slash);
    for (const line of list.trim().split('\n').slice(1))
      expect(line).toMatch(new RegExp(String.raw`^(?:file 'file:${address}'|duration \d+us)$`, 'u'));
    // The pieces end to end last exactly as long as the new video.
    const micro = [...list.matchAll(/^duration (\d+)us$/gmu)].reduce((sum, [, us]) => sum + Number(us), 0);
    expect(micro).toBe(plan.lengthMs * 1000);
    const joined = combineJoin("/work/it's", '/work/out.mp4');
    expect(opened(joined)).toEqual(
      ["/work/it's/pieces.txt", "/work/it's/sound.aac"].map((file) => join(file)),
    );
    expect(joined.filter((_arg, i) => joined[i - 1] === '-protocol_whitelist')).toEqual(['file', 'file']);
    expect(joined).not.toContain('libx264');
  });
});

describe('combinePlan', () => {
  it('fits a video of another size and rate into the first one’s picture, letterboxed, at the first one’s rate', () => {
    const plan = combinePlan([
      input('/media/a.mp4'),
      input('/media/b.mp4', { width: 360, height: 640 }, words('360x640 [SAR 1:1 DAR 9:16]', '30')),
    ]);
    expect(plan).toMatchObject({ width: 320, height: 180, rate: '25' });
    const second = argsOf(plan).map(filterOf)[2];
    expect(second).toContain('scale=320:180:force_original_aspect_ratio=decrease');
    expect(second).toContain('pad=320:180:(ow-iw)/2:(oh-ih)/2:black');
    expect(second).toContain('fps=fps=25:start_time=0');
    expect(second).toContain('format=yuv420p');
    expect(second).toContain('trim=end_frame=75');
  });

  it('gives a video with no sound silence for its whole length, and the others their own from their start', () => {
    const plan = combinePlan([
      input('/media/a.mp4'),
      input('/media/b.mp4', { durationMs: 2000, audio: false }),
    ]);
    const [sound = []] = argsOf(plan);
    expect(opened(sound)).toEqual(['/media/a.mp4']);
    // No seek to 0: it goes past the frame an AAC sound begins with.
    expect(sound).not.toContain('-ss');
    const filter = filterOf(sound);
    expect(filter).toContain(
      '[0:a:0]aresample=48000,aresample=async=1:min_hard_comp=0.04:first_pts=0,aformat=sample_fmts=fltp:channel_layouts=stereo,apad,atrim=end_sample=144000',
    );
    expect(filter).toContain(
      'anullsrc=r=48000:cl=stereo,aformat=sample_fmts=fltp,atrim=end_sample=96000[a1]',
    );
    expect(plan.lengthMs).toBe(5000);
  });

  it('makes a long sound in parts of two minutes that meet between two AAC frames', () => {
    const plan = combinePlan([
      input('/media/a.mp4', { durationMs: 200_000 }),
      input('/media/b.mp4', { durationMs: 200_000 }),
    ]);
    const sounds = plan.pieces.filter((piece) => piece.kind === 'sound');
    expect(sounds.map(({ startS, lengthS }) => [startS, lengthS])).toEqual([
      [0, 120],
      [120, 120],
      [240, 120],
      [360, 40],
    ]);
    // The second is of both, and the first of them opened just before its part, not from its start.
    const args = sounds[1]?.args('/work/out', '', 1) ?? [];
    expect(opened(args)).toEqual(['/media/a.mp4', '/media/b.mp4']);
    expect(args.filter((_arg, i) => args[i - 1] === '-ss')).toEqual(['118.658667']);
  });

  it('knows where each video’s own sound is to be compared: its start, middle and end, never in a transition', () => {
    const videos = [
      input('/media/a.mp4', { durationMs: 200_000 }),
      input('/media/mute.mp4', { audio: false }),
      input('/media/b.mp4', { durationMs: 10_000 }),
    ];
    const { heard } = combinePlan(videos, { transition: 'dissolve', transitionMs: 1000 });
    expect(heard.map(({ file, ownS, startS, lengthS }) => [file, ownS, startS, lengthS])).toEqual([
      ['/media/a.mp4', 0, 0, 2],
      ['/media/a.mp4', 98.5, 98.5, 2],
      ['/media/a.mp4', 197, 197, 2],
      ['/media/b.mp4', 1, 202, 2],
      ['/media/b.mp4', 4.5, 205.5, 2],
      ['/media/b.mp4', 8, 209, 2],
    ]);
  });

  it('tells which video’s picture stops long before its file ends: nothing is listed of its last seconds', () => {
    const cut = whole('/media/b.mp4', 30);
    const [start, , fresh] = listed(30);
    const plan = combinePlan([whole('/media/a.mp4', 30), { ...cut, packets: [start, [], fresh, []] }]);
    expect(plan.stops).toEqual([1]);
    expect(made(plan).map(([kind]) => kind)).toEqual(['copy', 'make']);
  });

  it('refuses videos whose files say they last for days: planned by that, Drashti would stand still', () => {
    const days = input('/media/a.mp4', { durationMs: 596 * 3_600_000 });
    expect(() => combinePlan([days, input('/media/b.mp4')])).toThrow('longer than 24 hours together');
  });

  it('refuses what it cannot join: one video, one more than it takes, a picture, transparency, no length, no picture', () => {
    expect(() => combinePlan([input('/media/a.mp4')])).toThrow('Choose two or more videos');
    expect(() =>
      combinePlan(Array.from({ length: COMBINE_MOST + 1 }, (_, i) => input(`/media/${String(i)}.mp4`))),
    ).toThrow(`at most ${String(COMBINE_MOST)}`);
    expect(() => combinePlan([input('/media/a.mp4'), input('/media/b.png', { still: true })])).toThrow(
      'is not a video',
    );
    expect(() =>
      combinePlan([input('/media/a.mp4'), input('/media/b.webm', { pixFmt: 'yuva420p' })]),
    ).toThrow('transparency');
    expect(() =>
      combinePlan([
        input('/media/a.mp4'),
        { ...input('/media/b.mp4'), info: { ...input('').info, durationMs: null } },
      ]),
    ).toThrow('length');
    expect(() =>
      combinePlan([
        input('/media/a.mp4'),
        { ...input('/media/b.mp4'), info: { durationMs: 1000, video: null, audio: null } },
      ]),
    ).toThrow('is not a video');
  });

  it('keeps a turned phone video upright, widens non-square pixels, and keeps 29.97 exactly', () => {
    const turned = input(
      '/media/phone.mp4',
      { width: 1920, height: 1080 },
      words('1920x1080 [SAR 1:1 DAR 16:9]', '29.97', '      Display Matrix: rotation of -90.00 degrees'),
    );
    expect(combinePlan([turned, input('/media/b.mp4')])).toMatchObject({
      width: 1080,
      height: 1920,
      rate: '30000/1001',
    });
    const wide = input(
      '/media/dv.mp4',
      { width: 720, height: 576 },
      words('720x576 [SAR 16:15 DAR 4:3]', '25'),
    );
    expect(combinePlan([wide, input('/media/b.mp4')])).toMatchObject({ width: 768, height: 576 });
    // Larger than the H.264 Drashti draws everywhere: made no larger than it, the same shape.
    const huge = input(
      '/media/8k.mp4',
      { width: 7680, height: 4320 },
      words('7680x4320 [SAR 1:1 DAR 16:9]', '60'),
    );
    expect(combinePlan([huge, input('/media/b.mp4')])).toMatchObject({
      width: 4096,
      height: 2304,
      rate: '60',
    });
    const fast = input('/media/fast.mp4', {}, words('320x180 [SAR 1:1 DAR 16:9]', '120'));
    expect(combinePlan([fast, input('/media/b.mp4')]).rate).toBe('60');
  });
});

describe('frameFacts', () => {
  it('reads the first picture’s rate, pixel shape and turn from FFmpeg’s words', () => {
    expect(frameFacts(words('320x180 [SAR 1:1 DAR 16:9]', '25'))).toEqual({
      rate: '25',
      sar: 1,
      turn: 0,
      turned: false,
    });
    expect(frameFacts(words('720x480 [SAR 8:9 DAR 4:3]', '23.98'))).toEqual({
      rate: '24000/1001',
      sar: 8 / 9,
      turn: 0,
      turned: false,
    });
    expect(
      frameFacts(`${words('320x180', '59.94')}\n      displaymatrix: rotation of 90.00 degrees`),
    ).toEqual({
      rate: '60000/1001',
      sar: 1,
      turn: 90,
      turned: true,
    });
    expect(frameFacts('no stream at all')).toEqual({ rate: null, sar: 1, turn: 0, turned: false });
  });
});

describe('combinedName', () => {
  it('names the new video after the ones it joins, in their order', () => {
    expect(combinedName(['Opening.mp4', 'Talk.mov'])).toBe('Opening + Talk.mp4');
    expect(combinedName(['A.mp4', 'B.mp4', 'C.mp4'])).toBe('A + B + C.mp4');
    const long = 'L'.repeat(70);
    expect(combinedName([`${long}.mp4`, 'Second.mp4', 'Third.mp4'])).toBe(`${long} + 2 more.mp4`);
  });
});

/*
 * The owner, 24 Nov 2026: "transition between 2 merged videos". Dissolve (the default), Fade through black or Cut, of
 * 0.5 to 3 s: the length is the sum less each overlap; a video too short for it is joined with a plain cut.
 */
describe('combinePlan with a transition', () => {
  const plain = (names: string[], choice: CombineChoice, lengths: number[] = []) =>
    combinePlan(
      names.map((name, n) => input(`/media/${name}.mp4`, { durationMs: lengths[n] ?? 3000 })),
      choice,
    );
  it('dissolves picture and sound across the join: xfade and acrossfade over only the chosen files', () => {
    const plan = plain(['a', 'b'], dissolve);
    const [sound = [], picture = []] = argsOf(plan);
    expect(opened(picture)).toEqual(['/media/a.mp4', '/media/b.mp4']);
    expect(filterOf(picture)).toContain(
      '[v0][v1]xfade=transition=fade:duration=1.000000:offset=2.000000[x1]',
    );
    expect(filterOf(sound)).toContain('[a0][a1]acrossfade=ns=48000:c1=tri:c2=tri[y1]');
    // Both brought to one size, rate and sound first, as xfade needs.
    expect(filterOf(picture).match(/fps=fps=25:start_time=0/gu)).toHaveLength(2);
    expect(plan).toMatchObject({ lengthMs: 5000, joins: ['transition'], short: [] });
  });

  it('fades through black, the sound dipping between them', () => {
    const plan = plain(['a', 'b'], { transition: 'fade-black', transitionMs: 2000 });
    const [sound = [], picture = []] = argsOf(plan);
    expect(filterOf(picture)).toContain('xfade=transition=fadeblack:duration=2.000000:offset=1.000000');
    expect(filterOf(sound)).toContain('acrossfade=ns=96000:c1=exp:c2=exp');
    expect(plan.lengthMs).toBe(4000);
  });

  it('puts the same transition at every join of three', () => {
    const plan = plain(['a', 'b', 'c'], dissolve);
    const [sound = [], picture = []] = argsOf(plan);
    expect(filterOf(picture)).toContain(
      '[v0][v1]xfade=transition=fade:duration=1.000000:offset=2.000000[x1]',
    );
    expect(filterOf(picture)).toContain(
      '[x1][v2]xfade=transition=fade:duration=1.000000:offset=4.000000[x2]',
    );
    expect(filterOf(sound)).toContain('[y1][a2]acrossfade=ns=48000:c1=tri:c2=tri[y2]');
    expect(plan.lengthMs).toBe(7000);
  });

  it('joins a video shorter than the transition with a plain cut, and says which', () => {
    const plan = plain(['a', 'b'], { transition: 'dissolve', transitionMs: 1500 }, [3000, 1000]);
    expect(argsOf(plan).map(filterOf).join()).not.toMatch(/xfade|acrossfade/u);
    expect(filterOf(argsOf(plan)[0] ?? [])).toContain('[a0][a1]concat=n=2:v=0:a=1');
    expect(plan).toMatchObject({ lengthMs: 4000, joins: ['cut'], short: [1] });
    // In the middle of three, too short for a transition at both its ends: the second join is a cut, and a piece's end.
    const three = plain(['a', 'b', 'c'], dissolve, [3000, 1200, 3000]);
    expect(made(three)).toEqual([
      ['make', '0+1', 0, 3.2],
      ['make', '2', 3.2, 6.2],
    ]);
    expect(three).toMatchObject({ lengthMs: 6200, joins: ['transition', 'cut'], short: [1] });
    const cutFirst = plain(['a', 'b', 'c'], dissolve, [800, 3000, 3000]);
    expect(made(cutFirst)).toEqual([
      ['make', '0', 0, 0.8],
      ['make', '1+2', 0.8, 5.8],
    ]);
    expect(cutFirst).toMatchObject({ lengthMs: 5800, joins: ['cut', 'transition'], short: [0] });
  });

  it('cuts with no transition at all, the length the sum; refuses a transition outside 0.5 to 3 s', () => {
    expect(plain(['a', 'b'], { transition: 'cut', transitionMs: 1000 })).toMatchObject({
      ...{ lengthMs: 6000, joins: ['cut'], short: [] },
    });
    for (const transitionMs of [400, 3100])
      expect(() => plain(['a', 'b'], { transition: 'dissolve', transitionMs })).toThrow('0.5 to 3 seconds');
  });
});

describe('combineJoins', () => {
  it('says each join’s transition or cut, the new length and the videos too short, from their lengths', () => {
    const dissolve = { transition: 'dissolve' as const, transitionMs: 1000 };
    expect(combineJoins([3000, 2000], dissolve)).toEqual({
      joins: ['transition'],
      lengthMs: 4000,
      short: [],
    });
    expect(combineJoins([3000, 800, 3000], dissolve)).toEqual({
      joins: ['cut', 'cut'],
      lengthMs: 6800,
      short: [1],
    });
    expect(combineJoins([3000, 2000], { transition: 'cut', transitionMs: 1000 })).toEqual({
      joins: ['cut'],
      lengthMs: 5000,
      short: [],
    });
  });
});

describe('how a piece is made', () => {
  const [, first] = combinePlan([input('/media/a.mp4'), input('/media/b.mp4')]).pieces;
  it('with the threads it is given, by the encoder it is given: x264 as before, or the computer’s video chip', () => {
    const own = first?.args('/work/out', 'libx264', 4) ?? [];
    expect(own.slice(own.indexOf('libx264') - 1, own.indexOf('libx264') + 7)).toEqual([
      ...['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-threads', '4'],
    ]);
    const one = first?.args('/work/out', 'libx264', 1) ?? [];
    expect(one.filter((_arg, i) => one[i - 1]?.endsWith('threads') === true)).toEqual(['1', '1', '1']);
    const chip = first?.args('/work/out', 'h264_videotoolbox', 2) ?? [];
    expect(chip).toContain('h264_videotoolbox');
    expect(chip).not.toContain('libx264');
  });
});
