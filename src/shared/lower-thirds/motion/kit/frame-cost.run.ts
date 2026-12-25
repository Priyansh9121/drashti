/*
 * The lower-third motions' cost probe (SC-PERF): run by scripts/lt-motion-29-cost.mjs through
 * vitest.lt-motion-29-cost.config.mjs (Vitest inside Electron's Node, as the unit suite runs), never in the unit
 * suite (its name is not *.test.ts). For every registered id it times:
 *   - scene(ctx), bold: its first (cold) call, then the median of 400 calls after 40 to warm up;
 *   - frame(phase, ms, ctx) over every owned phase at 60 fps (still: two loops, or 1 s with none), in bold, calm and
 *     reduced. A takeover gets a freshly built ctx.from each frame, as the view builds one (ltTakeoverContext29).
 *     The whole walk runs twice to warm up, then PASSES times timed, interleaved; each frame's cost is its median
 *     over the passes (a collection or a timer tick lands in one pass, not in the median). Mean, p95 and max of
 *     those per-frame medians, in µs;
 *   - the scene's node count, on the sample band and on a long one (ltCostLongBox29: 24 + 48 graphemes), and the
 *     fields each frame writes (node paint fields; native pose fields).
 * It prints one Markdown table, the per-phase p95 of the slowest items, the items flagged (a frame() p95 over
 * FLAG_US in any one phase and mode), and one JSON line.
 */
import { expect, it } from 'vitest';
import './index';
import { ltMotion29, ltMotionIds29 } from './contract';
import type { LtMotion29, LtMotionContext29, LtMotionPhase29 } from './contract';
import {
  LT_COST_MODES_29,
  ltCostContext29,
  ltCostLength29,
  ltCostLongBox29,
  ltCostTakeoverContext29,
  ltCostTimes29,
  ltFieldsWritten29,
  type LtCostMode29,
} from './frame-cost-kit';

const PASSES = 7;
const WARM_WALKS = 2;
/** The brief's flag: a frame() p95 over 0.2 ms on this machine. */
const FLAG_US = 200;

interface Stats {
  mean: number;
  p95: number;
  max: number;
  n: number;
}
interface Call {
  mode: LtCostMode29;
  phase: LtMotionPhase29;
  ms: number;
  ctx: LtMotionContext29;
}
interface Row {
  id: string;
  kind: LtMotion29['kind'];
  owns: readonly LtMotionPhase29[];
  nodes: number;
  longNodes: number;
  sceneColdUs: number;
  sceneUs: number;
  frameColdUs: number;
  modes: Record<LtCostMode29, Stats>;
  /** Per '<mode> <phase>'. */
  phases: Record<string, Stats>;
  rawMaxUs: number;
  rawMaxAt: string;
  /** Single timed calls (any pass) over FLAG_US, of all timed calls. */
  callsOver: number;
  callsTimed: number;
  nodeFields: { mean: number; max: number };
  nativeFields: { mean: number; max: number };
}

const us = (from: number, to: number) => (to - from) * 1000;

function stats(values: readonly number[]): Stats {
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  const at = (q: number) => sorted[Math.min(n - 1, Math.max(0, Math.ceil(q * n) - 1))] ?? 0;
  return { mean: sorted.reduce((s, v) => s + v, 0) / Math.max(1, n), p95: at(0.95), max: at(1), n };
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

let sink: unknown = null;

function measure(motion: LtMotion29): Row {
  const bold = ltCostContext29('bold');
  let t = performance.now();
  sink = motion.scene(bold);
  const sceneColdUs = us(t, performance.now());
  const first = motion.owns[0] ?? 'in';
  t = performance.now();
  sink = motion.frame(first, 0, first === 'takeover' ? ltCostTakeoverContext29(bold) : bold);
  const frameColdUs = us(t, performance.now());

  for (let i = 0; i < 40; i++) sink = motion.scene(bold);
  const sceneTimes: number[] = [];
  for (let i = 0; i < 400; i++) {
    t = performance.now();
    sink = motion.scene(bold);
    sceneTimes.push(us(t, performance.now()));
  }
  const nodes = motion.scene(bold).length;
  const longNodes = motion.scene({ ...bold, box: ltCostLongBox29() }).length;

  const calls: Call[] = [];
  for (const mode of LT_COST_MODES_29) {
    const ctx = ltCostContext29(mode);
    for (const phase of motion.owns)
      for (const ms of ltCostTimes29(ltCostLength29(motion, phase))) calls.push({ mode, phase, ms, ctx });
  }
  const ask = (call: Call) => (call.phase === 'takeover' ? ltCostTakeoverContext29(call.ctx) : call.ctx);
  for (let w = 0; w < WARM_WALKS; w++)
    for (const call of calls) sink = motion.frame(call.phase, call.ms, ask(call));

  const times = calls.map(() => new Float64Array(PASSES));
  let rawMaxUs = 0;
  let rawMaxAt = '';
  let callsOver = 0;
  for (let pass = 0; pass < PASSES; pass++)
    calls.forEach((call, i) => {
      const ctx = ask(call);
      const from = performance.now();
      sink = motion.frame(call.phase, call.ms, ctx);
      const cost = us(from, performance.now());
      const row = times[i];
      if (row) row[pass] = cost;
      if (cost > FLAG_US) callsOver += 1;
      if (cost > rawMaxUs) {
        rawMaxUs = cost;
        rawMaxAt = `${call.mode} ${call.phase}@${call.ms.toFixed(1)} pass ${String(pass + 1)}`;
      }
    });
  const perCall = times.map((row) => median(Array.from(row)));

  const byMode = (mode: LtCostMode29) => stats(perCall.filter((_, i) => calls[i]?.mode === mode));
  const phases: Record<string, Stats> = {};
  for (const mode of LT_COST_MODES_29)
    for (const phase of motion.owns)
      phases[`${mode} ${phase}`] = stats(
        perCall.filter((_, i) => calls[i]?.phase === phase && calls[i].mode === mode),
      );

  const nodeFields: number[] = [];
  const nativeFields: number[] = [];
  for (const call of calls) {
    const fields = ltFieldsWritten29(motion.frame(call.phase, call.ms, ask(call)));
    nodeFields.push(fields.nodes);
    nativeFields.push(fields.native);
  }
  const meanMax = (values: readonly number[]) => ({
    mean: values.reduce((s, v) => s + v, 0) / Math.max(1, values.length),
    max: Math.max(0, ...values),
  });

  return {
    id: motion.id,
    kind: motion.kind,
    owns: motion.owns,
    nodes,
    longNodes,
    sceneColdUs,
    sceneUs: median(sceneTimes),
    frameColdUs,
    modes: { bold: byMode('bold'), calm: byMode('calm'), reduced: byMode('reduced') },
    phases,
    rawMaxUs,
    rawMaxAt,
    callsOver,
    callsTimed: calls.length * PASSES,
    nodeFields: meanMax(nodeFields),
    nativeFields: meanMax(nativeFields),
  };
}

const f1 = (n: number) => n.toFixed(1);
const f0 = (n: number) => n.toFixed(0);
const cell = (s: Stats) => `${f1(s.mean)} / ${f1(s.p95)} / ${f1(s.max)}`;

function table(rows: readonly Row[]): string {
  const head = [
    '| id | kind | owns | nodes (long band) | scene µs (cold) | bold mean / p95 / max µs | calm mean / p95 / max µs | reduced mean / p95 / max µs | node fields / frame mean (max) | native fields / frame mean (max) | first frame µs (cold) |',
    '|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|',
  ];
  return [
    ...head,
    ...rows.map(
      (r) =>
        `| ${r.id} | ${r.kind} | ${r.owns.join(' ')} | ${String(r.nodes)} (${String(r.longNodes)}) | ${f1(r.sceneUs)} (${f0(r.sceneColdUs)}) | ${cell(r.modes.bold)} | ${cell(r.modes.calm)} | ${cell(r.modes.reduced)} | ${f1(r.nodeFields.mean)} (${String(r.nodeFields.max)}) | ${f1(r.nativeFields.mean)} (${String(r.nativeFields.max)}) | ${f0(r.frameColdUs)} |`,
    ),
  ].join('\n');
}

it('measures every lower-third motion', () => {
  // The floor: what one timed call of an empty function reads on this clock.
  const empty = () => null;
  const floor: number[] = [];
  for (let i = 0; i < 2000; i++) {
    const from = performance.now();
    sink = empty();
    floor.push(us(from, performance.now()));
  }
  const ids = ltMotionIds29();
  expect(ids).toHaveLength(48);
  const rows = ids.map((id) => {
    const motion = ltMotion29(id);
    if (!motion) throw new Error(`no motion ${id}`);
    return measure(motion);
  });
  // The flag reads the worst single phase in any mode: still's two loops outnumber an in's frames 30 to 1.
  const worstAt = (r: Row) =>
    Object.entries(r.phases).reduce<[string, number]>(
      (top, [key, s]) => (s.p95 > top[1] ? [key, s.p95] : top),
      ['', 0],
    );
  const worst = (r: Row) => worstAt(r)[1];
  const slowest = [...rows].sort((a, b) => worst(b) - worst(a)).slice(0, 12);
  const flagged = rows.filter((r) => worst(r) > FLAG_US);
  const all = rows.flatMap((r) => [r.modes.bold, r.modes.calm, r.modes.reduced]);
  const lines = [
    'LT29-COST-BEGIN',
    `Timer floor (an empty call): median ${f1(median(floor) * 1000)} ns. ${String(PASSES)} timed passes, per-frame median; ${String(WARM_WALKS)} warm-up walks.`,
    '',
    table(rows),
    '',
    'Slowest 12 by their worst phase p95 (any mode); bold p95 per phase (µs); the single slowest timed call:',
    '',
    '| id | worst phase p95 (where) | bold in | bold still | bold out | bold takeover | slowest single call µs (where) | calls over 200 µs / timed |',
    '|---|---:|---:|---:|---:|---:|---:|---:|',
    ...slowest.map(
      (r) =>
        `| ${r.id} | ${f1(worst(r))} (${worstAt(r)[0]}) | ${['in', 'still', 'out', 'takeover']
          .map((p) => {
            const s = r.phases[`bold ${p}`];
            return s ? f1(s.p95) : '-';
          })
          .join(
            ' | ',
          )} | ${f1(r.rawMaxUs)} (${r.rawMaxAt}) | ${String(r.callsOver)} / ${String(r.callsTimed)} |`,
    ),
    '',
    `All items: highest p95 ${f1(Math.max(...all.map((s) => s.p95)))} µs, highest max ${f1(Math.max(...all.map((s) => s.max)))} µs, highest mean ${f1(Math.max(...all.map((s) => s.mean)))} µs; most nodes ${String(Math.max(...rows.map((r) => r.nodes)))} (long band ${String(Math.max(...rows.map((r) => r.longNodes)))}: ${
      rows
        .filter((r) => r.longNodes > 64)
        .map((r) => r.id)
        .join(', ') || 'none'
    } over 64); slowest warm scene() ${f1(Math.max(...rows.map((r) => r.sceneUs)))} µs.`,
    `Highest phase p95 (any mode): ${f1(Math.max(...rows.map(worst)))} µs. Single timed calls over ${String(FLAG_US)} µs: ${String(rows.reduce((n, r) => n + r.callsOver, 0))} of ${String(rows.reduce((n, r) => n + r.callsTimed, 0))}.`,
    `Flagged (a frame() p95 over ${String(FLAG_US)} µs in any phase and mode): ${flagged.length > 0 ? flagged.map((r) => `${r.id} (${f1(worst(r))} µs, ${worstAt(r)[0]})`).join(', ') : 'none'}.`,
    'LT29-COST-END',
    `LT29-COST-JSON ${JSON.stringify({ passes: PASSES, floorNs: median(floor) * 1000, rows })}`,
  ];
  console.log(lines.join('\n'));
  expect(sink).not.toBeUndefined();
});
