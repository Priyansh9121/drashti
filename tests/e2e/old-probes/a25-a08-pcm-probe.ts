import { expect, type ElectronApplication, type Page, type Worker } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PerformanceObserver as NodePerformanceObserver } from 'node:perf_hooks';
import { IPC } from '../../../src/shared/bridge/ipc';
import { streamSoundPage } from '../helpers/shows/stream-helpers';
import {
  createPcmServiceCollector,
  type PcmClockExchange,
  type PcmNativeProbe,
  type PcmNativeSnapshot,
  type PcmNumericRow,
  type PcmReceiverSnapshot,
  type PcmServiceCollector,
} from '../../../src/main/testing/sound/a08-pcm-diagnostic';

interface PcmMainProbe {
  request: (command: string) => Promise<unknown>;
  stop: () => void;
}

/** Generated test-only utility, receiving the actual native capture port. No PCM samples are retained. */
function pcmReceiverMain(createService: typeof createPcmServiceCollector): void {
  interface Port {
    on: (kind: 'message', receive: (event: { data: unknown }) => void) => void;
    start: () => void;
  }
  const parent = (
    process as unknown as {
      parentPort: {
        on: (kind: 'message', receive: (event: { data: unknown; ports: Port[] }) => void) => void;
        postMessage: (value: unknown) => void;
      };
    }
  ).parentPort;
  const limit = 4096;
  const ports: Port[] = [];
  const stamp = () => ({ wall: Date.now(), mono: performance.now() });
  let rows: PcmNumericRow[] = [],
    deliveries: { wall: number; mono: number }[] = [];
  let frames = 0,
    dropped = 0,
    errors = 0,
    deliveryDropped = 0,
    ready = false,
    watching = false;
  let begin = stamp();
  let beginReply: PcmReceiverSnapshot['beginReply'] = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let finished: PcmReceiverSnapshot | null = null;
  let service: PcmServiceCollector | undefined;
  const hooks =
    typeof process.getBuiltinModule === 'function' ? process.getBuiltinModule('node:perf_hooks') : undefined;
  const perf = hooks?.performance;
  const Observer: (typeof NodePerformanceObserver & { supportedEntryTypes?: readonly string[] }) | undefined =
    hooks?.PerformanceObserver;
  const send = (kind: string, value: unknown): void => {
    parent.postMessage({ kind, value });
  };
  const add = (
    stage: number,
    ordinal = 0,
    captureUs = 0,
    count = 0,
    channels = 0,
    bytes = 0,
    at = stamp(),
  ): void => {
    if (rows.length >= limit) {
      dropped++;
      return;
    }
    rows.push({ ...at, stage, ordinal, captureUs, frames: count, channels, bytes, threw: 0 });
  };
  parent.on('message', (event) => {
    if (event.data === 'clock') {
      send('clock', { ...stamp(), timeOrigin: performance.timeOrigin });
    } else if (event.data === 'begin') {
      if (timer) clearInterval(timer);
      rows = [];
      finished = null;
      frames = 0;
      dropped = 0;
      errors = 0;
      deliveryDropped = 0;
      begin = stamp();
      service?.stop();
      service = createService({
        now: stamp,
        timeOrigin: performance.timeOrigin,
        platform: process.platform,
        cpu: typeof process.cpuUsage === 'function' ? () => process.cpuUsage() : undefined,
        elu: typeof perf?.eventLoopUtilization === 'function' ? () => perf.eventLoopUtilization() : undefined,
        resources: typeof process.resourceUsage === 'function' ? () => process.resourceUsage() : undefined,
        observeGc:
          Observer?.supportedEntryTypes?.includes('gc') === true &&
          perf?.timeOrigin === performance.timeOrigin
            ? (receive) => {
                const observer = new Observer((list) => {
                  receive(() => list.getEntries());
                });
                try {
                  observer.observe({ entryTypes: ['gc'] });
                } catch (error) {
                  observer.disconnect();
                  throw error;
                }
                return {
                  drain: () => observer.takeRecords(),
                  disconnect: () => observer.disconnect(),
                };
              }
            : undefined,
      });
      service.sample(0, begin);
      deliveries = [{ ...begin }];
      watching = true;
      timer = setInterval(() => {
        const at = stamp();
        add(8, 0, 0, 0, 0, 0, at);
        service?.sample(1, at);
      }, 5);
      beginReply = { before: stamp(), after: null };
      send('begin', begin);
      beginReply.after = stamp();
    } else if (event.data === 'finish') {
      if (finished) {
        send('finish', finished);
        return;
      }
      const end = stamp();
      watching = false;
      if (timer) clearInterval(timer);
      timer = null;
      deliveries.push({ ...end });
      if (!service) throw new Error('No utility PCM service collector');
      finished = {
        rows,
        limit,
        frames,
        elapsed: end.mono - begin.mono,
        begin,
        end,
        deliveries,
        dropped,
        errors,
        deliveryDropped,
        timeOrigin: performance.timeOrigin,
        service: service.stop(end),
        beginReply,
      };
      send('finish', finished);
    } else {
      const port = event.ports[0];
      if (!port) return;
      ports.push(port);
      port.on('message', ({ data }) => {
        if (data === null || typeof data !== 'object') return;
        const packet = data as Record<string, unknown>;
        if (packet['kind'] !== 'audio') return;
        if (watching) {
          const received = stamp();
          const count = typeof packet['frames'] === 'number' ? packet['frames'] : 0;
          if (!Number.isInteger(count) || count < 1) errors++;
          frames += count;
          if (deliveries.length < limit - 1) deliveries.push(received);
          else deliveryDropped++;
          const value = packet['a25PcmDiagnostic'];
          const meta = value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : {};
          const ordinal = typeof meta['ordinal'] === 'number' ? meta['ordinal'] : 0;
          const captureUs = typeof meta['captureUs'] === 'number' ? meta['captureUs'] : 0;
          const channels = typeof meta['channels'] === 'number' ? meta['channels'] : 0;
          const buffer = packet['data'];
          const bytes = buffer instanceof ArrayBuffer ? buffer.byteLength : 0;
          if (
            !Number.isInteger(ordinal) ||
            ordinal < 1 ||
            ordinal > 65535 ||
            !Number.isFinite(captureUs) ||
            meta['frames'] !== count ||
            !Number.isInteger(channels) ||
            channels < 1 ||
            bytes !== count * 2 * 4
          )
            errors++;
          add(7, ordinal, captureUs, count, channels, bytes, received);
        }
        if (!ready) {
          ready = true;
          send('ready', 1);
        }
      });
      port.start();
    }
  });
}

export async function startPcmDiagnostic(
  app: ElectronApplication,
  stream: Page,
  dir: string,
): Promise<Worker> {
  const file = join(dir, 'a25-pcm-numeric-observer.cjs');
  writeFileSync(file, `(${pcmReceiverMain.toString()})(${createPcmServiceCollector.toString()});\n`);
  const soundPage = await streamSoundPage(app);
  await app.evaluate(
    async ({ BrowserWindow, MessageChannelMain, utilityProcess }, { file, url, soundUrl, ipc }) => {
      const child = utilityProcess.fork(file, [], {
        serviceName: 'Generated PCM numeric observer',
        stdio: 'ignore',
      });
      const waitFor = (kind: string): Promise<unknown> =>
        new Promise((resolve, reject) => {
          const exit = () => {
            child.removeListener('message', receive);
            reject(new Error('Generated PCM observer exited'));
          };
          const receive = (value: unknown) => {
            const message = value as { kind?: string; value?: unknown };
            if (message.kind !== kind) return;
            child.removeListener('message', receive);
            child.removeListener('exit', exit);
            resolve(message.value);
          };
          child.on('message', receive);
          child.once('exit', exit);
        });
      const ready = waitFor('ready');
      const g = globalThis as { a25PcmDiagnostic?: PcmMainProbe };
      g.a25PcmDiagnostic = {
        request: async (command) => {
          const reply = waitFor(command);
          child.postMessage(command);
          return await reply;
        },
        stop: () => {
          child.kill();
        },
      };
      const page = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL() === url);
      if (!page) throw new Error('No actual stream page');
      const audioPage = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL() === soundUrl);
      if (!audioPage) throw new Error('No actual stream sound page');
      const sound = new MessageChannelMain();
      child.postMessage('port', [sound.port1]);
      audioPage.webContents.postMessage(ipc, { role: 'encoder-audio' }, [sound.port2]);
      const picture = new MessageChannelMain();
      child.postMessage('port', [picture.port1]);
      page.webContents.postMessage(ipc, { role: 'encoder' }, [picture.port2]);
      await ready;
    },
    { file, url: stream.url(), soundUrl: soundPage.url(), ipc: IPC.stream.port },
  );
  let worker: Worker | undefined;
  await expect
    .poll(
      () => {
        worker = soundPage
          .workers()
          .filter((w) => w.url().includes('encoder-audio-worker'))
          .at(-1);
        return worker !== undefined;
      },
      { timeout: 10_000 },
    )
    .toBe(true);
  if (!worker) throw new Error('No actual native PCM sender worker');
  return worker;
}

export async function pcmCommand(
  app: ElectronApplication,
  command: 'begin' | 'finish' | 'clock',
): Promise<unknown> {
  return await app.evaluate(async (_electron, command) => {
    const probe = (globalThis as { a25PcmDiagnostic?: PcmMainProbe }).a25PcmDiagnostic;
    if (!probe) throw new Error('No native PCM diagnostic receiver');
    return await probe.request(command);
  }, command);
}

export async function pcmClockExchange(
  app: ElectronApplication,
  worker: Worker,
  role: 1 | 2,
  phase: 1 | 2,
): Promise<PcmClockExchange> {
  const before = { wall: Date.now(), mono: performance.now() };
  const remote =
    role === 1
      ? await worker.evaluate(() => ({
          wall: Date.now(),
          mono: performance.now(),
          timeOrigin: performance.timeOrigin,
        }))
      : ((await pcmCommand(app, 'clock')) as PcmClockExchange['remote']);
  const after = { wall: Date.now(), mono: performance.now() };
  return { role, phase, before, remote, after };
}

export async function stopPcmWorkerProbe(worker: Worker): Promise<PcmNativeSnapshot> {
  return await worker.evaluate(() => {
    const g = globalThis as { a25PcmNativeProbe?: PcmNativeProbe };
    if (!g.a25PcmNativeProbe) throw new Error('No installed native PCM probe');
    const result = g.a25PcmNativeProbe.stop();
    delete g.a25PcmNativeProbe;
    return result;
  });
}

export async function stopPcmDiagnostic(app: ElectronApplication, worker: Worker | undefined): Promise<void> {
  try {
    if (worker)
      await worker.evaluate(() => {
        const g = globalThis as { a25PcmNativeProbe?: PcmNativeProbe };
        g.a25PcmNativeProbe?.stop();
        delete g.a25PcmNativeProbe;
      });
  } finally {
    await app.evaluate(() => {
      const g = globalThis as { a25PcmDiagnostic?: PcmMainProbe };
      g.a25PcmDiagnostic?.stop();
      delete g.a25PcmDiagnostic;
    });
  }
}

export async function finishPcmWatch(app: ElectronApplication): Promise<PcmReceiverSnapshot> {
  return (await pcmCommand(app, 'finish')) as PcmReceiverSnapshot;
}
