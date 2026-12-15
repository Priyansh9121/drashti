import { TEMPLATE_PAINT_REST_29, type TemplatePaintPose29 } from './lower-third-template-frame-29';
import type { SceneNode29, TemplateScene29 } from './lower-third-template-types-29';
import { reworkPaintTargets29, type LtReworkPaintTarget29 } from './lt-rework-channels-29-rw1';
import {
  ltReworkItem29,
  sampleReworkPhase29,
  type LtReworkMovement29,
  type LtReworkPhaseName29,
} from './lt-rework-sample-29-rw1';
import type { LtReworkItem29, LtReworkPart29 } from './lt-rework-types-29-rw1';

/** The native band the JSON's normalised 0..1 part coordinates map onto (the two reading grounds' union, 1280x720 scene). */
export const LT_REWORK_BAND_29 = { x: 72, y: 492, width: 588, height: 156 } as const;
const ACCENT = '#c2a26c';
const GROUND = '#101b2c';
const TEXT = '#f5f8ff';
/** Thickest a `line` part may paint (px) so a normalised height of ~0.01 stays a hairline, never a hidden 0. */
const MIN_LINE_PX = 1;

function partNode(part: LtReworkPart29): SceneNode29 {
  const band = LT_REWORK_BAND_29;
  const height = part.height * band.height;
  const base = {
    id: part.id,
    role: 'integrated-structural-paint' as const,
    kind: 'rect' as const,
    x: band.x + part.x * band.width,
    y: band.y + part.y * band.height,
    width: part.width * band.width,
    height: part.kind === 'line' ? Math.max(MIN_LINE_PX, height) : height,
  };
  // blank-plane is a plain plane: ground colour, no ornament mark. round-rect carries a corner radius.
  if (part.kind === 'blank-plane') return { ...base, fill: GROUND, opacity: 1 };
  return {
    ...base,
    fill: ACCENT,
    opacity: 1,
    ...(part.kind === 'round-rect' ? { radius: Math.min(base.width, base.height) / 2 } : {}),
  };
}

/** Scene for one rework: its parts (ids p0..p2, JSON geometry), then the two opaque reading grounds, then name/role word slots. */
export function ltReworkScene29(item: LtReworkItem29): TemplateScene29 {
  const ground = (id: string, y: number, width: number, height: number): SceneNode29 => ({
    id,
    kind: 'rect',
    x: 72,
    y,
    width,
    height,
    fill: GROUND,
    opacity: 1,
    role: 'opaque-reading-ground',
    radius: 0,
  });
  const words = (
    id: string,
    slot: 0 | 1,
    y: number,
    width: number,
    height: number,
    size: number,
    weight: number,
  ): SceneNode29 => ({
    id,
    kind: 'text',
    x: 88,
    y,
    width,
    height,
    fontSize: size,
    lineHeight: height,
    font: 'Noto Sans',
    weight,
    fill: TEXT,
    opacity: 1,
    slot,
    ground: `ground-${String(slot)}`,
    casing: 'as-typed',
    clip: 'none',
    holdTransform: 'none',
    align: 'left',
    role: 'placeholder-words',
  });
  return {
    width: 1280,
    height: 720,
    nodes: [
      ...item.parts.map(partNode),
      ground('ground-0', 492, 588, 80),
      ground('ground-1', 584, 392, 64),
      words('words-0', 0, 508, 556, 48, 32, 700),
      words('words-1', 1, 599, 360, 34, 22, 500),
    ],
  };
}

export interface LtReworkPaintedFrame29 {
  readonly id: string;
  readonly phase: LtReworkPhaseName29;
  readonly tMs: number;
  /** Pose of every scene node id (REST where no track touches it). */
  readonly poses: ReadonlyMap<string, TemplatePaintPose29>;
  /** Extras (no PaintPose29 channel) per scene node id. */
  readonly extras: ReadonlyMap<string, LtReworkPaintTarget29['extras']>;
  /** Takeover-only targets that are not one live scene node: from.* / to.* / shared.* / contour, verbatim. */
  readonly scoped: ReadonlyMap<string, LtReworkPaintTarget29>;
}

const WORD_NODE: Readonly<Record<string, string>> = { name: 'words-0', role: 'words-1' };

/** Authored target -> scene node id, or null for takeover scopes and the whole-ornament "contour". */
export function reworkSceneNode29(target: string): string | null {
  if (Object.hasOwn(WORD_NODE, target)) return WORD_NODE[target] ?? null;
  const part = /^(p[0-2])(?:\[\*\]|\.edge)?$/u.exec(target);
  return part?.[1] ?? null;
}

/** The whole painted frame of one rework at a phase-local time: pure, no clock, DOM or resources. */
export function ltReworkPaintedFrame29(
  id: string,
  phase: LtReworkPhaseName29,
  tMs: number,
  movement: LtReworkMovement29 = 'standard',
): LtReworkPaintedFrame29 | null {
  const item = ltReworkItem29(id);
  if (!item) return null;
  const scene = ltReworkScene29(item);
  const poses = new Map<string, TemplatePaintPose29>(scene.nodes.map((n) => [n.id, TEMPLATE_PAINT_REST_29]));
  const extras = new Map<string, LtReworkPaintTarget29['extras']>();
  const scoped = new Map<string, LtReworkPaintTarget29>();
  for (const [target, split] of reworkPaintTargets29(sampleReworkPhase29(item, phase, tMs, movement))) {
    const node = reworkSceneNode29(target);
    if (!node) {
      scoped.set(target, split);
      continue;
    }
    // p1.edge and p1 (and p1[*]) share a node; merge, later authored targets add channels, never reset them.
    poses.set(node, { ...(poses.get(node) ?? TEMPLATE_PAINT_REST_29), ...split.channels });
    if (Object.keys(split.extras).length) extras.set(node, { ...extras.get(node), ...split.extras });
  }
  return { id, phase, tMs, poses, extras, scoped };
}
