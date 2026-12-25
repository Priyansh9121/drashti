import { isSlow } from '../appearance/drawing/moving';

/*
 * How much this computer's screens can draw (alpha.29, sc-plow): one profile, read once a page and cheaply, so a hall
 * on an older Intel Mac (Intel UHD or Iris graphics), a two-to-four-core PC or a computer with no graphics chip stays
 * fluid, while a capable one draws exactly as before.
 *
 * - capable: everything as it always was: Standard, Pro and Max as the owner made them.
 * - light: a graphics chip, but a weak one (Intel's own integrated graphics), or few cores, or little memory: every Max
 *   effect plays its Pro version (the owner's own rule: "Max is GPU with a Pro fallback"), its GPU never woken.
 * - minimal: no graphics chip (Chromium composites in software), or WebGL only in software (SwiftShader, llvmpipe,
 *   Microsoft's Basic Render Driver): as light, and nothing at all is drawn with WebGL.
 *
 * Words, the logo and their reading never change in any profile: only the GPU effects behind them choose their
 * already-approved Pro or Fade versions.
 *
 * Inputs, every one of them already known to the page: Chromium's own word on its graphics chip (Main reads its
 * gpu_compositing; render/lower-third/chipless.ts and data-chip), WebGL's renderer and vendor, read once from a one-pixel
 * context asked exactly as the Max effects ask theirs (so it is made on the GPU they draw on), with
 * failIfMajorPerformanceCaveat (Chromium refuses it where WebGL would be software), Chromium's GPU info on the GPU it
 * draws with (Main's word, where WebGL does not name it: see "Which GPU draws" below), the logical cores and the
 * memory the page is told. No frame timing: a capable computer starting busy would be read as weak, and the look
 * would change from one start to the next.
 *
 * Main says which way each page reads it (its additionalArguments, shared below): 'auto' reads this computer; the
 * others pin a profile. A packaged Drashti reads its computer; development, the end-to-end tests and the self-tests
 * draw as they always have unless they ask (a test, or alpha.30's Performance choice, pins one).
 */

export type CapabilityProfile = 'capable' | 'light' | 'minimal';
export const CAPABILITY_PROFILES: readonly CapabilityProfile[] = ['capable', 'light', 'minimal'];

/** Main's word to a page: read this computer ('auto'), or draw as this profile. */
export type PerformanceMode = 'auto' | CapabilityProfile;
export const PERFORMANCE_MODES: readonly PerformanceMode[] = ['auto', ...CAPABILITY_PROFILES];

export const isPerformanceMode = (value: unknown): value is PerformanceMode =>
  typeof value === 'string' && (PERFORMANCE_MODES as readonly string[]).includes(value);

/** The page's argument (its window's additionalArguments) that carries Main's word. */
const ARG = '--drashti-performance=';

export const performanceArg = (mode: PerformanceMode): string => `${ARG}${mode}`;

/** Main's word from a page's process arguments: null where Main said nothing (a page Main did not make). */
export function performanceModeFrom(argv: readonly string[]): PerformanceMode | null {
  for (const arg of argv) {
    if (!arg.startsWith(ARG)) continue;
    const mode = arg.slice(ARG.length);
    return isPerformanceMode(mode) ? mode : null;
  }
  return null;
}

/**
 * Which way Main tells its pages to draw. A packaged Drashti reads its computer. A self-test draws as it always has
 * (the Performance check measures what it always has), unless the check asks for a profile (DRASHTI_PERF_MODE);
 * development and the end-to-end tests likewise, unless a test asks (DRASHTI_TEST_PERFORMANCE).
 */
export function performanceModeFor(run: {
  packaged: boolean;
  selfTest: boolean;
  /** DRASHTI_PERF_MODE, as the switches give it (a packaged Drashti only under the performance check). */
  perfAsk: string | undefined;
  /** DRASHTI_TEST_PERFORMANCE, as the switches give it (never a packaged Drashti). */
  testAsk: string | undefined;
}): PerformanceMode {
  if (run.selfTest) return isPerformanceMode(run.perfAsk) ? run.perfAsk : 'capable';
  if (run.packaged) return 'auto';
  return isPerformanceMode(run.testAsk) ? run.testAsk : 'capable';
}

/** What WebGL says it draws with: renderer and vendor ('' where they are masked), and whether only in software. */
export interface WebGlReading {
  renderer: string;
  vendor: string;
  /** Only a context with a major performance caveat could be made: WebGL would be drawn in software. */
  caveat: boolean;
}

export type GpuKind = 'software' | 'intel-integrated' | 'apple' | 'discrete' | 'unknown';

/** Software WebGL, in each form Chromium names it (ANGLE's wrappers included). */
export const SOFTWARE_RENDERER =
  /swiftshader|llvmpipe|softpipe|lavapipe|software|basic render|gdi generic|mesa offscreen/iu;
const DISCRETE =
  /nvidia|geforce|quadro|tesla|\brtx\b|\bgtx\b|radeon|\bamd\b|\bati\b|firepro|intel[^,]*\barc\b/iu;
const INTEL_INTEGRATED = /intel[^,]*(?:\b(?:u?hd|iris|gma)\b|graphics)/iu;
const APPLE = /\bapple\b[^,]*(?:\bm\d|\bgpu\b|paravirtual)|metal renderer: apple/iu;

/** The kind of graphics WebGL's renderer and vendor name. */
export function gpuKindOf(renderer: string, vendor = ''): GpuKind {
  const both = `${renderer} ${vendor}`;
  if (SOFTWARE_RENDERER.test(both)) return 'software';
  if (DISCRETE.test(renderer)) return 'discrete';
  if (INTEL_INTEGRATED.test(renderer)) return 'intel-integrated';
  if (APPLE.test(renderer)) return 'apple';
  // Only the vendor said (a masked renderer): Intel's own graphics are integrated, but for its Arc cards, named above.
  if (renderer.trim() === '' || /^webkit webgl$/iu.test(renderer.trim())) {
    if (/\bintel\b/iu.test(vendor)) return 'intel-integrated';
    if (/nvidia|\bamd\b|\bati\b/iu.test(vendor)) return 'discrete';
    if (/\bapple\b/iu.test(vendor)) return 'apple';
  }
  return 'unknown';
}

/*
 * Which GPU draws (sc-plow, B011: an Intel Mac with an AMD GPU). A Max effect draws on the GPU its own WebGL context is
 * made on, and every one asks the same power preference (MAX_EFFECT_POWER_PREFERENCE). Chromium's rules, from its
 * source (Chromium 146, Electron 44):
 *
 * - Blink gives 'low-power' and 'default' WebGL contexts alike Chromium's low-power preference; only 'high-performance'
 *   asks for another GPU (webgl_context_attribute_helpers.cc, PowerPreferenceToGpuPreference).
 * - On a Mac with two GPUs, Chromium's GPU process draws (its own compositing, and every low-power context) on the
 *   integrated one, Intel's; the AMD only where its driver-bug list says (the FORCE_HIGH_PERFORMANCE_GPU workaround)
 *   or a context asks 'high-performance' (gpu_init.cc, SetupGLDisplayManagerEGL; gl_display_manager.h). Which GPU
 *   drives the screens does not change that: an external display on a 15-16" MacBook Pro switches the screens to the
 *   AMD, but Chromium's contexts stay on the Intel. Nothing in Chromium moves a context to another GPU later
 *   (gpu_channel_manager.cc, gpu_data_manager_impl_private.cc), and Electron has no 'gpu-switched' event: only
 *   'gpu-info-update'.
 * - So the GPU a page's probe draws on, asked exactly as the effects ask, is the one they draw on. Chromium's GPU info
 *   names it too: its GPU process marks 'active' the GPU it draws with ('complete' on a Mac; 'basic' there marks the
 *   one driving the main display instead), with PCI vendor and device IDs no web page can see masked.
 */

/** The power preference every Max effect's WebGL context asks (max-ornament, transition rework, output effects). */
export const MAX_EFFECT_POWER_PREFERENCE = 'low-power';

/** One GPU in Chromium's GPU info (app.getGPUInfo: gpuDevice), as far as the profile needs it. */
export interface GpuDevice {
  /** PCI vendor ID: Intel 0x8086, AMD 0x1002, NVIDIA 0x10de, Apple 0x106b. */
  vendorId: number;
  deviceId: number;
  /** Chromium's GPU process draws with it. */
  active: boolean;
  /**
   * Chromium's preference for it, where it has more than one GPU (ui/gl/gpu_preference.h, written as a number): 2
   * low-power, 3 high-performance; 0 (none) on a computer with one.
   */
  preference: number;
  /** Its name, where Chromium gives one ('complete': the GPU process's own renderer string, for the one it uses). */
  deviceString: string;
}

/** gpuPreference's numbers (ui/gl/gpu_preference.h: kNone, kDefault, kLowPower, kHighPerformance). */
export const GPU_PREFERENCE = { none: 0, default: 1, lowPower: 2, highPerformance: 3 } as const;

const VENDOR = {
  intel: 0x8086,
  amd: 0x1002,
  nvidia: 0x10de,
  apple: 0x106b,
  microsoft: 0x1414,
  google: 0x1ae0,
} as const;

const recordOf = (v: unknown): Record<string, unknown> | null =>
  typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

/** Each GPU in Chromium's GPU info, in its order; none where it is not GPU info. */
export function gpuDevicesOf(info: unknown): GpuDevice[] {
  const list = recordOf(info)?.['gpuDevice'];
  if (!Array.isArray(list)) return [];
  return list.flatMap((entry) => {
    const d = recordOf(entry);
    const vendorId = d?.['vendorId'];
    if (!d || typeof vendorId !== 'number' || !Number.isInteger(vendorId)) return [];
    const deviceId = d['deviceId'];
    const preference = d['gpuPreference'];
    const name = d['deviceString'];
    return [
      {
        vendorId,
        deviceId: typeof deviceId === 'number' ? deviceId : 0,
        active: d['active'] === true,
        preference: typeof preference === 'number' ? preference : GPU_PREFERENCE.none,
        deviceString: typeof name === 'string' ? name : '',
      },
    ];
  });
}

/** The kind of graphics a GPU is, by its PCI vendor (and, for Intel's Arc cards and software, its name). */
export function gpuKindOfDevice(device: Pick<GpuDevice, 'vendorId' | 'deviceString'>): GpuKind {
  switch (device.vendorId) {
    case VENDOR.intel:
      return /\barc\b/iu.test(device.deviceString) ? 'discrete' : 'intel-integrated';
    case VENDOR.amd:
    case VENDOR.nvidia:
      return 'discrete';
    case VENDOR.apple:
      return 'apple';
    case VENDOR.microsoft:
      return 'software';
    case VENDOR.google:
      return SOFTWARE_RENDERER.test(device.deviceString) ? 'software' : 'unknown';
    default:
      return 'unknown';
  }
}

/** The GPU Chromium draws with, by its GPU info: its kind, and which of how many. */
export interface RenderingGpu {
  kind: GpuKind;
  vendorId: number;
  deviceId: number;
  /** How many GPUs Chromium lists. */
  of: number;
}

/**
 * The GPU Chromium's GPU process draws with, by its GPU info as that process reports it ('complete' on a Mac): the one
 * it marks active, whatever order it lists them in. None marked: the only one; of several, the low-power one (where
 * Chromium draws unless its driver-bug list says otherwise); else null, nothing known.
 */
export function renderingGpuOf(info: unknown): RenderingGpu | null {
  const devices = gpuDevicesOf(info);
  const device =
    devices.find((d) => d.active) ??
    (devices.length === 1 ? devices[0] : devices.find((d) => d.preference === GPU_PREFERENCE.lowPower));
  if (!device) return null;
  return {
    kind: gpuKindOfDevice(device),
    vendorId: device.vendorId,
    deviceId: device.deviceId,
    of: devices.length,
  };
}

const GPU_KINDS: readonly GpuKind[] = ['software', 'intel-integrated', 'apple', 'discrete', 'unknown'];
export const isGpuKind = (value: unknown): value is GpuKind =>
  typeof value === 'string' && (GPU_KINDS as readonly string[]).includes(value);

/** The page's argument that carries Main's word on the GPU Chromium draws with (an 'auto' page's only). */
const GPU_ARG = '--drashti-gpu=';

export const gpuArg = (kind: GpuKind): string => `${GPU_ARG}${kind}`;

/** Main's word on the GPU Chromium draws with, from a page's process arguments: null where it said none. */
export function gpuKindFrom(argv: readonly string[]): GpuKind | null {
  for (const arg of argv) {
    if (!arg.startsWith(GPU_ARG)) continue;
    const kind = arg.slice(GPU_ARG.length);
    return isGpuKind(kind) ? kind : null;
  }
  return null;
}

export interface CapabilityInputs {
  /** Chromium's own word on its graphics chip: unknown until it has said. */
  chip: 'yes' | 'no' | 'unknown';
  /** What WebGL said, or null where no WebGL context could be made at all (nothing learned). */
  webgl: WebGlReading | null;
  /**
   * Chromium's own word on the GPU it draws with (Main, from its GPU info: renderingGpuOf), where Main had it when the
   * page was made. WebGL's word comes first, as it names the GPU a context was really made on; this one counts only
   * where WebGL does not name its GPU (a masked renderer, or no context at all).
   */
  gpuSaid?: GpuKind;
  /** Logical cores (navigator.hardwareConcurrency). */
  cores?: number;
  /** Memory, in GB, as the page is told it (navigator.deviceMemory, rounded by Chromium). */
  memoryGb?: number;
}

export interface CapabilityReading {
  profile: CapabilityProfile;
  gpu: GpuKind;
  /** Why, in short words (empty when capable). */
  reasons: readonly string[];
}

/** Memory at or under this (GB) reads as light. */
export const LIGHT_MEMORY_GB = 4;

const known = (n: number | undefined): n is number => n !== undefined && Number.isFinite(n) && n > 0;

/** This computer's profile from what the page knows. */
export function readCapability(inputs: CapabilityInputs): CapabilityReading {
  const named = inputs.webgl ? gpuKindOf(inputs.webgl.renderer, inputs.webgl.vendor) : 'unknown';
  const gpu = named === 'unknown' && inputs.gpuSaid !== undefined ? inputs.gpuSaid : named;
  const minimal: string[] = [];
  if (inputs.chip === 'no') minimal.push('no-chip');
  if (inputs.webgl?.caveat) minimal.push('webgl-caveat');
  if (gpu === 'software') minimal.push('software-webgl');
  if (minimal.length > 0) return { profile: 'minimal', gpu, reasons: minimal };
  const light: string[] = [];
  if (gpu === 'intel-integrated') light.push('intel-graphics');
  if (known(inputs.cores) && isSlow(inputs.cores)) light.push('few-cores');
  if (known(inputs.memoryGb) && inputs.memoryGb <= LIGHT_MEMORY_GB) light.push('little-memory');
  if (light.length > 0) return { profile: 'light', gpu, reasons: light };
  return { profile: 'capable', gpu, reasons: [] };
}

/** The profile a page draws as: Main's pin, else (auto) what this computer reads as. */
export const profileFor = (mode: PerformanceMode, reading: () => CapabilityReading): CapabilityProfile =>
  mode === 'auto' ? reading().profile : mode;

/** Whether a Max effect may draw with the GPU: only a capable computer's (the rest play its Pro version). */
export const maxDrawsOn = (profile: CapabilityProfile): boolean => profile === 'capable';
