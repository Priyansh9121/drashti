import { type Page, expect } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { testFfmpeg } from '../helpers/shows/stream-helpers';

/** Real compositor frames, unchanged, with their compositor timestamps. This pass is separate from frame timing. */
export async function recordMomentHall(page: Page, folder: string) {
  mkdirSync(folder, { recursive: true });
  const cdp = await page.context().newCDPSession(page);
  const frames: { file: string; at: number }[] = [];
  cdp.on('Page.screencastFrame', (frame) => {
    const at = frame.metadata.timestamp;
    if (at === undefined || !Number.isFinite(at)) throw new Error('Missing native compositor timestamp');
    const file = `${String(frames.length).padStart(6, '0')}.jpg`;
    writeFileSync(join(folder, file), Buffer.from(frame.data, 'base64'));
    frames.push({ file, at });
    void cdp.send('Page.screencastFrameAck', { sessionId: frame.sessionId }).catch(() => undefined);
  });
  await cdp.send('Page.startScreencast', {
    format: 'jpeg',
    quality: 95,
    maxWidth: 1920,
    maxHeight: 1080,
    everyNthFrame: 1,
  });
  return async () => {
    await cdp.send('Page.stopScreencast');
    await cdp.detach();
    expect(frames.length, 'real hall compositor recording').toBeGreaterThan(30);
    writeFileSync(join(folder, 'frames.json'), JSON.stringify(frames, null, 2));
    const list = frames
      .map(
        (frame, index) =>
          `file '${frame.file}'\nduration ${Math.max(0.001, (frames[index + 1]?.at ?? frame.at + 1 / 30) - frame.at)}`,
      )
      .join('\n');
    writeFileSync(join(folder, 'frames.txt'), list + `\nfile '${frames.at(-1)?.file}'\n`);
    const ffmpeg = testFfmpeg();
    if (!ffmpeg) throw new Error('Existing bundled FFmpeg unavailable');
    const file = join(folder, 'hall.mp4');
    await promisify(execFile)(
      ffmpeg,
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-nostdin',
        '-y',
        '-f',
        'concat',
        '-safe',
        '0',
        '-i',
        join(folder, 'frames.txt'),
        '-fps_mode',
        'vfr',
        // x264 takes even sides alone, and a small display's hall may have an odd one (GitHub's Windows: 928 × 475).
        '-vf',
        'pad=ceil(iw/2)*2:ceil(ih/2)*2',
        '-c:v',
        'libx264',
        '-preset',
        'fast',
        '-crf',
        '18',
        '-pix_fmt',
        'yuv420p',
        '-movflags',
        '+faststart',
        file,
      ],
      { maxBuffer: 1024 * 1024 },
    );
    return { file, frames: frames.length, seconds: (frames.at(-1)?.at ?? 0) - (frames[0]?.at ?? 0) };
  };
}

interface TimingGlobal {
  momentTimes?: number[];
  momentStop?: () => void;
}
/** rAF gaps on the real hall page. No screenshots, readback, CDP capture or injected paint during this pass. */
export async function timeMomentHall(page: Page) {
  await page.evaluate(() => {
    const global = globalThis as TimingGlobal;
    let last: number | null = null,
      live = true;
    global.momentTimes = [];
    const frame = (now: number) => {
      if (!live) return;
      if (last !== null) global.momentTimes?.push(now - last);
      last = now;
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    global.momentStop = () => {
      live = false;
    };
  });
  return async () =>
    page.evaluate(() => {
      const global = globalThis as TimingGlobal;
      global.momentStop?.();
      const raw = global.momentTimes ?? [],
        sorted = [...raw].sort((a, b) => a - b);
      const q = (p: number) => sorted[Math.max(0, Math.ceil(sorted.length * p) - 1)] ?? NaN;
      return {
        count: raw.length,
        p50: q(0.5),
        p95: q(0.95),
        max: q(1),
        over50: raw.filter((n) => n > 50).length,
        raw,
      };
    });
}
