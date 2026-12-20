import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { cpus } from 'node:os';
import { WARMING_STALE_MS } from '../../src/main/outputs/heartbeat';
import { outputReady } from './helpers';

/*
 * CI's virtual Mac's allowance for pages warming up at once, shared (the lead's rulings of 17 Dec 2026: O40 for
 * bh-outputs.spec.ts :380, where it began, cd0cc4fe43; O41 for deck-native-outputs.spec.ts :385 and deck-show.spec.ts
 * :853). Strict everywhere else, as before.
 */

/**
 * CI's virtual Mac, and nowhere else (the lead's ruling of 17 Dec 2026, O40, in the shape of warm-hurry C,
 * ui29-warm-hurry.spec.ts): GitHub's macOS runner is a virtual machine, its graphics chip Apple's paravirtual device and
 * its processor "Apple M1 (Virtual)". There, two hall screens and the stream's page warming up at once ran past their
 * 8 s cap, to 30-52 s (pc4m job 153482528571, green; FINAL job 153561000729, red), so past this spec's waits; every
 * real Mac draws them in about 2 s (this Mac: 1.7-2.0 s, and capped at 8.1-8.9 s on its slow cores alone). Both are
 * asked: a real Mac's graphics chip is never paravirtual, and its processor never says (Virtual).
 */
export function onCiVirtualMac(renderer: string, processor: string): boolean {
  return /\bApple Paravirtual device\b/u.test(renderer) && processor.endsWith('(Virtual)');
}

/** What the operator page's graphics chip calls itself (WebGL's unmasked renderer); empty where it will not say. */
export const rendererOf = (win: Page) =>
  win.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl');
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    const said = gl && info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return said;
  });

/**
 * How long a screen's waits run. Strict everywhere (Main's own allowance for a page warming up, then 20 s to draw), as
 * every test has them; on CI's virtual Mac alone (onCiVirtualMac), each to that allowance and as long again, and said in
 * a VM-CAP line (vmCapTimed) whenever one runs past the strict bound.
 */
export interface Waits {
  readyMs: number;
  drawMs: number;
  vm: { renderer: string; processor: string } | null;
}
export const STRICT: Waits = { readyMs: WARMING_STALE_MS, drawMs: 20_000, vm: null };
export const VM_WAIT_MS = 2 * WARMING_STALE_MS;

export async function waitsFor(win: Page): Promise<Waits> {
  const renderer = await rendererOf(win);
  const processor = cpus()[0]?.model ?? '';
  return process.platform === 'darwin' && onCiVirtualMac(renderer, processor)
    ? { readyMs: VM_WAIT_MS, drawMs: VM_WAIT_MS, vm: { renderer, processor } }
    : STRICT;
}

/**
 * A wait timed: said in a `<tag>` line (each spec's own, e.g. BH-OUTPUTS-VM-CAP) when CI's virtual Mac's allowance
 * carried it past the strict bound.
 */
export function vmCapTimed(
  tag: string,
): (waits: Waits, what: string, strictMs: number, wait: () => Promise<unknown>) => Promise<void> {
  return async (waits, what, strictMs, wait) => {
    const at = Date.now();
    await wait();
    const ms = Date.now() - at;
    if (waits.vm && ms > strictMs)
      console.info(`${tag} ${JSON.stringify({ what, ms, strictMs, ...waits.vm })}`);
  };
}

/**
 * The running test's own timeout on CI's virtual Mac alone (O41's residual): its strict timeout and, for each of its
 * `readyWaits` the allowance widens, that wait's extra again (VM_WAIT_MS - WARMING_STALE_MS), said in a `<tag>` line;
 * strict everywhere else, as before.
 */
export function allowTestTime(tag: string, waits: Waits, readyWaits: number): void {
  if (!waits.vm) return;
  const strictMs = test.info().timeout;
  const ms = strictMs + readyWaits * (VM_WAIT_MS - WARMING_STALE_MS);
  test.setTimeout(ms);
  console.info(`${tag} ${JSON.stringify({ what: 'test timeout', ms, strictMs, ...waits.vm })}`);
}

/**
 * A screen ready (fonts in, warm-up over) within its waits: outputReady's own bound (Main's allowance) where strict,
 * that allowance and as long again on CI's virtual Mac.
 */
export function readyWithin(page: Page, waits: Waits): Promise<void> {
  return waits.readyMs > WARMING_STALE_MS
    ? expect(page.getByTestId('output-root')).toHaveAttribute('data-fonts', 'ready', {
        timeout: waits.readyMs,
      })
    : outputReady(page);
}

/**
 * CI's virtual Mac told by its processor alone (the lead's ruling of 18 Dec 2026, O87-O91), for a decision taken before
 * a page is open or away from one: a Mac run under CI whose processor says "(Virtual)" (GitHub's macOS runner: "Apple M1
 * (Virtual)"). A real Mac's processor never says so (ui29-warm-hurry.spec.ts's cappedOnCiVirtualMac, :204).
 */
export function ciVirtualMacProcessor(): boolean {
  const processor = cpus()[0]?.model.trim() ?? '';
  return process.platform === 'darwin' && Boolean(process.env['CI']) && processor.endsWith('(Virtual)');
}

/** The running test skipped on CI's virtual Mac alone (ciVirtualMacProcessor), said in a CI-VM-SKIP line; else nothing. */
export function skipOnCiVirtualMac(what: string, why: string): void {
  if (!ciVirtualMacProcessor()) return;
  console.info(`CI-VM-SKIP ${JSON.stringify({ what, processor: cpus()[0]?.model.trim() ?? '' })}`);
  test.skip(true, why);
}

const NODE_VM_CAP = 'NODE-VM-CAP';
const nodeTimed = vmCapTimed(NODE_VM_CAP);

/**
 * A node's screen ready to draw the show (O79, the lead's ruling of 18 Dec 2026, in O40/O41's shape): a node's screen
 * draws the show only after its own warm-up (O59/O60), and on CI's virtual Mac, its processor starved (GA29p: a worker
 * held 9.5 s, the load 14-15 on 3 CPUs), that warm-up ran past Main's allowance (picture-display-copies.spec.ts :614,
 * its fonts still loading at 30 s). There alone, that allowance and as long again, the test's timeout widened by as
 * much, both said in a NODE-VM-CAP line; strict everywhere else (outputReady), as before.
 */
export async function nodeScreenReady(waits: Waits, page: Page): Promise<void> {
  allowTestTime(NODE_VM_CAP, waits, 1);
  await nodeTimed(waits, 'node screen ready', WARMING_STALE_MS, () => readyWithin(page, waits));
}
