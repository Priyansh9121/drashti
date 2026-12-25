import { describe, expect, it } from 'vitest';
import {
  gpuArg,
  gpuDevicesOf,
  gpuKindFrom,
  gpuKindOf,
  gpuKindOfDevice,
  maxDrawsOn,
  renderingGpuOf,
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

/*
 * Which GPU draws (B011: an Intel Mac with an AMD GPU). Chromium's GPU info (app.getGPUInfo('complete'), as a Mac's
 * Main reads it), as each Mac gives it. Apple silicon's is this M5's own, verbatim (Electron 44, 16 Dec 2026); the
 * Intel Macs' are built to the same shape from Chromium's source (gpu_info.cc, EnumerateGPUDevice: gpuPreference a
 * number, 2 low-power and 3 high-performance where there are two GPUs, 0 where one; the GPU it draws with marked
 * active and named by its own renderer string), with each GPU's real PCI IDs.
 */
const INTEL = 0x8086;
const AMD = 0x1002;
const APPLE = 0x106b;
const UHD_630 = 0x3e9b;
const RADEON_PRO_5500M = 0x7340;
const IRIS_PLUS_G7 = 0x8a51;
const RADEON_PRO_580X = 0x67df;

const drawing = (renderer: string, vendor: string) => ({
  deviceString: renderer,
  vendorString: `Google Inc. (${vendor})`,
  driverVendor: vendor,
});

const GPU_INFO = {
  /** MacBook Air 2020: Intel only. */
  intelOnly: {
    gpuDevice: [
      {
        active: true,
        vendorId: INTEL,
        deviceId: IRIS_PLUS_G7,
        gpuPreference: 0,
        ...drawing(GL.irisMetalMac.renderer, 'Intel'),
      },
    ],
    machineModelName: 'MacBookAir',
    machineModelVersion: '9.1',
  },
  /** 16" MacBook Pro 2019, Chromium drawing on the Intel (as it does unless its driver-bug list says otherwise). */
  intelAmdIntelActive: {
    gpuDevice: [
      {
        active: true,
        vendorId: INTEL,
        deviceId: UHD_630,
        gpuPreference: 2,
        ...drawing(GL.uhd630Mac.renderer, 'Intel'),
      },
      { active: false, vendorId: AMD, deviceId: RADEON_PRO_5500M, gpuPreference: 3 },
    ],
    machineModelName: 'MacBookPro',
    machineModelVersion: '16.1',
  },
  /**
   * The same Mac with an external display: the AMD drives the screens and is listed first ('basic' marks it active),
   * while Chromium's GPU process still draws on the Intel and marks that one.
   */
  intelAmdScreensOnAmd: {
    gpuDevice: [
      { active: false, vendorId: AMD, deviceId: RADEON_PRO_5500M, gpuPreference: 3 },
      {
        active: true,
        vendorId: INTEL,
        deviceId: UHD_630,
        gpuPreference: 2,
        ...drawing(GL.uhd630Mac.renderer, 'Intel'),
      },
    ],
    machineModelName: 'MacBookPro',
    machineModelVersion: '16.1',
  },
  /** The same Mac, Chromium drawing on the AMD (its FORCE_HIGH_PERFORMANCE_GPU workaround). */
  intelAmdAmdActive: {
    gpuDevice: [
      {
        active: true,
        vendorId: AMD,
        deviceId: RADEON_PRO_5500M,
        gpuPreference: 3,
        ...drawing('ANGLE (AMD, ANGLE Metal Renderer: AMD Radeon Pro 5500M, Unspecified Version)', 'AMD'),
      },
      { active: false, vendorId: INTEL, deviceId: UHD_630, gpuPreference: 2 },
    ],
    machineModelName: 'MacBookPro',
    machineModelVersion: '16.1',
  },
  /** 27" iMac 2019: AMD only. */
  amdOnly: {
    gpuDevice: [
      {
        active: true,
        vendorId: AMD,
        deviceId: RADEON_PRO_580X,
        gpuPreference: 0,
        ...drawing('ANGLE (AMD, ANGLE Metal Renderer: AMD Radeon Pro 580X, Unspecified Version)', 'AMD'),
      },
    ],
    machineModelName: 'iMac',
    machineModelVersion: '19.1',
  },
  /** Apple silicon: this M5's own, verbatim. */
  appleSilicon: {
    gpuDevice: [
      {
        active: true,
        deviceId: 0,
        deviceString: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M5, Version 27.2.1 (Build 26B131))',
        driverVendor: 'Apple',
        driverVersion: '27.2.1',
        gpuPreference: 0,
        vendorId: 4203,
        vendorString: 'Google Inc. (Apple)',
      },
    ],
    machineModelName: 'Mac',
    machineModelVersion: '17.3',
  },
} as const;

/** WebGL that names no GPU (a masked renderer): only Main's word on it can say. */
const MASKED: WebGlReading = { renderer: '', vendor: 'WebKit', caveat: false };

describe('which GPU draws, by Chromium’s GPU info (B011)', () => {
  it('Intel only: Intel’s integrated graphics, light', () => {
    const gpu = renderingGpuOf(GPU_INFO.intelOnly);
    expect(gpu).toEqual({ kind: 'intel-integrated', vendorId: INTEL, deviceId: IRIS_PLUS_G7, of: 1 });
    expect(readCapability({ chip: 'yes', webgl: MASKED, gpuSaid: gpu?.kind, cores: 8, memoryGb: 8 })).toEqual(
      {
        profile: 'light',
        gpu: 'intel-integrated',
        reasons: ['intel-graphics'],
      },
    );
  });

  it('Intel and AMD, Chromium drawing on the Intel: light, whichever GPU drives the screens', () => {
    for (const info of [GPU_INFO.intelAmdIntelActive, GPU_INFO.intelAmdScreensOnAmd]) {
      const gpu = renderingGpuOf(info);
      expect(gpu).toEqual({ kind: 'intel-integrated', vendorId: INTEL, deviceId: UHD_630, of: 2 });
      expect(
        readCapability({ chip: 'yes', webgl: MASKED, gpuSaid: gpu?.kind, cores: 12, memoryGb: 16 }).profile,
      ).toBe('light');
    }
  });

  it('Intel and AMD, Chromium drawing on the AMD: capable, every Max effect as the owner made it', () => {
    const gpu = renderingGpuOf(GPU_INFO.intelAmdAmdActive);
    expect(gpu).toEqual({ kind: 'discrete', vendorId: AMD, deviceId: RADEON_PRO_5500M, of: 2 });
    expect(
      readCapability({ chip: 'yes', webgl: MASKED, gpuSaid: gpu?.kind, cores: 12, memoryGb: 16 }),
    ).toEqual({
      profile: 'capable',
      gpu: 'discrete',
      reasons: [],
    });
  });

  it('AMD only: capable', () => {
    const gpu = renderingGpuOf(GPU_INFO.amdOnly);
    expect(gpu).toEqual({ kind: 'discrete', vendorId: AMD, deviceId: RADEON_PRO_580X, of: 1 });
    expect(
      readCapability({ chip: 'yes', webgl: MASKED, gpuSaid: gpu?.kind, cores: 8, memoryGb: 16 }).profile,
    ).toBe('capable');
  });

  it('Apple silicon (this M5’s own GPU info): capable, drawing exactly as before', () => {
    const gpu = renderingGpuOf(GPU_INFO.appleSilicon);
    expect(gpu).toEqual({ kind: 'apple', vendorId: APPLE, deviceId: 0, of: 1 });
    expect(
      readCapability({ chip: 'yes', webgl: MASKED, gpuSaid: gpu?.kind, cores: 10, memoryGb: 16 }).profile,
    ).toBe('capable');
  });

  it('Chromium’s IDs and the renderer it draws with agree on every Mac', () => {
    for (const [name, info] of Object.entries(GPU_INFO)) {
      const active = gpuDevicesOf(info).find((d) => d.active);
      expect(active, name).toBeDefined();
      expect(renderingGpuOf(info)?.kind, name).toBe(gpuKindOf(active?.deviceString ?? ''));
    }
  });

  it('WebGL’s word comes first: it names the GPU a context was really made on', () => {
    // A context made on the Intel, whatever Main read: light.
    expect(on(GL.uhd630Mac, { gpuSaid: 'discrete' }).profile).toBe('light');
    // A context made on the AMD (a context Chromium put there), whatever Main read: capable.
    expect(on(GL.radeonMac, { gpuSaid: 'intel-integrated' }).profile).toBe('capable');
    // No context at all: Main's word.
    expect(readCapability({ chip: 'yes', webgl: null, gpuSaid: 'intel-integrated' }).profile).toBe('light');
    // Neither knows: nothing makes the computer weaker.
    expect(readCapability({ chip: 'yes', webgl: MASKED, cores: 10, memoryGb: 8 })).toEqual({
      profile: 'capable',
      gpu: 'unknown',
      reasons: [],
    });
  });

  it('none marked active: the only GPU, or of several the low-power one; nothing where nothing is known', () => {
    const unmarked = (info: { gpuDevice: readonly object[] }) => ({
      gpuDevice: info.gpuDevice.map((d) => ({ ...d, active: false })),
    });
    expect(renderingGpuOf(unmarked(GPU_INFO.amdOnly))?.kind).toBe('discrete');
    expect(renderingGpuOf(unmarked(GPU_INFO.intelAmdAmdActive))?.deviceId).toBe(UHD_630);
    expect(
      renderingGpuOf({
        gpuDevice: [
          { vendorId: AMD, deviceId: 1 },
          { vendorId: 0x10de, deviceId: 2 },
        ],
      }),
    ).toBeNull();
    for (const junk of [
      null,
      undefined,
      'gpu',
      7,
      [],
      {},
      { gpuDevice: 'x' },
      { gpuDevice: [null, { vendorId: '0x8086' }] },
    ])
      expect(renderingGpuOf(junk)).toBeNull();
  });

  it('names each GPU by its PCI vendor: Intel’s Arc cards and software by their names', () => {
    const kind = (vendorId: number, deviceString = '') => gpuKindOfDevice({ vendorId, deviceString });
    expect(kind(INTEL, 'Intel(R) UHD Graphics 630')).toBe('intel-integrated');
    expect(kind(INTEL, 'Intel(R) Arc(TM) A770 Graphics')).toBe('discrete');
    expect(kind(AMD)).toBe('discrete');
    expect(kind(0x10de)).toBe('discrete');
    expect(kind(APPLE)).toBe('apple');
    expect(kind(0x1414, 'Microsoft Basic Render Driver')).toBe('software');
    expect(kind(0x1ae0, GL.swiftShaderVulkan.renderer)).toBe('software');
    expect(kind(0x1ae0, 'Google Pixel')).toBe('unknown');
    expect(kind(0x15ad)).toBe('unknown');
  });

  it('Main’s word on the GPU reaches a page as its own argument, and nothing else does', () => {
    for (const k of ['software', 'intel-integrated', 'apple', 'discrete', 'unknown'] as const)
      expect(gpuKindFrom(['electron', '--drashti-performance=auto', gpuArg(k)])).toBe(k);
    expect(gpuKindFrom(['--drashti-performance=auto'])).toBeNull();
    expect(gpuKindFrom(['--drashti-gpu=amd'])).toBeNull();
    expect(gpuKindFrom(['--drashti-gpus=apple'])).toBeNull();
  });
});
