import { describe, expect, it } from 'vitest';
import { ltMotion29, type LtMotionFrame29, type LtNodeFrame29 } from '../kit/contract';
import { ltMotionProblems29, sampleLtBox29, sampleLtContext29 } from '../kit/conformance';
import {
  RIBBON_WAVE_FOLDS_PER_SECTION,
  RIBBON_WAVE_PANELS_PER_FOLD,
  RIBBON_WAVE_SECTIONS,
  ribbonWave29,
  ribbonWaveOblique29,
  ribbonWaveTracks29,
} from './ribbon-wave';
import { round6 } from './maxb-ribbon-kit';
import { ribbonGl29 } from './ribbon-gl';

const ctx = sampleLtContext29();
const PANELS = RIBBON_WAVE_SECTIONS * RIBBON_WAVE_FOLDS_PER_SECTION * RIBBON_WAVE_PANELS_PER_FOLD;
const node = (f: LtMotionFrame29, id: string): LtNodeFrame29 => {
  const found = f.nodes?.find((n) => n.id === id);
  if (!found) throw new Error(`no node ${id}`);
  return found;
};
/** The upper edge's vertices, from p1's path. */
const edge = (f: LtMotionFrame29) =>
  (node(f, 'p1').d ?? '')
    .split(/[ML]/u)
    .filter(Boolean)
    .map((s) => s.trim().split(' ').map(Number));
const span = (f: LtMotionFrame29) => {
  const xs = edge(f).map(([x]) => x ?? 0);
  return Math.max(...xs) - Math.min(...xs);
};
const relief = (f: LtMotionFrame29) => {
  const ys = edge(f).map(([, y]) => y ?? 0);
  return Math.max(...ys) - Math.min(...ys);
};

describe('ribbon-wave (Corrugated sheet)', () => {
  it('conforms to the contract, in Bold, Calm and a takeover from another band', () => {
    expect(ltMotion29('ribbon-wave')).toBe(ribbonWave29);
    expect(ribbonWave29.sha256).toBe('419ac38ce7c5e865daad291148d0e40e9f395c274d2e573dd3b3ceba6cc33f77');
    expect(ltMotionProblems29(ribbonWave29)).toEqual([]);
    expect(ltMotionProblems29(ribbonWave29, sampleLtContext29({ movement: 'calm' }))).toEqual([]);
    const from = { ...sampleLtBox29(), width: 900, height: 160 };
    expect(ltMotionProblems29(ribbonWave29, sampleLtContext29({ from }))).toEqual([]);
    expect([ribbonWave29.inMs, ribbonWave29.outMs, ribbonWave29.takeoverMs, ribbonWave29.loopMs]).toEqual([
      700, 420, 600, 12000,
    ]);
  });

  it('is structurally distinct from ribbon-gl: a broad folded sheet, not a twisting strip', () => {
    const kinds = (m: typeof ribbonWave29) => m.scene(ctx).map((n) => `${n.part}:${n.kind}`);
    expect(kinds(ribbonWave29)).not.toEqual(kinds(ribbonGl29));
    expect(ribbonWave29.scene(ctx).filter((n) => n.part === 'p0')).toHaveLength(PANELS);
    expect(ribbonWave29.gpu?.map((v) => v.id)).toEqual(['ribbon-wave-p0', 'ribbon-wave-p1']);
  });

  it('samples every in track verbatim at start, keys and end', () => {
    const at = (ms: number) => ribbonWaveTracks29('in', ms);
    expect(at(0)).toMatchObject({ unfoldProgress: 0, foldDepthPx: 18, drawProgress: 0, name: 0, role: 0 });
    expect(at(80)['drawProgress']).toBe(0);
    expect(at(240)['name']).toBe(0);
    expect(at(300)['role']).toBe(0);
    expect(at(440)).toMatchObject({ unfoldProgress: 1, foldDepthPx: 0 });
    expect(at(480)['drawProgress']).toBe(1);
    expect(at(500)['name']).toBe(1);
    expect(at(560)['role']).toBe(1);
    expect(at(700)).toMatchObject({ unfoldProgress: 1, foldDepthPx: 0, drawProgress: 1, name: 1, role: 1 });
    const mid = at(220);
    expect(mid['foldDepthPx']).toBeGreaterThan(0);
    expect(mid['foldDepthPx']).toBeLessThan(18);
  });

  it('in: a folded sheet flattens section by section while its upper edge draws on', () => {
    const start = ribbonWave29.frame('in', 0, ctx);
    // The deepest fold fills p1's authored height (0.05 of the band) and the folded sheet is narrower than flat.
    expect(relief(start)).toBeCloseTo(0.05 * ctx.box.height, 2);
    expect(span(start)).toBeLessThan(ctx.box.width);
    expect(node(start, 'p1').dashOffset).toBe(1);
    expect(ribbonWaveOblique29(ctx.box)).toBeCloseTo((0.05 * 208) / 18, 9);
    // Mid-in: the first section is flatter than the last.
    const mid = ribbonWave29.frame('in', 60, ctx);
    const e = edge(mid);
    const yRange = (from: number, to: number) => {
      const ys = e.slice(from, to + 1).map(([, y]) => y ?? 0);
      return Math.max(...ys) - Math.min(...ys);
    };
    const perSection = RIBBON_WAVE_FOLDS_PER_SECTION * RIBBON_WAVE_PANELS_PER_FOLD;
    expect(yRange(0, perSection)).toBeLessThan(yRange(2 * perSection, 3 * perSection));
    // Landed: flat, full width, edge drawn, role ground opaque.
    const end = ribbonWave29.frame('in', 700, ctx);
    expect(relief(end)).toBe(0);
    expect(span(end)).toBeCloseTo(ctx.box.width, 2);
    expect(node(end, 'p1')).toMatchObject({ dashArray: 'none', dashOffset: 0 });
    expect(node(end, 'p2')).toMatchObject({ opacity: 1, x: 22, width: 1056 });
    for (let j = 0; j < PANELS; j++) expect(node(end, `p0-${String(j)}`).opacity).toBe(1);
    expect(end.native).toMatchObject({ name: { op: 1 }, role: { op: 1 }, lottie: 0 });
    expect(ribbonWave29.frame('in', 600, ctx).native?.name?.op).toBe(1);
  });

  it('out: the folds fold flat into a narrow horizontal stack, which dissolves whole', () => {
    expect(ribbonWaveTracks29('out', 0)).toMatchObject({ stackProgress: 0, opacity: 1, name: 1, role: 1 });
    expect(ribbonWaveTracks29('out', 140)['name']).toBe(0);
    expect(ribbonWaveTracks29('out', 160)['role']).toBe(0);
    expect(ribbonWaveTracks29('out', 220)['opacity']).toBe(1);
    expect(ribbonWaveTracks29('out', 260)['stackProgress']).toBe(1);
    expect(ribbonWaveTracks29('out', 420)).toMatchObject({ stackProgress: 1, opacity: 0 });
    expect(ribbonWave29.frame('out', 0, ctx).nodes).toEqual(ribbonWave29.frame('in', 700, ctx).nodes);
    const stacked = ribbonWave29.frame('out', 260, ctx);
    expect(span(stacked)).toBeCloseTo(ctx.box.width / PANELS, 2);
    expect(relief(stacked)).toBeCloseTo(0, 2);
    const turning = ribbonWave29.frame('out', 30, ctx);
    expect(relief(turning)).toBeGreaterThan(0);
    const back = (turning.nodes ?? []).filter((n) => n.id.startsWith('p0-') && (n.opacity ?? 1) < 0.5);
    expect(back.length).toBeGreaterThan(0);
    const end = ribbonWave29.frame('out', 420, ctx);
    for (let j = 0; j < PANELS; j++) expect(node(end, `p0-${String(j)}`).opacity).toBe(0);
    expect(node(end, 'p1').opacity).toBe(0);
    expect(node(end, 'p2').opacity).toBe(0);
  });

  it('loops a very low fold phase across the sheet and returns to its first frame exactly', () => {
    expect(ribbonWaveTracks29('still', 0)).toEqual({ foldPhase: 0, foldDepthPx: 1 });
    expect(ribbonWaveTracks29('still', 6000)).toEqual({ foldPhase: 1, foldDepthPx: 2 });
    expect(ribbonWaveTracks29('still', 12000)).toEqual({ foldPhase: 0, foldDepthPx: 1 });
    const first = ribbonWave29.frame('still', 0, ctx);
    expect(ribbonWave29.frame('still', 12000, ctx)).toEqual(first);
    expect(relief(first)).toBeCloseTo(ribbonWaveOblique29(ctx.box) * 1, 2);
    const mid = ribbonWave29.frame('still', 3000, ctx);
    expect(edge(mid)).not.toEqual(edge(first));
    expect(relief(mid)).toBeLessThanOrEqual(ribbonWaveOblique29(ctx.box) * 2 + 0.01);
    // The role ground and words never move on air.
    expect(node(mid, 'p2')).toEqual(node(first, 'p2'));
    expect(mid.native).toEqual(first.native);
  });

  it('takeover: edge contours remap from the outgoing band while the incoming folds flatten', () => {
    const t = (ms: number) => ribbonWaveTracks29('takeover', ms);
    expect(t(0)).toEqual({ edgeContourMorph: 0, unfoldProgress: 0, fromWords: 1, toWords: 0 });
    expect(t(80)['unfoldProgress']).toBe(0);
    expect(t(300)).toMatchObject({ fromWords: 1, toWords: 0 });
    expect(t(340)['edgeContourMorph']).toBe(1);
    expect(t(420)['unfoldProgress']).toBe(1);
    expect(t(560)['toWords']).toBe(1);
    expect(t(600)).toEqual({ edgeContourMorph: 1, unfoldProgress: 1, fromWords: 0, toWords: 1 });
    const from = { ...sampleLtBox29(), width: 900, height: 160 };
    const c = sampleLtContext29({ from });
    const start = ribbonWave29.frame('takeover', 0, c);
    expect(edge(start)[0]).toEqual([0, 0.52 * 160]);
    expect(span(start)).toBeCloseTo(900, 2);
    expect(start.fromWords).toBe(1);
    expect(node(start, 'p2').opacity).toBe(0);
    const end = ribbonWave29.frame('takeover', 600, c);
    // Landed, in this item's own look again: the sheet's share of the outgoing look (fromInk) back at 0.
    expect(end.nodes).toEqual(
      ribbonWave29.frame('in', 700, ctx).nodes?.map((n) => (n.id === 'p2' ? n : { ...n, fromInk: 0 })),
    );
    expect(end.fromWords).toBe(0);
  });

  it('Reduced: landed, no loop, a takeover cuts; Calm: ornaments capped at 0.1, the role ground is not', () => {
    const reduced = sampleLtContext29({ reduced: true });
    const landed = ribbonWave29.frame('in', 700, ctx);
    expect(ribbonWave29.frame('in', 0, reduced)).toEqual(landed);
    expect(ribbonWave29.frame('still', 4321, reduced)).toEqual(landed);
    expect(ribbonWave29.frame('takeover', 0, reduced).fromWords).toBe(0);
    const calm = sampleLtContext29({ movement: 'calm' });
    for (const [phase, ms] of [
      ['in', 0],
      ['still', 6000],
      ['takeover', 100],
      ['out', 180],
    ] as const) {
      const f = ribbonWave29.frame(phase, ms, calm);
      for (const n of f.nodes ?? []) if (n.id !== 'p2') expect(n.opacity ?? 1).toBeLessThanOrEqual(0.1);
      expect(node(f, 'p2').opacity).toBe(1);
    }
  });

  it('describes its 3D parts for the shared kernel with the authored keys (D5-B, sample band)', () => {
    // D5-A -> D5-B: the full design in the ONE unit space (1 unit = 100 authored px, band centre, y up): the sheet
    // folds as ribbon-wave's own chain, each channel keyed only at its own authored keys. Two volumes, as before.
    const gpu = ribbonWave29.gpu ?? [];
    expect(gpu.map((v) => [v.id, v.sourceNode, v.geometry, v.profile])).toEqual([
      ['ribbon-wave-p0', 'p0', 'swept-profile', 'flat-ribbon'],
      ['ribbon-wave-p1', 'p1', 'swept-profile', 'rounded-rail'],
    ]);
    const [sheet, rail] = gpu;
    if (!sheet || !rail) throw new Error('no volumes');
    const fold = { panels: PANELS, panelsPerFold: 4, sections: 3 };
    const view = { kind: 'oblique', perZ: [0, -ribbonWaveOblique29(ctx.box)] };
    const loop = { periodMs: 12000, activeFraction: 1, activePartOnly: true, wordsAffected: false };
    expect(view.perZ[1]).toBeCloseTo(-(0.05 * 208) / 18, 12);
    expect(sheet).toMatchObject({
      position: [-5.5, -0.4784, 0],
      depth: 0.8736,
      thickness: 0.02,
      segmentsMax: PANELS,
      material: { roughness: 0.45, metalness: 0.3, colourRole: 'accent' },
      fold,
      view,
      liveLoop: loop,
    });
    expect(sheet.path).toEqual(
      Array.from({ length: PANELS + 1 }, (_, j) => [round6((j / PANELS) * 11), 0, 0]),
    );
    // in: foldDepthPx 18 -> 0 is fold 0.18 -> 0 units; unfoldProgress is foldFlatten.
    expect(sheet.assembly).toEqual([
      { p: 0, fold: 0.18, foldFlatten: 0 },
      { p: 440 / 700, fold: 0, foldFlatten: 1 },
      { p: 1, fold: 0, foldFlatten: 1 },
    ]);
    // out: stackProgress is foldStack; the dissolve on its own two keys.
    expect(sheet.exit).toEqual([
      { p: 0, foldStack: 0 },
      { p: 220 / 420, opacity: 1 },
      { p: 260 / 420, foldStack: 1 },
      { p: 1, foldStack: 1, opacity: 0 },
    ]);
    // takeover: edgeContourMorph is the morph and carries the incoming 18 px fold; to.p0 unfoldProgress flattens it.
    expect(sheet.takeover).toMatchObject({
      kind: 'continuous-volume-anchor-remap',
      from: 'previous-volume-anchors',
    });
    expect(sheet.takeover.keyframes).toEqual([
      { p: 0, morph: 0, fold: 0 },
      { p: 80 / 600, foldFlatten: 0 },
      { p: 340 / 600, morph: 1, fold: 0.18 },
      { p: 420 / 600, foldFlatten: 1 },
      { p: 1, morph: 1, fold: 0.18, foldFlatten: 1 },
    ]);
    // still: foldDepthPx 1..2 is fold 0.01..0.02; foldPhase as authored.
    expect(sheet.liveLoop.keyframes).toEqual([
      { p: 0, fold: 0.01, foldPhase: 0 },
      { p: 0.5, fold: 0.02, foldPhase: 1 },
      { p: 1, fold: 0.01, foldPhase: 0 },
    ]);
    // p1: the upper edge, on the sheet's top edge, folded by the same chain; it draws on in the in.
    expect(rail).toMatchObject({
      position: [-5.5, -0.0416, 0],
      depth: 0.02,
      segmentsMax: PANELS,
      material: { colourRole: 'text' },
      fold,
      view,
      liveLoop: loop,
    });
    expect(rail.path).toEqual(sheet.path);
    expect(rail.assembly).toEqual([
      { p: 0, fold: 0.18, foldFlatten: 0, opacity: 0.6 },
      { p: 80 / 700, sweep: 0 },
      { p: 440 / 700, fold: 0, foldFlatten: 1 },
      { p: 480 / 700, sweep: 1 },
      { p: 1, fold: 0, foldFlatten: 1, sweep: 1 },
    ]);
    expect(rail.exit).toEqual([
      { p: 0, foldStack: 0 },
      { p: 220 / 420, opacity: 0.6 },
      { p: 260 / 420, foldStack: 1 },
      { p: 1, foldStack: 1, opacity: 0 },
    ]);
    expect(rail.takeover.keyframes).toEqual([
      { p: 0, morph: 0, fold: 0, opacity: 0.6 },
      { p: 80 / 600, foldFlatten: 0 },
      { p: 340 / 600, morph: 1, fold: 0.18 },
      { p: 420 / 600, foldFlatten: 1 },
      { p: 1, morph: 1, fold: 0.18, foldFlatten: 1 },
    ]);
    expect(rail.liveLoop.keyframes).toEqual([
      { p: 0, fold: 0.01, foldPhase: 0, opacity: 0.6 },
      { p: 0.5, fold: 0.02, foldPhase: 1 },
      { p: 1, fold: 0.01, foldPhase: 0 },
    ]);
    for (const v of gpu)
      for (const k of [...v.assembly, ...v.exit, ...v.takeover.keyframes, ...v.liveLoop.keyframes])
        for (const n of Object.values(k)) expect(Number.isFinite(n)).toBe(true);
  });
});
