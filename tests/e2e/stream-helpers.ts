import type { ElectronApplication, Page } from '@playwright/test';
import { expect } from '@playwright/test';
import type { ChildProcess } from 'node:child_process';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { windowShowing, type PageGlobals } from './helpers';

/*
 * For the stream's tests: the bundled FFmpeg listening for RTMP on this
 * computer stands in for YouTube (nothing ever goes to the internet), and a
 * small FLV reader checks what it received.
 */

/** A made-up stream key: never a real one. */
export const TEST_KEY = 'test-made-up-key-5f3a-0000-drashti';

export function testFfmpeg(): string | null {
  const exe = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
  const path = join(process.cwd(), 'vendor', 'ffmpeg', `${process.platform}-${process.arch}`, exe);
  return existsSync(path) ? path : null;
}

/** A port nothing is listening on. */
export function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close(() => {
        resolve(port);
      });
    });
  });
}

/** Receiver observations are categories only: never its stderr, address or made-up key. */
export type RtmpReceiverObservation =
  | { kind: 'spawn-error'; category: 'not-found' | 'permission' | 'other' }
  | { kind: 'stderr'; category: 'bind' | 'connection' | 'input' | 'io' | 'other' }
  | { kind: 'exit'; code: number | null; signal: NodeJS.Signals | null };

/**
 * FFmpeg waiting for one stream on rtmp://127.0.0.1:<port>/live2/<key>, saving it as FLV: the made-up TEST_KEY, or
 * another made up by the test (a stand-in YouTube's, x31).
 */
export function rtmpListener(
  ffmpeg: string,
  port: number,
  file: string,
  observe?: (event: RtmpReceiverObservation) => void,
  key = TEST_KEY,
): ChildProcess {
  const child = spawn(
    ffmpeg,
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-listen',
      '1',
      '-i',
      `rtmp://127.0.0.1:${port}/live2/${key}`,
      '-c',
      'copy',
      '-f',
      'flv',
      '-flush_packets',
      '1',
      '-y',
      file,
    ],
    { stdio: observe ? ['ignore', 'ignore', 'pipe'] : 'ignore', windowsHide: true },
  );
  if (observe) {
    const categories = new Set<string>();
    let tail = '';
    child.stderr?.on('data', (chunk: Buffer) => {
      // Keep split messages classifiable in RAM, never attach or print their raw contents.
      tail = (tail + chunk.toString()).slice(-4096);
      const category = /address already in use|cannot assign requested address|bind failed/iu.test(tail)
        ? 'bind'
        : /connection refused|connection reset|connection timed out|broken pipe/iu.test(tail)
          ? 'connection'
          : /invalid data|error opening input|could not find codec|end of file/iu.test(tail)
            ? 'input'
            : /input\/output error|i\/o error|permission denied|no such file/iu.test(tail)
              ? 'io'
              : 'other';
      if (!categories.has(category)) {
        categories.add(category);
        observe({ kind: 'stderr', category });
      }
    });
    child.once('error', (error: NodeJS.ErrnoException) => {
      observe({
        kind: 'spawn-error',
        category: error.code === 'ENOENT' ? 'not-found' : error.code === 'EACCES' ? 'permission' : 'other',
      });
    });
    child.once('exit', (code, signal) => observe({ kind: 'exit', code, signal }));
  }
  return child;
}

/** The stream's own page (the Program), once it is open. */
export async function streamPage(app: ElectronApplication): Promise<Page> {
  const isStream = (p: Page) => p.url().includes('stream.html');
  return app.windows().find(isStream) ?? app.waitForEvent('window', { predicate: isStream });
}

/** The stream's sound renderer, kept apart from its picture decoding. */
export async function streamSoundPage(app: ElectronApplication): Promise<Page> {
  const isSound = (p: Page) => p.url().includes('stream-sound.html');
  return windowShowing(app, isSound, 'stream sound');
}

/**
 * The profile in use sends to the local listener on this port, with the fake camera (or none) and
 * microphone and the test key; recordings go into this folder.
 */
export async function setUpStream(
  app: ElectronApplication,
  win: Page,
  port: number,
  folder: string,
  withCamera = true,
): Promise<void> {
  await app.evaluate(({ dialog }, into) => {
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [into] });
  }, folder);
  await win.getByTestId('open-stream').click();
  await streamPage(app);
  await expect
    .poll(async () => {
      const s = await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.status());
      return s.inputs.cameras.length > 0 && s.inputs.microphones.length > 0;
    })
    .toBe(true);
  const result = await win.evaluate(
    async ({ port, key, withCamera }) => {
      const d = (globalThis as PageGlobals).drashti;
      const s = await d.stream.status();
      const { profiles, activeId } = await d.stream.profiles();
      const p = profiles.find((x) => x.id === activeId);
      if (!p) return 'no profile';
      const saved = await d.stream.saveProfile(p.id, {
        name: 'Local test',
        url: `rtmp://127.0.0.1:${port}/live2`,
        preset: 'weak',
        camera: withCamera ? (s.inputs.cameras[0] ?? null) : null,
        sound: s.inputs.microphones[0] ?? null,
        soundDelayMs: 0,
        mixOwnSound: false,
      });
      if (!saved.ok) return saved.message;
      const kept = await d.stream.setKey(p.id, key);
      if (!kept.ok) return kept.message;
      const folder = await d.stream.pickFolder();
      return folder.ok ? 'ok' : folder.message;
    },
    { port, key: TEST_KEY, withCamera },
  );
  expect(result).toBe('ok');
}

export interface FlvSummary {
  /** H.264 frames (not counting the codec's set-up), and their times (ms). */
  videoFrames: number;
  keyframeTimes: number[];
  /** AAC frames, and the sample rate and channels from its set-up. */
  audioFrames: number;
  /** Timestamp of the last complete raw AAC packet; video alone cannot prove sound coverage. */
  audioDurationMs: number;
  aacSampleRate: number | null;
  aacChannels: number | null;
  durationMs: number;
}

const AAC_RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];

/** What an FLV file holds: video (H.264) and audio (AAC) frames, keyframes, and AAC's set-up. */
export function readFlv(file: string): FlvSummary {
  const b = readFileSync(file);
  const out: FlvSummary = {
    videoFrames: 0,
    keyframeTimes: [],
    audioFrames: 0,
    audioDurationMs: 0,
    aacSampleRate: null,
    aacChannels: null,
    durationMs: 0,
  };
  if (b.subarray(0, 3).toString() !== 'FLV') throw new Error('not an FLV file');
  let at = b.readUInt32BE(5) + 4;
  while (at + 11 <= b.length) {
    const type = b[at] ?? 0;
    const size = b.readUIntBE(at + 1, 3);
    const time = b.readUIntBE(at + 4, 3) | ((b[at + 7] ?? 0) << 24);
    const data = at + 11;
    if (data + size > b.length) break;
    if (type === 9 && size >= 2) {
      const first = b[data] ?? 0;
      const codec = first & 0x0f;
      const avcType = b[data + 1];
      if (codec === 7 && avcType === 1) {
        out.videoFrames++;
        if (first >> 4 === 1) out.keyframeTimes.push(time);
      }
    } else if (type === 8 && size >= 2) {
      const format = (b[data] ?? 0) >> 4;
      const aacType = b[data + 1];
      if (format === 10 && aacType === 0 && size >= 4) {
        // AudioSpecificConfig: 5 bits object type, 4 bits rate index, 4 bits channels.
        const config = b.readUInt16BE(data + 2);
        out.aacSampleRate = AAC_RATES[(config >> 7) & 0x0f] ?? null;
        out.aacChannels = (config >> 3) & 0x0f;
      } else if (format === 10 && aacType === 1) {
        out.audioFrames++;
        out.audioDurationMs = Math.max(out.audioDurationMs, time);
      }
    }
    out.durationMs = Math.max(out.durationMs, time);
    at = data + size + 4;
  }
  return out;
}
