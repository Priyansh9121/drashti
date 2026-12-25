import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DeviceChoice, ProgramContext, ProgramInputs } from '../../../shared/stream/stream';
import { REFUSED_RETRY_MS, RETRY_MS } from '../render/video/video-input-state';

/*
 * The stream's own camera and sound input, each on its page (alpha.31): one another app had, or that stopped with no
 * change of the computer's devices, comes back by itself once it can be had. It stayed away until the operator touched
 * the stream, though he had closed that app as Drashti's own words ask.
 */

const CHOSEN: DeviceChoice = { id: 'd1', label: 'Placeholder input' };
const context = (chosen: DeviceChoice | null = CHOSEN) =>
  ({ camera: chosen, sound: chosen, width: 1280, height: 720 }) as ProgramContext;

/** A track the test can end, as an unplugged device's does. */
class Track extends EventTarget {
  stop = vi.fn();
}
let track: Track;
let taken: boolean;
/** The computer does not let Drashti use it (its privacy settings). */
let refused: boolean;
/** How long the computer takes to open it. */
let opensInMs: number;
let opening: number;
let atOnce: number;
let listed: DeviceChoice[];
let said: ProgramInputs[];
const open = vi.fn(async () => {
  opening++;
  atOnce = Math.max(atOnce, opening);
  if (opensInMs > 0) await new Promise((resolve) => setTimeout(resolve, opensInMs));
  opening--;
  if (refused) throw new DOMException('Placeholder', 'NotAllowedError');
  if (taken) throw new DOMException('Placeholder', 'NotReadableError');
  track = new Track();
  return { getTracks: () => [track], getVideoTracks: () => [track], getAudioTracks: () => [track] };
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetModules();
  open.mockClear();
  taken = true;
  refused = false;
  opensInMs = opening = atOnce = 0;
  listed = [CHOSEN];
  said = [];
  vi.stubGlobal('navigator', {
    mediaDevices: {
      enumerateDevices: () =>
        Promise.resolve(
          listed.flatMap(({ id, label }) =>
            ['videoinput', 'audioinput'].map((kind) => ({ kind, deviceId: id, label })),
          ),
        ),
      getUserMedia: open,
    },
  });
  vi.stubGlobal('window', {
    drashti: {
      stream: {
        page: {
          testSound: () => Promise.resolve(null),
          reportInputs: (inputs: ProgramInputs) => {
            said.push(inputs);
          },
        },
      },
    },
  });
  vi.stubGlobal('document', { body: { dataset: {} } });
  const node = () => ({
    connect: (to: unknown) => to,
    disconnect: () => undefined,
    start: () => undefined,
    gain: { value: 1 },
    offset: { value: 1 },
    stream: { getAudioTracks: () => [] },
  });
  vi.stubGlobal(
    'AudioContext',
    class extends EventTarget {
      state = 'running';
      createGain = node;
      createDelay = node;
      createAnalyser = node;
      createConstantSource = node;
      createMediaStreamDestination = node;
      createMediaStreamSource = node;
      resume = () => Promise.resolve();
    },
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** The page's input, as its entry opens it (program/main.tsx, stream-sound/main.ts). */
async function page(kind: 'camera' | 'sound') {
  const { inputsInTurn } = await import('./inputs-in-turn');
  const { useProgram } = await import('./program-store');
  const state = () => useProgram.getState()[kind];
  let opens: (c: ProgramContext) => Promise<void>;
  if (kind === 'camera') {
    const { applyCameraChoice } = await import('./camera');
    opens = (c) => applyCameraChoice(c.camera, { width: c.width, height: c.height });
  } else {
    const { StreamSound } = await import('./sound');
    const sound = new StreamSound();
    opens = (c) => sound.useInput(c.sound);
  }
  const ask = inputsInTurn(opens, state);
  return { state, ask, words: () => said.map((s) => s[kind]).filter((w, i, all) => w !== all[i - 1]) };
}
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

describe.each(['camera', 'sound'] as const)('the stream’s own input that is lost (%s)', (kind) => {
  it('another app had it: it is on by itself once that app is closed, and nothing is said over and over', async () => {
    const { state, ask, words } = await page(kind);
    ask(context());
    await pass(0);
    expect(state()).toBe('failed');
    await pass(RETRY_MS * 5);
    expect(open).toHaveBeenCalledTimes(6);
    taken = false;
    await pass(RETRY_MS);
    expect(state()).toBe('on');
    expect(words()).toEqual(['none', 'starting', 'failed', 'on']);
    // On: left alone.
    await pass(RETRY_MS * 5);
    expect(open).toHaveBeenCalledTimes(7);
  });

  it('the computer did not let Drashti use it: on by itself once its settings do, looked at less often', async () => {
    refused = true;
    taken = false;
    const { state, ask, words } = await page(kind);
    ask(context());
    await pass(0);
    expect(state()).toBe('blocked');
    await pass(REFUSED_RETRY_MS * 3);
    expect(open).toHaveBeenCalledTimes(4);
    refused = false;
    await pass(REFUSED_RETRY_MS);
    expect(words()).toEqual(['none', 'starting', 'blocked', 'on']);
  });

  it('never opens it twice at once, however long the computer takes', async () => {
    opensInMs = RETRY_MS * 4;
    const { ask } = await page(kind);
    ask(context());
    await pass(RETRY_MS * 14);
    expect(open.mock.calls.length).toBeGreaterThan(1);
    expect(atOnce).toBe(1);
  });

  it('stopped with no word of the devices, or unplugged: looked for, and on again as it is back', async () => {
    taken = false;
    const { state, ask, words } = await page(kind);
    ask(context());
    await pass(0);
    listed = [];
    track.dispatchEvent(new Event('ended'));
    expect(state()).toBe('missing');
    await pass(RETRY_MS * 3);
    expect(open).toHaveBeenCalledOnce();
    listed = [CHOSEN];
    await pass(RETRY_MS);
    expect(words()).toEqual(['none', 'starting', 'on', 'missing', 'starting', 'on']);
  });

  it('none chosen any more: nothing is opened', async () => {
    const { state, ask } = await page(kind);
    ask(context());
    await pass(0);
    ask(context(null));
    await pass(RETRY_MS * 5);
    expect(state()).toBe('none');
    expect(open).toHaveBeenCalledOnce();
  });
});
