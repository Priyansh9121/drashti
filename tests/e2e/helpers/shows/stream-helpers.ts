import type { ElectronApplication, Page } from '@playwright/test';
import { expect } from '@playwright/test';
import type { ChildProcess } from 'node:child_process';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:net';
import { join } from 'node:path';
import { windowShowing, type PageGlobals } from '../helpers';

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

/**
 * freePort's ports: from 10000 to 19999, below the ranges a system gives ports from by itself (Linux 32768–60999,
 * macOS and Windows 49152–65535), and below the unit tests' stand-ins (20000–32767, stand-in-ports.ts).
 */
export const TEST_PORTS = { from: 10_000, to: 19_999 } as const;

/**
 * The ports the phones' browsers refuse to open, whatever listens there. Playwright's WebKit (26.6) refuses these 82,
 * its Chromium (153) all but 4190 and 6679 (Chromium's net/base/port_util.cc), and neither any other up to 20000 (a
 * probe through x.invalid, 13 Dec 2026). A phone page on one never loads: GA28's Black ×3, phone-files :214's page.goto failed with
 * net::ERR_UNSAFE_PORT at 127.0.0.1:10080, a port freePort had chosen.
 */
export const BROWSERS_REFUSE: ReadonlySet<number> = new Set([
  1, 7, 9, 11, 13, 15, 17, 19, 20, 21, 22, 23, 25, 37, 42, 43, 53, 69, 77, 79, 87, 95, 101, 102, 103, 104,
  109, 110, 111, 113, 115, 117, 119, 123, 135, 137, 139, 143, 161, 179, 389, 427, 465, 512, 513, 514, 515,
  526, 530, 531, 532, 540, 548, 554, 556, 563, 587, 601, 636, 989, 990, 993, 995, 1719, 1720, 1723, 2049,
  3659, 4045, 4190, 5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668, 6669, 6679, 6697, 10080,
]);

/** Ports freePort has given in this process: never given again. */
const given = new Set<number>();

/** Listen on 127.0.0.1 at this port: the server holding it, or the error that refused it. */
function holdPort(port: number): Promise<Server | NodeJS.ErrnoException> {
  return new Promise((resolve) => {
    const server = createServer();
    server.once('error', (error: NodeJS.ErrnoException) => {
      resolve(error);
    });
    server.listen(port, '127.0.0.1', () => {
      resolve(server);
    });
  });
}

function letGo(servers: Server[]): Promise<void> {
  return Promise.all(
    servers.map(
      (server) =>
        new Promise<void>((resolve) => {
          server.close(() => {
            resolve();
          });
        }),
    ),
  ).then(() => undefined);
}

/**
 * A port nothing is listening on, and the `span - 1` ports after it as well (Drashti's phone server listens on its
 * port and its secure address on the next), for a server a test or Drashti starts a moment later. Each is held while
 * it is chosen, then let go (a28-fix-freeport). A port the system had given by itself (listen on port 0) could be
 * given again in that moment to any program, and the server would not start: a28-prefinal-run's shastra :434, "The
 * phone server did not start (EADDRINUSE)" on 59289 with four lanes running. So the ports come from TEST_PORTS, which
 * a system never gives by itself, and none is given twice in a run's process. One held already, or kept back by the
 * system (Windows' excluded ranges), is passed over, as is one the phones' browsers refuse to open (BROWSERS_REFUSE);
 * 100 tries end it, saying the last passed over. `random` says
 * where to look each try (a test gives its own, to look at a port it names).
 */
export async function freePort(span = 1, random: () => number = Math.random): Promise<number> {
  const passedOver: string[] = [];
  for (let n = 0; n < 100; n++) {
    const first = TEST_PORTS.from + Math.floor(random() * (TEST_PORTS.to - span + 2 - TEST_PORTS.from));
    const ports = Array.from({ length: span }, (_, i) => first + i);
    if (ports.some((port) => given.has(port) || BROWSERS_REFUSE.has(port))) continue;
    const held: Server[] = [];
    try {
      for (const port of ports) {
        const got = await holdPort(port);
        if (got instanceof Error) {
          if (got.code !== 'EADDRINUSE' && got.code !== 'EACCES') throw got;
          passedOver.push(`${String(port)}: ${got.message}`);
          break;
        }
        held.push(got);
      }
    } finally {
      await letGo(held);
    }
    if (held.length === span) {
      for (const port of ports) given.add(port);
      return first;
    }
  }
  throw new Error(
    `No ${String(span)} free port(s) together from ${String(TEST_PORTS.from)} to ${String(TEST_PORTS.to)} in 100 tries; the last passed over: ${passedOver.slice(-3).join('; ')}`,
  );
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

/**
 * The stream's own page (the Program), once it is open: looked for again until it is (windowShowing, 30 s at most),
 * as the stream's sound page below is. Not waited for as a "window" event with a test of its address: a window that
 * opened just before this was asked, its address not yet known, was passed over for good (windowShowing's own note).
 */
export async function streamPage(app: ElectronApplication): Promise<Page> {
  return windowShowing(app, (p) => p.url().includes('stream.html'), 'stream');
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
      } else if (format === 10) out.audioFrames++;
    }
    out.durationMs = Math.max(out.durationMs, time);
    at = data + size + 4;
  }
  return out;
}
