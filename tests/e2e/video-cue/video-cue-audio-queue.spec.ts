import { expect, test } from '@playwright/test';
import type { ElectronApplication, Worker as BrowserWorker } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { IPC } from '../../../src/shared/bridge/ipc';
import { STREAM_SOUND_QUIET_MS } from '../../../src/shared/stream/stream';
import { longestPcmWait, type PcmDelivery } from '../../../src/main/testing/sound/pcm-gaps';
import { PCM_QUEUE_OBSERVER } from '../../../src/main/testing/sound/pcm-queue-observer';
import {
  createPcmNativeProbe,
  type PcmNativeProbe,
  type PcmNativeSnapshot,
  type PcmClockExchange,
} from '../../../src/main/testing/sound/a08-pcm-diagnostic';
import { stopPcmWorkerProbe } from '../old-probes/a25-a08-pcm-probe';
import { letTimePass } from '../helpers/helpers';
import { streamSoundPage } from '../helpers/shows/stream-helpers';
import { setupVideoCue } from '../helpers/shows/video-cue-helpers';

interface ObserverProbe {
  waitFor: (kind: string) => Promise<Record<string, number>>;
  send: (text: string) => void;
  stop: () => void;
}

/** The stand-in encoder, paired with the stream's two pages as the stream service pairs the real one. */
async function startObserver(app: ElectronApplication, dir: string, url: string): Promise<void> {
  const file = join(dir, 'pcm-observer.cjs');
  writeFileSync(file, PCM_QUEUE_OBSERVER);
  const soundPage = await streamSoundPage(app);
  await app.evaluate(
    async ({ BrowserWindow, MessageChannelMain, utilityProcess }, { file, url, soundUrl, ipc }) => {
      const child = utilityProcess.fork(file, [], {
        serviceName: 'Generated PCM observer',
        stdio: 'ignore',
      });
      const waitFor = (kind: string): Promise<Record<string, number>> =>
        new Promise((resolve) => {
          const receive = (value: unknown) => {
            const message = value as { kind?: string };
            if (message.kind !== kind) return;
            child.removeListener('message', receive);
            resolve(message as Record<string, number>);
          };
          child.on('message', receive);
        });
      const ready = waitFor('ready');
      const page = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL() === url);
      if (!page) throw new Error('No generated stream page');
      const sound = new MessageChannelMain();
      child.postMessage('port', [sound.port1]);
      const soundPage = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL() === soundUrl);
      if (!soundPage) throw new Error('No generated stream sound page');
      soundPage.webContents.postMessage(ipc, { role: 'encoder-audio' }, [sound.port2]);
      const { port1, port2 } = new MessageChannelMain();
      child.postMessage('port', [port1]);
      (globalThis as { s5PcmQueue?: ObserverProbe }).s5PcmQueue = {
        waitFor,
        send: (text) => child.postMessage(text),
        stop: () => {
          child.kill();
        },
      };
      page.webContents.postMessage(ipc, { role: 'encoder' }, [port2]);
      await ready;
    },
    { file, url, soundUrl: soundPage.url(), ipc: IPC.stream.port },
  );
}

/** The watch starts: the stand-in counts every sample it is sent from now on. */
async function beginWatch(app: ElectronApplication): Promise<void> {
  await app.evaluate(async () => {
    const probe = (globalThis as { s5PcmQueue?: ObserverProbe }).s5PcmQueue;
    if (!probe) throw new Error('No generated PCM observer');
    const begun = probe.waitFor('begun');
    probe.send('begin');
    await begun;
  });
}

/** The watch ends: what the stand-in was sent, and when. */
async function finishWatch(app: ElectronApplication): Promise<Record<string, number>> {
  return await app.evaluate(async () => {
    const probe = (globalThis as { s5PcmQueue?: ObserverProbe }).s5PcmQueue;
    if (!probe) throw new Error('No generated PCM observer');
    const result = probe.waitFor('result');
    probe.send('finish');
    return await result;
  });
}

async function stopObserver(app: ElectronApplication): Promise<void> {
  await app.evaluate(() => {
    const g = globalThis as { s5PcmQueue?: ObserverProbe };
    g.s5PcmQueue?.stop();
    delete g.s5PcmQueue;
  });
}

test('The stream forwards continuous PCM while its drawing page handles a half-second long frame', async () => {
  const { app, stream, dir } = await setupVideoCue(true);
  let reader: BrowserWorker | undefined;
  let sender: PcmNativeSnapshot | undefined;
  const clocks: PcmClockExchange[] = [];
  const exchange = async (phase: 1 | 2) => {
    const active = reader;
    if (!active) throw new Error('No native PCM worker for clock exchange');
    for (const role of [1, 2] as const) {
      const before = { wall: Date.now(), mono: performance.now() };
      const remote =
        role === 1
          ? await active.evaluate(() => ({
              wall: Date.now(),
              mono: performance.now(),
              timeOrigin: performance.timeOrigin,
            }))
          : await app.evaluate(async () => {
              const probe = (globalThis as { s5PcmQueue?: ObserverProbe }).s5PcmQueue;
              if (!probe) throw new Error('No generated PCM observer');
              const clock = probe.waitFor('clock');
              probe.send('clock');
              return await clock;
            });
      const after = { wall: Date.now(), mono: performance.now() };
      clocks.push({ role, phase, before, remote: remote as PcmClockExchange['remote'], after });
    }
  };
  try {
    await startObserver(app, dir, stream.url());
    const sound = await streamSoundPage(app);
    await expect
      .poll(() => {
        reader = sound
          .workers()
          .filter((worker) => worker.url().includes('encoder-audio-worker'))
          .at(-1);
        return reader !== undefined;
      })
      .toBe(true);
    if (!reader) throw new Error('No actual native PCM worker for the control');
    await reader.evaluate(createPcmNativeProbe, undefined);
    // The worker is listed as soon as the sound page makes it, before its module has loaded and its forwarder has
    // started (program/encoder-audio.ts). The long frame is judged only over sound already on its way, so the frame
    // waits for proof of that: without it the first post once came 4 ms into the frame (B's rehearsal run 48226821880,
    // Windows Black: the check below that posts began before the frame). First the worker's first audio packet into its
    // port (a stage-3 row), however long its module takes to load.
    const sending = reader;
    const stagedPosts = () =>
      sending.evaluate(() => {
        const probe = (globalThis as { a25PcmNativeProbe?: PcmNativeProbe }).a25PcmNativeProbe;
        return (probe?.snapshot().rows ?? []).filter((row) => row.stage === 3).map((row) => row.mono);
      });
    await expect
      .poll(async () => (await stagedPosts()).length > 0, {
        message: 'the sound page’s PCM worker sends its first audio packet before the long frame',
        // Seen within 20 ms of it, so the 4 s below are counted from that packet, not up to a second after it.
        intervals: [20],
      })
      .toBe(true);
    // Then a steady flow (review11 §46, review10 §A2): the latest STEADY_POSTS posts, none more than the verdict's own
    // bar after the one before, so a start-up gap is never put on the frame. More posts than the capture holds
    // (PCM_QUEUE_CHUNKS: STREAM_SOUND_QUIET_MS in 10 ms chunks), so a held-up backlog posted at once can't fill the
    // window: it ends in a packet posted live. Within 4 s of sound from the first packet: the probe keeps 4096 rows
    // (up to six a packet, about 6.8 s), so a start that is slow to steady fails here as itself, never later as dropped
    // rows. The log keeps the start-up (A27_AQ_STEADY): a longestGap over the bar is a start-up wait the frame no longer
    // meets, and msToSteady is how long the flow took to steady from its first packet.
    const POST_GAP_MS = 1000 / 30;
    const STEADY_POSTS = Math.ceil(STREAM_SOUND_QUIET_MS / 10) + 1;
    let startUp = { posts: 0, longestGap: 0, msToSteady: 0 };
    await expect
      .poll(
        async () => {
          const sent = await stagedPosts();
          const gaps = sent.slice(1).map((mono, i) => mono - (sent[i] ?? mono));
          startUp = {
            posts: sent.length,
            longestGap: Math.max(0, ...gaps),
            msToSteady: (sent.at(-1) ?? 0) - (sent[0] ?? 0),
          };
          return (
            sent.length >= STEADY_POSTS && gaps.slice(-(STEADY_POSTS - 1)).every((gap) => gap <= POST_GAP_MS)
          );
        },
        {
          message: `the sound page’s PCM worker sends steadily before the long frame (${String(STEADY_POSTS)} audio packets in a row, none more than ${POST_GAP_MS.toFixed(1)} ms after the one before)`,
          intervals: [20],
          timeout: 4_000,
        },
      )
      .toBe(true);
    console.log(`A27_AQ_STEADY ${JSON.stringify(startUp)}`);
    await exchange(1);
    await beginWatch(app);
    const longFrame = await stream.evaluate(() => {
      const from = Date.now();
      const at = performance.now();
      // Deliberately occupy this renderer, as the retained S5 long frames do. This is the cause under test. Until BOTH
      // clocks show 500 ms: the frame is judged on the wall clock (Date.now), which can run a little slower than the
      // steady one, so the steady clock alone once ended it at 499 (a22-fadeprep's run 45560020157).
      while (performance.now() - at < 500 || Date.now() - from < 500) Math.sqrt(performance.now());
      return { from, to: Date.now() };
    });
    const result = await finishWatch(app);
    await test.info().attach('s5-pcm-queue.json', {
      body: Buffer.from(JSON.stringify({ ...result, longFrame })),
      contentType: 'application/json',
    });
    await exchange(2);
    sender = await stopPcmWorkerProbe(reader);
    await test.info().attach('s5-pcm-control-attribution.json', {
      body: Buffer.from(
        JSON.stringify({
          sender,
          clocks,
          perturbation:
            'Native descriptor observations and cloned numeric metadata plus a 5ms utility heartbeat add work. No overhead is subtracted from any wait or acceptance threshold. Different monotonic origins are never subtracted.',
        }),
      ),
      contentType: 'application/json',
    });
    expect(sender.restored, 'native worker descriptors restored').toBe(true);
    expect(
      [sender.dropped, sender.errors, sender.ordinalOverflow],
      'complete native sender observations',
    ).toEqual([0, 0, 0]);
    expect(
      [result['packetDropped'], result['heartbeatDropped']],
      'complete same-control receiver observations',
    ).toEqual([0, 0]);
    const elapsed = result['elapsed'] ?? 0;
    expect(elapsed).toBeGreaterThanOrEqual(500);
    expect(
      (result['frames'] ?? 0) / 48,
      '48 kHz PCM keeps its full duration through the long drawing frame',
    ).toBeGreaterThanOrEqual(elapsed - 1000 / 30);
    // The waits that overlap the long frame (alpha.22 gate 3: a wait before it, on CI's Mac's software-timed sound, is
    // not the frame's; the whole watch's longest stays in the record above).
    const deliveries = (result as unknown as { deliveries: PcmDelivery[] }).deliveries;
    // Judged only over a whole long frame its deliveries cover (fail closed; this also bounds the two processes'
    // clocks' offset by the watch's own round trips).
    expect(longFrame.to - longFrame.from).toBeGreaterThanOrEqual(500);
    expect(deliveries[0]?.wall ?? Number.POSITIVE_INFINITY).toBeLessThanOrEqual(longFrame.from);
    expect(deliveries.at(-1)?.wall ?? Number.NEGATIVE_INFINITY).toBeGreaterThanOrEqual(longFrame.to);
    // avfade27's shipped-spec migration (S/proposals/avfade27-test-migration.md; accepted by the lead and by mount as
    // reviewer, 2 Dec 2026). How long the receiving process waited is judged by what it would change: a stall of the
    // stream worker's own process up to 60 ms reaches neither the stream's sound nor its lip sync (the stall's own share,
    // src/main/stream/worker/pipeline-receive-stall.test.ts), so only a wait of 33.4 to 60 ms is given up here.
    expect(
      longestPcmWait(deliveries, longFrame.from, longFrame.to),
      'the encoder receives sound through the long drawing frame within the stall pipeline-receive-stall.test.ts proves unheard (60 ms)',
    ).toBeLessThanOrEqual(60);
    // The long frame must not hold up the sound page's sound. Judged where it would act: stage 3, the sound page's
    // worker's entry into its port's postMessage, audio packets only, on its own steady clock: before the native
    // transport, which the receiver's verdict above judges.
    const posts = sender.rows
      .filter((row) => row.stage === 3)
      .map((row) => ({ wall: row.wall, mono: row.mono }));
    // Fail closed, as the deliveries do: posts that stopped at the frame must not read as no wait at all.
    expect(posts[0]?.wall ?? Number.POSITIVE_INFINITY).toBeLessThanOrEqual(longFrame.from);
    expect(posts.at(-1)?.wall ?? Number.NEGATIVE_INFINITY).toBeGreaterThanOrEqual(longFrame.to);
    expect(
      longestPcmWait(posts, longFrame.from, longFrame.to),
      'the sound page sends its sound through the long drawing frame',
    ).toBeLessThanOrEqual(POST_GAP_MS);
  } finally {
    if (reader && !sender) {
      try {
        sender = await stopPcmWorkerProbe(reader);
        await test.info().attach('s5-pcm-control-partial-sender.json', {
          body: Buffer.from(JSON.stringify({ sender, clocks })),
          contentType: 'application/json',
        });
      } catch {
        /* The original failure is kept; closing the app also destroys its worker/probes. */
      }
    }
    await stopObserver(app);
    await app.close();
  }
});

// a22-fadeskip / a22-soundkeep (run 45513574785's retry): on CI's two-core Windows the stream sound page's PCM worker
// did not run for 335 ms, and Chromium's capture queue in front of it (MediaStreamTrackProcessor, 10 chunks of 10 ms
// by default) kept only the newest 100 ms: about 230 ms of the stream's sound never reached the encoder, heard as a skip.
test('The stream keeps all its sound while its PCM worker is held up for a quarter of a second', async () => {
  const { app, stream, dir } = await setupVideoCue(true);
  try {
    await startObserver(app, dir, stream.url());
    const soundPage = await streamSoundPage(app);
    // The worker that reads the sound page's capture and sends it on (program/encoder-audio-worker.ts).
    let reader: BrowserWorker | undefined;
    await expect
      .poll(
        () => {
          reader = soundPage
            .workers()
            .filter((w) => w.url().includes('encoder-audio-worker'))
            .at(-1);
          return reader !== undefined;
        },
        { timeout: 10_000 },
      )
      .toBe(true);
    if (!reader) throw new Error('No PCM worker on the stream sound page');
    await beginWatch(app);
    const held = await reader.evaluate(() => {
      const from = Date.now();
      const at = performance.now();
      // Deliberately occupy the PCM worker's own thread, as a starved PC did. This is the cause under test. Until both
      // clocks show 250 ms, as the long frame above.
      while (performance.now() - at < 250 || Date.now() - from < 250) Math.sqrt(performance.now());
      return { from, to: Date.now() };
    });
    await letTimePass(
      stream,
      500,
      'what the capture held while its worker was busy reaches the stand-in, then a steady stretch after it',
    );
    const result = await finishWatch(app);
    await test.info().attach('pcm-worker-held.json', {
      body: Buffer.from(JSON.stringify({ ...result, held })),
      contentType: 'application/json',
    });
    const elapsed = result['elapsed'] ?? 0;
    const deliveries = (result as unknown as { deliveries: PcmDelivery[] }).deliveries;
    // Judged only over a watch that covers the whole hold (fail closed).
    expect(held.to - held.from).toBeGreaterThanOrEqual(250);
    expect(deliveries[0]?.wall ?? Number.POSITIVE_INFINITY).toBeLessThanOrEqual(held.from);
    expect(deliveries.at(-1)?.wall ?? Number.NEGATIVE_INFINITY).toBeGreaterThanOrEqual(held.to + 400);
    expect(elapsed).toBeGreaterThanOrEqual(750);
    // The hold really held the worker that forwards the sound: its deliveries stopped for most of it (fail closed).
    expect(
      longestPcmWait(deliveries, held.from, held.to),
      'the held worker is the one sending the stream’s sound',
    ).toBeGreaterThanOrEqual(200);
    expect(
      (result['frames'] ?? 0) / 48,
      '48 kHz PCM keeps its full duration while the stream’s PCM worker is held up',
    ).toBeGreaterThanOrEqual(elapsed - 1000 / 30);
  } finally {
    await stopObserver(app);
    await app.close();
  }
});
