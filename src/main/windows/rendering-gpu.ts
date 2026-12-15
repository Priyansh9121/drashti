import { renderingGpuOf, type RenderingGpu } from '../../shared/capability-profile';

/*
 * The GPU Chromium draws with (sc-plow, B011: an Intel Mac with an AMD GPU), read from Chromium's GPU info each time
 * its GPU process says how it draws ('gpu-info-update'; Electron has no 'gpu-switched', and Chromium never moves a
 * context to another GPU), for the 'auto' pages made after (web-preferences.ts gives it them as an argument) and for
 * the log. A page names its GPU from WebGL first (render/capability.ts): this word counts only where WebGL does not.
 *
 * On a Mac only, and from 'complete': there it is the GPU process's own word, the GPU it marks active being the one
 * it draws with (measured on an M5: its renderer string, "ANGLE (Apple, ANGLE Metal Renderer: Apple M5, …)"), and it
 * costs no more than 'basic', which marks instead the GPU driving the main display (an AMD on a dual-GPU MacBook Pro
 * with an external display, while Chromium still draws on the Intel). On Windows 'complete' starts a collection of its
 * own; elsewhere WebGL's word is all a page reads, as before.
 */

export interface RenderingGpuDeps {
  platform: NodeJS.Platform;
  /** app.getGPUInfo. */
  gpuInfo: (kind: 'complete') => Promise<unknown>;
  log: (line: string) => void;
  /** How long Chromium has to answer (ms): 3 s, as Save Diagnostics gives it. */
  timeoutMs?: number;
}

let said: RenderingGpu | null = null;
let told = '';

/** The GPU Chromium draws with, as its GPU info last said: null until it has (or never, off a Mac). */
export const renderingGpuNow = (): RenderingGpu | null => said;

const hex = (n: number) => `0x${n.toString(16).padStart(4, '0')}`;

/** The log's line for it. */
export function renderingGpuLine(gpu: RenderingGpu): string {
  return `Graphics: Chromium draws with GPU ${hex(gpu.vendorId)}:${hex(gpu.deviceId)} (${gpu.kind}), of ${String(gpu.of)} listed`;
}

/**
 * Read Chromium's GPU info again: the GPU it draws with is kept (an answer that names none keeps the one before), and
 * said in the log once each time it changes. Never throws; a slow or failed answer is said once.
 */
export async function readRenderingGpu(deps: RenderingGpuDeps): Promise<RenderingGpu | null> {
  if (deps.platform !== 'darwin') return null;
  // For the log only, and once each time it changes.
  const log = (line: string) => {
    if (line === told) return;
    told = line;
    deps.log(line);
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const info = await Promise.race([
      deps.gpuInfo('complete'),
      new Promise<never>((_, refuse) => {
        timer = setTimeout(() => {
          refuse(new Error(`not answered within ${String(deps.timeoutMs ?? 3000)} ms`));
        }, deps.timeoutMs ?? 3000);
      }),
    ]);
    said = renderingGpuOf(info) ?? said;
    log(said ? renderingGpuLine(said) : 'Graphics: Chromium’s GPU info names no GPU it draws with');
  } catch (error) {
    log(
      `Graphics: Chromium’s GPU info could not be read (${error instanceof Error ? error.message : String(error)})`,
    );
  } finally {
    clearTimeout(timer);
  }
  return said;
}

/** Tests only: forget what Chromium said. */
export function forgetRenderingGpu(): void {
  said = null;
  told = '';
}
