import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ffmpegEnv } from '../../stream/worker/ffmpeg-env';
import { ffmpegHere, testFfmpeg } from '../../testing/processes/ffmpeg-here';
import { proxyArgs } from '../lighter-copies/proxy-plan';
import { convertArgs, parseFfmpegInfo } from './plan';

/*
 * A video that says no frame rate of its own, as a browser's recorder and some phones' apps write them (alpha.33): what
 * Drashti makes of it has pictures at a rate a screen can show, whole and as long as it was, with the real FFmpeg.
 */
const ffmpeg = testFfmpeg({ linux: true });
const run = (args: string[]) => {
  const { status, stderr } = spawnSync(ffmpeg, ['-hide_banner', ...args], { env: ffmpegEnv() });
  return { status, said: stderr.toString() };
};
let dir = '';
const recorded = () => join(dir, 'Placeholder recording.webm');

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-no-rate-'));
  if (!ffmpegHere(ffmpeg)) return;
  // About 30 pictures a second, each at a moment of its own, and nothing moving for 1.5 s in the middle.
  const moments = "settb=1/1000,setpts='N*33+random(0)*25+if(gt(N,45),1500,0)'";
  const made = run([
    ...['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=30:d=3', '-vf', moments],
    ...['-fps_mode', 'passthrough', '-enc_time_base', '1:1000', '-c:v', 'libvpx', recorded()],
  ]);
  expect(made).toEqual({ status: 0, said: '' });
  // FFmpeg always writes a rate: that element (DefaultDuration) becomes an empty one of its length.
  const file = readFileSync(recorded());
  const at = file.indexOf(Buffer.from([0x23, 0xe3, 0x83]));
  const length = 4 + ((file[at + 3] ?? 0) & 0x7f);
  file.set([0xec, 0x80 | (length - 2)], at);
  writeFileSync(recorded(), file);
});
afterAll(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

describe.skipIf(!ffmpegHere(ffmpeg))('a video that says no frame rate, with FFmpeg', () => {
  it.each(['a converted copy', 'a lighter copy'])('%s has at most 60 pictures a second', (what) => {
    const read = run(['-i', recorded()]).said;
    const info = parseFfmpegInfo(read);
    expect(read).toMatch(/, 1k tbr,/u);
    expect(info.video?.fps).toBeUndefined();
    const copy = join(dir, `${what}.mp4`);
    const larger = { ...info, video: info.video && { ...info.video, width: 3840, height: 2160 } };
    const computer = { logicalCores: 2, softwareVideo: true } as Parameters<typeof proxyArgs>[3];
    const made = run(
      what === 'a lighter copy'
        ? proxyArgs(recorded(), copy, larger, computer)
        : convertArgs('mp4', recorded(), copy, info),
    );
    expect(made.status, made.said).toBe(0);
    const after = parseFfmpegInfo(run(['-i', copy]).said);
    expect(after.video?.fps).toBeLessThanOrEqual(60);
    expect(Math.abs((after.durationMs ?? 0) - (info.durationMs ?? 0))).toBeLessThan(100);
  });

  it('leaves alone a rate the file says, and Trim’s own moments', () => {
    const info = parseFfmpegInfo(run(['-i', recorded()]).said);
    const video = info.video && { ...info.video, fps: 120 };
    expect(convertArgs('mp4', 'in', 'out', { ...info, video })).not.toContain('-fpsmax');
    expect(convertArgs('mp4', 'in', 'out', info, { ownTimes: true })).not.toContain('-fpsmax');
  });
});
