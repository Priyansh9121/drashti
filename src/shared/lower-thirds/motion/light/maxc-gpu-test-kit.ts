/**
 * Test helpers for the maxc items' GPU volumes (beam-gl, gold-thread). No test runner import, so both items' tests
 * share one definition. Pure: no DOM, GPU, clock or randomness.
 */
import type { Point2D29, TemplateVolume29 } from '../../templates/lower-third-template-types';
import { sampleLtBox29, sampleLtContext29 } from '../kit/conformance';
import type { LtBox29, LtMotion29, LtMotionContext29 } from '../kit/contract';

/** The Max triangle budget (TemplateGpu29.triangleBudget, the kernel's default in max-template-volume.tsx). */
export const MAXC_TRIANGLE_BUDGET_29 = 18000;

/** Three measured bands: the sample (1080p, px 1), a wide one at px 1.25 and a narrow one at px 0.75. */
export function maxcBands29(): LtBox29[] {
  const box = sampleLtBox29();
  return [box, { ...box, width: 1600, height: 260, px: 1.25 }, { ...box, width: 640, height: 150, px: 0.75 }];
}

/** A short, stable digest of a string (two FNV-1a 32-bit passes): for pinning an output, not for security. */
export function maxcDigest29(text: string): string {
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ text.length;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x5bd1e995);
  }
  const hex = (n: number) => (n >>> 0).toString(16).padStart(8, '0');
  return `${hex(a)}${hex(b)}:${String(text.length)}`;
}

/**
 * Everything the Pro flat twin paints, words included: scene() and 41 frames through each owned phase (two loops of
 * still), on the three bands, in Bold, Calm, Reduced and a takeover from another band. Digested with every number
 * rounded to 1e-9: V8 builds differ in the last bit of some Math results (Node 22 and Electron's Node 24 do here),
 * which no frame can show.
 */
export function maxcTwinPrint29(motion: LtMotion29): string {
  const rows: unknown[] = [];
  const box = sampleLtBox29();
  const from = { ...box, width: 900, height: 160, x: 40, y: -20 };
  const more: Partial<LtMotionContext29>[] = [{}, { movement: 'calm' }, { reduced: true }, { from }];
  for (const band of maxcBands29())
    for (const extra of more) {
      const ctx = sampleLtContext29({ ...extra, box: band });
      rows.push(motion.scene(ctx));
      for (const phase of motion.owns) {
        const length =
          phase === 'in'
            ? motion.inMs
            : phase === 'out'
              ? motion.outMs
              : phase === 'takeover'
                ? motion.takeoverMs
                : 2 * motion.loopMs;
        for (let i = 0; i <= 40; i++) rows.push(motion.frame(phase, (length * i) / 40, ctx));
      }
    }
  return maxcDigest29(
    JSON.stringify(rows, (_key, value: unknown) =>
      typeof value === 'number' ? Math.round(value * 1e9) / 1e9 : value,
    ),
  );
}

/**
 * The item with every frame node's fromInk left out (sc-ltv2, D4: a takeover's share of the outgoing look's colour,
 * a lead-approved addition to the flat twin): the twin as it was before it, for pinning that nothing else changed.
 */
export function maxcWithoutFromInk29(motion: LtMotion29): LtMotion29 {
  return {
    ...motion,
    frame: (phase, ms, ctx) => {
      const frame = motion.frame(phase, ms, ctx);
      return frame.nodes
        ? { ...frame, nodes: frame.nodes.map(({ fromInk: _fromInk, ...node }) => node) }
        : frame;
    },
  };
}

/**
 * Where the kernel draws a point given in a volume's own units (relative to its anchor), by the contract
 * (lower-third-template-types.ts): skewX (x += skewX * y) and scaleZ act about the anchor, then the anchor is
 * added, then the view projects it (one-point perspective: vanish + (xy - vanish) * focal / (focal - z)).
 */
export function maxcDrawn29(
  volume: TemplateVolume29,
  [x, y, z]: readonly [number, number, number],
  { skewX = 0, scaleZ = 1 }: { skewX?: number; scaleZ?: number } = {},
): Point2D29 {
  const [ax, ay, az] = volume.position;
  const world = [ax + x + skewX * y, ay + y, az + z * scaleZ] as const;
  const view = volume.view;
  if (view?.kind !== 'perspective') return [world[0], world[1]];
  const k = view.focal / (view.focal - world[2]);
  const [vx, vy] = view.vanish;
  return [vx + (world[0] - vx) * k, vy + (world[1] - vy) * k];
}

/**
 * A swept flat ribbon's corner on a straight path, in its own units: the path point at `along` (0..1), moved across
 * the path by `across` (-1..1, the left side of the path's direction, in half its depth) and toward the viewer by
 * `toward` (-1..1, in half its thickness). The kernel's frame: the broad side faces the viewer.
 */
export function maxcRibbonPoint29(
  volume: TemplateVolume29,
  along: number,
  across: number,
  toward: number,
): [number, number, number] {
  const [a, b] = [volume.path[0], volume.path[volume.path.length - 1]];
  if (!a || !b) return [0, 0, 0];
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const length = Math.hypot(dx, dy) || 1;
  const [sx, sy] = [-dy / length, dx / length];
  const half = volume.depth / 2;
  const thick = (volume.thickness ?? volume.depth) / 2;
  return [
    a[0] + dx * along + sx * half * across,
    a[1] + dy * along + sy * half * across,
    a[2] + (b[2] - a[2]) * along + thick * toward,
  ];
}

/** The kernel's profile outlines' sides (max-ornament-three.ts: a ribbon and a channel are polygons, a rail 12-sided). */
const SIDES: Readonly<Record<string, number>> = {
  'flat-ribbon': 4,
  'open-rectangular-channel': 8,
  'rounded-rail': 12,
};

/**
 * The most triangles the kernel's mesh for these volumes can hold. A swept profile that keys a live channel is drawn
 * in fixed buffers (max-ornament-live.ts): segmentsMax + 1 + 2 x path points + 16 rings, 2 triangles a side between
 * rings, the same again for a light pass, and 8 span caps of (sides - 2) triangles; a static sweep holds fewer. A
 * chamfered solid's outline of n corners, extruded with at most 3 bevel rings a side, holds under 16 n.
 */
export function maxcTriangles29(volumes: readonly TemplateVolume29[]): number {
  let count = 0;
  for (const volume of volumes) {
    const sides = SIDES[volume.profile] ?? 12;
    if (volume.geometry === 'chamfered-solid') {
      count += 16 * volume.path.length;
      continue;
    }
    if (volume.geometry === 'point-field') throw new Error('maxc items have no point fields');
    const rings = volume.segmentsMax + 1 + 2 * volume.path.length + 16;
    const passes = volume.light ? 2 : 1;
    count += (rings - 1) * sides * 2 * passes + 8 * (sides - 2);
  }
  return count;
}
