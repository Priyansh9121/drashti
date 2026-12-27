import { useSyncExternalStore } from 'react';
import {
  gpuKindOf,
  isGpuKind,
  isPerformanceMode,
  MAX_EFFECT_POWER_PREFERENCE,
  maxDrawsOn,
  readCapability,
  type CapabilityProfile,
  type CapabilityReading,
  type GpuKind,
  type PerformanceMode,
  type WebGlReading,
} from '../../../../shared/screens/capability-profile';
import { readPersisted, writePersisted } from '../../ui/panels/persist';
import { drawsWithoutChip, subscribeDrawsWithoutChip } from '../lower-third/chipless';

/*
 * This page's capability profile (alpha.29, sc-plow; shared/screens/capability-profile.ts): the one detector every GPU
 * effect asks, beside the screens' own word on a graphics chip (render/lower-third/chipless.ts), which it reads and never replaces.
 *
 * Main's word comes on <html> (data-perf-mode, put there by the preload from the window's arguments). Where Main said
 * nothing (a page Main did not make, a unit test) or pinned a profile, nothing is read from the computer and no WebGL
 * context is made: the page draws as that profile, 'capable' when unsaid, exactly as before. Only 'auto' reads: the
 * graphics chip Chromium said it has, WebGL's renderer (one one-pixel context, once a page, or once for all of
 * Drashti's own windows: KEPT_WEBGL; released at once, asked with the Max effects' own power preference, so it is made on the GPU they draw on: on a Mac with an Intel and an AMD
 * GPU, the one Chromium draws them with, whichever drives the screens), Main's word on that GPU from Chromium's GPU
 * info (data-perf-gpu, where Main had it: it counts only where WebGL does not name its GPU), and the cores and memory
 * the page is told. The profile is on <html> too (data-perf, with data-perf-why), for the tests and for the rules that
 * move less on a slow computer: in Drashti's own windows that of the GPU that draws them (windowCapability).
 */

let probed: WebGlReading | null | undefined;

interface ProbeCanvas {
  width: number;
  height: number;
  getContext(kind: 'webgl', options?: WebGLContextAttributes): unknown;
}

function readContext(canvas: ProbeCanvas, strict: boolean): WebGlReading | null {
  // The Max effects' own power preference: Chromium makes the context on the GPU it makes theirs on.
  const gl = canvas.getContext('webgl', {
    powerPreference: MAX_EFFECT_POWER_PREFERENCE,
    ...(strict ? { failIfMajorPerformanceCaveat: true, antialias: false, depth: false } : {}),
  }) as WebGLRenderingContext | null;
  if (!gl) return null;
  try {
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const text = (name: number | undefined) =>
      name === undefined ? '' : String(gl.getParameter(name) ?? '');
    return {
      renderer: text(info?.UNMASKED_RENDERER_WEBGL),
      vendor: text(info?.UNMASKED_VENDOR_WEBGL),
      caveat: !strict,
    };
  } finally {
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}

/**
 * Where the first of Drashti's own windows to ask WebGL keeps its answer for the others (alpha.31): one opened in the
 * middle of a sabha makes no context of its own on the graphics process it shares with the screens. The operator window
 * empties it as it opens (operator/main.tsx), so no answer outlives its run.
 */
export const KEPT_WEBGL = 'webgl';

interface KeptWebGl extends WebGlReading {
  /** The Drashti that asked (its version stands in its user agent), and Chromium's word on its chip then. */
  drashti: string;
  chip: string;
}

/** Whether an answer kept there holds here: the same Drashti's, and of the chip and GPU this page is told of. */
function holdsHere(value: unknown): value is KeptWebGl {
  const kept = value as Partial<KeptWebGl> | null;
  if (typeof kept?.renderer !== 'string' || typeof kept.vendor !== 'string') return false;
  if (typeof kept.caveat !== 'boolean' || kept.drashti !== navigator.userAgent) return false;
  if (kept.chip !== 'unknown' && kept.chip !== chipNow()) return false;
  const kind = gpuKindOf(kept.renderer, kept.vendor);
  const said = gpuSaid() ?? 'unknown';
  return kind === said || kind === 'unknown' || said === 'unknown';
}

/**
 * What WebGL says it draws with, read once a page (or taken, where another of Drashti's windows has asked): first a
 * context that Chromium refuses where WebGL would be drawn in software; only where it does, the plain one, to name it.
 * Null where no context could be made at all.
 */
export function webglReading(): WebGlReading | null {
  if (probed !== undefined) return probed;
  probed = null;
  if (typeof document === 'undefined') return probed;
  // A screen (never told data-chip) always asks itself: the store's first read can wait for the main process.
  const shares = rootData()?.['chip'] !== undefined;
  if (shares) probed = readPersisted<WebGlReading | null>(KEPT_WEBGL, null, holdsHere);
  if (probed) return probed;
  try {
    const make = (): ProbeCanvas => {
      const canvas = document.createElement('canvas');
      canvas.width = 1;
      canvas.height = 1;
      return canvas;
    };
    probed = readContext(make(), true) ?? readContext(make(), false);
  } catch {
    probed = null;
  }
  if (shares && probed)
    writePersisted(KEPT_WEBGL, { ...probed, drashti: navigator.userAgent, chip: chipNow() });
  return probed;
}

/** <html>'s data attributes, where there is a page (a test's stand-in document may have none). */
const rootData = (): Record<string, string | undefined> | undefined =>
  typeof document === 'undefined'
    ? undefined
    : (document as Partial<Document> | null)?.documentElement?.dataset;

/** Main's word to this page, or null where it said nothing. */
export function performanceMode(): PerformanceMode | null {
  const mode = rootData()?.['perfMode'];
  return isPerformanceMode(mode) ? mode : null;
}

/** Chromium's own word on its graphics chip, as this page was told it (an output's context, or data-chip). */
function chipNow(): 'yes' | 'no' | 'unknown' {
  if (drawsWithoutChip()) return 'no';
  const said = rootData()?.['chip'];
  return said === 'yes' || said === 'no' ? said : 'unknown';
}

/** Main's word on the GPU Chromium draws with (its GPU info), where it had one when this page was made. */
function gpuSaid(): GpuKind | undefined {
  const said = rootData()?.['perfGpu'];
  return isGpuKind(said) ? said : undefined;
}

/** This computer as an 'auto' page reads it now. */
export function readThisComputer(webgl = webglReading()): CapabilityReading {
  const facts = (typeof navigator === 'undefined' ? {} : navigator) as {
    hardwareConcurrency?: number;
    deviceMemory?: number;
  };
  const said = gpuSaid();
  return readCapability({
    chip: chipNow(),
    webgl,
    ...(said === undefined ? {} : { gpuSaid: said }),
    ...(typeof facts.hardwareConcurrency === 'number' ? { cores: facts.hardwareConcurrency } : {}),
    ...(typeof facts.deviceMemory === 'number' ? { memoryGb: facts.deviceMemory } : {}),
  });
}

/** The profile this page draws as now, and why. */
export function capabilityNow(): { profile: CapabilityProfile; why: string } {
  const mode = performanceMode();
  if (mode !== 'auto') return { profile: mode ?? 'capable', why: mode === null ? 'unsaid' : 'pinned' };
  const reading = readThisComputer();
  return { profile: reading.profile, why: reading.reasons.join(' ') || reading.gpu };
}

/** Whether a Max effect may draw with the GPU on this page: only on a capable computer (else its Pro version). */
export const maxEffectsAllowed = (): boolean => maxDrawsOn(capabilityNow().profile);

/**
 * Whether this page draws its GPU effects: a graphics chip (the screens' own word, render/lower-third/chipless.ts) and a capable
 * computer. Where either is missing, each effect takes its approved fallback (a Max lower third its Pro version, a
 * WebGL transition its Fade).
 */
export const effectsChip = (): boolean => !drawsWithoutChip() && maxEffectsAllowed();

/**
 * effectsChip() in a component, subscribed to the screens' word (render/lower-third/chipless.ts): a page told it has no chip
 * after the component is up renders again at once, and its GPU effect takes its fallback then.
 */
export function useEffectsChip(): boolean {
  return useSyncExternalStore(subscribeDrawsWithoutChip, effectsChip, effectsChip);
}

/**
 * drawsWithoutChip() in a component, subscribed the same way: a page told otherwise after the component is up renders
 * it again at once, and what it draws without a chip (a deck's own move in whole device pixels, X11) follows then.
 */
export function useDrawsWithoutChip(): boolean {
  return useSyncExternalStore(subscribeDrawsWithoutChip, drawsWithoutChip, drawsWithoutChip);
}

/**
 * How one of Drashti's own windows moves (alpha.32; the owner's iMac: an AMD GPU that draws the windows beside an Intel
 * one that is asked for WebGL). What moves in a window is put together by the GPU Chromium draws with, so its word on
 * that one goes before WebGL's; a screen, whose effects are WebGL's, goes by WebGL's alone.
 */
function windowCapability(): { profile: CapabilityProfile; why: string } {
  // WebGL is read here all the same, before the show: its first effect never waits for it.
  const effects = capabilityNow();
  const said = gpuSaid();
  if (performanceMode() !== 'auto' || rootData()?.['chip'] === undefined || !said || said === 'unknown')
    return effects;
  const { profile, gpu, reasons } = readThisComputer(null);
  return { profile, why: reasons.join(' ') || gpu };
}

/** Put the profile this page draws as on <html> (data-perf, data-perf-why), when Main has said anything. */
export function markCapability(): CapabilityProfile | null {
  const root = rootData();
  if (!root || performanceMode() === null) return null;
  const { profile, why } = windowCapability();
  if (root['perf'] !== profile) root['perf'] = profile;
  if (root['perfWhy'] !== why) root['perfWhy'] = why;
  return profile;
}

/**
 * Chromium's word on this page's chip changed (an output's context): mark it again, only once the page has read its
 * profile (followCapability, once idle), so a screen's first frames never wait for WebGL.
 */
export function capabilityChipChanged(): void {
  if (rootData()?.['perf'] !== undefined) markCapability();
}

/**
 * Mark this page's profile once its start is drawn (an idle moment, at most 2 s on), and again whenever Chromium's
 * word on its chip changes (data-chip, data-perf-gpu, or an output's context: its page calls capabilityChipChanged). An 'auto' page
 * reads WebGL there, before the show, so the first Max effect on air never pays for it, and its first frame never
 * waits for it. Returns how to stop following.
 */
export function followCapability(): () => void {
  if (typeof document === 'undefined' || performanceMode() === null) return () => undefined;
  let stopped = false;
  const mark = () => {
    if (!stopped) markCapability();
  };
  const idle = (globalThis as { requestIdleCallback?: (go: () => void, o: { timeout: number }) => number })
    .requestIdleCallback;
  if (idle) idle(mark, { timeout: 2000 });
  // eslint-disable-next-line no-restricted-syntax -- reads how much this computer can draw, once: never decides a frame
  else setTimeout(mark, 0);
  const observer = typeof MutationObserver === 'undefined' ? null : new MutationObserver(mark);
  observer?.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-chip', 'data-perf-gpu'],
  });
  return () => {
    stopped = true;
    observer?.disconnect();
  };
}

/** Tests only: forget what WebGL said. */
export function forgetWebglReading(): void {
  probed = undefined;
}
