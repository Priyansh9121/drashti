import { describe, expect, it } from 'vitest';
import {
  gpuKindOf,
  maxDrawsOn,
  performanceArg,
  performanceModeFor,
  performanceModeFrom,
  profileFor,
  readCapability,
  type CapabilityInputs,
  type WebGlReading,
} from './capability-profile';

/** WebGL's unmasked renderer and vendor, as Chromium (through ANGLE) names them on each kind of computer. */
const GL = {
  irisPlus655Mac: {
    renderer: 'ANGLE (Intel Inc., Intel(R) Iris(TM) Plus Graphics 655, OpenGL 4.1)',
    vendor: 'Google Inc. (Intel Inc.)',
  },
  irisMetalMac: {
    renderer: 'ANGLE (Intel, ANGLE Metal Renderer: Intel(R) Iris(TM) Plus Graphics, Unspecified Version)',
    vendor: 'Google Inc. (Intel)',
  },
  irisProOld: { renderer: 'Intel Iris Pro OpenGL Engine', vendor: 'Intel Inc.' },
  irisXeWindows: {
    renderer: 'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x00009A49) Direct3D11 vs_5_0 ps_5_0, D3D11)',
    vendor: 'Google Inc. (Intel)',
  },
  uhd630Mac: {
    renderer: 'ANGLE (Intel, ANGLE Metal Renderer: Intel(R) UHD Graphics 630, Unspecified Version)',
    vendor: 'Google Inc. (Intel)',
  },
  uhd630Windows: {
    renderer: 'ANGLE (Intel, Intel(R) UHD Graphics 630 (0x00003E9B) Direct3D11 vs_5_0 ps_5_0, D3D11)',
    vendor: 'Google Inc. (Intel)',
  },
  uhd620Linux: { renderer: 'Mesa Intel(R) UHD Graphics 620 (KBL GT2)', vendor: 'Intel' },
  hd6000Mac: { renderer: 'Intel HD Graphics 6000 OpenGL Engine', vendor: 'Intel Inc.' },
  appleM1: {
    renderer: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M1, Unspecified Version)',
    vendor: 'Google Inc. (Apple)',
  },
  appleM1Gl: { renderer: 'ANGLE (Apple, Apple M1, OpenGL 4.1)', vendor: 'Google Inc. (Apple)' },
  appleParavirtual: {
    renderer: 'ANGLE (Apple, ANGLE Metal Renderer: Apple Paravirtual device, Unspecified Version)',
    vendor: 'Google Inc. (Apple)',
  },
  swiftShaderVulkan: {
    renderer: 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)',
    vendor: 'Google Inc. (Google)',
  },
  swiftShaderPlain: { renderer: 'Google SwiftShader', vendor: 'Google Inc.' },
  basicRender: {
    renderer: 'ANGLE (Microsoft, Microsoft Basic Render Driver (0x0000008C) Direct3D11 vs_5_0 ps_5_0, D3D11)',
    vendor: 'Google Inc. (Microsoft)',
  },
  llvmpipe: { renderer: 'llvmpipe (LLVM 15.0.7, 256 bits)', vendor: 'Mesa' },
  nvidia: {
    renderer: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002503) Direct3D11 vs_5_0 ps_5_0, D3D11)',
    vendor: 'Google Inc. (NVIDIA)',
  },
  radeonMac: {
    renderer: 'ANGLE (AMD, AMD Radeon Pro 5500M OpenGL Engine, OpenGL 4.1)',
    vendor: 'Google Inc. (AMD)',
  },
  intelArc: {
    renderer: 'ANGLE (Intel, Intel(R) Arc(TM) A770 Graphics (0x000056A0) Direct3D11 vs_5_0 ps_5_0, D3D11)',
    vendor: 'Google Inc. (Intel)',
  },
} as const;

const webgl = (g: { renderer: string; vendor: string }, caveat = false): WebGlReading => ({ ...g, caveat });
/** A capable computer's other facts: ten cores, eight GB, a chip Chromium has said it draws with. */
const on = (g: { renderer: string; vendor: string }, more: Partial<CapabilityInputs> = {}) =>
  readCapability({ chip: 'yes', webgl: webgl(g), cores: 10, memoryGb: 8, ...more });

describe('the graphics WebGL names', () => {
  it('reads every Intel UHD, HD and Iris as Intel’s own integrated graphics', () => {
    for (const g of [
      GL.irisPlus655Mac,
      GL.irisMetalMac,
      GL.irisProOld,
      GL.irisXeWindows,
      GL.uhd630Mac,
      GL.uhd630Windows,
      GL.uhd620Linux,
      GL.hd6000Mac,
    ])
      expect(gpuKindOf(g.renderer, g.vendor), g.renderer).toBe('intel-integrated');
  });

  it('reads Apple silicon as Apple’s, never Intel’s', () => {
    for (const g of [GL.appleM1, GL.appleM1Gl, GL.appleParavirtual])
      expect(gpuKindOf(g.renderer, g.vendor), g.renderer).toBe('apple');
  });

  it('reads SwiftShader, llvmpipe and the Basic Render Driver as software', () => {
    for (const g of [GL.swiftShaderVulkan, GL.swiftShaderPlain, GL.basicRender, GL.llvmpipe])
      expect(gpuKindOf(g.renderer, g.vendor), g.renderer).toBe('software');
  });

  it('reads NVIDIA, AMD and Intel’s Arc cards as discrete', () => {
    for (const g of [GL.nvidia, GL.radeonMac, GL.intelArc])
      expect(gpuKindOf(g.renderer, g.vendor), g.renderer).toBe('discrete');
  });

  it('reads a masked renderer by its vendor alone, and nothing at all as unknown', () => {
    expect(gpuKindOf('WebKit WebGL', 'Intel Inc.')).toBe('intel-integrated');
    expect(gpuKindOf('', 'NVIDIA Corporation')).toBe('discrete');
    expect(gpuKindOf('', 'Apple')).toBe('apple');
    expect(gpuKindOf('', '')).toBe('unknown');
    expect(gpuKindOf('WebKit WebGL', 'WebKit')).toBe('unknown');
  });
});

describe('this computer’s profile', () => {
  it('Intel Iris: light, every Max effect then plays its Pro version', () => {
    for (const g of [GL.irisPlus655Mac, GL.irisMetalMac, GL.irisXeWindows]) {
      const r = on(g);
      expect(r, g.renderer).toEqual({
        profile: 'light',
        gpu: 'intel-integrated',
        reasons: ['intel-graphics'],
      });
      expect(maxDrawsOn(r.profile)).toBe(false);
    }
  });

  it('Intel UHD 630: light, on a Mac and on Windows', () => {
    expect(on(GL.uhd630Mac).profile).toBe('light');
    expect(on(GL.uhd630Windows).profile).toBe('light');
  });

  it('Apple M1: capable, drawing exactly as before', () => {
    const r = on(GL.appleM1, { cores: 8 });
    expect(r).toEqual({ profile: 'capable', gpu: 'apple', reasons: [] });
    expect(maxDrawsOn(r.profile)).toBe(true);
  });

  it('SwiftShader: minimal, even where Chromium composites with a chip', () => {
    expect(on(GL.swiftShaderVulkan)).toEqual({
      profile: 'minimal',
      gpu: 'software',
      reasons: ['software-webgl'],
    });
    expect(on(GL.swiftShaderPlain).profile).toBe('minimal');
    expect(on(GL.basicRender).profile).toBe('minimal');
  });

  it('no graphics chip, or WebGL only with a major performance caveat: minimal', () => {
    expect(on(GL.appleM1, { chip: 'no' })).toEqual({
      profile: 'minimal',
      gpu: 'apple',
      reasons: ['no-chip'],
    });
    expect(
      readCapability({ chip: 'yes', webgl: webgl(GL.nvidia, true), cores: 16, memoryGb: 8 }).reasons,
    ).toEqual(['webgl-caveat']);
    expect(readCapability({ chip: 'no', webgl: null, cores: 2 }).reasons).toEqual(['no-chip']);
  });

  it('two to four cores, or four GB or less: light, whatever the graphics', () => {
    expect(on(GL.nvidia, { cores: 4 })).toEqual({
      profile: 'light',
      gpu: 'discrete',
      reasons: ['few-cores'],
    });
    expect(on(GL.appleM1, { cores: 2 }).profile).toBe('light');
    expect(on(GL.nvidia, { cores: 5 }).profile).toBe('capable');
    expect(on(GL.radeonMac, { memoryGb: 4 }).reasons).toEqual(['little-memory']);
    expect(on(GL.radeonMac, { memoryGb: 2 }).profile).toBe('light');
    expect(on(GL.uhd630Windows, { cores: 4, memoryGb: 4 }).reasons).toEqual([
      'intel-graphics',
      'few-cores',
      'little-memory',
    ]);
  });

  it('what it does not know never makes a computer weaker', () => {
    expect(readCapability({ chip: 'unknown', webgl: null })).toEqual({
      profile: 'capable',
      gpu: 'unknown',
      reasons: [],
    });
    for (const cores of [0, -1, Number.NaN, Number.POSITIVE_INFINITY])
      expect(readCapability({ chip: 'yes', webgl: null, cores, memoryGb: cores }).profile).toBe('capable');
    expect(on(GL.appleM1, { chip: 'unknown' }).profile).toBe('capable');
  });
});

describe('Main’s word to each page', () => {
  it('reads its own argument, and nothing else', () => {
    for (const mode of ['auto', 'capable', 'light', 'minimal'] as const)
      expect(performanceModeFrom(['electron', '--type=renderer', performanceArg(mode)])).toBe(mode);
    expect(performanceModeFrom(['--type=renderer'])).toBeNull();
    expect(performanceModeFrom(['--drashti-performance=full'])).toBeNull();
    expect(performanceModeFrom(['--drashti-performance='])).toBeNull();
  });

  it('a packaged Drashti reads its computer; development, tests and self-tests draw as before unless asked', () => {
    const none = { perfAsk: undefined, testAsk: undefined };
    expect(performanceModeFor({ packaged: true, selfTest: false, ...none })).toBe('auto');
    expect(performanceModeFor({ packaged: false, selfTest: false, ...none })).toBe('capable');
    expect(performanceModeFor({ packaged: true, selfTest: true, ...none })).toBe('capable');
    expect(
      performanceModeFor({ packaged: false, selfTest: false, perfAsk: undefined, testAsk: 'auto' }),
    ).toBe('auto');
    expect(
      performanceModeFor({ packaged: false, selfTest: false, perfAsk: undefined, testAsk: 'minimal' }),
    ).toBe('minimal');
    expect(
      performanceModeFor({ packaged: false, selfTest: false, perfAsk: undefined, testAsk: 'fast' }),
    ).toBe('capable');
    expect(performanceModeFor({ packaged: true, selfTest: true, perfAsk: 'auto', testAsk: 'minimal' })).toBe(
      'auto',
    );
    // A packaged Drashti's switches never carry a test's ask (switches.ts); were one there, it is not read.
    expect(performanceModeFor({ packaged: true, selfTest: false, perfAsk: 'light', testAsk: 'light' })).toBe(
      'auto',
    );
  });

  it('a pinned page never reads its computer', () => {
    let read = 0;
    const reading = () => {
      read++;
      return { profile: 'minimal' as const, gpu: 'software' as const, reasons: ['no-chip'] };
    };
    expect(profileFor('capable', reading)).toBe('capable');
    expect(profileFor('light', reading)).toBe('light');
    expect(read).toBe(0);
    expect(profileFor('auto', reading)).toBe('minimal');
    expect(read).toBe(1);
  });
});
