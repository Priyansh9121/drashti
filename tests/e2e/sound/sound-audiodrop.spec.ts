import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cocoaRtf, pp6Presentation } from '../../../src/main/import/testing/pp6-fixtures';
import type { PageGlobals } from '../helpers/helpers';
import {
  importAndGetIds,
  launchApp,
  letTimePass,
  operatorPage,
  outputPages,
  setUpScreen,
} from '../helpers/helpers';
import { testFfmpeg } from '../helpers/shows/stream-helpers';
import { makeTestVideo } from '../helpers/shows/test-media';

/*
 * QA25-AUDIODROP-1/2 (29 Nov 2026, the owner, a Mac): while a long background video played on the hall TV, the hall
 * speakers went silent at random and came back by themselves; the picture played on. The hall's sound is the hidden
 * audio window's, so this plays a long generated tone video (FFmpeg, no download) and listens to that window every
 * 50 ms: how loud its way out is (data-level), its context's state and clock, its element (paused, seeking, where it
 * is) and its output (data-sinkId). Then it shakes the window the way a Mac's HDMI TV does (the outputs listed again,
 * the chosen one gone for a moment, one failed probe) or the way a slow machine does (a slowed page) and fails on any
 * silent run while the engine plays, or on the sound being moved off an output that came back in a moment.
 */

test.beforeAll(() => {
  if (!testFfmpeg()) throw new Error('The audio-drop tests require the existing bundled FFmpeg.');
});

/** A silent run longer than this is a gap a hall hears (one buffer is 10 ms; a switch of output has been 0.1-3 s). */
const GAP_MS = 250;
const SAMPLE_MS = 50;
const text = (words: string) => ({ rtf: cocoaRtf([[words, 80, [255, 255, 255]]]) });

interface Sample {
  /** performance.now() in the audio window. */
  at: number;
  level: number;
  gain: number;
  state: string;
  ctxTime: number;
  paused: boolean;
  seeking: boolean;
  elTime: number;
  sinkId: string;
  appliedSinkId: string | null;
}

/** What the audio window keeps while watched (a page global, `drop`). */
interface Drop {
  samples: Sample[];
  sinkCalls: string[];
  startupSamples: Sample[];
  startupSinkCalls: string[];
  armed: boolean;
  omit: boolean;
  failProbe: boolean;
  rejectSwitch: boolean;
  switchFailures: number;
  nativeId: string;
  ctx: (AudioContext & { readonly sinkId?: string }) | null;
}
type DropWindow = typeof globalThis & { drop: Drop };

async function audioPage(app: ElectronApplication): Promise<Page> {
  await expect.poll(() => app.windows().some((w) => w.url().includes('audio.html'))).toBe(true);
  const page = app.windows().find((w) => w.url().includes('audio.html'));
  if (!page) throw new Error('no audio player');
  return page;
}

/** Start a long tone video as the live background and wait until the audio window plays it. */
async function playLongTone(app: ElectronApplication) {
  const win = await operatorPage(app);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-audiodrop-'));
  // Five minutes: a long download, as the owner played, far longer than any one test looks at it.
  const clip = await makeTestVideo(win, join(dir, 'Placeholder long tone.webm'), {
    seconds: 300,
    width: 160,
    height: 90,
    fps: 10,
    tone: 440,
    hue: 120,
  });
  const show = join(dir, 'Placeholder Drop.pro6');
  writeFileSync(
    show,
    pp6Presentation({
      uuid: 'E2E-AUDIODROP',
      groups: [
        {
          name: 'Verse',
          slides: [
            { background: { path: clip, kind: 'video', loop: true }, text: [text('Placeholder drop')] },
          ],
        },
      ],
    }),
  );
  const [presentationId = ''] = await importAndGetIds(win, [show]);
  await setUpScreen(win, 'Main Hall', 0);
  await expect.poll(() => outputPages(app).length).toBe(1);
  const audio = await audioPage(app);
  await win.evaluate(
    (id) =>
      (globalThis as PageGlobals).drashti.engine.dispatch({
        type: 'goLive',
        presentationId: id,
        slideIndex: 0,
      }),
    presentationId,
  );
  await expect(audio.locator('audio[data-media-id]')).toHaveCount(1);
  // Heard: the way out is loud before anything is shaken.
  await expect
    .poll(async () => Number((await audio.locator('body').getAttribute('data-level')) ?? '-100'), {
      timeout: 30_000,
    })
    .toBeGreaterThan(-60);
  return { win, audio };
}

/**
 * Choose an output the audio window lists, then in that window: count each setSinkId (on the context, on an element,
 * on a probe), let the list leave the chosen output out or one probe fail on command, and sample every 50 ms.
 */
async function prepare(
  win: Page,
  audio: Page,
  options: { nonDefault?: boolean; rejectSwitch?: boolean } = {},
): Promise<string> {
  const nativeId = await audio.evaluate(async () => {
    const outs = (await navigator.mediaDevices.enumerateDevices()).filter(
      (d) => d.kind === 'audiooutput' && d.deviceId !== '',
    );
    return (
      outs.find((d) => !['default', 'communications'].includes(d.deviceId))?.deviceId ??
      outs.find((d) => d.deviceId === 'default')?.deviceId ??
      outs[0]?.deviceId ??
      'default'
    );
  });
  // A runner with only a virtual default still exercises a distinct, selectable non-default choice. Its generated
  // device/probe boundary maps onto that real native sink; appliedSinkId always reads the actual context getter.
  const chosenId =
    options.nonDefault && ['default', 'communications'].includes(nativeId)
      ? 'placeholder-hall-output'
      : nativeId;
  if (chosenId !== nativeId)
    test.info().annotations.push({
      type: 'device stand-in',
      description: 'Generated non-default output on the native virtual sink.',
    });
  await audio.evaluate(
    ({ id, native, ms, rejectSwitch }) => {
      const drop: Drop = {
        samples: [],
        sinkCalls: [],
        startupSamples: [],
        startupSinkCalls: [],
        armed: false,
        omit: false,
        failProbe: false,
        rejectSwitch,
        switchFailures: 0,
        nativeId: native,
        ctx: null,
      };
      (globalThis as DropWindow).drop = drop;
      // Capture the existing graph through its real meter, even when no output switch is made.
      const analyser = AnalyserNode.prototype as unknown as {
        getFloatTimeDomainData: (this: AnalyserNode, samples: Float32Array<ArrayBuffer>) => void;
      };
      const readMeter = analyser.getFloatTimeDomainData;
      analyser.getFloatTimeDomainData = function (samples) {
        drop.ctx = this.context as AudioContext;
        readMeter.call(this, samples);
      };
      const mark = () => String(Math.round(performance.now()));
      const record = (call: string) => (drop.armed ? drop.sinkCalls : drop.startupSinkCalls).push(call);
      const ctxProto = AudioContext.prototype as unknown as {
        setSinkId?: (this: AudioContext, s: string) => Promise<void>;
      };
      const ctxSet = ctxProto.setSinkId;
      if (ctxSet)
        ctxProto.setSinkId = function (this: AudioContext, s: string) {
          drop.ctx = this;
          record(`ctx:${s}@${mark()}`);
          if (s === id && drop.rejectSwitch) {
            drop.rejectSwitch = false;
            drop.switchFailures++;
            return Promise.reject(new DOMException('native output renegotiating', 'NotFoundError'));
          }
          return ctxSet.call(this, s === id ? native : s);
        };
      const elProto = HTMLMediaElement.prototype as unknown as {
        setSinkId?: (this: HTMLMediaElement, s: string) => Promise<void>;
      };
      const elSet = elProto.setSinkId;
      if (elSet)
        elProto.setSinkId = function (this: HTMLMediaElement, s: string) {
          // A probe is an element with nothing to play (new Audio()).
          const probe = !this.src && !this.srcObject;
          record(`${probe ? 'probe' : 'el'}:${s}@${mark()}`);
          if (probe && drop.failProbe) {
            drop.failProbe = false;
            return Promise.reject(new DOMException('probe failed', 'NotFoundError'));
          }
          return elSet.call(this, s === id ? native : s);
        };
      const real = navigator.mediaDevices.enumerateDevices.bind(navigator.mediaDevices);
      navigator.mediaDevices.enumerateDevices = async () => {
        const all = await real();
        const listed = all.some((d) => d.kind === 'audiooutput' && d.deviceId === id)
          ? all
          : [
              ...all,
              {
                deviceId: id,
                kind: 'audiooutput',
                label: 'Placeholder hall output',
                groupId: '',
              } as MediaDeviceInfo,
            ];
        return drop.omit
          ? [
              ...listed.filter((d) => d.deviceId !== id),
              {
                deviceId: 'placeholder-other-output',
                kind: 'audiooutput',
                label: 'Placeholder other output',
                groupId: '',
              } as MediaDeviceInfo,
            ]
          : listed;
      };
      setInterval(() => {
        const el = document.querySelector<HTMLMediaElement>('audio[data-media-id]');
        (drop.armed ? drop.samples : drop.startupSamples).push({
          at: performance.now(),
          level: Number(document.body.dataset['level'] ?? '-100'),
          gain: Number(el?.dataset['gain'] ?? '-1'),
          state: drop.ctx?.state ?? 'unknown',
          ctxTime: drop.ctx?.currentTime ?? -1,
          paused: el?.paused ?? true,
          seeking: el?.seeking ?? false,
          elTime: el?.currentTime ?? -1,
          sinkId: document.body.dataset['sinkId'] ?? '?',
          appliedSinkId: drop.ctx?.sinkId ?? null,
        });
      }, ms);
    },
    { id: chosenId, native: nativeId, ms: SAMPLE_MS, rejectSwitch: options.rejectSwitch ?? false },
  );
  await win.evaluate(
    (id) => (globalThis as PageGlobals).drashti.audio.setOutput({ id, label: 'Placeholder hall output' }),
    chosenId,
  );
  // Wait for audible, progressing media AND the actual native route. Startup is captured separately, from before
  // the choice, so a slow/rejected switch is diagnostic evidence rather than hidden by an arbitrary settling delay.
  await expect
    .poll(() =>
      audio.evaluate(() => {
        const d = (globalThis as DropWindow).drop;
        const recent = d.startupSamples.slice(-3);
        const first = recent[0];
        const last = recent.at(-1);
        return (
          document.body.dataset['output'] === 'chosen' &&
          recent.length === 3 &&
          recent.every(
            (s) =>
              s.state === 'running' &&
              s.level > -60 &&
              s.gain > 0 &&
              !s.paused &&
              !s.seeking &&
              s.appliedSinkId === d.nativeId,
          ) &&
          first !== undefined &&
          last !== undefined &&
          last.ctxTime > first.ctxTime &&
          last.elTime > first.elTime
        );
      }),
    )
    .toBe(true);
  await expect.poll(() => audio.evaluate(() => document.body.dataset['sinkId'])).toBe(chosenId);
  await audio.evaluate(() => {
    (globalThis as DropWindow).drop.armed = true;
  });
  return chosenId;
}

/** What the system does when an output comes or goes: the page's own devicechange. */
const devicechange = (audio: Page, set?: { omit?: boolean; failProbe?: boolean }) =>
  audio.evaluate((change) => {
    const drop = (globalThis as DropWindow).drop;
    if (change?.omit !== undefined) drop.omit = change.omit;
    if (change?.failProbe !== undefined) drop.failProbe = change.failProbe;
    navigator.mediaDevices.dispatchEvent(new Event('devicechange'));
  }, set);

/** Silent runs (ms) while the engine plays: the way out at -100 dB, the element stopped, the context not running. */
function silentRuns(samples: Sample[]): { ms: number; why: string }[] {
  const runs: { ms: number; why: string }[] = [];
  let from: Sample | undefined;
  let why = '';
  let lastBad: Sample | undefined;
  let prev: Sample | undefined;
  for (const s of samples) {
    const reasons: string[] = [];
    // The context's clock stands still while it says "running": the output is being rebuilt or has stopped.
    if (prev && s.state === 'running' && s.ctxTime === prev.ctxTime && s.ctxTime >= 0)
      reasons.push('context clock stood still');
    prev = s;
    if (s.level <= -100) reasons.push('level -100');
    if (s.paused) reasons.push('element paused');
    if (s.seeking) reasons.push('element seeking');
    if (s.state !== 'running') reasons.push(`context ${s.state}`);
    if (reasons.length > 0) {
      from ??= s;
      if (from === s) why = reasons.join(', ');
      lastBad = s;
    } else if (from && lastBad) {
      runs.push({ ms: Math.round(lastBad.at - from.at + SAMPLE_MS), why });
      from = undefined;
    }
  }
  if (from && lastBad) runs.push({ ms: Math.round(lastBad.at - from.at + SAMPLE_MS), why });
  return runs;
}

/** The sound played on through it all: no gap, the output kept, and the output never asked to move. */
async function expectNoDrop(audio: Page, chosenId: string): Promise<void> {
  const { samples, sinkCalls, startupSamples, startupSinkCalls, nativeId } = await audio.evaluate(() => {
    const d = (globalThis as DropWindow).drop;
    return {
      samples: d.samples,
      sinkCalls: d.sinkCalls,
      startupSamples: d.startupSamples,
      startupSinkCalls: d.startupSinkCalls,
      nativeId: d.nativeId,
    };
  });
  expect(samples.length, 'the watch ran').toBeGreaterThan(40);
  expect(samples.filter((s) => s.ctxTime >= 0).length, 'the real audio context was watched').toBeGreaterThan(
    40,
  );
  const runs = silentRuns(samples);
  const sinks = [...new Set(samples.map((s) => s.sinkId))];
  const appliedSinks = [...new Set(samples.map((s) => s.appliedSinkId))];
  const evidence = {
    trigger: test.info().title,
    samples: samples.length,
    longestGapMs: Math.max(0, ...runs.map((r) => r.ms)),
    gaps: runs.filter((r) => r.ms >= GAP_MS),
    states: [...new Set(samples.map((s) => s.state))],
    gains: [...new Set(samples.map((s) => s.gain))],
    sinks,
    appliedSinks,
    nativeId,
    sinkCalls,
    startupSinkCalls,
    startupLongestGapMs: Math.max(0, ...silentRuns(startupSamples).map((r) => r.ms)),
    first: samples[0],
    last: samples.at(-1),
  };
  console.log(`AUDIODROP ${JSON.stringify(evidence)}`);
  await test.info().attach('audio-window-samples', {
    body: JSON.stringify({ ...evidence, startupSamples, samples }),
    contentType: 'application/json',
  });
  const said = `gaps: [${runs
    .filter((r) => r.ms >= GAP_MS)
    .map((r) => `${String(r.ms)} ms (${r.why})`)
    .join(
      '; ',
    )}]; sink ids seen: ${sinks.join(' | ')} (chosen ${chosenId}); output moves: ${sinkCalls.join(' ')}`;
  expect(Math.max(0, ...runs.map((r) => r.ms)), said).toBeLessThan(GAP_MS);
  expect(sinks, said).toEqual([chosenId]);
  expect(appliedSinks, 'the real AudioContext kept the requested native sink').toEqual([nativeId]);
  expect(
    sinkCalls.filter((c) => c.startsWith('ctx:') || c.startsWith('el:')),
    said,
  ).toEqual([]);
}

test('a successful probe followed by one rejected native switch recovers the actual output', async () => {
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_FAKE_DEVICES: '1' });
  try {
    const { win, audio } = await playLongTone(app);
    const chosenId = await prepare(win, audio, { nonDefault: true, rejectSwitch: true });
    const evidence = await audio.evaluate(() => {
      const d = (globalThis as DropWindow).drop;
      return {
        switchFailures: d.switchFailures,
        calls: d.startupSinkCalls,
        applied: d.ctx?.sinkId ?? null,
        nativeId: d.nativeId,
      };
    });
    expect(evidence.switchFailures).toBe(1);
    expect(evidence.calls.some((call) => call.startsWith(`probe:${chosenId}@`))).toBe(true);
    expect(evidence.calls.some((call) => call.startsWith('ctx:@'))).toBe(true);
    expect(evidence.calls.filter((call) => call.startsWith(`ctx:${chosenId}@`))).toHaveLength(2);
    expect(evidence.applied).toBe(evidence.nativeId);
    console.log(`AUDIODROP-REJECT ${JSON.stringify(evidence)}`);
  } finally {
    await app.close();
  }
});

test('a held non-default choice stays selected and the operator can override it with System default', async () => {
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_FAKE_DEVICES: '1' });
  try {
    const { win, audio } = await playLongTone(app);
    const chosenId = await prepare(win, audio, { nonDefault: true });
    expect(['default', 'communications']).not.toContain(chosenId);
    await win.getByRole('button', { name: 'Screens', exact: true }).click();
    const select = win.getByRole('combobox', { name: 'Sound output' });
    await expect(select).toHaveValue(chosenId);
    await devicechange(audio, { omit: true });
    await expect
      .poll(() =>
        win.evaluate(async () => {
          const status = await (globalThis as PageGlobals).drashti.audio.getOutput();
          return { state: status.state, devices: status.devices.map((d) => d.id) };
        }),
      )
      .toMatchObject({
        state: 'chosen',
        devices: expect.arrayContaining([chosenId, 'placeholder-other-output']),
      });
    await expect(select).toHaveValue(chosenId);
    await select.selectOption('');
    await expect
      .poll(() =>
        audio.evaluate(() => ({
          reported: document.body.dataset['sinkId'],
          applied: (globalThis as DropWindow).drop.ctx?.sinkId ?? null,
          state: document.body.dataset['output'],
        })),
      )
      .toEqual({ reported: '', applied: '', state: 'default' });
    await devicechange(audio, { omit: false });
    await expect(select).toHaveValue('');
    await expect
      .poll(() =>
        win.evaluate(async () => (await (globalThis as PageGlobals).drashti.audio.getOutput()).chosen),
      )
      .toBeNull();
  } finally {
    await app.close();
  }
});

test('the hall sound plays on when the system lists the outputs again (a TV renegotiating)', async () => {
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_FAKE_DEVICES: '1' });
  const { win, audio } = await playLongTone(app);
  const chosenId = await prepare(win, audio);
  for (let i = 0; i < 6; i++) {
    await devicechange(audio);
    await letTimePass(audio, 1500, 'the system lists the same outputs again, as a TV does on waking');
  }
  await expectNoDrop(audio, chosenId);
  await app.close();
});

test('the hall sound plays on when the chosen output is missing from the list for a moment', async () => {
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_FAKE_DEVICES: '1' });
  const { win, audio } = await playLongTone(app);
  const chosenId = await prepare(win, audio);
  for (let i = 0; i < 3; i++) {
    // The list leaves the chosen output out for 1.2 s (an HDMI TV going and coming back), each change announced.
    await devicechange(audio, { omit: true });
    await letTimePass(audio, 1200, 'the chosen output is out of the list');
    await devicechange(audio, { omit: false });
    await letTimePass(audio, 2000, 'the chosen output is back');
  }
  await expectNoDrop(audio, chosenId);
  await app.close();
});

test('the hall sound plays on when one probe of the chosen output fails', async () => {
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_FAKE_DEVICES: '1' });
  const { win, audio } = await playLongTone(app);
  const chosenId = await prepare(win, audio);
  for (let i = 0; i < 3; i++) {
    await devicechange(audio, { failProbe: true });
    await letTimePass(audio, 2500, 'the next look at the outputs, one probe failing');
  }
  await expectNoDrop(audio, chosenId);
  await app.close();
});

test('the hall sound plays on while the audio window is slowed down', async () => {
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_FAKE_DEVICES: '1' });
  const { win, audio } = await playLongTone(app);
  const chosenId = await prepare(win, audio);
  // A slow machine: the page's own work six times slower for 20 s (the drift check seeks the file when it lags).
  const cdp = await audio.context().newCDPSession(audio);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  await letTimePass(audio, 20_000, 'the audio window runs six times slower');
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  await letTimePass(audio, 1000, 'the audio window is back to speed');
  await expectNoDrop(audio, chosenId);
  await app.close();
});
