import { createContext, runInContext } from 'node:vm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { refuseCapturesAsDevices } from './capture-guard';

/*
 * The stream's pages are never given a screen, a window, a tab or the computer's sound asked as a device (S28,
 * secfix27; lead 21:47, A; the sound page, lead 09:06): the guard the preload puts in each page's own world. The page's getUserMedia is a stand-in; the guard runs as
 * the page gets it, a serialized copy in a realm of its own, so it can use nothing from outside its own body.
 */

const bridge = vi.hoisted(() => ({ executeInMainWorld: vi.fn(), exposeInMainWorld: vi.fn() }));
vi.mock('electron', () => ({
  contextBridge: bridge,
  ipcRenderer: { on: vi.fn(), sendSync: () => null },
  webUtils: {},
}));

type Older = 'getUserMedia' | 'webkitGetUserMedia';
type LegacyAsk = (
  constraints: unknown,
  success: (stream: string) => void,
  failure: (error: unknown) => void,
) => void;

/** A page's getUserMedia where Chromium has it (on the prototypes), and what each was asked with. */
function page(older: readonly Older[] = []) {
  const asked: unknown[] = [];
  class StandInDevices {
    getUserMedia(constraints: unknown): Promise<string> {
      asked.push(constraints);
      return Promise.resolve('a stream');
    }
  }
  class StandInNavigator {
    readonly standIn = true;
  }
  for (const name of older)
    Object.defineProperty(StandInNavigator.prototype, name, {
      value: ((constraints, success) => {
        asked.push(constraints);
        success('a stream');
      }) satisfies LegacyAsk,
      writable: true,
      enumerable: true,
      configurable: true,
    });
  const scope = {
    Array,
    Object,
    Reflect: {
      apply: Reflect.apply as (target: never, thisArgument: unknown, args: readonly unknown[]) => unknown,
    },
    DOMException,
    queueMicrotask,
    structuredClone: structuredClone as (value: unknown) => unknown,
    MediaDevices: StandInDevices,
    Navigator: StandInNavigator,
  };
  const nav = new StandInNavigator() as Partial<Record<Older, LegacyAsk>>;
  return { asked, scope, devices: new StandInDevices(), nav };
}

/** The guard put in the page as the preload does: serialized, and run in a realm of its own (whose Object is given). */
function install(scope: object): { replaced: string[]; realmObject: ObjectConstructor } {
  const context = createContext({ scope });
  const replaced = runInContext(`(${String(refuseCapturesAsDevices)})(scope)`, context) as string[];
  return { replaced, realmObject: runInContext('Object', context) as ObjectConstructor };
}

/** What an ask gets: "given", or the name of its refusal. */
const outcome = (asked: Promise<unknown>): Promise<unknown> =>
  asked.then(
    () => 'given',
    (error: unknown) => (error as { name?: unknown }).name,
  );

/** Every prototype in a copy: none, when the guard made it. */
const prototypes = (value: unknown): unknown[] =>
  typeof value === 'object' && value !== null
    ? [Object.getPrototypeOf(value), ...Object.values(value).flatMap(prototypes)]
    : [];

const SCREEN = { video: { mandatory: { chromeMediaSource: 'desktop' } } };
const CAMERA = { video: { deviceId: { exact: 'placeholder-camera' } } };

describe('the stream’s picture page is never given a screen, a window or a tab asked as a device (S28 A)', () => {
  it('each screen, window, tab or computer’s sound asked as a device is refused, and the page’s getUserMedia is never asked', async () => {
    const p = page();
    install(p.scope);
    const asks: [string, unknown][] = [
      ['a screen', SCREEN],
      ['a window by its id', { video: { mandatory: { chromeMediaSourceId: 'window:placeholder' } } }],
      ['a tab, named at the top of video', { video: { chromeMediaSource: 'tab' } }],
      ['the computer’s sound', { audio: { mandatory: { chromeMediaSource: 'desktop' } }, video: false }],
      [
        'a screen deep in the ask',
        { video: { width: { ideal: 1280 }, mandatory: { more: { chromeMediaSourceId: 'x' } } } },
      ],
    ];
    for (const [what, ask] of asks)
      expect(await outcome(p.devices.getUserMedia(ask)), what).toBe('NotAllowedError');
    expect(p.asked, 'the page’s getUserMedia is never asked').toEqual([]);
  });

  it('the camera and the microphone are asked as copies, with no prototype anywhere in them', async () => {
    const p = page();
    install(p.scope);
    const camera = {
      video: { ...CAMERA.video, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } },
      audio: false,
    };
    const microphone = {
      audio: {
        deviceId: { exact: 'placeholder-microphone' },
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        channelCount: { ideal: 2 },
        sampleRate: { ideal: 48000 },
      },
      video: false,
    };
    expect(await outcome(p.devices.getUserMedia(camera))).toBe('given');
    expect(await outcome(p.devices.getUserMedia(microphone))).toBe('given');
    expect(p.asked, 'each asked as it was').toEqual([camera, microphone]);
    expect(p.asked[0], 'a copy').not.toBe(camera);
    for (const copy of p.asked)
      expect(new Set(prototypes(copy)), 'no prototype, so nothing inherited is read').toEqual(
        new Set([null]),
      );
  });

  it('a chromeMediaSource the page put on Object.prototype never reaches the page’s getUserMedia', async () => {
    const p = page();
    const { realmObject } = install(p.scope);
    let reads = 0;
    // The page's scripts pollute Object.prototype: here, the tests' realm and the guard's.
    const polluted = [Object.prototype, realmObject.prototype];
    for (const proto of polluted)
      Object.defineProperty(proto, 'chromeMediaSource', {
        get: () => {
          reads++;
          return 'desktop';
        },
        configurable: true,
      });
    try {
      const ask = { video: { ...CAMERA.video, mandatory: {} } };
      expect(await outcome(p.devices.getUserMedia(ask))).toBe('given');
      const copy = p.asked[0] as { video: { mandatory: Record<string, unknown> } };
      expect(reads, 'the guard reads nothing inherited').toBe(0);
      expect(
        copy.video.mandatory['chromeMediaSource'],
        'what Chromium would read: no source',
      ).toBeUndefined();
    } finally {
      for (const proto of polluted) Reflect.deleteProperty(proto, 'chromeMediaSource');
    }
  });

  it('an ask with a getter is read once: what it answered first is what is checked and asked', async () => {
    const p = page();
    install(p.scope);
    let reads = 0;
    const cameraFirst = {
      get video() {
        reads++;
        return reads === 1 ? CAMERA.video : SCREEN.video;
      },
    };
    expect(await outcome(p.devices.getUserMedia(cameraFirst))).toBe('given');
    expect(reads, 'read once').toBe(1);
    expect(p.asked).toEqual([CAMERA]);
    let screenReads = 0;
    const screenFirst = {
      get video() {
        screenReads++;
        return screenReads === 1 ? SCREEN.video : CAMERA.video;
      },
    };
    expect(await outcome(p.devices.getUserMedia(screenFirst))).toBe('NotAllowedError');
    expect(p.asked).toHaveLength(1);
  });

  it('an ask that holds a list, is deeper than any of Drashti’s, or cannot be copied is refused', async () => {
    const p = page();
    install(p.scope);
    const deep: Record<string, unknown> = {};
    let at = deep;
    for (let i = 0; i < 10; i++) {
      const next: Record<string, unknown> = {};
      at['more'] = next;
      at = next;
    }
    const asks: [string, unknown][] = [
      ['a list of devices', { video: { deviceId: { exact: ['placeholder-a', 'placeholder-b'] } } }],
      ['a list of constraint sets', { video: { advanced: [{ width: 1280 }] } }],
      ['deeper than any ask of Drashti’s', { video: deep }],
      [
        'an ask that cannot be copied (a function in it)',
        { video: { deviceId: () => 'placeholder-camera' } },
      ],
    ];
    for (const [what, ask] of asks)
      expect(await outcome(p.devices.getUserMedia(ask)), what).toBe('NotAllowedError');
    expect(p.asked).toEqual([]);
  });

  it('the guard cannot be written over or redefined, and built-ins the page changes later change nothing', async () => {
    const p = page();
    install(p.scope);
    const proto = p.scope.MediaDevices.prototype as unknown as Record<string, unknown>;
    const guard = proto['getUserMedia'];
    expect(Object.getOwnPropertyDescriptor(proto, 'getUserMedia')).toMatchObject({
      writable: false,
      configurable: false,
    });
    expect(() => {
      proto['getUserMedia'] = () => 'placeholder';
    }).toThrow(TypeError);
    expect(() => Object.defineProperty(proto, 'getUserMedia', { value: () => 'placeholder' })).toThrow(
      TypeError,
    );
    expect(proto['getUserMedia']).toBe(guard);
    // The page's scripts change what the guard used, after it was set.
    p.scope.structuredClone = () => CAMERA;
    p.scope.Reflect.apply = () => Promise.resolve('placeholder-taken');
    expect(await outcome(p.devices.getUserMedia(SCREEN)), 'still refused').toBe('NotAllowedError');
    expect(await p.devices.getUserMedia(CAMERA), 'still the page’s own').toBe('a stream');
    expect(p.asked).toEqual([CAMERA]);
  });

  it('navigator’s older getUserMedia and webkitGetUserMedia, where the page has them, refuse the same and pass the rest on', async () => {
    const p = page(['getUserMedia', 'webkitGetUserMedia']);
    expect(install(p.scope).replaced).toEqual([
      'MediaDevices.getUserMedia',
      'Navigator.getUserMedia',
      'Navigator.webkitGetUserMedia',
    ]);
    for (const name of ['getUserMedia', 'webkitGetUserMedia'] as const) {
      const ask = p.nav[name];
      if (!ask) throw new Error(`no ${name}`);
      const success = vi.fn();
      const failure = vi.fn();
      ask.call(p.nav, SCREEN, success, failure);
      await Promise.resolve();
      expect(success, `${name}: a screen is not given`).not.toHaveBeenCalled();
      expect(failure, `${name}: it is refused`).toHaveBeenCalledOnce();
      expect((failure.mock.calls[0]?.[0] as { name?: unknown }).name).toBe('NotAllowedError');
      ask.call(p.nav, CAMERA, success, failure);
      expect(success, `${name}: the camera is`).toHaveBeenCalledWith('a stream');
    }
    expect(p.asked).toEqual([CAMERA, CAMERA]);
    expect(install(page().scope).replaced, 'a page without them').toEqual(['MediaDevices.getUserMedia']);
  });
});

describe('the preload sets the guard on the stream’s two pages alone, its picture and its sound (S28 A; lead 09:06)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    bridge.executeInMainWorld.mockClear();
  });

  it.each([
    ['stream.html', true],
    ['stream-sound.html', true],
    ['output.html', false],
    ['zoom.html', false],
  ])('%s: set %s', async (file, set) => {
    vi.resetModules();
    vi.stubGlobal('location', { href: `http://localhost/${file}` });
    await import('./index');
    const { refuseCapturesAsDevices: guard } = await import('./capture-guard');
    expect(bridge.executeInMainWorld.mock.calls).toEqual(set ? [[{ func: guard }]] : []);
  });
});

describe('the stream’s sound page: its own microphone passes, the computer’s sound asked as a device does not (S28 A, lead 09:06)', () => {
  it('the sound page’s own ask, its microphone by deviceId as program/sound.ts makes it, is asked unchanged', async () => {
    const p = page();
    install(p.scope);
    const own = {
      audio: {
        deviceId: { exact: 'placeholder-microphone' },
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        channelCount: { ideal: 2 },
        // STREAM_SAMPLE_RATE (program/sound.ts)
        sampleRate: { ideal: 48_000 },
      },
      video: false,
    };
    expect(await outcome(p.devices.getUserMedia(own)), 'its microphone').toBe('given');
    expect(p.asked, 'asked once, as it was').toEqual([own]);
    expect(p.asked[0], 'a copy').not.toBe(own);
  });

  it('the computer’s sound or a tab’s, asked as a device, is refused in the page, the older ways too, and the page’s own getUserMedia is never asked', async () => {
    const p = page(['getUserMedia', 'webkitGetUserMedia']);
    install(p.scope);
    const desktop = { audio: { mandatory: { chromeMediaSource: 'desktop' } } };
    const asks: [string, unknown][] = [
      ['the computer’s sound', desktop],
      ['the computer’s sound, no picture', { ...desktop, video: false }],
      ['a tab’s sound', { audio: { mandatory: { chromeMediaSource: 'tab' } } }],
    ];
    for (const [what, ask] of asks)
      expect(await outcome(p.devices.getUserMedia(ask)), what).toBe('NotAllowedError');
    for (const name of ['getUserMedia', 'webkitGetUserMedia'] as const) {
      const ask = p.nav[name];
      if (!ask) throw new Error(`no ${name}`);
      const success = vi.fn();
      const failure = vi.fn();
      ask.call(p.nav, desktop, success, failure);
      await Promise.resolve();
      expect(success, `${name}: the computer’s sound is not given`).not.toHaveBeenCalled();
      expect((failure.mock.calls[0]?.[0] as { name?: unknown } | undefined)?.name, name).toBe(
        'NotAllowedError',
      );
    }
    expect(p.asked, 'the page’s own getUserMedia is never asked').toEqual([]);
  });
});
