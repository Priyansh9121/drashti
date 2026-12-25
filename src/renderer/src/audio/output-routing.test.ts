import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AudioDevice, AudioOutputStatus } from '../../../shared/video-and-sound/audio';
import { initialEngineState } from '../../../shared/engine/state';

vi.mock('../engine/engine-store', () => ({
  connectEngine: vi.fn(),
  useEngine: { subscribe: vi.fn(), getState: () => ({ state: null }) },
}));
vi.mock('../render/video/playback', () => ({
  startPlayback: vi.fn(() => Object.assign(vi.fn(), { resync: vi.fn() })),
}));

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
  sinkId = '';
  readonly setSinkId = vi.fn((id: string) => {
    this.sinkId = id;
    return Promise.resolve();
  });
  readonly resume = vi.fn(() => {
    this.stopped = false;
    this.state = 'running';
    return Promise.resolve();
  });
  readonly suspend = vi.fn(() => {
    this.state = 'suspended';
    this.dispatchEvent(new Event('statechange'));
    return Promise.resolve();
  });

  get currentTime(): number {
    if (!this.stopped) this.frozenAt = performance.now() / 1000;
    return this.frozenAt;
  }

  createGain() {
    return {
      context: this,
      gain: {
        value: 1,
        setTargetAtTime: vi.fn(),
        cancelScheduledValues: vi.fn(),
        setValueAtTime: vi.fn(),
        linearRampToValueAtTime: vi.fn(),
      },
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
      vi.fn(function HallAudioContext() {
        return context;
      }),
    );
  const element = {
    dataset: {},
    paused: false,
    ended: false,
    muted: false,
    readyState: 4,
    currentTime: 0,
    playbackRate: 1,
    volume: 1,
    remove: vi.fn(),
  };
  vi.stubGlobal('document', {
    body: { dataset, append: vi.fn() },
    createElement: () => element,
  });
  vi.stubGlobal('Audio', Probe);
  vi.stubGlobal('window', {
    drashti: {
      audio: {
        onChosen: (callback: typeof onChosen) => {
          onChosen = callback;
        },
        onTestTone: vi.fn(),
        getOutput: (): Promise<AudioOutputStatus> =>
          Promise.resolve({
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
    element,
    probe,
    dataset,
    report,
    choose: async (device: AudioDevice | null) => {
      onChosen(device);
      await vi.advanceTimersByTimeAsync(0);
    },
    play: async (prepared = false) => {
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
      if (prepared) {
        state.videoCue = {
          id: 'placeholder-cue',
          label: 'Placeholder cue',
          playlist: null,
          required: [],
          ready: [],
          background: { ...state.layers.background, media: 'video', cueId: 'placeholder-cue' },
        };
        state.layers.background = null;
      }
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

  it('reports the applied fallback and retries when the probe succeeds but the native switch rejects', async () => {
    const context = new HallContext();
    const h = await setup(context);
    await h.play();
    context.setSinkId.mockClear();
    context.setSinkId.mockRejectedValueOnce(new DOMException('device renegotiating', 'NotFoundError'));
    await h.choose(hall);
    expect(h.probe).toHaveBeenCalledWith(hall.id);
    expect(context.setSinkId.mock.calls).toEqual([[hall.id], ['']]);
    expect(context.sinkId).toBe('');
    expect(h.dataset['sinkId']).toBe('');
    expect(h.dataset['output']).toBe('missing');
    expect(h.report).toHaveBeenLastCalledWith([hall], 'missing');
    await vi.advanceTimersByTimeAsync(500);
    expect(context.sinkId).toBe(hall.id);
    expect(h.dataset['sinkId']).toBe(hall.id);
    expect(h.dataset['output']).toBe('chosen');
    h.probe.mockClear();
    context.setSinkId.mockClear();
    await h.changed();
    await vi.advanceTimersByTimeAsync(1000);
    expect(h.probe).not.toHaveBeenCalled();
    expect(context.setSinkId).not.toHaveBeenCalled();
  });

  it('lets the operator reselect the same choice after its native application failed', async () => {
    const context = new HallContext();
    const h = await setup(context);
    await h.play();
    context.setSinkId.mockRejectedValueOnce(new DOMException('device renegotiating', 'NotFoundError'));
    await h.choose(hall);
    expect(context.sinkId).toBe('');
    await h.choose(hall);
    expect(context.sinkId).toBe(hall.id);
    expect(h.dataset['output']).toBe('chosen');
  });

  it('continues recovery when a failed native application is followed by one failed probe', async () => {
    const context = new HallContext();
    const h = await setup(context);
    await h.play();
    context.setSinkId.mockRejectedValueOnce(new DOMException('device renegotiating', 'NotFoundError'));
    await h.choose(hall);
    h.probe.mockRejectedValueOnce(new DOMException('probe renegotiating', 'NotFoundError'));
    await h.changed();
    expect(context.sinkId).toBe('');
    await vi.advanceTimersByTimeAsync(1000);
    expect(context.sinkId).toBe(hall.id);
    expect(h.dataset['output']).toBe('chosen');
  });

  it('rechecks a chosen route if the first real context cannot apply it', async () => {
    const context = new HallContext();
    const h = await setup(context);
    await h.choose(hall);
    context.setSinkId.mockRejectedValueOnce(new DOMException('device renegotiating', 'NotFoundError'));
    await h.play();
    await vi.advanceTimersByTimeAsync(1000);
    expect(context.sinkId).toBe(hall.id);
    expect(h.dataset['sinkId']).toBe(hall.id);
    expect(h.dataset['output']).toBe('chosen');
  });

  it('retains the last applied route when both the requested switch and its fallback reject', async () => {
    const context = new HallContext();
    const h = await setup(context);
    await h.play();
    await h.choose(hall);
    h.enumerate.mockResolvedValue([listed(hall), listed(other)]);
    const rejected = new DOMException('device renegotiating', 'NotFoundError');
    context.setSinkId.mockRejectedValueOnce(rejected).mockRejectedValueOnce(rejected);
    await h.choose(other);
    expect(context.sinkId).toBe(hall.id);
    expect(h.dataset['sinkId']).toBe(hall.id);
    expect(h.dataset['output']).toBe('missing');
    await vi.advanceTimersByTimeAsync(500);
    expect(context.sinkId).toBe(other.id);
    expect(h.dataset['sinkId']).toBe(other.id);
    expect(h.dataset['output']).toBe('chosen');
  });

  it.each([hall.id, 'placeholder-renamed-hall'])(
    'keeps a held non-default choice selectable after enumeration omits %s, and accepts an explicit default override',
    async (id) => {
      const context = new HallContext();
      const h = await setup(context);
      const connected = { ...hall, id };
      h.enumerate.mockResolvedValue([listed(connected)]);
      await h.play();
      await h.choose(hall);
      expect(context.sinkId).toBe(id);
      h.enumerate.mockResolvedValue([]);
      await h.changed();
      expect(h.report).toHaveBeenLastCalledWith([connected], 'chosen');
      expect(context.sinkId).toBe(id);
      // SoundOutput resolves the selected id by label; this report must retain a matching option.
      const devices = h.report.mock.calls.at(-1)?.[0] ?? [];
      expect(devices.find((device) => device.label === hall.label)?.id).toBe(id);
      await h.choose(null);
      expect(context.sinkId).toBe('');
      expect(h.dataset['output']).toBe('default');
      await vi.advanceTimersByTimeAsync(3000);
      expect(context.sinkId).toBe('');
      expect(h.report).toHaveBeenLastCalledWith([], 'default');
    },
  );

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

  it('leaves a healthy clock alone, and does not restart a context after the sound is cleared', async () => {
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

  it('rests the way out 30 s after the last sound, not before, and runs it again for the next (alpha.31)', async () => {
    const context = new HallContext();
    const h = await setup(context);
    await h.choose(hall);
    const { useEngine } = await import('../engine/engine-store');
    const cleared = async () => {
      const view = { ...useEngine.getState(), state: null, rev: 2 };
      vi.mocked(useEngine.subscribe).mock.calls.at(-1)?.[0](view, view);
      await vi.advanceTimersByTimeAsync(0);
    };
    await h.play();
    await vi.advanceTimersByTimeAsync(60_000);
    await cleared();
    await vi.advanceTimersByTimeAsync(29_000);
    // A sound within the 30 s: the way out ran on, and its 30 s are counted afresh after it.
    await h.play();
    await vi.advanceTimersByTimeAsync(5000);
    await cleared();
    await vi.advanceTimersByTimeAsync(29_000);
    expect(context.suspend).not.toHaveBeenCalled();
    context.resume.mockClear();
    await vi.advanceTimersByTimeAsync(60_000);
    // Rested once, and left at rest: its own word that it stopped is no fault to put right.
    expect(context.suspend).toHaveBeenCalledTimes(1);
    expect(context.resume).not.toHaveBeenCalled();
    expect(context.state).toBe('suspended');
    await h.play();
    expect(context.resume).toHaveBeenCalledTimes(1);
    expect(context.state).toBe('running');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(context.suspend).toHaveBeenCalledTimes(1);
  });

  it('keeps the output after a failed enumeration and retries without another devicechange', async () => {
    const h = await setup();
    await h.choose(hall);
    h.enumerate.mockRejectedValueOnce(new Error('temporary device list failure'));
    await h.changed();
    expect(h.dataset['sinkId']).toBe(hall.id);
    await vi.advanceTimersByTimeAsync(1000);
    expect(h.enumerate.mock.calls.length).toBeGreaterThan(3);
    expect(h.dataset['output']).toBe('chosen');
  });

  it('does not extend the missing-device hold when more devicechange events arrive', async () => {
    const h = await setup();
    await h.choose(hall);
    h.enumerate.mockResolvedValue([]);
    await h.changed();
    await vi.advanceTimersByTimeAsync(900);
    await h.changed();
    await vi.advanceTimersByTimeAsync(900);
    await h.changed();
    await vi.advanceTimersByTimeAsync(300);
    expect(h.dataset['sinkId']).toBe('');
    expect(h.dataset['output']).toBe('missing');
  });

  it('finishes a slow real output switch before applying the operator’s newer choice', async () => {
    const context = new HallContext();
    const h = await setup(context);
    await h.choose(hall);
    await h.play();
    h.enumerate.mockResolvedValue([listed(hall), listed(other)]);
    context.setSinkId.mockClear();
    let finish: (() => void) | undefined;
    context.setSinkId.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    await h.choose(other);
    await h.choose(null);
    expect(context.setSinkId.mock.calls).toEqual([[other.id]]);
    finish?.();
    await vi.advanceTimersByTimeAsync(0);
    expect(context.setSinkId.mock.calls).toEqual([[other.id], ['']]);
    expect(h.dataset['sinkId']).toBe('');
    expect(h.dataset['output']).toBe('default');
  });

  it('does not apply duplicate native moves queued while the first move is pending', async () => {
    const context = new HallContext();
    const h = await setup(context);
    await h.play();
    context.setSinkId.mockClear();
    let finish: (() => void) | undefined;
    context.setSinkId.mockImplementationOnce(
      (id) =>
        new Promise<void>((resolve) => {
          finish = () => {
            context.sinkId = id;
            resolve();
          };
        }),
    );
    await h.choose(hall);
    await h.changed();
    await h.changed();
    finish?.();
    await vi.advanceTimersByTimeAsync(0);
    expect(context.sinkId).toBe(hall.id);
    expect(context.setSinkId.mock.calls).toEqual([[hall.id]]);
    expect(h.dataset['output']).toBe('chosen');
  });

  it('does not recover a frozen clock when the only player is paused, muted, held, or at zero volume', async () => {
    const context = new HallContext();
    const h = await setup(context);
    await h.choose(hall);
    await h.play();
    h.element.paused = true;
    context.stopped = true;
    await vi.advanceTimersByTimeAsync(1000);
    h.element.paused = false;
    h.element.muted = true;
    await vi.advanceTimersByTimeAsync(1000);
    h.element.muted = false;
    h.element.volume = 0;
    await vi.advanceTimersByTimeAsync(1000);
    h.element.volume = 1;
    h.element.playbackRate = 0;
    await vi.advanceTimersByTimeAsync(1000);
    expect(context.suspend).not.toHaveBeenCalled();
  });

  it('does not restart the graph for an intentionally silent prepared cue', async () => {
    const context = new HallContext();
    const h = await setup(context);
    await h.choose(hall);
    await h.play(true);
    context.stopped = true;
    await vi.advanceTimersByTimeAsync(1000);
    expect(context.suspend).not.toHaveBeenCalled();
  });
});
