import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { STREAM_PRESETS } from '../../../shared/stream/stream';
import { ffmpegHere, testFfmpeg } from '../../testing/processes/ffmpeg-here';
import { partFile, StreamPipeline } from './pipeline';

/*
 * The stream's page gives its frames in another size or layout while a recording runs: another preset, or the same
 * picture as NV12 with a graphics chip and I420 without one (Chromium starts its GPU process again after a crash). The
 * encoder started again for it was told the old size and layout, so every picture after was broken: green, red and blue
 * the other way about, or none at all. The real FFmpeg; the recording alone, nothing goes anywhere.
 */

const ffmpeg = testFfmpeg({ linux: true });
const preset = { ...STREAM_PRESETS.weak, width: 320, height: 180, videoKbps: 800 };
type Raw = 'I420' | 'NV12' | 'BGRA' | 'RGBA';

let dir = '';
let pipeline: StreamPipeline | null = null;
afterEach(async () => {
  pipeline?.stop();
  await pipeline?.allGone();
  pipeline = null;
  if (dir) rmSync(dir, { recursive: true, force: true, maxRetries: 50, retryDelay: 200 });
});

/** A plain red picture in each layout Chromium gives. */
function red(width: number, height: number, format: Raw): ArrayBuffer {
  const n = width * height;
  if (format === 'BGRA' || format === 'RGBA') {
    const one = format === 'BGRA' ? [0, 0, 255, 255] : [255, 0, 0, 255];
    return Uint8Array.from({ length: n * 4 }, (_, i) => one[i % 4] ?? 0).buffer;
  }
  const data = new Uint8Array(n * 1.5).fill(82);
  if (format === 'I420') data.fill(90, n, n * 1.25).fill(240, n * 1.25);
  else for (let i = n; i < data.length; i++) data[i] = i % 2 === 0 ? 90 : 240;
  return data.buffer;
}

/** The middle of a recording's picture 1 s in, as red, green and blue; [] when it has none. */
function middle(file: string): number[] {
  const r = spawnSync(ffmpeg, [
    ...['-loglevel', 'error', '-ss', '1', '-i', file, '-frames:v', '1'],
    ...['-vf', 'crop=2:2:100:60,scale=1:1', '-pix_fmt', 'rgb24', '-f', 'rawvideo', 'pipe:1'],
  ]);
  return [...r.stdout];
}

describe.skipIf(!ffmpegHere(ffmpeg))(
  'the page gives its frames in another size or layout while it records',
  () => {
    it.each<[string, [number, number, Raw], [number, number, Raw]]>([
      ['larger', [320, 180, 'I420'], [640, 360, 'I420']],
      ['smaller', [640, 360, 'I420'], [320, 180, 'I420']],
      ['as a graphics chip gives them, then without one', [320, 180, 'NV12'], [320, 180, 'I420']],
      ['the red and blue the other way about', [320, 180, 'BGRA'], [320, 180, 'RGBA']],
    ])(
      '%s: the recording goes on with the right picture',
      async (_what, first, then) => {
        dir = mkdtempSync(join(tmpdir(), 'drashti-new-size-'));
        const logs: string[] = [];
        const p = new StreamPipeline({ status: () => undefined, log: (_level, line) => logs.push(line) });
        pipeline = p;
        await p.start({ ffmpeg, platform: 'linux', preset, encoder: 'libx264', caFile: null });
        const file = join(dir, 'Placeholder recording.mkv');
        p.record(file, 0);
        const feed = async ([width, height, format]: [number, number, Raw], seconds: number) => {
          p.fromProgram({ kind: 'format', width, height, format });
          const data = red(width, height, format);
          for (let n = 0; n < seconds * 30; n++) {
            p.fromProgram({ kind: 'video', data });
            p.fromProgram({ kind: 'audio', data: new Float32Array(3200).buffer, frames: 1600 });
            await new Promise((r) => setTimeout(r, 33));
          }
        };
        await feed(first, 3);
        await feed(then, 4);
        p.stop();
        await p.allGone();
        const parts = [file, partFile(file, 2)].map(middle);
        console.log(`P_EVIDENCE_V1 new-size ${JSON.stringify(parts)}`);
        for (const [r = 0, g = 255, b = 255] of parts) {
          expect(r, logs.join('\n')).toBeGreaterThan(200);
          expect(g).toBeLessThan(60);
          expect(b).toBeLessThan(60);
        }
      },
      40_000,
    );

    it('as red, green and blue: laid out by BT.709, as Chromium lays out its own I420 and NV12 and players read HD', async () => {
      dir = mkdtempSync(join(tmpdir(), 'drashti-new-size-'));
      const p = new StreamPipeline({ status: () => undefined, log: () => undefined });
      pipeline = p;
      await p.start({ ffmpeg, platform: 'linux', preset, encoder: 'libx264', caFile: null });
      const file = join(dir, 'Placeholder recording.mkv');
      p.record(file, 0);
      p.fromProgram({ kind: 'format', width: 320, height: 180, format: 'RGBA' });
      const green = [31, 137, 6, 255];
      const data = Uint8Array.from({ length: 320 * 180 * 4 }, (_, i) => green[i % 4] ?? 0).buffer;
      for (let n = 0; n < 90; n++) {
        p.fromProgram({ kind: 'video', data });
        p.fromProgram({ kind: 'audio', data: new Float32Array(3200).buffer, frames: 1600 });
        await new Promise((r) => setTimeout(r, 33));
      }
      p.stop();
      await p.allGone();
      const { stdout } = spawnSync(ffmpeg, [
        ...['-loglevel', 'error', '-ss', '1', '-i', file, '-frames:v', '1'],
        ...['-f', 'rawvideo', 'pipe:1'],
      ]);
      const n = 320 * 180;
      const yuv = [stdout[0] ?? 0, stdout[n] ?? 0, stdout[n * 1.25] ?? 0];
      // That green by BT.709; by BT.601 it is 94, 86, 91.
      for (const [i, wanted] of [106, 81, 87].entries())
        expect(Math.abs((yuv[i] ?? 0) - wanted), String(yuv)).toBeLessThanOrEqual(3);
    }, 40_000);
  },
);
