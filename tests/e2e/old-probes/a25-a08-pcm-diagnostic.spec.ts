import { expect, test, type Worker } from '@playwright/test';
import { cpus, release } from 'node:os';
import {
  createPcmNativeProbe,
  summarizePcmDiagnostic,
  type PcmClockExchange,
  type PcmNativeSnapshot,
  type PcmReceiverSnapshot,
} from '../../../src/main/testing/sound/a08-pcm-diagnostic';
import { longestPcmWait } from '../../../src/main/testing/sound/pcm-gaps';
import { QUIET } from '../helpers/helpers';
import { setupVideoCue } from '../helpers/shows/video-cue-helpers';
import {
  finishPcmWatch,
  pcmClockExchange,
  pcmCommand,
  startPcmDiagnostic,
  stopPcmDiagnostic,
  stopPcmWorkerProbe,
} from './a25-a08-pcm-probe';

test('Native PCM packet ordinals and utility heartbeats record the unchanged half-second drawing-frame wait', async () => {
  const { app, stream, dir } = await setupVideoCue(true);
  let worker: Worker | undefined,
    sender: PcmNativeSnapshot | undefined,
    receiver: PcmReceiverSnapshot | undefined;
  let longFrame: { from: number; to: number } | undefined;
  const clocks: PcmClockExchange[] = [];
  let phase = 'start',
    watching = false;
  let cleanupError: Error | undefined;
  try {
    worker = await startPcmDiagnostic(app, stream, dir);
    phase = 'install';
    // Store the actual worker before installation so early failures can still retain its obtainable observations.
    await worker.evaluate(createPcmNativeProbe, undefined);
    phase = 'initial clocks';
    clocks.push(await pcmClockExchange(app, worker, 1, 1));
    clocks.push(await pcmClockExchange(app, worker, 2, 1));
    phase = 'begin';
    await pcmCommand(app, 'begin');
    watching = true;
    phase = 'drawing frame';
    longFrame = await stream.evaluate(() => {
      const from = Date.now(),
        at = performance.now();
      while (performance.now() - at < 500 || Date.now() - from < 500) Math.sqrt(performance.now());
      return { from, to: Date.now() };
    });
    phase = 'finish';
    receiver = await finishPcmWatch(app);
    phase = 'final clocks';
    clocks.push(await pcmClockExchange(app, worker, 1, 2));
    clocks.push(await pcmClockExchange(app, worker, 2, 2));
    phase = 'restore sender';
    sender = await stopPcmWorkerProbe(worker);
    const summary = summarizePcmDiagnostic({ worker: sender, receiver, clocks, ...longFrame });
    const native = await app.evaluate(() => ({
      platform: process.platform,
      arch: process.arch,
      electron: process.versions.electron,
      node: process.versions.node,
      chrome: process.versions.chrome,
    }));
    phase = 'retain';
    await test.info().attach('a25-pcm-native-numeric.json', {
      contentType: 'application/json',
      body: Buffer.from(
        JSON.stringify({
          version: 3,
          native: { ...native, cpuCount: cpus().length, osRelease: release(), quiet: QUIET },
          clockNote:
            'Native capture microseconds are separate; epoch offset intervals include full round-trip and 1ms edges. Different monotonic origins are never subtracted.',
          perturbation:
            'Native descriptor observations, cloned metadata, two begin-reply call stamps, per-heartbeat CPU/ELU/resource reads and optional GC observation add work. Read windows and GC collector callback cost are lower-bound observed cost, excluding all observer dispatch/adaptor/clock overhead; never subtracted from any wait or verdict. No product cure is inferred.',
          serviceNote:
            'Utility cumulative process CPU user/system: microseconds across process threads, may exceed wall elapsed. ELU idle/active: milliseconds, utilization is event-loop activity not CPU. maxRSS: KiB high water; faults/context-switches: cumulative counts, unsupported APIs/fields=null. Samples share begin/heartbeat/end entry stamps and utility timeOrigin. GC startTime/duration and later observedMono are distinct same-origin milliseconds; optional asynchronous GC absence/overlap does not prove cause.',
          longFrame,
          receiver,
          sender,
          clocks,
          summary,
        }),
      ),
    });
    phase = 'original assertions';
    expect(receiver.elapsed).toBeGreaterThanOrEqual(500);
    expect(
      receiver.frames / 48,
      '48 kHz PCM keeps its full duration through the long drawing frame',
    ).toBeGreaterThanOrEqual(receiver.elapsed - 1000 / 30);
    expect(longFrame.to - longFrame.from).toBeGreaterThanOrEqual(500);
    expect(receiver.deliveries[0]?.wall ?? Number.POSITIVE_INFINITY).toBeLessThanOrEqual(longFrame.from);
    expect(receiver.deliveries.at(-1)?.wall ?? Number.NEGATIVE_INFINITY).toBeGreaterThanOrEqual(longFrame.to);
    expect(
      longestPcmWait(receiver.deliveries, longFrame.from, longFrame.to),
      'the encoder receives sound through the long drawing frame',
    ).toBeLessThanOrEqual(1000 / 30);
    expect(summary.complete, `Numeric attribution must be complete: ${summary.reasons.join(', ')}`).toBe(
      true,
    );
    expect(summary.correlated).toBe(summary.arrivals);
    const reply = receiver.beginReply;
    if (!reply?.after) throw new Error('No native begin-reply call span');
    expect(reply.before.mono).toBeGreaterThanOrEqual(receiver.begin.mono);
    expect(reply.after.mono).toBeGreaterThanOrEqual(reply.before.mono);
    expect(reply.after.mono).toBeLessThanOrEqual(receiver.end.mono);
    expect(sender.restored).toBe(true);
  } catch (error) {
    const unavailable: string[] = [];
    if (!receiver && watching) {
      try {
        receiver = await finishPcmWatch(app);
      } catch {
        unavailable.push('receiver');
      }
    }
    if (!sender && worker) {
      try {
        sender = await stopPcmWorkerProbe(worker);
      } catch {
        unavailable.push('sender');
      }
    }
    try {
      await test.info().attach('a25-pcm-partial-numeric.json', {
        contentType: 'application/json',
        body: Buffer.from(
          JSON.stringify({
            version: 3,
            incomplete: true,
            phase,
            unavailable,
            longFrame,
            receiver,
            sender,
            clocks,
          }),
        ),
      });
    } catch {
      /* Best effort retention never replaces the original native/assertion error. */
    }
    throw error;
  } finally {
    try {
      await stopPcmDiagnostic(app, worker);
    } catch (error) {
      cleanupError = error instanceof Error ? error : new Error('PCM probe cleanup failed');
    }
    try {
      await app.close();
    } catch (error) {
      cleanupError ??= error instanceof Error ? error : new Error('PCM app cleanup failed');
    }
  }
  if (cleanupError !== undefined) throw cleanupError;
});
