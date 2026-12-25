/**
 * Shared checks every LtMotion29 item test runs: `expect(ltMotionProblems29(motion)).toEqual([])`.
 * Pure helpers only (no test runner import), so item tests and the seam's tests share one definition.
 */
import {
  LT_FROM_INKS_29,
  LT_INKS_29,
  type LtBox29,
  type LtInk29,
  type LtMotion29,
  type LtMotionContext29,
  type LtMotionPhase29,
} from './contract';
import { ltGpuProblems29 } from '../light/gpu';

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

/**
 * A fixed outgoing band for a takeover, as the view gives it in ctx.from: a shorter one-line band laid out 160 px to
 * the right of and 24 px above the incoming one (a lift glide included), its rects translated by that offset.
 */
export function sampleLtFromBox29(): LtBox29 {
  const x = 160;
  const y = -24;
  const shift = (r: { x: number; y: number; width: number; height: number }) => ({
    ...r,
    x: r.x + x,
    y: r.y + y,
  });
  const name = sampleLtBox29().lines[0];
  return {
    x,
    y,
    width: 820,
    height: 150,
    px: 1,
    lines: name
      ? [{ rect: shift(name.rect), words: name.words.map(shift), graphemes: name.graphemes.map(shift) }]
      : [],
  };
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
  const inks: readonly string[] = LT_INKS_29;
  const fromInks: readonly (LtInk29 | undefined)[] = LT_FROM_INKS_29;
  // Nodes drawn at rest in the outgoing look's inks, and nodes with any colour ink (a frame may mix those).
  const fromInked = new Set<string>();
  const coloured = new Set<string>();
  for (const node of scene) {
    if (fromInks.includes(node.fill) || fromInks.includes(node.stroke)) fromInked.add(node.id);
    if ((node.fill ?? 'none') !== 'none' || (node.stroke ?? 'none') !== 'none') coloured.add(node.id);
    if (ids.has(node.id)) out.push(`duplicate node id ${node.id}`);
    ids.add(node.id);
    nonFinite(node.rest, `scene.${node.id}.rest`, out);
    for (const [what, value] of [
      ['fill', node.fill],
      ['stroke', node.stroke],
    ] as const) {
      if (value !== undefined && !inks.includes(value))
        out.push(`scene.${node.id}.${what} is no ink: ${value}`);
      // The outgoing look's inks stand for the outgoing picture: only an item that draws a takeover has one.
      if (fromInks.includes(value) && !motion.owns.includes('takeover'))
        out.push(`scene.${node.id}.${what} is ${String(value)} but the item draws no takeover`);
    }
  }
  if (JSON.stringify(motion.scene(ctx)) !== JSON.stringify(scene)) out.push('scene() is not pure');
  // A takeover is sampled on its own and from an outgoing band laid out elsewhere (ctx.from, with its x and y).
  const takeoverFrom = ctx.from ? null : { ...ctx, from: sampleLtFromBox29() };
  for (const phase of motion.owns) {
    const length = lengthOf(motion, phase);
    // Nodes a takeover frame gives a share of the outgoing look (the share then holds until painted again).
    const mixed = new Set<string>();
    for (const [at, own] of [
      ['', ctx],
      ...(phase === 'takeover' && takeoverFrom ? [[' from', takeoverFrom] as const] : []),
    ] as const)
      for (const ms of [0, length * 0.25, length * 0.5, length * 0.75, length]) {
        const where = `${phase}${at}@${String(ms)}`;
        const a = motion.frame(phase, ms, own);
        const b = motion.frame(phase, ms, own);
        if (JSON.stringify(a) !== JSON.stringify(b)) out.push(`${where} is not pure`);
        nonFinite(a, where, out);
        for (const node of a.nodes ?? []) {
          if (!ids.has(node.id)) out.push(`${where} paints unknown node ${node.id}`);
          if (node.fromInk === undefined) continue;
          mixed.add(node.id);
          if (!coloured.has(node.id))
            out.push(`${where} gives fromInk to ${node.id}, which has no colour ink`);
          if (phase !== 'takeover') out.push(`${where} gives fromInk to ${node.id} outside a takeover`);
          if (!(node.fromInk >= 0 && node.fromInk <= 1))
            out.push(`${where} ${node.id}.fromInk is not in 0..1`);
        }
        // The takeover ends in this item's own colours: a part that stays on screen into 'still' (painted visible
        // there, or not painted there so it keeps its last paint) holds none of the outgoing look's at the end.
        if (phase === 'takeover' && ms === length) {
          const after = motion.owns.includes('still') ? motion.frame('still', 0, own).nodes : undefined;
          const stays = (id: string) => {
            if (!after) return false;
            const paint = after.find((n) => n.id === id);
            return paint?.opacity === undefined || paint.opacity > 0;
          };
          for (const node of a.nodes ?? []) {
            // Its share of the outgoing look then: given, or held from an earlier frame, or its rest ink's.
            const share = node.fromInk ?? (mixed.has(node.id) ? Number.NaN : fromInked.has(node.id) ? 1 : 0);
            if (share !== 0 && (node.opacity ?? 1) > 0 && stays(node.id))
              out.push(`${where} ends with ${node.id} in the outgoing look’s ink`);
          }
        }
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
