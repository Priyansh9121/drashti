import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AudioDevice, AudioOutputStatus } from '../../../shared/audio';
import { initialEngineState } from '../../../shared/engine/state';

vi.mock('../engine/engine-store', () => ({
  connectEngine: vi.fn(),
  useEngine: { subscribe: vi.fn(), getState: () => ({ state: null }) },
}));
vi.mock('../render/playback', () => ({
  startPlayback: vi.fn(() => Object.assign(vi.fn(), { resync: vi.fn() })),
}));
vi.mock('./link-sound', () => ({ startLinkSound: vi.fn() }));

const hall: AudioDevice = { id: 'placeholder-hall', label: 'Placeholder hall output' };
const other: AudioDevice = { id: 'placeholder-other', label: 'Placeholder other output' };
const listed = (device: AudioDevice): MediaDeviceInfo =>
  ({ deviceId: device.id, label: device.label, kind: 'audiooutput' }) as MediaDeviceInfo;

/** A device that can stop advancing its clock without reporting a statechange, as Chromium can. */
class HallContext extends EventTarget {
  state: AudioContextState = 'running';
  stopped = false;
  private frozenAt = 0;
  readonly sampleRate = 48_000;
  readonly destination = {};
  readonly setSinkId = vi.fn<(id: string) => Promise<void>>().mockResolvedValue(undefined);
  readonly resume = vi.fn(async () => {
    this.stopped = false;
    this.state = 'running';
  });
  readonly suspend = vi.fn(async () => {
    this.state = 'suspended';
    this.dispatchEvent(new Event('statechange'));
  });

  get currentTime(): number {
    if (!this.stopped) this.frozenAt = performance.now() / 1000;
    return this.frozenAt;
  }

  createGain() {
    return {
      gain: { value: 1, setTargetAtTime: vi.fn() },
      connect: (node: unknown) => node,
      disconnect: vi.fn(),
    };
  }

  createMediaElementSource() {
    return { connect: (node: unknown) => node };
  }

  createAnalyser() {
    return {
      context: this,
      fftSize: 2048,
      getFloatTimeDomainData: (samples: Float32Array) => {
        samples.fill(0.1);
      },
      getFloatFrequencyData: (samples: Float32Array) => {
        samples.fill(-40);
      },
    };
  }
}

/** Exercise the real audio entry point; only the browser's devices and IPC are stand-ins. */
async function setup(context?: HallContext) {
  const mediaDevices = new EventTarget();
  const enumerate = vi.fn<() => Promise<MediaDeviceInfo[]>>().mockResolvedValue([listed(hall)]);
  Object.assign(mediaDevices, { enumerateDevices: enumerate });
  const probe = vi.fn<(id: string) => Promise<void>>().mockResolvedValue(undefined);
  class Probe {
    setSinkId = probe;
  }
  let onChosen: (device: AudioDevice | null) => void = () => undefined;
  const report = vi
    .fn<(devices: AudioDevice[], state: string) => Promise<void>>()
    .mockResolvedValue(undefined);
  const dataset: Record<string, string> = {};
  vi.stubGlobal('navigator', { mediaDevices });
  if (context)
    vi.stubGlobal(
      'AudioContext',
      class {
        constructor() {
          return context;
        }
      },
    );
  vi.stubGlobal('document', {
    body: { dataset, append: vi.fn() },
    createElement: () => ({
      dataset: {},
      paused: false,
      ended: false,
      muted: false,
      readyState: 4,
      currentTime: 0,
      volume: 1,
      remove: vi.fn(),
    }),
  });
  vi.stubGlobal('Audio', Probe);
  vi.stubGlobal('window', {
    drashti: {
      audio: {
        onChosen: (callback: typeof onChosen) => {
          onChosen = callback;
        },
        onTestTone: vi.fn(),
        getOutput: async (): Promise<AudioOutputStatus> => ({
          chosen: null,
          devices: [],
          state: 'default',
          checked: false,
        }),
        reportDevices: report,
      },
    },
  });
  await import('./main');
  await vi.advanceTimersByTimeAsync(0);
  return {
    enumerate,
    probe,
    dataset,
    report,
    choose: async (device: AudioDevice | null) => {
      onChosen(device);
      await vi.advanceTimersByTimeAsync(0);
    },
    play: async () => {
      const { useEngine } = await import('../engine/engine-store');
      const state = initialEngineState();
      state.layers.background = {
        kind: 'media',
        mediaId: 'placeholder-video',
        media: 'video',
        fit: 'fill',
        loop: true,
        startedAt: 0,
      };
      const view = { ...useEngine.getState(), state, rev: 1 };
      vi.mocked(useEngine.subscribe).mock.calls.at(-1)?.[0](view, view);
      await vi.advanceTimersByTimeAsync(0);
    },
    changed: async () => {
      mediaDevices.dispatchEvent(new Event('devicechange'));
      await vi.advanceTimersByTimeAsync(0);
    },
  };
}

describe('the hall output during a device change', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
    });
  });
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('does not probe or rebuild an output that is already playing when the same list is announced', async () => {
    const h = await setup();
    await h.choose(hall);
    expect(h.dataset['sinkId']).toBe(hall.id);
    h.probe.mockClear();
    await h.changed();
    expect(h.probe).not.toHaveBeenCalled();
    expect(h.dataset['sinkId']).toBe(hall.id);
  });

  it('keeps a playing output through a 1.2 second omission, then cancels the missing-device fallback', async () => {
    const h = await setup();
    await h.choose(hall);
    h.enumerate.mockResolvedValue([]);
    await h.changed();
    expect(h.dataset['sinkId']).toBe(hall.id);
    expect(h.dataset['output']).toBe('chosen');
    await vi.advanceTimersByTimeAsync(1200);
    h.enumerate.mockResolvedValue([listed(hall)]);
    await h.changed();
    await vi.advanceTimersByTimeAsync(3000);
    expect(h.dataset['sinkId']).toBe(hall.id);
    expect(h.report.mock.calls.every(([, state]) => state !== 'missing')).toBe(true);
  });

  it('does not move a playing output to default on one failed probe', async () => {
    const h = await setup();
    await h.choose(hall);
    h.probe.mockRejectedValueOnce(new DOMException('temporary device failure', 'NotFoundError'));
    await h.changed();
    expect(h.dataset['sinkId']).toBe(hall.id);
    expect(h.dataset['output']).toBe('chosen');
  });

  it('rechecks a genuinely unplugged output and falls back without needing another devicechange', async () => {
    const h = await setup();
    await h.choose(hall);
    h.enumerate.mockResolvedValue([]);
    await h.changed();
    expect(h.dataset['sinkId']).toBe(hall.id);
    await vi.advanceTimersByTimeAsync(3000);
    expect(h.dataset['sinkId']).toBe('');
    expect(h.dataset['output']).toBe('missing');
    expect(h.enumerate.mock.calls.length).toBeGreaterThan(3);
    h.enumerate.mockResolvedValue([listed(hall)]);
    await h.changed();
    expect(h.dataset['sinkId']).toBe(hall.id);
    expect(h.dataset['output']).toBe('chosen');
  });

  it('falls back immediately when a newly chosen output was never connected', async () => {
    const h = await setup();
    await h.choose(other);
    expect(h.dataset['sinkId']).toBe('');
    expect(h.dataset['output']).toBe('missing');
  });

  it('does not let a slow old probe override the operator choosing the system default', async () => {
    const h = await setup();
    let finish: (() => void) | undefined;
    h.probe.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    await h.choose(hall);
    await h.choose(null);
    expect(h.dataset['output']).toBe('default');
    finish?.();
    await vi.advanceTimersByTimeAsync(0);
    expect(h.dataset['sinkId']).toBe('');
    expect(h.dataset['output']).toBe('default');
  });

  it('restarts the same context when its device clock stops while its state still says running', async () => {
    const context = new HallContext();
    const h = await setup(context);
    await h.choose(hall);
    await h.play();
    await vi.advanceTimersByTimeAsync(200);
    context.stopped = true;
    const before = context.currentTime;
    context.resume.mockClear();
    context.setSinkId.mockClear();
    await vi.advanceTimersByTimeAsync(1500);
    expect(context.suspend).toHaveBeenCalledTimes(1);
    expect(context.resume).toHaveBeenCalledTimes(1);
    expect(context.currentTime).toBeGreaterThan(before);
    expect(h.dataset['sinkId']).toBe(hall.id);
    expect(context.setSinkId).not.toHaveBeenCalled();
  });

  it('leaves a healthy clock alone through silence and a slow page, and after the sound is cleared', async () => {
    const context = new HallContext();
    const h = await setup(context);
    await h.choose(hall);
    await h.play();
    await vi.advanceTimersByTimeAsync(5000);
    expect(context.suspend).not.toHaveBeenCalled();
    const { useEngine } = await import('../engine/engine-store');
    const view = { ...useEngine.getState(), state: null, rev: 2 };
    vi.mocked(useEngine.subscribe).mock.calls.at(-1)?.[0](view, view);
    context.stopped = true;
    await vi.advanceTimersByTimeAsync(5000);
    expect(context.suspend).not.toHaveBeenCalled();
  });
});
