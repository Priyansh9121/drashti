import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  capabilityChipChanged,
  capabilityNow,
  effectsChip,
  followCapability,
  forgetWebglReading,
  KEPT_WEBGL,
  markCapability,
  maxEffectsAllowed,
  webglReading,
} from './capability';
import { MAX_EFFECT_POWER_PREFERENCE } from '../../../../shared/screens/capability-profile';
import { setDrawsWithoutChip } from '../lower-third/chipless';
import {
  createOutputEffectSession,
  type OutputEffectBackend,
} from '../transition/big-moments/output-effect-session';

/*
 * The one capability detector on a page (sc-plow), with a stand-in <html> and WebGL: what Main said (data-perf-mode),
 * Chromium's chip, and the renderer a one-pixel context names.
 */

const RENDERERS = {
  irisPlus: 'ANGLE (Intel Inc., Intel(R) Iris(TM) Plus Graphics 655, OpenGL 4.1)',
  uhd630: 'ANGLE (Intel, ANGLE Metal Renderer: Intel(R) UHD Graphics 630, Unspecified Version)',
  m1: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M1, Unspecified Version)',
  swiftShader: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)',
};

interface Page {
  dataset: Record<string, string | undefined>;
  /** Each context asked for: whether it was the strict one (failIfMajorPerformanceCaveat). */
  asked: boolean[];
  /** Each context's power preference. */
  preferences: (string | undefined)[];
  lost: number;
}

/**
 * A page: Main's word, its chip, and its WebGL: `strict` the renderer a strict context names (null: refused),
 * `plain` a plain one's.
 */
function page(o: {
  mode?: string;
  chip?: string;
  /** Main's word on the GPU Chromium draws with (data-perf-gpu). */
  gpu?: string;
  strict?: string | null;
  plain?: string | null;
  cores?: number;
  memory?: number;
  /** Its user agent, which names this Drashti. */
  agent?: string;
}): Page {
  const dataset: Record<string, string | undefined> = {};
  if (o.mode !== undefined) dataset['perfMode'] = o.mode;
  if (o.chip !== undefined) dataset['chip'] = o.chip;
  if (o.gpu !== undefined) dataset['perfGpu'] = o.gpu;
  const state: Page = { dataset, asked: [], preferences: [], lost: 0 };
  const gl = (renderer: string) => ({
    getExtension(name: string) {
      if (name === 'WEBGL_debug_renderer_info')
        return { UNMASKED_RENDERER_WEBGL: 1, UNMASKED_VENDOR_WEBGL: 2 };
      if (name === 'WEBGL_lose_context')
        return {
          loseContext() {
            state.lost++;
          },
        };
      return null;
    },
    getParameter: (p: number) => (p === 1 ? renderer : p === 2 ? 'Google Inc.' : null),
  });
  vi.stubGlobal('document', {
    documentElement: { dataset },
    createElement: () => ({
      width: 0,
      height: 0,
      getContext(
        _kind: string,
        options?: { failIfMajorPerformanceCaveat?: boolean; powerPreference?: string },
      ) {
        const strict = options?.failIfMajorPerformanceCaveat === true;
        state.asked.push(strict);
        state.preferences.push(options?.powerPreference);
        const renderer = strict ? o.strict : o.plain;
        return renderer === null || renderer === undefined ? null : gl(renderer);
      },
    }),
  });
  vi.stubGlobal('navigator', {
    hardwareConcurrency: o.cores ?? 10,
    deviceMemory: o.memory ?? 8,
    userAgent: o.agent ?? 'Drashti/31',
  });
  return state;
}

beforeEach(() => {
  forgetWebglReading();
  setDrawsWithoutChip(false);
});
afterEach(() => {
  vi.unstubAllGlobals();
  forgetWebglReading();
  setDrawsWithoutChip(false);
});

describe('a page Main said nothing to, or pinned', () => {
  it('draws as before: capable, no WebGL context made, nothing marked', () => {
    const p = page({ strict: RENDERERS.swiftShader, plain: RENDERERS.swiftShader, cores: 2 });
    expect(capabilityNow()).toEqual({ profile: 'capable', why: 'unsaid' });
    expect(maxEffectsAllowed()).toBe(true);
    expect(effectsChip()).toBe(true);
    expect(markCapability()).toBeNull();
    expect(p.dataset['perf']).toBeUndefined();
    expect(p.asked).toEqual([]);
  });

  it('pinned capable draws as before on any computer, and never reads WebGL', () => {
    const p = page({ mode: 'capable', chip: 'yes', strict: RENDERERS.uhd630, cores: 2, memory: 2 });
    expect(markCapability()).toBe('capable');
    expect(p.dataset['perf']).toBe('capable');
    expect(p.dataset['perfWhy']).toBe('pinned');
    expect(maxEffectsAllowed()).toBe(true);
    expect(p.asked).toEqual([]);
  });

  it('pinned light plays every Max effect as its Pro version', () => {
    const p = page({ mode: 'light', chip: 'yes', strict: RENDERERS.m1 });
    expect(maxEffectsAllowed()).toBe(false);
    expect(effectsChip()).toBe(false);
    expect(p.asked).toEqual([]);
  });

  it('without a document at all (a unit test, the server), as before', () => {
    expect(capabilityNow().profile).toBe('capable');
    expect(effectsChip()).toBe(true);
    expect(webglReading()).toBeNull();
  });
});

describe('an auto page reads this computer', () => {
  it('Apple M1: capable, from one strict context, read once and released', () => {
    const p = page({ mode: 'auto', chip: 'yes', strict: RENDERERS.m1, cores: 8 });
    expect(markCapability()).toBe('capable');
    expect(p.dataset['perfWhy']).toBe('apple');
    expect(effectsChip()).toBe(true);
    expect(maxEffectsAllowed()).toBe(true);
    expect(p.asked).toEqual([true]);
    expect(p.lost).toBe(1);
  });

  it('Intel Iris and Intel UHD 630: light', () => {
    for (const renderer of [RENDERERS.irisPlus, RENDERERS.uhd630]) {
      forgetWebglReading();
      const p = page({ mode: 'auto', chip: 'yes', strict: renderer });
      expect(markCapability(), renderer).toBe('light');
      expect(p.dataset['perfWhy']).toBe('intel-graphics');
      expect(effectsChip()).toBe(false);
    }
  });

  it('SwiftShader: the strict context refused, the plain one names it: minimal', () => {
    const p = page({ mode: 'auto', chip: 'yes', strict: null, plain: RENDERERS.swiftShader });
    expect(markCapability()).toBe('minimal');
    expect(p.dataset['perfWhy']).toBe('webgl-caveat software-webgl');
    expect(webglReading()).toEqual({ renderer: RENDERERS.swiftShader, vendor: 'Google Inc.', caveat: true });
    expect(p.asked).toEqual([true, false]);
    expect(p.lost).toBe(1);
  });

  it('no graphics chip, as Drashti’s own windows are told (data-chip) and as a screen is (its context): minimal', () => {
    const own = page({ mode: 'auto', chip: 'no', strict: RENDERERS.m1 });
    expect(markCapability()).toBe('minimal');
    expect(own.dataset['perfWhy']).toBe('no-chip');
    forgetWebglReading();
    const screen = page({ mode: 'auto', strict: RENDERERS.m1 });
    expect(markCapability()).toBe('capable');
    setDrawsWithoutChip(true);
    expect(markCapability()).toBe('minimal');
    expect(screen.dataset['perf']).toBe('minimal');
  });

  it('a screen told about its chip before it has read its profile reads nothing then: its first frames never wait', () => {
    const p = page({ mode: 'auto', strict: RENDERERS.m1 });
    setDrawsWithoutChip(true);
    capabilityChipChanged();
    expect(p.asked).toEqual([]);
    expect(p.dataset['perf']).toBeUndefined();
    expect(markCapability()).toBe('minimal');
    setDrawsWithoutChip(false);
    capabilityChipChanged();
    expect(p.dataset['perf']).toBe('capable');
  });

  it('a two-core PC with a good chip: light', () => {
    page({ mode: 'auto', chip: 'yes', strict: RENDERERS.m1, cores: 2 });
    expect(capabilityNow()).toEqual({ profile: 'light', why: 'few-cores' });
  });

  it('no WebGL at all teaches nothing: it never makes a computer weaker', () => {
    const p = page({ mode: 'auto', chip: 'unknown', strict: null, plain: null });
    expect(capabilityNow().profile).toBe('capable');
    expect(webglReading()).toBeNull();
    expect(p.asked).toEqual([true, false]);
  });

  it('follows Chromium’s word on its chip, read once idle', () => {
    vi.useFakeTimers();
    try {
      const observers: (() => void)[] = [];
      vi.stubGlobal(
        'MutationObserver',
        vi.fn(function Observer(seen: () => void) {
          observers.push(seen);
          return { observe: () => undefined, disconnect: () => undefined };
        }),
      );
      const p = page({ mode: 'auto', chip: 'unknown', strict: RENDERERS.m1 });
      const stop = followCapability();
      expect(p.dataset['perf']).toBeUndefined();
      expect(p.asked).toEqual([]);
      vi.runAllTimers();
      expect(p.dataset['perf']).toBe('capable');
      p.dataset['chip'] = 'no';
      for (const seen of observers) seen();
      expect(p.dataset['perf']).toBe('minimal');
      stop();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('one window’s WebGL answer does for the others (alpha.31)', () => {
  let store: Map<string, string>;
  /** Another window opened: a page of its own on the same computer, with the same store. */
  const opened = (o: Parameters<typeof page>[0]): Page => {
    forgetWebglReading();
    return page({ mode: 'auto', chip: 'yes', strict: RENDERERS.uhd630, ...o });
  };
  beforeEach(() => {
    store = new Map();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => store.set(key, value),
      },
    });
  });

  it('the first asks; a window opened later takes its answer and makes no context', () => {
    expect(opened({}).asked).toEqual([]);
    expect(markCapability()).toBe('light');
    for (const gpu of [undefined, 'unknown', 'intel-integrated']) {
      const later = opened(gpu === undefined ? {} : { gpu });
      expect(markCapability(), gpu).toBe('light');
      expect(later.dataset['perfWhy']).toBe('intel-graphics');
      expect(later.asked, gpu).toEqual([]);
    }
  });

  it('asked before Chromium had said how it draws, it holds once Chromium has', () => {
    opened({ chip: 'unknown' });
    markCapability();
    const later = opened({});
    expect(markCapability()).toBe('light');
    expect(later.asked).toEqual([]);
  });

  it('another Drashti’s, another chip’s, or none that can be read: the window asks itself', () => {
    const asksItself = (o: Parameters<typeof page>[0], why: string) => {
      const later = opened({ strict: RENDERERS.m1, ...o });
      markCapability();
      expect(later.asked, why).toEqual([true]);
    };
    const keep = (o: Parameters<typeof page>[0]) => {
      store.clear();
      opened(o);
      markCapability();
    };
    keep({});
    asksItself({ agent: 'Drashti/32' }, 'another version');
    keep({});
    asksItself({ gpu: 'apple' }, 'another GPU');
    keep({});
    asksItself({ chip: 'no' }, 'no chip any more');
    keep({ chip: 'no' });
    asksItself({}, 'a chip where there was none');
    for (const kept of ['null', '7', '{"renderer":"x"}', 'not JSON']) {
      store.set(`drashti.ui.${KEPT_WEBGL}`, kept);
      asksItself({}, kept);
    }
  });

  it('a pinned window neither takes nor leaves one; a screen never opens the store', () => {
    opened({ mode: 'capable' });
    expect(markCapability()).toBe('capable');
    expect(store.size).toBe(0);
    opened({});
    markCapability();
    expect(store.size).toBe(1);
    opened({ mode: 'capable' });
    expect(markCapability()).toBe('capable');
    vi.stubGlobal('window', {
      get localStorage(): never {
        throw new Error('A screen waited for the store');
      },
    });
    const read = vi.spyOn(window, 'localStorage', 'get');
    forgetWebglReading();
    const screen = page({ mode: 'auto', strict: RENDERERS.m1 });
    expect(markCapability()).toBe('capable');
    expect(screen.asked).toEqual([true]);
    expect(read).not.toHaveBeenCalled();
  });
});

describe('the one output-effect session (every Max GPU effect)', () => {
  const canvas = () =>
    ({
      ownerDocument: {},
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }) as unknown as HTMLCanvasElement;
  const backend = (): OutputEffectBackend => ({ draw: () => true, dispose: () => undefined });

  it('is made on a capable computer, and never on a light or minimal one', () => {
    for (const [mode, renderer, made] of [
      ['capable', RENDERERS.uhd630, true],
      ['auto', RENDERERS.m1, true],
      ['auto', RENDERERS.irisPlus, false],
      ['light', RENDERERS.m1, false],
      ['minimal', RENDERERS.m1, false],
    ] as const) {
      forgetWebglReading();
      page({ mode, chip: 'yes', strict: renderer });
      const factory = vi.fn(backend);
      const session = createOutputEffectSession(
        { canvas: canvas(), scope: 'output', active: true, visible: true, gpu: true },
        factory,
      );
      expect(session !== null, `${mode} ${renderer}`).toBe(made);
      expect(factory).toHaveBeenCalledTimes(made ? 1 : 0);
      session?.dispose();
    }
  });
});

describe('the GPU a Max effect draws on (B011: an Intel Mac with an AMD GPU)', () => {
  it('the probe asks the Max effects’ own power preference, strict and plain alike', () => {
    const p = page({ mode: 'auto', chip: 'yes', strict: null, plain: RENDERERS.uhd630 });
    expect(capabilityNow().profile).toBe('minimal');
    expect(p.asked).toEqual([true, false]);
    expect(p.preferences).toEqual([MAX_EFFECT_POWER_PREFERENCE, MAX_EFFECT_POWER_PREFERENCE]);
  });

  it('WebGL names the GPU: Main’s word changes nothing', () => {
    page({ mode: 'auto', chip: 'yes', gpu: 'discrete', strict: RENDERERS.uhd630 });
    expect(capabilityNow()).toEqual({ profile: 'light', why: 'intel-graphics' });
    forgetWebglReading();
    page({ mode: 'auto', chip: 'yes', gpu: 'intel-integrated', strict: RENDERERS.m1 });
    expect(capabilityNow()).toEqual({ profile: 'capable', why: 'apple' });
  });

  it('one of Drashti’s own windows moves as the GPU that draws it can; its effects go by WebGL’s', () => {
    const own = page({ mode: 'auto', chip: 'yes', strict: RENDERERS.uhd630, cores: 12, memory: 8 });
    expect(markCapability()).toBe('light');
    // Chromium names the AMD GPU after the window was made.
    own.dataset['perfGpu'] = 'discrete';
    expect(markCapability()).toBe('capable');
    expect(own.dataset).toMatchObject({ perf: 'capable', perfWhy: 'discrete' });
    expect(maxEffectsAllowed()).toBe(false);
    // Few cores or an Intel GPU that draws the windows: light, whatever WebGL has.
    forgetWebglReading();
    page({ mode: 'auto', chip: 'yes', gpu: 'discrete', strict: RENDERERS.m1, cores: 2 });
    expect(markCapability()).toBe('light');
    forgetWebglReading();
    page({ mode: 'auto', chip: 'yes', gpu: 'intel-integrated', strict: RENDERERS.m1, cores: 12 });
    expect(markCapability()).toBe('light');
    // A screen has no word of its own on it: WebGL's, as its effects.
    forgetWebglReading();
    page({ mode: 'auto', gpu: 'discrete', strict: RENDERERS.uhd630, cores: 12 });
    expect(markCapability()).toBe('light');
  });

  it('WebGL names none (a masked renderer): Main’s word from Chromium’s GPU info decides', () => {
    page({ mode: 'auto', chip: 'yes', gpu: 'intel-integrated', strict: '' });
    expect(capabilityNow()).toEqual({ profile: 'light', why: 'intel-graphics' });
    expect(maxEffectsAllowed()).toBe(false);
    forgetWebglReading();
    page({ mode: 'auto', chip: 'yes', gpu: 'discrete', strict: '' });
    expect(capabilityNow()).toEqual({ profile: 'capable', why: 'discrete' });
    forgetWebglReading();
    // A word Main never gives is no word.
    page({ mode: 'auto', chip: 'yes', gpu: 'radeon', strict: '' });
    expect(capabilityNow()).toEqual({ profile: 'capable', why: 'unknown' });
  });

  it('a pinned page reads neither', () => {
    const p = page({ mode: 'capable', chip: 'yes', gpu: 'intel-integrated', strict: RENDERERS.uhd630 });
    expect(capabilityNow().profile).toBe('capable');
    expect(p.asked).toEqual([]);
  });
});
