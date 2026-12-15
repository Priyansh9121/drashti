/**
 * Shared checks every LtMotion29 item test runs: `expect(ltMotionProblems29(motion)).toEqual([])`.
 * Pure helpers only (no test runner import), so item tests and the seam's tests share one definition.
 */
import type { LtBox29, LtMotion29, LtMotionContext29, LtMotionPhase29 } from './contract';
import { ltGpuProblems29 } from './gpu';

const rect = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });

/** A fixed sample band: a Gujarati name in whole graphemes over an English role, 1080p (px = 1). */
export function sampleLtBox29(): LtBox29 {
  // 'સાંજની સભા' -> words સાંજની | સભા ; graphemes સાં|જ|ની|સ|ભા
  const name = {
    rect: rect(48, 24, 420, 92),
    words: [rect(48, 24, 250, 92), rect(326, 24, 142, 92)],
    graphemes: [
      rect(48, 24, 96, 92),
      rect(144, 24, 74, 92),
      rect(218, 24, 80, 92),
      rect(326, 24, 66, 92),
      rect(392, 24, 76, 92),
    ],
  };
  // 'Evening Assembly'
  const role = {
    rect: rect(48, 128, 360, 56),
    words: [rect(48, 128, 170, 56), rect(236, 128, 172, 56)],
    graphemes: Array.from({ length: 16 }, (_, i) => rect(48 + i * 22.5, 128, 22.5, 56)),
  };
  return { width: 1100, height: 208, px: 1, lines: [name, role] };
}

export function sampleLtContext29(more: Partial<LtMotionContext29> = {}): LtMotionContext29 {
  return { box: sampleLtBox29(), movement: 'bold', reduced: false, ...more };
}

function lengthOf(motion: LtMotion29, phase: LtMotionPhase29): number {
  return phase === 'in'
    ? motion.inMs
    : phase === 'out'
      ? motion.outMs
      : phase === 'takeover'
        ? motion.takeoverMs
        : Math.max(1, motion.loopMs);
}

function nonFinite(value: unknown, path: string, out: string[]): void {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) out.push(`${path} is not finite`);
    return;
  }
  if (typeof value === 'string') {
    if (/NaN|Infinity|undefined/u.test(value)) out.push(`${path} has a bad value: ${value}`);
    return;
  }
  if (Array.isArray(value)) value.forEach((v, i) => nonFinite(v, `${path}[${String(i)}]`, out));
  else if (value && typeof value === 'object')
    for (const [k, v] of Object.entries(value))
      if (typeof v !== 'function') nonFinite(v, `${path}.${k}`, out);
}

/** The finiteness rule ltMotionProblems29 holds every value to, for any value (edge-boxes.ts shares it). */
export function ltValueProblems29(value: unknown, path: string): string[] {
  const out: string[] = [];
  nonFinite(value, path, out);
  return out;
}

/** Every contract rule a test can check without a DOM. Empty = conforms. */
export function ltMotionProblems29(
  motion: LtMotion29,
  ctx: LtMotionContext29 = sampleLtContext29(),
): string[] {
  const out: string[] = [];
  if (motion.owns.length === 0) out.push('owns no phase');
  if (!/^[0-9a-f]{8,64}$/u.test(motion.sha256)) out.push(`sha256 is not a hex hash: ${motion.sha256}`);
  const scene = motion.scene(ctx);
  const ids = new Set<string>();
  for (const node of scene) {
    if (ids.has(node.id)) out.push(`duplicate node id ${node.id}`);
    ids.add(node.id);
    nonFinite(node.rest, `scene.${node.id}.rest`, out);
  }
  if (JSON.stringify(motion.scene(ctx)) !== JSON.stringify(scene)) out.push('scene() is not pure');
  for (const phase of motion.owns) {
    const length = lengthOf(motion, phase);
    for (const ms of [0, length * 0.25, length * 0.5, length * 0.75, length]) {
      const a = motion.frame(phase, ms, ctx);
      const b = motion.frame(phase, ms, ctx);
      if (JSON.stringify(a) !== JSON.stringify(b)) out.push(`${phase}@${String(ms)} is not pure`);
      nonFinite(a, `${phase}@${String(ms)}`, out);
      for (const node of a.nodes ?? [])
        if (!ids.has(node.id)) out.push(`${phase}@${String(ms)} paints unknown node ${node.id}`);
    }
  }
  if (motion.owns.includes('in')) {
    const at = Math.min(600, motion.inMs);
    const name = motion.frame('in', at, ctx).native?.name;
    if (name?.op !== undefined && name.op < 0.95)
      out.push(`name not readable by ${String(at)} ms (op ${String(name.op)})`);
  }
  if (motion.gpuFor) {
    // The band's volumes: pure, inside the GPU contract, and `gpu` (when given) is the sample band's snapshot.
    const volumes = motion.gpuFor(ctx.box);
    if (JSON.stringify(motion.gpuFor(ctx.box)) !== JSON.stringify(volumes)) out.push('gpuFor() is not pure');
    out.push(...ltGpuProblems29(volumes).map((problem) => `gpu: ${problem}`));
    if (motion.gpu && JSON.stringify(motion.gpu) !== JSON.stringify(motion.gpuFor(sampleLtBox29())))
      out.push('gpu is not gpuFor(sampleLtBox29())');
  }
  if (motion.owns.includes('still')) {
    const reduced = { ...ctx, reduced: true };
    const first = JSON.stringify(motion.frame('still', 0, reduced));
    for (const ms of [motion.loopMs * 0.3, motion.loopMs * 0.6, 5000])
      if (JSON.stringify(motion.frame('still', ms, reduced)) !== first)
        out.push('reduced motion still loops');
  }
  return out;
}
