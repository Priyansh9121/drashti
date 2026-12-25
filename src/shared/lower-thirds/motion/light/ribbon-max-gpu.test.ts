import { describe, expect, it } from 'vitest';
import type {
  Point3D29,
  TemplateVolume29,
  VolumeKeyframe29,
} from '../../templates/lower-third-template-types';
import { ORNAMENT_VOLUME_PROFILES } from '../../volumes/max-ornament';
import {
  ltLoopMs29,
  ltSample29,
  type LtBox29,
  type LtKey29,
  type LtMotion29,
  type LtMotionFrame29,
  type LtMotionPhase29,
  type LtNodeFrame29,
} from '../kit/contract';
import { ltMotionProblems29, sampleLtBox29 } from '../kit/conformance';
import {
  LT_GPU_SECTION_MIN_29,
  ltGpuChannel29,
  ltGpuProblems29,
  ltGpuSpace29,
  type LtGpuChannel29,
  type LtGpuSpace29,
} from './gpu';
import { bump29, pulseCentre29, rad29 } from './maxb-ribbon-kit';
import { maxcWithoutFromInk29 } from './maxc-gpu-test-kit';
import {
  RIBBON_GL_29,
  RIBBON_GL_EXIT_PULSE,
  RIBBON_GL_EXIT_TWIST_DEG,
  RIBBON_GL_LOOP_PULSE,
  RIBBON_GL_LOOP_TWIST_DEG,
  RIBBON_GL_SEGMENTS,
  ribbonGl29,
  ribbonGlGpu29,
} from './ribbon-gl';
import { RIBBON_WAVE_29, RIBBON_WAVE_TAKEOVER_FOLD_PX, ribbonWave29, ribbonWaveGpu29 } from './ribbon-wave';

/*
 * SC-MAXG2: ribbon-gl and ribbon-wave draw their full authored Max design on the GPU (decision D5), built per band by
 * gpuFor(box) in the ONE unit space. The Pro flat twin (scene/frame) and the words must not change at all.
 */

/** Three measured bands: the sample, a narrower and shorter one, and a hi-dpi one of another authored size. */
const SAMPLE: LtBox29 = sampleLtBox29();
const NARROW: LtBox29 = { ...SAMPLE, width: 900, height: 160 };
const HIDPI: LtBox29 = { ...SAMPLE, width: 2700, height: 480, px: 2 };
const BANDS: Readonly<Record<string, LtBox29>> = { sample: SAMPLE, narrow: NARROW, hidpi: HIDPI };
/** A takeover's outgoing band: another band, 40 px right and 30 px up. */
const fromFor = (box: LtBox29): LtBox29 => ({ ...(box === NARROW ? SAMPLE : NARROW), x: 40, y: -30 });
const BAND_LIST = Object.entries(BANDS);
const ITEMS: readonly LtMotion29[] = [ribbonGl29, ribbonWave29];
const PHASES: readonly LtMotionPhase29[] = ['in', 'out', 'still', 'takeover'];

/** cyrb53: a 53-bit string hash (no node:crypto in shared code), as 14 hex digits. */
function digest(text: string, seed = 0): string {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0');
}

/** Every ms a 60 fps clock reads across a phase, and its end. */
function times(length: number): number[] {
  const out: number[] = [];
  for (let i = 0; (i * 1000) / 60 < length; i++) out.push((i * 1000) / 60);
  out.push(length);
  return out;
}

/**
 * The whole Pro flat twin of one item on one band, as one hash: scene() and every 60 fps frame of every owned phase
 * (still: one loop of the mode's own period) in Bold, Calm and Reduced, a takeover both from its own band and from
 * another band 40 px right and 30 px up. Words (native name/role, fromWords) are part of every frame.
 */
function twinDigest(motion: LtMotion29, box: LtBox29): string {
  const from = fromFor(box);
  const parts: string[] = [];
  for (const mode of ['bold', 'calm', 'reduced'] as const) {
    const ctx = {
      box,
      movement: mode === 'calm' ? ('calm' as const) : ('bold' as const),
      reduced: mode === 'reduced',
    };
    parts.push(JSON.stringify(motion.scene(ctx)));
    for (const phase of motion.owns) {
      const length: Record<LtMotionPhase29, number> = {
        in: motion.inMs,
        out: motion.outMs,
        takeover: motion.takeoverMs,
        still: mode === 'calm' ? 24000 : motion.loopMs,
      };
      for (const ms of times(length[phase])) {
        parts.push(JSON.stringify(motion.frame(phase, ms, ctx)));
        if (phase === 'takeover') parts.push(JSON.stringify(motion.frame(phase, ms, { ...ctx, from })));
      }
    }
  }
  return `${digest(parts.join('\n'))}:${String(parts.length)}`;
}

/**
 * Measured at 5356992e5 (before any change of this branch), with this same test code, but for sc-ltv2's D3 (a takeover
 * starts where the outgoing band is drawn: ctx.from x/y, here 40, -30; lead-approved). sc-ltv2's D4 takeover fromInk
 * (lead-approved) is the twin's other change: without it, the twin is exactly this. A takeover from an outgoing band
 * at this band's own place is exactly as before D3.
 */
const TWIN_AT_BASE: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  'ribbon-gl': { sample: '1b4fe73955d3a5:3318', narrow: '014d9856caa577:3318', hidpi: '1631c3df7bb383:3318' },
  'ribbon-wave': {
    sample: '05fc4e7189566c:3318',
    narrow: '1425bc94f8bd63:3318',
    hidpi: '0d0027ab907064:3318',
  },
};
/** The twin with sc-ltv2's D4 takeover fromInk on the shared parts, measured at 8ac265b463, and moved by D3 since. */
const TWIN_WITH_FROM_INK: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  'ribbon-gl': { sample: '008c1fcf8d9d9d:3318', narrow: '064367fc4b98a3:3318', hidpi: '14222873fdc51e:3318' },
  'ribbon-wave': {
    sample: '0fd57cd29a2dcd:3318',
    narrow: '0eecad9a13feb7:3318',
    hidpi: '0c75fc12e3e89e:3318',
  },
};

describe('the Pro flat twin and the words are unchanged (pinned at the base, every frame)', () => {
  it.each(ITEMS.map((motion) => [motion.id, motion] as const))('%s', (id, motion) => {
    const now = Object.fromEntries(BAND_LIST.map(([band, box]) => [band, twinDigest(motion, box)]));
    expect(now).toEqual(TWIN_WITH_FROM_INK[id]);
    const bare = Object.fromEntries(
      BAND_LIST.map(([band, box]) => [band, twinDigest(maxcWithoutFromInk29(motion), box)]),
    );
    expect(bare).toEqual(TWIN_AT_BASE[id]);
    // The loop wraps where the item says (a sanity check of the sampler, not of the twin).
    expect(ltLoopMs29(motion.loopMs, motion.loopMs)).toBe(0);
  });
});

/** The item's own per-band build (every item here has one). */
const buildOf =
  (motion: LtMotion29) =>
  (box: LtBox29): readonly TemplateVolume29[] => {
    const volumes = motion.gpuFor?.(box);
    if (!volumes) throw new Error(`${motion.id}: no gpuFor`);
    return volumes;
  };
const listOf = (volume: TemplateVolume29, phase: LtMotionPhase29): readonly VolumeKeyframe29[] =>
  phase === 'in'
    ? volume.assembly
    : phase === 'out'
      ? volume.exit
      : phase === 'takeover'
        ? volume.takeover.keyframes
        : volume.liveLoop.keyframes;
const lengthOf = (motion: LtMotion29, phase: LtMotionPhase29): number =>
  phase === 'in'
    ? motion.inMs
    : phase === 'out'
      ? motion.outMs
      : phase === 'takeover'
        ? motion.takeoverMs
        : motion.loopMs;
const volumeOf = (volumes: readonly TemplateVolume29[], id: string): TemplateVolume29 => {
  const found = volumes.find((v) => v.id === id);
  if (!found) throw new Error(`no volume ${id}`);
  return found;
};

/** A volume's point at `fraction` of its path's arc length from path[0], in frame units (anchor added). */
function alongPath(volume: TemplateVolume29, fraction: number): Point3D29 {
  const pts = volume.path;
  const lengths = [0];
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1] ?? [0, 0, 0], pts[i] ?? [0, 0, 0]];
    lengths.push((lengths[i - 1] ?? 0) + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
  }
  const goal = fraction * (lengths[lengths.length - 1] ?? 0);
  let i = 1;
  while (i < pts.length - 1 && (lengths[i] ?? 0) < goal) i++;
  const [a, b] = [pts[i - 1] ?? [0, 0, 0], pts[i] ?? [0, 0, 0]];
  const span = (lengths[i] ?? 0) - (lengths[i - 1] ?? 0);
  const u = span > 0 ? (goal - (lengths[i - 1] ?? 0)) / span : 0;
  const [x, y, z] = volume.position;
  return [x + a[0] + (b[0] - a[0]) * u, y + a[1] + (b[1] - a[1]) * u, z + a[2] + (b[2] - a[2]) * u];
}

describe('gpuFor builds each band in the ONE unit space, inside the kernel contract', () => {
  it.each(ITEMS.map((motion) => [motion.id, motion] as const))('%s on three bands', (_id, motion) => {
    const build = buildOf(motion);
    // gpu is the sample band's snapshot (conformance checks the same, JSON-equal).
    expect(motion.gpu).toEqual(build(sampleLtBox29()));
    for (const [band, box] of BAND_LIST) {
      const volumes = build(box);
      expect(ltGpuProblems29(volumes), band).toEqual([]);
      for (const movement of ['bold', 'calm'] as const)
        for (const reduced of [false, true]) {
          const ctx = { box, movement, reduced };
          expect(ltMotionProblems29(motion, ctx), `${band} ${movement} ${String(reduced)}`).toEqual([]);
          expect(ltMotionProblems29(motion, { ...ctx, from: fromFor(box) }), `${band} from`).toEqual([]);
        }
      for (const volume of volumes) {
        expect(ORNAMENT_VOLUME_PROFILES).toContain(volume.profile);
        expect(volume.geometry).toBe('swept-profile');
        expect(volume.depth).toBeGreaterThanOrEqual(LT_GPU_SECTION_MIN_29);
        expect(volume.thickness ?? LT_GPU_SECTION_MIN_29).toBeGreaterThanOrEqual(LT_GPU_SECTION_MIN_29);
      }
    }
    // The same authored size at twice the pixels is the same volumes: units are authored px / 100.
    expect(build({ ...HIDPI, width: HIDPI.width / 2, height: HIDPI.height / 2, px: 1 })).toEqual(
      build(HIDPI),
    );
  });

  it('places ribbon-gl on its band: strip end to end on the axis, as broad as p0, the twin perspective', () => {
    for (const [, box] of BAND_LIST) {
      const s = ltGpuSpace29(box);
      const [strip, rail, shadow] = ribbonGlGpu29(box);
      if (!strip || !rail || !shadow) throw new Error('volumes');
      expect(strip.position[0]).toBeCloseTo(-s.halfWidth, 6);
      expect(strip.position[1]).toBeCloseTo((0.5 - 0.654) * 2 * s.halfHeight, 6);
      expect(strip.path[strip.path.length - 1]?.[0]).toBeCloseTo(2 * s.halfWidth, 6);
      expect(Math.max(...strip.path.map(([, , z]) => z))).toBeCloseTo(0.6, 3);
      expect(strip.depth).toBeCloseTo((0.2 * s.height) / 100, 6);
      expect(strip.light).toEqual({ colourRole: 'text', edge: 'hard', facing: 30 });
      expect(strip.view).toEqual({ kind: 'perspective', focal: 12, vanish: [0, strip.position[1]] });
      expect(rail.depth).toBeCloseTo((0.008 * s.height) / 100, 6);
      expect(rail.material.colourRole).toBe('ground');
      expect(rail.position[2]).toBeGreaterThan(0);
      expect(shadow.position[2]).toBeCloseTo(-0.12, 6);
      expect(shadow.position[1]).toBeCloseTo((0.5 - 0.6825) * 2 * s.halfHeight, 6);
      expect(shadow.view).toEqual(strip.view);
      // p2's stretch of the strip (its x share of p0, as the strip's own contour), inside the band.
      expect(shadow.contour).toEqual({ span: [0.02, 0.98], closed: false });
      // Spread by the perspective's ratio: its point at each contour place draws where the strip's does there (to
      // the 6-place units), 12 px behind it.
      if (strip.view?.kind !== 'perspective') throw new Error('view');
      const { focal } = strip.view;
      const drawnX = ([x, , z]: Point3D29) => (x * focal) / (focal - z);
      expect(shadow.path).toHaveLength(64);
      shadow.path.forEach(([px, y, z], i) => {
        const at = alongPath(strip, 0.02 + (0.96 * i) / 63);
        const own: Point3D29 = [shadow.position[0] + px, shadow.position[1] + y, shadow.position[2] + z];
        expect(y).toBe(0);
        expect(own[2] - at[2]).toBeCloseTo(-0.12, 5);
        expect(Math.abs(drawnX(own) - drawnX(at))).toBeLessThan(3e-6);
        expect(Math.abs(own[0])).toBeLessThanOrEqual(s.halfWidth);
      });
      expect([strip, rail, shadow].map((v) => v.id)).toEqual([
        'ribbon-gl-p0',
        'ribbon-gl-p1',
        'ribbon-gl-p2',
      ]);
    }
  });

  it('places ribbon-wave on its band: a sheet as tall as p0 folding as the twin chain, its upper-edge rail', () => {
    for (const [, box] of BAND_LIST) {
      const s = ltGpuSpace29(box);
      const [sheet, rail] = ribbonWaveGpu29(box);
      if (!sheet || !rail) throw new Error('volumes');
      expect(sheet.fold).toEqual({ panels: 36, panelsPerFold: 4, sections: 3 });
      expect(sheet.path).toHaveLength(37);
      expect(sheet.depth).toBeCloseTo((0.42 * s.height) / 100, 6);
      expect(sheet.position[1]).toBeCloseTo((0.5 - 0.73) * 2 * s.halfHeight, 6);
      expect(rail.position[1]).toBeCloseTo((0.5 - 0.52) * 2 * s.halfHeight, 6);
      expect(sheet.view).toEqual({ kind: 'oblique', perZ: [0, -(0.05 * s.height) / 18] });
      expect(rail.fold).toEqual(sheet.fold);
      expect(rail.view).toEqual(sheet.view);
      expect([sheet.material.colourRole, rail.material.colourRole]).toEqual(['accent', 'text']);
    }
  });
});

/** An expected channel: a constant, or a function of ms into the phase. */
type Expect = number | ((ms: number) => number);
type Table = Readonly<
  Record<string, Partial<Record<LtMotionPhase29, Partial<Record<LtGpuChannel29, Expect>>>>>
>;
const track =
  (keys: readonly LtKey29[], map: (v: number) => number = (v) => v) =>
  (ms: number): number =>
    map(ltSample29(keys, ms));
const G = RIBBON_GL_29;
const RW = RIBBON_WAVE_29;
const restLight = ltSample29(G.loop.p0LightOpacity, 0);
const shadowLanded = ltSample29(G.in.p2Opacity, G.in.durationMs);
/** The shadow's drawn part ends at the strip's head h: a gap centred at (1 + h) / 2, 1 - h long. */
const toHead = (keys: readonly LtKey29[]) => ({
  gapAt: track(keys, (h) => (1 + h) / 2),
  gapLength: track(keys, (h) => 1 - h),
});
const units = (px: number) => px / 100;

/** Every channel each volume keys per phase, as the authored tracks read through their own unit change. */
const AUTHORED: Table = {
  'ribbon-gl-p0': {
    in: {
      sweep: track(G.in.p0ExtensionProgress),
      twist: track(G.in.p0TorsionDeg),
      lightOpacity: restLight,
    },
    out: {
      sweep: track(G.out.p0LengthScale),
      twist: RIBBON_GL_EXIT_TWIST_DEG,
      twistWidth: RIBBON_GL_EXIT_PULSE,
      twistAt: track(G.out.p0TorsionExit, (v) => pulseCentre29(v, RIBBON_GL_EXIT_PULSE)),
      lightOpacity: restLight,
    },
    takeover: {
      morph: track(G.takeover.sharedStripSplineMorph),
      twist: track(G.takeover.toP0TorsionDeg),
      lightOpacity: restLight,
    },
    still: {
      twist: RIBBON_GL_LOOP_TWIST_DEG,
      twistWidth: RIBBON_GL_LOOP_PULSE,
      twistAt: track(G.loop.p0TorsionPhase, (v) => pulseCentre29(v, RIBBON_GL_LOOP_PULSE)),
      lightOpacity: track(G.loop.p0LightOpacity),
    },
  },
  'ribbon-gl-p1': {
    in: { sweep: track(G.in.p0ExtensionProgress), opacity: 0.6 },
    out: { sweep: track(G.out.p0LengthScale), opacity: 0.6 },
    takeover: { morph: track(G.takeover.sharedStripSplineMorph), opacity: 0.6 },
    still: { opacity: 0.6 },
  },
  'ribbon-gl-p2': {
    in: { ...toHead(G.in.p0ExtensionProgress), opacity: track(G.in.p2Opacity) },
    out: { ...toHead(G.out.p0LengthScale), opacity: shadowLanded },
    takeover: { morph: track(G.takeover.sharedStripSplineMorph), opacity: shadowLanded },
    still: { opacity: shadowLanded },
  },
  'ribbon-wave-p0': {
    in: { fold: track(RW.in.p0FoldDepthPx, units), foldFlatten: track(RW.in.p0UnfoldProgress) },
    out: { foldStack: track(RW.out.p0StackProgress), opacity: track(RW.out.p0Opacity) },
    takeover: {
      morph: track(RW.takeover.sharedSheetEdgeContourMorph),
      fold: track(RW.takeover.sharedSheetEdgeContourMorph, (m) => units(RIBBON_WAVE_TAKEOVER_FOLD_PX) * m),
      foldFlatten: track(RW.takeover.toP0UnfoldProgress),
    },
    still: { fold: track(RW.loop.p0FoldDepthPx, units), foldPhase: track(RW.loop.p0FoldPhase) },
  },
  'ribbon-wave-p1': {
    in: {
      fold: track(RW.in.p0FoldDepthPx, units),
      foldFlatten: track(RW.in.p0UnfoldProgress),
      sweep: track(RW.in.p1DrawProgress),
      opacity: 0.6,
    },
    out: { foldStack: track(RW.out.p0StackProgress), opacity: track(RW.out.p0Opacity, (v) => 0.6 * v) },
    takeover: {
      morph: track(RW.takeover.sharedSheetEdgeContourMorph),
      fold: track(RW.takeover.sharedSheetEdgeContourMorph, (m) => units(RIBBON_WAVE_TAKEOVER_FOLD_PX) * m),
      foldFlatten: track(RW.takeover.toP0UnfoldProgress),
      opacity: 0.6,
    },
    still: { fold: track(RW.loop.p0FoldDepthPx, units), foldPhase: track(RW.loop.p0FoldPhase), opacity: 0.6 },
  },
};
/** The authored key times of a phase's tracks (every channel is read exactly there too). */
const keyTimes = (motion: LtMotion29, phase: LtMotionPhase29): number[] => {
  const authored = motion === ribbonGl29 ? G : RW;
  const block = phase === 'still' ? authored.loop : authored[phase];
  return Object.values(block).flatMap((value) =>
    Array.isArray(value) ? (value as readonly LtKey29[]).map((key) => key.atMs) : [],
  );
};

describe("each phase's channels are the authored keys, read the kernel's way", () => {
  it.each(ITEMS.map((motion) => [motion.id, motion] as const))('%s', (_id, motion) => {
    const build = buildOf(motion);
    for (const [band, box] of BAND_LIST)
      for (const volume of build(box))
        for (const phase of PHASES) {
          const want = AUTHORED[volume.id]?.[phase] ?? {};
          const list = listOf(volume, phase);
          const length = lengthOf(motion, phase);
          // Keyed: exactly the table's channels; every other channel (z, opacity 1, ...) is at rest.
          const keyed = new Set(list.flatMap((key) => Object.keys(key)));
          keyed.delete('p');
          expect([...keyed].sort(), `${band} ${volume.id} ${phase}`).toEqual(Object.keys(want).sort());
          for (const ms of [...times(length), ...keyTimes(motion, phase)]) {
            const p = ms / length;
            expect(ltGpuChannel29(list, 'z', p)).toBe(0);
            const all: Partial<Record<LtGpuChannel29, Expect>> = { opacity: 1, ...want };
            for (const [channel, value] of Object.entries(all) as [LtGpuChannel29, Expect][]) {
              const wanted = typeof value === 'number' ? value : value(ms);
              const got = ltGpuChannel29(list, channel, p) ?? Number.NaN;
              expect(
                Math.abs(got - wanted),
                `${band} ${volume.id} ${phase} ${channel} @${String(ms)}`,
              ).toBeLessThan(1e-9);
            }
          }
        }
  });
});

/** A twin node by id. */
const node = (frame: LtMotionFrame29, id: string): LtNodeFrame29 => {
  const found = frame.nodes?.find((n) => n.id === id);
  if (!found) throw new Error(`no node ${id}`);
  return found;
};
/** Units (frame space) -> band px. */
const toPx = (s: LtGpuSpace29, x: number, y: number): readonly [number, number] => [
  s.centre[0] + x * s.bandPxPerUnit,
  s.centre[1] - y * s.bandPxPerUnit,
];

/**
 * The fold chain exactly as VolumeFold29 documents it (what the kernel draws), from a volume's keys at p: each hinge's
 * [x, z] relative to the anchor along a straight path running +x.
 */
function foldChain(
  volume: TemplateVolume29,
  list: readonly VolumeKeyframe29[],
  p: number,
): [number, number][] {
  const f = volume.fold;
  if (!f) throw new Error('no fold');
  const c = (channel: LtGpuChannel29) => ltGpuChannel29(list, channel, p) ?? 0;
  const [fold, phase, flatten, stack] = [c('fold'), c('foldPhase'), c('foldFlatten'), c('foldStack')];
  const L = (volume.path[volume.path.length - 1]?.[0] ?? 0) / f.panels;
  const tri = (t: number) => 1 - Math.abs(2 * (t - Math.floor(t)) - 1);
  const d = (j: number) => {
    const k = Math.min(f.sections - 1, Math.floor((j * f.sections) / f.panels));
    const share = 1 - Math.min(1, Math.max(0, f.sections * flatten - k));
    return fold * share * tri(j / f.panelsPerFold + phase);
  };
  const out: [number, number][] = [[0, d(0)]];
  let [x, z] = [0, d(0)];
  for (let j = 0; j < f.panels; j++) {
    const fan = j % 2 === 0 ? 0 : j % 4 === 1 ? Math.PI * stack : -Math.PI * stack;
    const turn = Math.asin(Math.min(1, Math.max(-1, (d(j + 1) - d(j)) / L))) + fan;
    x += L * Math.cos(turn);
    z += L * Math.sin(turn);
    out.push([x, z]);
  }
  return out;
}
/** The twin's upper edge vertices from p1's path. */
const edgeOf = (frame: LtMotionFrame29) =>
  (node(frame, 'p1').d ?? '')
    .split(/[ML]/u)
    .filter(Boolean)
    .map((part) => part.trim().split(' ').map(Number));

describe('the GPU volumes, read by the contract, draw what the Pro flat twin draws', () => {
  it('ribbon-wave: the fold chain through the oblique view is the twin upper edge, every frame', () => {
    let worst = 0;
    for (const [band, box] of BAND_LIST) {
      const s = ltGpuSpace29(box);
      const rail = volumeOf(ribbonWaveGpu29(box), 'ribbon-wave-p1');
      const sheet = volumeOf(ribbonWaveGpu29(box), 'ribbon-wave-p0');
      const view = rail.view;
      if (view?.kind !== 'oblique') throw new Error('oblique');
      const ctx = { box, movement: 'bold' as const, reduced: false };
      const check = (phase: LtMotionPhase29, ms: number, frame: LtMotionFrame29) => {
        const p = ms / lengthOf(ribbonWave29, phase);
        const chain = foldChain(rail, listOf(rail, phase), p);
        const edge = edgeOf(frame);
        expect(edge).toHaveLength(chain.length);
        chain.forEach(([x, z], j) => {
          const [ax, ay] = rail.position;
          const [px, py] = toPx(s, ax + x + view.perZ[0] * z, ay + view.perZ[1] * z);
          const [tx = Number.NaN, ty = Number.NaN] = edge[j] ?? [];
          worst = Math.max(worst, Math.abs(px - tx), Math.abs(py - ty));
          expect(Math.abs(px - tx), `${band} ${phase} @${String(ms)} hinge ${String(j)} x`).toBeLessThan(
            0.001,
          );
          expect(Math.abs(py - ty), `${band} ${phase} @${String(ms)} hinge ${String(j)} y`).toBeLessThan(
            0.001,
          );
        });
        // The sheet folds by the same chain as its edge.
        expect(foldChain(sheet, listOf(sheet, phase), p)).toEqual(chain);
        // The edge's paint is the rail's opacity (the twin rounds to 3 places).
        const opacity = ltGpuChannel29(listOf(rail, phase), 'opacity', p) ?? Number.NaN;
        expect(
          Math.abs(opacity - (node(frame, 'p1').opacity ?? 1)),
          `${band} ${phase} @${String(ms)} opacity`,
        ).toBeLessThan(0.0005 + 1e-9);
      };
      for (const phase of ['in', 'out', 'still'] as const)
        for (const ms of times(lengthOf(ribbonWave29, phase)))
          check(phase, ms, ribbonWave29.frame(phase, ms, ctx));
      // Takeover: once the contour morph is done (340 ms on), the folds are the twin's exactly.
      for (const ms of times(ribbonWave29.takeoverMs).filter((t) => t >= 340))
        check('takeover', ms, ribbonWave29.frame('takeover', ms, ctx));
    }
    expect(worst).toBeLessThan(0.001);
  });

  it('ribbon-gl: the twist and the lit faces are the twin quads, every frame', () => {
    for (const [band, box] of BAND_LIST) {
      const strip = volumeOf(ribbonGlGpu29(box), 'ribbon-gl-p0');
      const facing = rad29(strip.light?.facing ?? Number.NaN);
      const ctx = { box, movement: 'bold' as const, reduced: false };
      for (const phase of PHASES)
        for (const ms of times(lengthOf(ribbonGl29, phase))) {
          const list = listOf(strip, phase);
          const p = ms / lengthOf(ribbonGl29, phase);
          const c = (channel: LtGpuChannel29) => ltGpuChannel29(list, channel, p) ?? Number.NaN;
          const [twist, at, width, light] = [c('twist'), c('twistAt'), c('twistWidth'), c('lightOpacity')];
          // VolumeKeyframe29.twist: a pulse when twistWidth > 0, else a helicoid; s along the DRAWN part.
          const turn = (s: number) => rad29(width > 0 ? twist * bump29((s - at) / width) : twist * s);
          const frame = ribbonGl29.frame(phase, ms, ctx);
          for (let i = 0; i < RIBBON_GL_SEGMENTS; i++) {
            const t = (turn(i / RIBBON_GL_SEGMENTS) + turn((i + 1) / RIBBON_GL_SEGMENTS)) / 2;
            const lit = Math.cos(t) > 0 ? (light * Math.max(0, Math.cos(t - facing))) / Math.cos(facing) : 0;
            const twin = node(frame, `p0-light-${String(i)}`).opacity ?? Number.NaN;
            expect(Math.abs(lit - twin), `${band} ${phase} @${String(ms)} quad ${String(i)}`).toBeLessThan(
              0.0005 + 1e-9,
            );
          }
          // The centreline's and the depth shadow's paint.
          for (const [id, part] of [
            ['ribbon-gl-p1', 'p1'],
            ['ribbon-gl-p2', 'p2'],
          ] as const) {
            const volume = volumeOf(ribbonGlGpu29(box), id);
            const opacity = ltGpuChannel29(listOf(volume, phase), 'opacity', p) ?? Number.NaN;
            expect(
              Math.abs(opacity - (node(frame, part).opacity ?? 1)),
              `${band} ${id} ${phase}`,
            ).toBeLessThan(0.0005 + 1e-9);
          }
        }
    }
  });

  it('ribbon-gl: the drawn strip, rail and shadow end where the twin ones do (arc length vs the twin u)', () => {
    const head = alongPath;
    const worst: Record<string, number> = {};
    for (const [band, box] of BAND_LIST) {
      const s = ltGpuSpace29(box);
      const volumes = ribbonGlGpu29(box);
      const [strip, rail, shadow] = [0, 1, 2].map((i) => volumes[i]);
      if (!strip || !rail || !shadow || strip.view?.kind !== 'perspective') throw new Error('volumes');
      const { focal, vanish } = strip.view;
      const draw = ([x, y, z]: Point3D29) => {
        const k = focal / (focal - z);
        return toPx(s, vanish[0] + (x - vanish[0]) * k, vanish[1] + (y - vanish[1]) * k);
      };
      const ctx = { box, movement: 'bold' as const, reduced: false };
      for (const phase of ['in', 'out'] as const)
        for (const ms of times(lengthOf(ribbonGl29, phase))) {
          const p = ms / lengthOf(ribbonGl29, phase);
          const sweep = ltGpuChannel29(listOf(strip, phase), 'sweep', p) ?? Number.NaN;
          const twin = node(ribbonGl29.frame(phase, ms, ctx), 'p1');
          const [x2, y2] = draw(head(strip, sweep));
          const [r2] = draw(head(rail, sweep));
          const [x1] = draw(head(strip, 0));
          // Gaps in authored px (band px / px), signed where the sign matters.
          const off = (name: string, bandPx: number) => {
            const key = `${band} ${name}`;
            worst[key] = Math.max(worst[key] ?? -Infinity, bandPx / box.px);
          };
          off('strip end', Math.abs(x2 - (twin.x2 ?? 0)));
          off('strip axis', Math.abs(y2 - (twin.y2 ?? 0)));
          off('strip start', Math.abs(x1 - (twin.x1 ?? 0)));
          off('rail end', Math.abs(r2 - (twin.x2 ?? 0)));
          // The depth shadow: its contour [c0, c1] less its gap, which runs from the strip's head past the end.
          const shade = node(ribbonGl29.frame(phase, ms, ctx), 'p2');
          const list = listOf(shadow, phase);
          const c = (channel: LtGpuChannel29) => ltGpuChannel29(list, channel, p) ?? Number.NaN;
          const [c0, c1] = shadow.contour?.span ?? [0, 1];
          const [gapAt, gapLength] = [c('gapAt'), c('gapLength')];
          if (gapLength > 0) expect(gapAt + gapLength / 2).toBeGreaterThanOrEqual(c1);
          const last = gapLength > 0 ? Math.min(c1, gapAt - gapLength / 2) : c1;
          const [left, right] = [shade.x ?? 0, (shade.x ?? 0) + (shade.width ?? 0)];
          if (last > c0) {
            const [l] = draw(head(shadow, 0));
            const [r] = draw(head(shadow, (last - c0) / (c1 - c0)));
            off('shadow left', Math.abs(l - left));
            off('shadow right', Math.abs(r - right));
            // Behind the strip on its path, its head never runs ahead of the strip's.
            off('shadow ahead of strip', r - x2);
          } else off('shadow right', shade.width ?? 0);
        }
    }
    console.log('SC-MAXG2 ribbon-gl extents vs twin (authored px):', JSON.stringify(worst));
    for (const [name, value] of Object.entries(worst)) {
      if (name.endsWith('strip start') || name.endsWith('strip axis'))
        expect(value, name).toBeLessThan(0.001);
      else if (name.endsWith('ahead of strip')) expect(value, name).toBeLessThan(0.25);
      else if (name.includes('shadow')) expect(value, name).toBeLessThan(2.5);
      else expect(value, name).toBeLessThan(2);
    }
  });
});
