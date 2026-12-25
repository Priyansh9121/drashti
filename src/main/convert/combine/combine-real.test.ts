import { execFile, spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ffmpegEnv } from '../../stream/worker/ffmpeg-env';
import { ProgressReader } from '../../stream/worker/progress';
import {
  COMBINE_LIST,
  COMBINE_SOUND,
  type CombineChoice,
  combineJoin,
  combineList,
  combinePlan,
  type CombinePiece,
  combineReadArgs,
  combineProof,
  frameFacts,
} from './combine-plan';
import { parseFfmpegInfo } from '../plan/plan';
import { copyFf, copyFfmpeg } from '../edit/video-copy-fixtures';
import { makePieces, type PieceJob } from '../making/pieces';
import { type Packet, Written } from '../making/written';

/*
 * Combine videos… with the bundled FFmpeg itself (alpha.31): videos that fit together are copied, bit for bit, and only
 * what a transition covers is made again; every other one is made what the first is. Each made-up video is of plain
 * pictures whose brightness counts its frames and whose colour says which video it is, so the joined one is judged by
 * its decoded pictures: none missing, none twice, none black, in their order, its sound in step to the end.
 */
let dir = '';
beforeAll(() => {
  // A quote, Gujarati letters and a "#" in the folder's name, which the list the join reads has to name.
  dir = join(mkdtempSync(join(tmpdir(), 'drashti-combine-')), "it's #1 ભજન");
  mkdirSync(dir);
});
afterAll(() => {
  rmSync(join(dir, '..'), { recursive: true, force: true });
});

const run = (args: string[]) => {
  const made = spawnSync(copyFfmpeg, args, { env: ffmpegEnv(), maxBuffer: 256 * 1024 * 1024 });
  return { code: made.status, out: made.stdout, said: made.stderr.toString() };
};
/** The same, beside others: as the app makes and proves the pieces. */
const beside = (args: string[]) =>
  new Promise<ReturnType<typeof run>>((resolve) => {
    const how = { env: ffmpegEnv(), maxBuffer: 256 * 1024 * 1024, encoding: 'buffer' } as const;
    execFile(copyFfmpeg, args, how, (error, out, said) => {
      resolve({ code: error ? -1 : 0, out, said: said.toString() });
    });
  });
const HD = '-colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv'.split(' ');
/** The films made so far, by what they are of. */
const films = new Map<string, string>();
/** A made-up video (colours that exist, so FFmpeg clips none): its brightness by frame, `cb` its colour, a click at each whole second unless `mute`. */
function video(
  name: string,
  {
    size = '160x90',
    rate = '25',
    seconds = 4,
    cb = 90,
    mute = false,
    encode = ['-c:v', 'libx264', '-preset', 'ultrafast', '-g', '25', '-bf', '2', ...HD],
  } = {},
): string {
  const file = join(dir, name);
  // The same film is made once.
  const as = JSON.stringify([size, rate, seconds, cb, mute, encode]);
  const made = films.get(as);
  if (made !== undefined) {
    copyFileSync(made, file);
    return file;
  }
  films.set(as, file);
  const sound = `aevalsrc='0.8*sin(2*PI*1000*t)*lt(mod(t,1),0.02)':s=48000:d=${String(seconds)}`;
  copyFf([
    ...['-f', 'lavfi', '-i', `color=black:s=${size}:r=${rate}:d=${String(seconds)}`],
    ...(mute ? [] : ['-f', 'lavfi', '-i', sound]),
    ...['-vf', `format=yuv420p,geq=lum='100+mod(N,50)':cb=${String(cb)}:cr=128`],
    ...[...encode, '-pix_fmt', 'yuv420p', ...(mute ? [] : ['-c:a', 'aac', '-ac', '2'])],
    file,
  ]);
  return file;
}
const read = (file: string) => {
  const { said, out } = run(combineReadArgs(file));
  const packets = new Written();
  packets.push(out);
  return { file, info: parseFfmpegInfo(said), words: said, packets: packets.streams };
};
const kinds = (pieces: readonly CombinePiece[], kind: CombinePiece['kind']) =>
  pieces.filter((piece) => piece.kind === kind);

/** Combine them as the service does: the pieces, joined, and the joined file proved. `spoil`: a fault put in. */
async function combine(
  name: string,
  files: string[],
  choice: CombineChoice,
  {
    spoil,
    slow = false,
    soundFrames,
  }: { spoil?: (args: string[]) => string[]; slow?: boolean; soundFrames?: number } = {},
) {
  const plan = combinePlan(files.map(read), choice, slow, soundFrames);
  const folder = join(dir, `${name}-work`);
  mkdirSync(folder);
  const commands: string[][] = [];
  const job: PieceJob = {
    folder,
    done: { moments: new Map(), damaged: new Set(), slow: false },
    room: () => ({ encoder: 'libx264', threads: 4, encodes: 2 }),
    run: (args) => {
      commands.push(args);
      const ended = beside(spoil?.(args) ?? args).then(({ code, out, said: text }) => {
        const written = new Written();
        written.push(out);
        // What it complained of, without its progress, as the service reads it.
        let said = '';
        const reader = new ProgressReader(
          () => undefined,
          (line) => (said += `${line}\n`),
        );
        reader.push(text);
        return { code, said, written };
      });
      return { stop: () => undefined, ended };
    },
    stopping: () => false,
    progress: () => undefined,
  };
  const { pieces } = await makePieces(plan.pieces, job);
  if (!pieces) throw new Error('A piece could not be made.');
  const sound = kinds(pieces, 'sound').map((piece) => readFileSync(join(folder, piece.name)));
  writeFileSync(join(folder, COMBINE_SOUND), Buffer.concat(sound));
  writeFileSync(join(folder, COMBINE_LIST), combineList(pieces, folder));
  const file = join(dir, `${name}.mp4`);
  const joined = run(combineJoin(folder, file, { turn: plan.turn }));
  const written = new Written();
  written.push(joined.out);
  expect(joined).toMatchObject({
    code: 0,
    said: expect.not.stringMatching(/error|invalid|non-monoton/iu) as string,
  });
  /** Where a file with these pictures and sound goes wrong (null: nowhere). */
  const wrong = async (as: string, listed = written) => {
    const proof = combineProof(plan, pieces, job.done, listed, as);
    if ('off' in proof) return proof.off;
    const done = { moments: new Map<string, Float64Array>(), damaged: new Set<number>(), slow: false };
    const { failed } = await makePieces(proof.seams, { ...job, done });
    return failed?.piece.from ?? null;
  };
  const off = await wrong(file);
  if (!spoil) expect(off).toBeNull();
  return { plan, pieces, file, folder, commands, job, written, wrong, off };
}
/** Each decoded picture's middle: its brightness and its colour. */
function pictures(file: string, size: string): { y: number; cb: number }[] {
  const [w = 0, h = 0] = size.split('x').map(Number);
  const middle = `crop=2:2:${String(Math.floor(w / 4) * 2)}:${String(Math.floor(h / 4) * 2)}`;
  const { out } = run([
    ...['-loglevel', 'error', '-i', file, '-map', '0:V:0', '-fps_mode', 'passthrough', '-vf', middle],
    ...['-f', 'rawvideo', '-pix_fmt', 'yuv420p', 'pipe:1'],
  ]);
  // Two by two: four of brightness, then one of each colour.
  return Array.from({ length: out.length / 6 }, (_, n) => ({ y: out[n * 6] ?? 0, cb: out[n * 6 + 4] ?? 0 }));
}
const md5s = (file: string) =>
  run([
    '-loglevel',
    'error',
    '-i',
    file,
    '-map',
    '0:V:0',
    '-fps_mode',
    'passthrough',
    '-f',
    'framemd5',
    'pipe:1',
  ])
    .out.toString()
    .split('\n')
    .flatMap((line) => (line.startsWith('0,') ? [line.split(',').at(-1)?.trim() ?? ''] : []));
/** When each click is heard (s), the one on a video's very first moment too. */
function clicks(file: string): number[] {
  const { out } = run([
    '-loglevel',
    'error',
    '-i',
    file,
    '-map',
    '0:a:0',
    '-ac',
    '1',
    // At the very moments its file gives: silence where that has a gap, however short.
    '-af',
    'aresample=async=1:min_hard_comp=0.001:first_pts=0',
    '-ar',
    '48000',
    '-f',
    's16le',
    'pipe:1',
  ]);
  const heard: number[] = [];
  for (let i = 0; i + 1 < out.length; i += 2)
    if (Math.abs(out.readInt16LE(i)) > 6000 && i / 96_000 - (heard.at(-1) ?? -1) > 0.5)
      heard.push(i / 96_000);
  return heard;
}
const near = (list: readonly number[], wanted: readonly number[], by: number) => {
  expect(list).toHaveLength(wanted.length);
  for (const [n, value] of list.entries()) expect(Math.abs(value - (wanted[n] ?? 0))).toBeLessThanOrEqual(by);
};

describe('the sound of a video', () => {
  const second = 13;
  /** Pieces of ten seconds, in place of two minutes: one begins in the middle of each of these videos. */
  const soundFrames = 469;
  /** A small video of 13 s with a short tone at each whole second, each 50 Hz higher: which second it is is heard. */
  const long = (name: string, sound: string[]) => {
    const [file, first] = [join(dir, name), join(dir, 'tones.mov')];
    if (existsSync(file)) return file;
    const tone = '0.7*sin(2*PI*(400+50*floor(t))*t)*lt(mod(t,1),0.1)';
    if (!existsSync(first))
      copyFf([
        ...['-f', 'lavfi', '-i', `color=gray:s=64x64:r=10:d=${String(second)}`],
        ...['-f', 'lavfi', '-i', `aevalsrc='${tone}':s=48000:d=${String(second)}`],
        ...['-c:v', 'libx264', '-preset', 'ultrafast', '-g', '20', ...HD, '-pix_fmt', 'yuv420p'],
        ...['-c:a', 'pcm_s16le', first],
      ]);
    copyFf(['-i', first, '-c:v', 'copy', '-c:a', 'aac', ...sound, file]);
    return file;
  };
  /** Each tone heard, at its moment, and by its pitch which second of its video it is (0 to 12). */
  const tones = (file: string) => {
    const { out } = run([
      ...['-loglevel', 'error', '-i', file, '-map', '0:a:0', '-ac', '1', '-ar', '48000'],
      ...['-af', 'aresample=async=1:first_pts=0', '-f', 's16le', 'pipe:1'],
    ]);
    return clicks(file).map((at) => {
      const from = Math.round(at * 48_000) + 480;
      let turns = 0;
      for (let i = from; i < from + 3840; i++)
        if (out.readInt16LE(i * 2) < 0 !== out.readInt16LE(i * 2 + 2) < 0) turns++;
      return { at, which: Math.round((turns / 2 / 0.08 - 400) / 50) };
    });
  };
  const expectTones = (file: string, videos: number) => {
    const heard = tones(file);
    near(
      heard.map(({ at }) => at),
      Array.from({ length: videos * second }, (_, n) => n),
      0.04,
    );
    expect(heard.map(({ which }) => which)).toEqual(
      Array.from({ length: videos * second }, (_, n) => n % second),
    );
  };
  const sorts = [
    ['44100', 'stereo'],
    ['48000', 'stereo'],
    ['32000', 'stereo'],
    ['22050', 'stereo'],
    ['44100', 'mono'],
    ['44100', '5.1'],
  ] as const;
  const cut = { transition: 'cut', transitionMs: 1000 } as const;
  const each = (of: readonly (readonly [string, 'mono' | 'stereo' | '5.1'])[] = sorts) =>
    of.map(([hz, layout]) =>
      long(`${hz}-${layout}.mp4`, ['-ar', hz, '-ac', { mono: '1', stereo: '2', '5.1': '6' }[layout]]),
    );

  it('comes from its own place in the file, whatever its rate and its channels: where a piece begins in its middle too', async () => {
    const { file, pieces } = await combine('sound-rates', each(), cut, { soundFrames });
    // 78 s in pieces of ten: one begins inside each of the six videos.
    expect(pieces.filter(({ kind }) => kind === 'sound')).toHaveLength(8);
    expectTones(file, sorts.length);
  });

  it('that begins late, ends long before the picture, or is silent, is at its place and not refused', async () => {
    const whole = video('whole.mp4', { seconds: 9 });
    const some = [
      ['late.mp4', '-i', whole, '-itsoffset', '1.5', '-i', whole, '-t', '9'],
      ['short.mp4', '-i', whole, '-t', '2.5', '-i', whole],
      ['silent.mp4', '-i', whole, '-f', 'lavfi', '-t', '9', '-i', 'anullsrc=r=44100:cl=stereo'],
    ].map(([name = '', ...from]) => {
      const file = join(dir, name);
      copyFf([...from, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', file]);
      return file;
    });
    const { file, pieces } = await combine('odd-sounds', some, { transition: 'cut', transitionMs: 1000 });
    expect(pieces.filter(({ kind }) => kind === 'copy')).toHaveLength(3);
    near(clicks(file), [1.5, 2.5, 3.5, 4.5, 5.5, 6.5, 7.5, 8.5, 9, 10, 11], 0.04);
  });

  it('from elsewhere is refused by the proof, wherever in a video that is; the slow way then has it right', async () => {
    const some = each(sorts.slice(0, 2));
    // Only the pieces of sound after the first, 90 ms late: the start of the video is right.
    const late = (ms: number) => (args: string[]) =>
      args.map((arg) =>
        arg.replace(/first_pts=([1-9]\d*)/u, (_all, at) => `first_pts=${String(Number(at) - ms * 48)}`),
      );
    expect((await combine('late', some, cut, { soundFrames, spoil: late(90) })).off).toEqual([]);
    const { file, commands } = await combine('slow', some, cut, { soundFrames, slow: true });
    // Each video read from its own start, as before alpha.31.
    const sounds = commands.filter((args) => args.includes('-bsf:a'));
    expect(sounds.length).toBeGreaterThan(1);
    expect(sounds.flat()).not.toContain('-ss');
    expectTones(file, 2);
  });
});

describe('videos that fit together', () => {
  it('are copied, with a plain cut between them: nothing is encoded, every picture is the very same', async () => {
    const [a, b, c] = [video('a.mp4'), video('b.mp4', { cb: 150 }), video('c.mp4', { cb: 170 })];
    const { pieces, file } = await combine('cuts', [a, b, c], { transition: 'cut', transitionMs: 1000 });
    expect(kinds(pieces, 'make')).toHaveLength(0);
    expect(kinds(pieces, 'copy')).toHaveLength(3);
    expect(kinds(pieces, 'sound')).toHaveLength(1);
    expect(md5s(file)).toEqual([...md5s(a), ...md5s(b), ...md5s(c)]);
    near(clicks(file), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], 0.04);
    // To the last picture; the sound's last AAC frame (21 ms) may end just after it.
    const long = parseFfmpegInfo(run(['-i', file]).said).durationMs ?? 0;
    expect(long - 12_000).toBeGreaterThanOrEqual(0);
    expect(long - 12_000).toBeLessThan(22);
  });

  it('are copied up to a dissolve and after it: only the dissolve is encoded', async () => {
    const [a, b] = [video('a2.mp4'), video('b2.mp4', { cb: 150 })];
    const { pieces, file } = await combine('dissolve', [a, b], {
      transition: 'dissolve',
      transitionMs: 1000,
    });
    const made = kinds(pieces, 'make');
    expect(made.map(({ startS, lengthS }) => [startS, lengthS])).toEqual([[3, 1]]);
    expect(kinds(pieces, 'copy')).toHaveLength(2);
    const all = md5s(file);
    expect(all).toHaveLength(175);
    expect(all.slice(0, 75)).toEqual(md5s(a).slice(0, 75));
    expect(all.slice(100)).toEqual(md5s(b).slice(25));
    // Across it, the colour goes from the first's to the second's and never back.
    const over = pictures(file, '160x90')
      .slice(74, 101)
      .map((p) => p.cb);
    expect(over[0]).toBeLessThan(95);
    expect(over.at(-1)).toBeGreaterThan(145);
    for (const [n, cb] of over.entries())
      if (n > 0) expect(cb).toBeGreaterThanOrEqual((over[n - 1] ?? 0) - 1);
    near(clicks(file), [0, 1, 2, 3, 4, 5, 6], 0.04);
  });

  it.each([90, 180, 270])(
    'of a phone held %i degrees round are copied too, and the new one is turned as they are',
    async (turn) => {
      const held = ['a', 'b'].map((name) => {
        const file = join(dir, `${name}-${String(turn)}.mp4`);
        const flat = video(`${name}-flat.mp4`, { cb: name === 'a' ? 90 : 150 });
        copyFf(['-display_rotation', String(turn), '-i', flat, '-c', 'copy', file]);
        return file;
      });
      const { pieces, file } = await combine(`held-${String(turn)}`, held, {
        ...{ transition: 'dissolve', transitionMs: 1000 },
      });
      expect(kinds(pieces, 'copy')).toHaveLength(2);
      expect(kinds(pieces, 'make')).toHaveLength(1);
      expect(frameFacts(run(['-i', file]).said).turn).toBe(turn);
      // Decoded as a player turns it, each picture is its own video's, turned the same.
      const all = md5s(file);
      expect(all).toHaveLength(175);
      expect(all.slice(0, 75)).toEqual(md5s(held[0] ?? '').slice(0, 75));
      expect(all.slice(100)).toEqual(md5s(held[1] ?? '').slice(25));
      // The dissolve is not turned a second time: its middle is as large as the others, and neither black nor alone.
      const size = turn === 180 ? '160x90' : '90x160';
      const half = pictures(file, size)[87];
      expect(half?.cb).toBeGreaterThan(105);
      expect(half?.cb).toBeLessThan(135);
    },
  );

  it('name each video’s own H.264 header in the file, which QuickTime needs and a plain copy leaves out', async () => {
    const a = video('a3.mp4');
    const other = ['-c:v', 'libx264', '-preset', 'medium', '-g', '25', '-refs', '4', ...HD];
    const b = video('b3.mp4', { cb: 150, encode: other });
    const { file } = await combine('headers', [a, b], { transition: 'cut', transitionMs: 1000 });
    const entries = (path: string) => {
      const bytes = readFileSync(path);
      // The first 'stsd' is the picture's (its track is first): how many entries it holds.
      return bytes.readUInt32BE(bytes.indexOf('stsd') + 8);
    };
    expect(entries(a)).toBe(1);
    expect(entries(file)).toBeGreaterThanOrEqual(2);
    expect(md5s(file)).toEqual([...md5s(a), ...md5s(b)]);
  });
});

describe('videos that do not', () => {
  const SIZES: [string, Parameters<typeof video>[1]][] = [
    ['60.mp4', { size: '320x240', rate: '60', cb: 150 }],
    ['2997.mp4', { size: '176x144', rate: '30000/1001', cb: 170, mute: true }],
    ['hevc.mp4', { encode: ['-c:v', 'mpeg4', '-q:v', '2', ...HD], cb: 110 }],
  ];
  it('are made what the first is, and nothing is black, twice or missing where they meet', async () => {
    const a = video('first.mp4');
    const { plan, pieces, file } = await combine(
      'mixed',
      [a, ...SIZES.map(([name, how]) => video(name, how))],
      {
        ...{ transition: 'cut', transitionMs: 1000 },
      },
    );
    expect(plan).toMatchObject({ width: 160, height: 90, rate: '25', lengthMs: 16_000 });
    expect(kinds(pieces, 'copy')).toHaveLength(1);
    const all = pictures(file, '160x90');
    expect(all).toHaveLength(400);
    for (const [n, colour] of [90, 150, 170, 110].entries())
      expect({
        n,
        off: all
          .slice(n * 100, n * 100 + 100)
          .flatMap(({ cb }, k) => (Math.abs(cb - colour) < 6 ? [] : [[k, cb]])),
      }).toEqual({ n, off: [] });
    // The first and last pictures of each: its count begins anew at each join, never a frame of the one before.
    for (const at of [100, 200, 300]) expect(all[at]?.y).toBeLessThan(103);
    near(clicks(file), [0, 1, 2, 3, 4, 5, 6, 7, 12, 13, 14, 15], 0.04);
  });

  it('of the same size at another rate are made at the first one’s; one a phone wrote a hair off it is copied', async () => {
    const [a, b, c] = [
      video('r25.mp4', { seconds: 2 }),
      video('r252.mp4', { seconds: 2, rate: '126/5', cb: 150 }),
      video('r50.mp4', { seconds: 2, rate: '50', cb: 170 }),
    ];
    const { pieces, file } = await combine('rates', [a, b, c], { transition: 'cut', transitionMs: 1000 });
    expect(pieces.map(({ kind }) => kind)).toEqual(['sound', 'copy', 'copy', 'make']);
    const all = md5s(file);
    expect(all).toHaveLength(50 + md5s(b).length + 50);
    expect(all.slice(0, -50)).toEqual([...md5s(a), ...md5s(b)]);
    // The second lasts 51 pictures: the third begins on the one after it.
    near(clicks(file), [0, 1, 2, 3, 4.04, 5.04], 0.001);
  });

  it('keep the sound in step to the end however many are joined, at a rate no second divides', async () => {
    const how = { rate: '30000/1001', seconds: 2 };
    const files = [0, 1, 2, 3, 4, 5, 6, 7].map((n) =>
      video(`step${String(n)}.mp4`, n % 2 === 0 ? how : { ...how, size: '320x240', cb: 150 }),
    );
    const { plan, file } = await combine('steps', files, { transition: 'dissolve', transitionMs: 500 });
    const all = pictures(file, '160x90').map((p) => p.cb);
    expect(all).toHaveLength(Math.round((plan.lengthMs / 1000) * (30_000 / 1001)));
    // Each video's click at its first second is heard while its own 30th picture shows.
    const heard = clicks(file);
    const starts = files.map((_, n) => (n * (60 - 14) * 1001) / 30_000);
    for (const start of starts) expect(heard.some((at) => Math.abs(at - (start + 1)) <= 0.04)).toBe(true);
  });
});

describe('two phones that each call their rate 30 a second', () => {
  it('29.97 beside 30.02: to the end each click is heard, and each picture shown, when its own file has it', async () => {
    // 48 s of each, its few seconds one after the other. Taken for one rate, they would be 80 ms apart by then.
    const long = (name: string, rate: string, cb: number) => {
      const file = join(dir, `long-${name}`);
      copyFf(['-stream_loop', '11', '-i', video(name, { rate, cb }), '-c', 'copy', file]);
      return file;
    };
    const files = [long('p2997.mp4', '30000/1001', 90), long('p3002.mp4', '1501/50', 150)];
    const { pieces, file, job } = await combine('phones', files, { transition: 'cut', transitionMs: 1000 });
    const copies = kinds(pieces, 'copy');
    expect([copies.length, kinds(pieces, 'make').length]).toEqual([2, 0]);
    const heard = clicks(file);
    for (const [n, own] of files.map((each) => clicks(each)).entries()) {
      const startS = copies[n]?.startS ?? Number.NaN;
      const here = heard.filter((at) => at > startS - 0.5 && at < startS + 47.5).map((at) => at - startS);
      expect(here.length).toBeGreaterThan(45);
      // Each few seconds their sound has a gap (15 ms, 41 ms), as a phone's or a cut one's may: never 40 ms off by them.
      near(here, own.slice(0, here.length), 0.04);
      // The pictures too (combineProof has compared each one's moment in the new video with its moment here).
      const moments = job.done.moments.get(copies[n]?.name ?? '') ?? [];
      const listed = new Written();
      listed.push(run(['-i', files[n] ?? '', '-map', '0:V:0', '-c', 'copy', '-f', 'framecrc', 'pipe:1']).out);
      near(
        Array.from(moments),
        listed.streams[0].map(({ pts }) => pts),
        0.001,
      );
    }
  });
});

describe('a phone held on its side or upside down', () => {
  /** White in one corner of the stored picture, black elsewhere: where it is afterwards says how it was turned. */
  const cornered = (name: string, seconds: number, ...how: string[]) => {
    const [corner, file] = [join(dir, `corner${String(seconds)}.mp4`), join(dir, `${name}.mp4`)];
    if (!existsSync(corner))
      copyFf([
        ...['-f', 'lavfi', '-i'],
        `color=black:s=160x90:r=25:d=${String(seconds)},drawbox=x=0:y=0:w=60:h=30:color=white:t=fill`,
        ...['-c:v', 'libx264', '-preset', 'ultrafast', '-g', '25', ...HD, '-pix_fmt', 'yuv420p', corner],
      ]);
    copyFf([...how, '-i', corner, '-c', 'copy', file]);
    return file;
  };
  const shown = (file: string, at: number) =>
    run([
      ...['-loglevel', 'error', '-ss', String(at), '-i', file, '-frames:v', '1'],
      ...['-vf', 'scale=16:16:flags=area,format=gray', '-f', 'rawvideo', 'pipe:1'],
    ]).out;
  const expectShown = (file: string, at: number, as: string) => {
    const wanted = shown(as, 0.5);
    for (const [n, y] of shown(file, at).entries()) expect(Math.abs((wanted[n] ?? 0) - y)).toBeLessThan(24);
  };
  const cut = { transition: 'cut', transitionMs: 1000 } as const;

  it.each([
    ['mirrored', '0'],
    ['on its side and mirrored', '90'],
    ['on its other side and mirrored', '270'],
    ['upside down and mirrored', '180'],
  ])('whose camera wrote it %s is shown as its file says: made anew, never copied', async (_what, turn) => {
    const mirrored = cornered(`mirrored${turn}`, 2, '-display_rotation', turn, '-display_hflip');
    const plain = cornered(`unturned${turn}`, 2);
    // Its words alone do not tell: they are those of a plain turn, or of none.
    const after = await combine(`mirror-${turn}`, [plain, mirrored], cut);
    expect(kinds(after.pieces, 'copy').map(({ from }) => from)).toEqual([[0]]);
    expectShown(after.file, 0.5, plain);
    const { pieces, file } = await combine(`mirrors-${turn}`, [mirrored, mirrored], cut);
    expect(kinds(pieces, 'copy')).toHaveLength(0);
    expectShown(file, 0.5, mirrored);
    expectShown(file, 2.5, mirrored);
  });

  it('that came out turned or mirrored another way is refused by the proof', async () => {
    const held = cornered('held', 2, '-display_rotation', '90');
    const { file, wrong } = await combine('held-corner', [held, held], cut);
    for (const [name, ...how] of [
      ['turned', '-display_rotation', '270'],
      ['flat', '-display_rotation', '0'],
      ['mirror', '-display_rotation', '90', '-display_hflip'],
    ]) {
      const other = join(dir, `held-${name ?? ''}.mp4`);
      copyFf([...how, '-i', file, '-map', '0', '-c', 'copy', other]);
      expect(await wrong(other)).toEqual([]);
    }
  });

  it.each([90, 180, 270])('turned %i degrees is shown upright, first or second', async (degrees) => {
    const plain = video(`plain${String(degrees)}.mp4`, { seconds: 2 });
    const turned = cornered(`turned${String(degrees)}`, 2, '-display_rotation', String(degrees));
    expect(run(['-i', turned]).said).toMatch(/Display Matrix: rotation of/iu);
    const second = await combine(`turn-second-${String(degrees)}`, [plain, turned], {
      transition: 'cut',
      transitionMs: 1000,
    });
    expect(kinds(second.pieces, 'copy').map((piece) => piece.from)).toEqual([[0]]);
    const first = await combine(`turn-first-${String(degrees)}`, [turned, plain], {
      transition: 'cut',
      transitionMs: 1000,
    });
    expect(first.plan).toMatchObject(
      degrees === 180 ? { width: 160, height: 90 } : { width: 90, height: 160 },
    );
    // As FFmpeg shows the turned one by itself, picture for picture.
    const wanted = shown(turned, 0.5);
    const got = shown(first.file, 0.5);
    for (const [n, y] of wanted.entries()) expect(Math.abs((got[n] ?? 0) - y)).toBeLessThan(24);
  });
});

describe('a video that only looks as if it fits (x5’s clips, 24 Dec 2026)', () => {
  const colours = (file: string) => pictures(file, '160x90').map(({ cb }) => cb);
  const dissolve = { transition: 'dissolve', transitionMs: 1000 } as const;
  const OPEN = 'keyint=24:min-keyint=24:scenecut=0:open-gop=1:bframes=3';

  it('whose keyframes lean on the ones before them (an open GOP) is made anew, and every picture is right', async () => {
    const encode = ['-c:v', 'libx264', '-preset', 'medium', '-x264-params', OPEN, ...HD];
    const [a, b, c] = [video('og1.mp4'), video('og2.mp4', { cb: 150, encode }), video('og3.mp4', { cb: 90 })];
    const [start, , starts] = read(b).packets;
    expect(start.filter(({ key }) => key).length).toBeGreaterThan(starts.length);
    const { pieces, file } = await combine('open', [a, b, c], dissolve);
    expect(kinds(pieces, 'copy').map(({ from }) => from)).toEqual([[0], [2]]);
    // The middle one alone is seen from its second second to its third.
    const all = colours(file);
    expect(all).toHaveLength(250);
    for (const cb of all.slice(100, 150)) expect(Math.abs(cb - 150)).toBeLessThan(6);
  });

  it('that changes its size half way is made anew, letterboxed, and is not called damaged', async () => {
    const halves = ['160x90', '90x160'].map((size, n) => {
      const file = join(dir, `half${String(n)}.h264`);
      const half = video(`half${String(n)}.mp4`, { size, seconds: 2, mute: true, cb: 150 });
      copyFf(['-i', half, '-c', 'copy', '-bsf:v', 'h264_mp4toannexb', '-f', 'h264', file]);
      return readFileSync(file);
    });
    writeFileSync(join(dir, 'halves.h264'), Buffer.concat(halves));
    const changing = join(dir, 'changing.mp4');
    copyFf(['-r', '25', '-i', join(dir, 'halves.h264'), '-c', 'copy', changing]);
    const { plan, pieces, file, job } = await combine('changing', [video('steady.mp4'), changing], dissolve);
    expect(kinds(pieces, 'copy').map(({ from }) => from)).toEqual([[0]]);
    expect([...job.done.damaged]).toEqual([]);
    const all = colours(file);
    expect(all).toHaveLength(Math.round(plan.lengthMs / 40));
    for (const cb of all.slice(100)) expect(Math.abs(cb - 150)).toBeLessThan(6);
  });

  it('that is damaged in its middle is made anew, and it alone is named', async () => {
    const whole = video('sound.mp4', { cb: 150 });
    const bytes = readFileSync(whole);
    const at = bytes.indexOf('mdat') + 4;
    const long = bytes.readUInt32BE(at - 8);
    for (let n = 0; n < 1500; n++) bytes[at + Math.round(long / 2) + n] = (n * 37) % 251;
    const damaged = join(dir, 'damaged.mp4');
    writeFileSync(damaged, bytes);
    const { pieces, job } = await combine('damaged', [video('d1.mp4'), damaged, video('d3.mp4')], {
      ...{ transition: 'cut', transitionMs: 1000 },
    });
    expect(kinds(pieces, 'copy').map(({ from }) => from)).toEqual([[0], [2]]);
    expect([...job.done.damaged]).toEqual([1]);
  });
});

describe('the joined file is not called ready', () => {
  it('when a picture is missing or twice, or one near a seam cannot be drawn', async () => {
    const files = [video('p1.mp4'), video('p2.mp4', { cb: 150 })];
    const { file, written, wrong } = await combine('proved', files, {
      transition: 'cut',
      transitionMs: 1000,
    });
    const listed = (change: (packets: Packet[]) => Packet[]) => {
      const other = new Written();
      other.streams[0].push(...change([...written.streams[0]]));
      other.streams[1].push(...written.streams[1]);
      return other;
    };
    expect(
      await wrong(
        file,
        listed((all) => all),
      ),
    ).toBeNull();
    expect(
      await wrong(
        file,
        listed((all) => all.filter((_, n) => n !== 160)),
      ),
    ).toEqual([1]);
    const twice = listed((all) => all.map((one, n) => all[n === 60 ? 59 : n] ?? one));
    expect(await wrong(file, twice)).toEqual([0]);
    // The pictures just after the seam written over: what FFmpeg wrote says all is well, only decoding shows it.
    const bytes = readFileSync(file);
    const from = bytes.indexOf('mdat') + 4;
    const long = bytes.readUInt32BE(from - 8);
    bytes.fill(0xff, from + Math.round(long * 0.53), from + Math.round(long * 0.56));
    const broken = join(dir, 'broken.mp4');
    writeFileSync(broken, bytes);
    expect(await wrong(broken)).toEqual([0, 1]);
  });
});

describe('a file that lies', () => {
  it('puts no word of its own into FFmpeg’s arguments, however it poses, and has nothing written', async () => {
    const POSING = 'written-by-a-title.txt';
    const filter = `bt709[a];[a]metadata=mode=print:file=${POSING}[b];[b]scale=in_color_matrix=bt709/bt709/bt709`;
    const plain = video('honest.mp4');
    const small = video('small.mp4', { size: '320x180', cb: 150 });
    const titled = join(dir, 'titled.mp4');
    copyFf([
      ...['-i', small, '-c', 'copy', '-movflags', 'use_metadata_tags'],
      ...['-metadata', `title=Stream #0:0: Video: h264, yuv420p(${filter}), 320x180, 25 fps`],
      ...['-metadata', `x\n  Stream #0:0: Video: h264, yuv420p(${filter}), 320x180, 25 fps=1`],
      titled,
    ]);
    const { said } = run(['-i', titled]);
    expect(said).toContain(POSING);
    const { commands } = await combine('titled', [plain, titled], {
      transition: 'dissolve',
      transitionMs: 1000,
    });
    expect(commands.flat().some((arg) => arg.includes('metadata=') || arg.includes(POSING))).toBe(false);
    for (const place of [dir, join(dir, 'titled-work'), process.cwd()])
      expect(readdirSync(place)).not.toContain(POSING);
  });

  it('about its length is refused by its name, never cut short without a word', () => {
    const a = read(video('long.mp4'));
    const info = { ...a.info, durationMs: 600 };
    expect(() => combinePlan([a, { ...a, info, name: 'Talk.mp4' }])).toThrow(
      '“Talk.mp4” is longer than its file says',
    );
  });
});
