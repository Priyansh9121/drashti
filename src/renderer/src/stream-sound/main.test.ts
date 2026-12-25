import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { RenderErrorReport } from '../../../shared/help/render-errors';
import type { ProgramContext } from '../../../shared/stream/stream';

const h = vi.hoisted(() => ({
  delay: vi.fn(),
  own: vi.fn(),
  input: vi.fn(() => Promise.resolve()),
  level: vi.fn(() => -100),
  pair: vi.fn(),
  stop: vi.fn(),
  recording: vi.fn<(port: unknown, track: () => unknown, graph: () => unknown) => void>(),
  list: vi.fn(() => Promise.resolve()),
  connected: vi.fn(),
  awake: vi.fn<(on: boolean) => void>(),
  state: { context: null as ProgramContext | null, sound: 'on' },
  engineListener: null as ((view: { state: unknown; rev: number }) => void) | null,
}));
vi.mock('../program/sound', () => ({
  StreamSound: class {
    ctx = { state: 'running' };
    setDelay = h.delay;
    setOwnSound = h.own;
    useInput = h.input;
    level = h.level;
    track = () => 'generated mix track';
    recordingTrack = () => 'generated raw input';
    recordingGraph = () => 'generated raw graph';
    keepOutputAwake = h.awake;
  },
}));
vi.mock('../program/encoder-audio', () => ({
  EncoderAudio: class {
    pair = h.pair;
    stop = h.stop;
  },
}));
vi.mock('../program/recording-input', () => ({ recordingPort: h.recording }));
vi.mock('../program/camera', () => ({ listDevices: h.list }));
vi.mock('../program/program-store', () => ({
  useProgram: {
    getState: () => h.state,
    setState: (next: Partial<typeof h.state>) => Object.assign(h.state, next),
  },
}));
vi.mock('../engine/engine-store', () => ({
  connectEngine: h.connected,
  useEngine: {
    getState: () => ({ state: null }),
    subscribe: (listener: typeof h.engineListener) => {
      h.engineListener = listener;
    },
  },
}));
vi.mock('../render/timer/clock', () => ({ holdClock: vi.fn() }));
vi.mock('../render/video/media-attempts', () => ({ watchGpuRestarts: vi.fn() }));

// The page's level meter ticks for as long as the page lives: no tick may come after its test.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setInterval'] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetModules();
  vi.clearAllMocks();
});

it('keeps the input, delay, raw captions tap, native encoder and four-reading peak meter together on the sound page', async () => {
  vi.useFakeTimers();
  const started = Date.now();
  let devicesReady = (): void => undefined;
  h.list.mockReturnValueOnce(
    new Promise<void>((resolve) => {
      devicesReady = resolve;
    }),
  );
  const context = {
    sound: { id: 'generated', label: 'Generated input' },
    soundDelayMs: 250,
    mixOwnSound: true,
    capturing: true,
  } as ProgramContext;
  let contextChanged = (_next: ProgramContext): void => undefined;
  const page = Object.assign(new EventTarget(), {
    drashti: {
      output: { onTestClock: vi.fn() },
      stream: {
        page: {
          onContext: (listener: typeof contextChanged) => {
            contextChanged = listener;
          },
          context: () => Promise.resolve(context),
        },
      },
    },
  });
  vi.stubGlobal('window', page);
  vi.stubGlobal('navigator', { mediaDevices: new EventTarget() });
  const dataset = { bands: '-30,-40' } as Record<string, string>;
  vi.stubGlobal('document', { body: { dataset } });
  await import('./main');
  expect(h.input).not.toHaveBeenCalled();
  devicesReady();
  await vi.waitFor(() => expect(h.input).toHaveBeenCalledWith(context.sound));
  expect(h.delay).toHaveBeenCalledWith(250);
  expect(h.own).toHaveBeenCalledWith(true, null);
  expect(h.connected).toHaveBeenCalledWith('silent');
  const deliver = (role: string, port: unknown) => {
    const event = new Event('message');
    Object.defineProperties(event, {
      source: { value: page },
      data: { value: { drashtiStreamPort: role } },
      ports: { value: [port] },
    });
    page.dispatchEvent(event);
  };
  const native = { close: vi.fn() };
  deliver('encoder-audio', native);
  expect(h.pair).toHaveBeenCalledWith(native, 'generated mix track');
  const raw = { close: vi.fn(), start: vi.fn() };
  deliver('recording-input', raw);
  expect(h.recording).toHaveBeenCalledWith(raw, expect.any(Function), expect.any(Function));
  const meter = { close: vi.fn(), start: vi.fn(), postMessage: vi.fn() };
  deliver('sound-meter', meter);
  // Start a fresh four-reading window, avoiding any readings while the saved input was awaiting devices.
  await vi.advanceTimersByTimeAsync(100 - ((Date.now() - started) % 100));
  meter.postMessage.mockClear();
  h.level.mockReturnValueOnce(-20).mockReturnValueOnce(-5).mockReturnValueOnce(-10).mockReturnValueOnce(-30);
  await vi.advanceTimersByTimeAsync(100);
  expect(meter.postMessage).toHaveBeenCalledTimes(1);
  expect(meter.postMessage).toHaveBeenLastCalledWith({
    db: -5,
    audio: 'running',
    bands: '-30,-40',
    sound: 'on',
  });
  h.engineListener?.({ state: null, rev: 7 });
  expect(dataset['rev']).toBe('7');
  contextChanged({ ...context, capturing: false, sound: null });
  await vi.waitFor(() => expect(h.input).toHaveBeenLastCalledWith(null));
  expect(h.stop).toHaveBeenCalledOnce();
});

it("keeps the mix's output awake only while its sound is in use or a cue waits (the lead, a22-cue)", async () => {
  const context = {
    sound: { id: 'generated', label: 'Generated input' },
    soundDelayMs: 0,
    mixOwnSound: false,
    capturing: false,
  } as ProgramContext;
  let contextChanged = (_next: ProgramContext): void => undefined;
  const page = Object.assign(new EventTarget(), {
    drashti: {
      output: { onTestClock: vi.fn() },
      stream: {
        page: {
          onContext: (listener: typeof contextChanged) => {
            contextChanged = listener;
          },
          context: () => Promise.resolve(context),
        },
      },
    },
  });
  vi.stubGlobal('window', page);
  vi.stubGlobal('navigator', { mediaDevices: new EventTarget() });
  vi.stubGlobal('document', { body: { dataset: {} } });
  await import('./main');
  // Open for its preview alone: asleep.
  await vi.waitFor(() => expect(h.awake).toHaveBeenLastCalledWith(false));
  contextChanged({ ...context, soundInUse: true });
  expect(h.awake).toHaveBeenLastCalledWith(true);
  contextChanged({ ...context, soundInUse: false });
  expect(h.awake).toHaveBeenLastCalledWith(false);
  // A cue waits (its Go can come at any moment): awake; taken down: asleep again.
  h.engineListener?.({ state: { videoCue: { id: 'generated cue' } }, rev: 2 });
  expect(h.awake).toHaveBeenLastCalledWith(true);
  h.engineListener?.({ state: { videoCue: null }, rev: 3 });
  expect(h.awake).toHaveBeenLastCalledWith(false);
});

// It has no React root to catch them: its own faults go to the log as the other screens' pages' render errors
// do, through app.renderError (n-review-s60-avfade.md N1, the lead's N11).
it('sends its uncaught errors and rejections to the log', async () => {
  const renderError = vi.fn<(report: RenderErrorReport) => Promise<null>>(() => Promise.resolve(null));
  const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const page = Object.assign(new EventTarget(), {
    drashti: {
      app: { renderError },
      output: { onTestClock: vi.fn() },
      stream: { page: { onContext: vi.fn(), context: () => Promise.resolve(null) } },
    },
  });
  vi.stubGlobal('window', page);
  vi.stubGlobal('navigator', { mediaDevices: new EventTarget() });
  vi.stubGlobal('document', { body: { dataset: {} } });
  await import('./main');
  const fire = (type: string, fields: object) => page.dispatchEvent(Object.assign(new Event(type), fields));
  const thrown = new Error('generated fault in the mix');
  fire('error', { error: thrown, message: `Uncaught ${String(thrown)}` });
  // A script's error that says no more than its message.
  fire('error', { error: null, message: 'Script error.' });
  fire('unhandledrejection', { reason: new TypeError('generated rejection') });
  const report = (message: string, stack: unknown) => ({
    where: 'stream’s sound page',
    kind: 'uncaught',
    message,
    stack,
    componentStack: null,
  });
  expect(renderError.mock.calls.map(([sent]) => sent)).toEqual([
    report('Error: generated fault in the mix', expect.stringContaining('generated fault in the mix')),
    report('Script error.', null),
    report('TypeError: generated rejection', expect.stringContaining('generated rejection')),
  ]);
  expect(quiet).toHaveBeenCalledTimes(3);
  quiet.mockRestore();
});
