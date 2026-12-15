import { isSlow } from './appearance/moving';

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
 * gpu_compositing; render/chipless.ts and data-chip), WebGL's renderer and vendor, read once from a one-pixel
 * context with failIfMajorPerformanceCaveat (Chromium refuses it where WebGL would be software), the logical cores and
 * the memory the page is told. No frame timing: a capable computer starting busy would be read as weak, and the look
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
 * (the Performance check measures what it always has), unless the check asks for a profile (DRASHTI_PERF_PROFILE);
 * development and the end-to-end tests likewise, unless a test asks (DRASHTI_TEST_PERFORMANCE).
 */
export function performanceModeFor(run: {
  packaged: boolean;
  selfTest: boolean;
  /** DRASHTI_PERF_PROFILE, as the switches give it (a packaged Drashti only under the performance check). */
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

export interface CapabilityInputs {
  /** Chromium's own word on its graphics chip: unknown until it has said. */
  chip: 'yes' | 'no' | 'unknown';
  /** What WebGL said, or null where no WebGL context could be made at all (nothing learned). */
  webgl: WebGlReading | null;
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
  const gpu = inputs.webgl ? gpuKindOf(inputs.webgl.renderer, inputs.webgl.vendor) : 'unknown';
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
