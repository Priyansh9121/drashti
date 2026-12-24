import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { ClipPart } from '../../shared/clip-parts';
import { combineReadArgs } from './combine-plan';
import type { CopyOptions } from './convert-service';
import { keptParts } from './pieced-video';
import { parseFfmpegInfo } from './plan';
import { queueTrimCopy } from './trim-copy';
import { copyFf, copyFfmpeg, copyFixture } from './video-copy-fixtures';
import { ffmpegEnv } from '../stream/worker/ffmpeg-env';
import { spawnSync } from 'node:child_process';
import { Written } from './written';

/*
 * A long part kept of a video (Trim, Export clip; the owner, 24 Dec 2026: "basically all other windows should be fast
 * and efficient as well"), with the bundled FFmpeg itself: what is known to be good to copy is encoded only at the
 * part's ends, and what is not is made whole by one command, as in alpha.30.
 */
const asked = vi.hoisted((): string[][] => []);
/** The tries of the computer's own video chip (file-encoder.ts). */
const chips = vi.hoisted((): string[][] => []);
vi.mock(import('node:child_process'), async (importOriginal) => {
  const real = await importOriginal();
  const spawn = (file: string, args: string[], options: object) => {
    if (args.includes('-progress')) asked.push(args);
    if (args.some((arg) => arg.startsWith('testsrc2='))) chips.push(args);
    return real.spawn(file, args, options);
  };
  return { ...real, spawn: spawn as typeof real.spawn };
});

let fixture: Awaited<ReturnType<typeof copyFixture>>;
beforeAll(async () => {
  fixture = await copyFixture({ saveBusy: () => null });
});
afterAll(() => {
  fixture.cleanup();
});
const run = (args: string[]) => {
  const made = spawnSync(copyFfmpeg, args, { env: ffmpegEnv(), maxBuffer: 256 * 1024 * 1024 });
  return { out: made.stdout, said: made.stderr.toString() };
};
const HD = '-colorspace bt709 -color_primaries bt709 -color_trc bt709 -color_range tv'.split(' ');
/** 32 s at 25 a second whose brightness counts its frames, a click at each whole second, a keyframe every 2 s. */
function video(
  name: string,
  { x264 = '', channels = 2, picture = '', hz = 48_000, seconds = 32 } = {},
): string {
  const file = join(fixture.dir, name);
  copyFf([
    ...['-f', 'lavfi', '-i', `color=black:s=160x90:r=25:d=${String(seconds)}`],
    ...['-f', 'lavfi', '-i'],
    `aevalsrc='0.8*sin(2*PI*1000*t)*lt(mod(t,1),0.02)':s=${String(hz)}:d=${String(seconds)}`,
    ...['-vf', `format=yuv420p,geq=lum='100+mod(N,50)':cb=90:cr=128${picture}`],
    ...['-c:v', 'libx264', '-preset', 'ultrafast', '-g', '50', '-bf', '2', ...HD, '-pix_fmt', 'yuv420p'],
    ...['-x264-params', `scenecut=0${x264}`, '-fps_mode', 'passthrough'],
    ...['-c:a', 'aac', '-ac', String(channels), '-metadata', 'title=Placeholder talk', file],
  ]);
  return file;
}
const read = (file: string, parts: readonly ClipPart[]) =>
  parts.map((part) => {
    const { said, out } = run(combineReadArgs(file, part));
    const written = new Written();
    written.push(out);
    return { info: parseFfmpegInfo(said), words: said, packets: written.streams };
  });
/** Each decoded picture's brightness in its middle. */
const shades = (file: string) => {
  const { out } = run([
    ...['-loglevel', 'error', '-i', file, '-map', '0:V:0', '-fps_mode', 'passthrough'],
    ...['-f', 'rawvideo', '-pix_fmt', 'yuv420p', 'pipe:1'],
  ]);
  const each = (160 * 90 * 3) / 2;
  return Array.from({ length: out.length / each }, (_, n) => out[n * each + 45 * 160 + 80] ?? 0);
};
const clicks = (file: string) => {
  const { out } = run([
    ...['-loglevel', 'error', '-i', file, '-map', '0:a:0', '-ac', '1', '-ar', '48000'],
    ...['-af', 'aresample=async=1:first_pts=0', '-f', 's16le', 'pipe:1'],
  ]);
  const heard: number[] = [];
  for (let i = 0; i + 1 < out.length; i += 2)
    if (Math.abs(out.readInt16LE(i)) > 6000 && i / 96_000 - (heard.at(-1) ?? -1) > 0.5)
      heard.push(i / 96_000);
  return heard;
};
/** Every picture of these parts of `path`, in order, and each click when its own part has it. */
const expectParts = (file: string, path: string, parts: readonly ClipPart[]) => {
  const own = shades(path);
  const wanted = parts.flatMap(({ startMs, endMs }) => own.slice(startMs / 40, endMs / 40));
  const got = shades(file);
  expect(got).toHaveLength(wanted.length);
  expect(
    got.flatMap((shade, n) => (Math.abs(shade - (wanted[n] ?? 0)) > 2 ? [[n, shade, wanted[n]]] : [])),
  ).toEqual([]);
  let before = 0;
  const heard = parts.flatMap(({ startMs, endMs }) => {
    const seconds = Array.from({ length: 200 }, (_, n) => n * 1000).filter(
      (ms) => ms >= startMs && ms < endMs,
    );
    const heard = seconds.map((ms) => (before + ms - startMs) / 1000);
    before += endMs - startMs;
    return heard;
  });
  const clicked = clicks(file);
  expect(clicked).toHaveLength(heard.length);
  for (const [n, at] of clicked.entries()) expect(Math.abs(at - (heard[n] ?? 0))).toBeLessThan(0.005);
};
const part = { startMs: 3400, endMs: 29_640 };
const work = () => join(fixture.dir, 'work');
/** What keptParts gives where a part is long enough for it. */
const keeps = (...given: Parameters<typeof keptParts>) => {
  const kept = keptParts(...given);
  if (!kept) throw new Error('No part is long enough.');
  return kept;
};
/** The commands that encoded pictures. */
const encodes = () => asked.filter((args) => args.includes('-c:v'));

describe('a part known to be good to copy', () => {
  // The first: which chip works is asked once in a run, at the first save that may use one.
  it('beside a slide, is made on one thread, and the computer’s video chip is not even tried', async () => {
    const path = video('beside.mp4');
    const kept = keeps(path, [part], join(work(), 'beside'), () => []);
    const copy: CopyOptions = { ...kept, lengthMs: 26_240, waitForPlaying: true, strictPriority: true };
    fixture.activity.show = true;
    asked.length = 0;
    try {
      const made = await fixture.conversions.saveCopy(
        ...([path, join(fixture.dir, 'beside clip.mp4'), fixture.info, copy] as const),
      ).done;
      if (!made.ok || !made.copy) throw new Error('The clip was not saved.');
      expectParts(made.copy, path, [part]);
    } finally {
      fixture.activity.show = false;
    }
    expect(encodes()).toHaveLength(2);
    for (const args of encodes()) expect(args[args.lastIndexOf('-c:v') + 1]).toBe('libx264');
    expect(chips).toEqual([]);
  }, 60_000);

  it('Trim encodes only its ends: every picture and click in its place, its title kept, nothing left', async () => {
    // More than two minutes, so its sound is made in two; at 44.1 kHz, as most downloads have it.
    const path = video('long.mp4', { hz: 44_100, seconds: 170 });
    const part = { startMs: 3400, endMs: 167_640 };
    const [first] = read(path, [part]);
    if (!first) throw new Error('Not read.');
    asked.length = 0;
    const seen: number[] = [];
    const { done } = queueTrimCopy(
      fixture.conversions,
      {
        ...{ path, name: 'long.mp4', info: first.info, ...part },
        progress: (fraction) => {
          seen.push(fraction);
        },
      },
      work(),
    );
    const made = await done;
    if (!made.ok || !made.copy) throw new Error('The part was not saved.');
    // The picture: 3.4 to 4 s and 166 to 167.64 s are encoded, all between them copied.
    expect(encodes()).toHaveLength(2);
    expect(asked.filter((args) => args.includes('-bsf:a'))).toHaveLength(2);
    expectParts(made.copy, path, [part]);
    const { said } = run(['-hide_banner', '-i', made.copy]);
    expect(said).toMatch(/title +: Placeholder talk/u);
    expect(said).toMatch(/drashti_trim_id : [\w-]{36}/u);
    expect(Math.max(...seen)).toBeLessThanOrEqual(1);
    expect(existsSync(work()) ? readdirSync(work()) : []).toEqual([]);
  }, 60_000);

  it.each([
    // From a keyframe on, the second.
    ['Export clip’s parts, joined', 44_100, [1000, 22_600], [24_000, 31_000]],
    ['Export clip’s parts, joined', 48_000, [1000, 22_600], [24_000, 31_000]],
    ['An edit of its start alone, to its end', 32_000, [3400, Infinity]],
    ['An edit of its start and end', 22_050, [3400, 30_640]],
  ] as [string, number, ...number[][]][])(
    '%s, its sound at %i Hz: the same, whole at each cut',
    async (_what, hz, ...times) => {
      const name = `${String(hz)}-${String(times.length)}`;
      const path = video(`${name}.mp4`, { hz });
      const parts = times.map(([startMs = 0, endMs = 0]) => ({ startMs, endMs }));
      const whole = vi.fn(() => []);
      const kept = keeps(path, parts, join(work(), 'clip'), whole);
      const copy: CopyOptions = { ...kept, lengthMs: 28_600, waitForPlaying: true, strictPriority: true };
      const made = await fixture.conversions.saveCopy(
        ...([path, join(fixture.dir, `${name} clip.mp4`), fixture.info, copy] as const),
      ).done;
      if (!made.ok || !made.copy) throw new Error('The clip was not saved.');
      expect(whole).not.toHaveBeenCalled();
      expectParts(
        made.copy,
        path,
        parts.map((one) => ({ ...one, endMs: Math.min(one.endMs, 32_000) })),
      );
    },
    60_000,
  );
});

describe('any other is made whole, by the one command as before', () => {
  const whole = () => ['the one command'];
  const asIs = (file: string, parts: readonly ClipPart[] = [part]) => {
    const kept = keptParts(file, parts, work(), whole);
    const [first, ...more] = read(file, parts);
    if (!first) throw new Error('Not read.');
    kept?.inspect(first.info, { ...first, more });
    // Null: not even read for it.
    const asBefore = !kept || (kept.pieces?.list().length === 0 && kept.args('x')[0] === 'the one command');
    return { kept, whole: asBefore };
  };
  it('a short part, a keyframe that leans on the one before, mono sound, pictures left out, chapters', () => {
    const path = video('good.mp4');
    expect(asIs(path).whole).toBe(false);
    expect(asIs(path, [{ startMs: 3400, endMs: 20_000 }]).whole).toBe(true);
    expect(asIs(video('open.mp4', { x264: ':open-gop=1:b-adapt=0' })).whole).toBe(true);
    expect(asIs(video('mono.mp4', { channels: 1 })).whole).toBe(true);
    expect(asIs(video('surround.mp4', { channels: 6 })).whole).toBe(true);
    // A phone in the dark lets pictures go: these are not evenly apart.
    expect(asIs(video('uneven.mp4', { picture: ",select='lt(mod(n,10),6)'" })).whole).toBe(true);
    // And one that shows half as many for six seconds in its middle: the rate its file gives is not that of its ends.
    const dark = ",select='not(between(t,16,22))+not(mod(n,2))'";
    expect(asIs(video('dark.mp4', { picture: dark, seconds: 40 }), [{ ...part, endMs: 37_640 }]).whole).toBe(
      true,
    );
    const chapters = join(fixture.dir, 'chapters.txt');
    writeFileSync(
      chapters,
      ';FFMETADATA1\n[CHAPTER]\nTIMEBASE=1/1000\nSTART=0\nEND=9000\ntitle=Placeholder\n',
    );
    const named = join(fixture.dir, 'chapters.mp4');
    copyFf(['-i', path, '-f', 'ffmetadata', '-i', chapters, '-map_metadata', '1', '-c', 'copy', named]);
    expect(asIs(named).whole).toBe(true);
  }, 60_000);

  it('and so is one whose pieces cannot be made, or do not pass their proof', () => {
    for (const goes of ['failed', 'again'] as const) {
      const { kept } = asIs(join(fixture.dir, 'good.mp4'));
      const pieces = kept?.pieces;
      expect(pieces?.list().length).toBeGreaterThan(0);
      if (goes === 'failed') expect(pieces?.failed([0])).toBeNull();
      else expect(pieces?.again([0])).toBe(true);
      expect(pieces?.list()).toEqual([]);
      expect(kept?.args('x')).toEqual(['the one command']);
    }
  });
});
