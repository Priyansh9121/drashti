import type { ElectronApplication, Page } from '@playwright/test';
import { warmsUp } from '../../../src/main/outputs/warm-up/warm-up-choice';
import {
  MAX_EFFECT_POWER_PREFERENCE,
  maxDrawsOn,
  readCapability,
  type CapabilityInputs,
  type WebGlReading,
} from '../../../src/shared/screens/capability-profile';

/*
 * What WebGL draws with on a screen, and whether a packaged Drashti would draw any WebGL there (alpha.29, the lead's
 * ruling on flash-29-gl-end, O29). The end-to-end tests pin the capable profile (main/windows/web-preferences.ts), so a
 * page never reads its computer itself; a packaged Drashti does ('auto', render/warm-up/capability.ts), and where WebGL is drawn
 * only in software its profile is minimal: nothing at all is drawn with WebGL (shared/screens/capability-profile.ts). A spec
 * that judges the WebGL path itself has nothing to judge there.
 */

/**
 * What WebGL says it draws with on this page, read as render/warm-up/capability.ts's probe reads it: one one-pixel context with
 * the Max effects' own power preference, first one Chromium refuses where WebGL would be drawn in software, only then
 * the plain one; named by WEBGL_debug_renderer_info, and let go at once. Null where no context could be made at all.
 */
export function webglReadingOf(page: Page): Promise<WebGlReading | null> {
  return page.evaluate<WebGlReading | null, WebGLPowerPreference>((powerPreference) => {
    const read = (strict: boolean) => {
      const canvas = document.createElement('canvas');
      canvas.width = 1;
      canvas.height = 1;
      const gl = canvas.getContext('webgl', {
        powerPreference,
        ...(strict ? { failIfMajorPerformanceCaveat: true, antialias: false, depth: false } : {}),
      });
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
    };
    return read(true) ?? read(false);
  }, MAX_EFFECT_POWER_PREFERENCE);
}

/** A reading's names, for the log. */
export const webglName = (reading: WebGlReading | null): string =>
  reading
    ? `${reading.renderer || 'renderer masked'} (${reading.vendor || 'vendor masked'})${reading.caveat ? ', only with a performance caveat' : ''}`
    : 'no WebGL context';

/**
 * Chromium's own word on its graphics chip, as a packaged Drashti reads it (index.ts: no chip where an output would not
 * warm up, outputs/warm-up/warm-up-choice.ts warmsUp): its real gpu_compositing, never the tests' pinned word
 * (DRASHTI_TEST_GPU_COMPOSITING is Main's own stand-in, never Chromium's).
 */
export async function chipOf(app: ElectronApplication): Promise<CapabilityInputs['chip']> {
  return warmsUp(await app.evaluate(({ app: electron }) => electron.getGPUFeatureStatus())) ? 'yes' : 'no';
}

/** This computer's cores and memory as a page reads them (render/warm-up/capability.ts readThisComputer). */
export interface PageMachine {
  cores?: number;
  memoryGb?: number;
}

/** A page's cores and memory, read as render/warm-up/capability.ts reads them (navigator's own words, where it has them). */
export function machineOf(page: Page): Promise<PageMachine> {
  return page.evaluate<PageMachine>(() => {
    const facts = navigator as { hardwareConcurrency?: number; deviceMemory?: number };
    return {
      ...(typeof facts.hardwareConcurrency === 'number' ? { cores: facts.hardwareConcurrency } : {}),
      ...(typeof facts.deviceMemory === 'number' ? { memoryGb: facts.deviceMemory } : {}),
    };
  });
}

/** A machine's words, for the log. */
export const machineName = (machine: PageMachine): string =>
  `${machine.cores === undefined ? 'cores unknown' : `${String(machine.cores)} cores`}, ${machine.memoryGb === undefined ? 'memory unknown' : `${String(machine.memoryGb)} GB`}`;

/**
 * Why a packaged Drashti would draw no GL transition here, by the product's own rule: its profile (readCapability) not
 * capable, where the Max effects, these kinds' WebGL among them, are not drawn (maxDrawsOn; render/transition/big-moments/output-effect-session.ts
 * makes no session, and each plays its Fade). Said as `<profile> (<reasons>)`, or null where it would draw them. Main's
 * word on the GPU from Chromium's GPU info (gpuSaid) is left out: a Mac's only, it counts only where WebGL's renderer is
 * masked, and reading it makes Chromium say its GPU info again (main/windows/rendering-gpu.ts). Leaving it out only ever
 * narrows the skip: where it would count, it can only add a reason (Intel graphics: light), never take one away.
 */
export function packagedDrawsNoGl(
  chip: CapabilityInputs['chip'],
  reading: WebGlReading | null,
  machine: PageMachine,
): string | null {
  const { profile, reasons } = readCapability({ chip, webgl: reading, ...machine });
  return maxDrawsOn(profile) ? null : `${profile} (${reasons.join(' ')})`;
}

interface Contexts {
  heldContexts?: WebGL2RenderingContext[];
}
/**
 * Keeps every WebGL2 context a page makes from now on, for loseContexts: a change of the whole slide is drawn on a
 * canvas that is never in the page (render/transition/hall-moves.ts), so no test can find its context there.
 */
export const holdContexts = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const held: WebGL2RenderingContext[] = [];
    (globalThis as Contexts).heldContexts = held;
    const canvas = HTMLCanvasElement.prototype as unknown as { getContext: (...args: unknown[]) => unknown };
    const make = canvas.getContext;
    canvas.getContext = function (this: unknown, ...args: unknown[]) {
      const made = make.apply(this, args);
      if (made instanceof WebGL2RenderingContext) held.push(made);
      return made;
    };
  });
/** Loses those of them that still live: how many. */
export const loseContexts = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const live = ((globalThis as Contexts).heldContexts ?? []).filter((gl) => !gl.isContextLost());
    for (const gl of live) gl.getExtension('WEBGL_lose_context')?.loseContext();
    return live.length;
  });
