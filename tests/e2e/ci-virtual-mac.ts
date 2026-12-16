import type { Page } from '@playwright/test';
import { cpus } from 'node:os';

/**
 * CI's virtual Mac, and nowhere else (as bh-outputs.spec.ts asks it, the lead's ruling of 17 Dec 2026, O40): GitHub's
 * macOS runner is a virtual machine, its graphics chip Apple's paravirtual device and its processor "Apple M1
 * (Virtual)". A real Mac's graphics chip is never paravirtual, and its processor never says (Virtual): both are asked.
 */
export function onCiVirtualMac(renderer: string, processor: string): boolean {
  return /\bApple Paravirtual device\b/u.test(renderer) && processor.endsWith('(Virtual)');
}

/** What a page's graphics chip calls itself (WebGL's unmasked renderer); empty where it will not say. */
export const rendererOf = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl');
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    const said = gl && info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return said;
  });

/** Whether this run is on CI's virtual Mac, asked of the operator window's graphics chip and this computer's processor. */
export async function onThisCiVirtualMac(win: Page): Promise<boolean> {
  return process.platform === 'darwin' && onCiVirtualMac(await rendererOf(win), cpus()[0]?.model ?? '');
}
