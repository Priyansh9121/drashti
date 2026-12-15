import type {
  SceneEllipse29,
  ScenePath29,
  SceneRect29,
  SceneWords29,
  TemplateScene29,
} from './lower-third-template-types-29';
import type { ReworkDesign29, ReworkPart29 } from './lt-rework-tracks-29';

/*
 * Scene builder shared by the five reworks' item files. The parts' x/y/width/height are the JSON's normalised native
 * band values; the band is BAND_W x BAND_H. Word and ground regions (name, role) are layout placeholders: the real
 * ones are "supplied once at layout commit" (JSON coordinateSpace), so here they are fixed sample regions only.
 */
export const REWORK_BAND_W_29 = 1920;
export const REWORK_BAND_H_29 = 216;
export const REWORK_ACCENT_29 = '#a8c9ff';
export const REWORK_GROUND_29 = '#101b2c';

export interface ReworkNodeRef29 {
  /** Authored part id (p0..p2); empty for words and grounds. */
  readonly part: string;
  readonly index: number;
  readonly count: number;
}
export interface ReworkItem29 {
  readonly design: ReworkDesign29;
  readonly scene: TemplateScene29;
  /** Scene node id -> the authored part (and instance) it paints. Words/grounds map to part ''. */
  readonly refs: ReadonlyMap<string, ReworkNodeRef29>;
  /** Item geometry the painters need beyond the nodes. */
  readonly geometry: {
    readonly baselineY?: number;
    readonly arc?: { readonly startDeg: number; readonly sweepDeg: number };
    readonly ribbon?: { readonly y: number; readonly height: number };
    readonly origins?: Readonly<Record<string, 'left' | 'right'>>;
  };
}

export const W29 = REWORK_BAND_W_29;
export const H29 = REWORK_BAND_H_29;
export function partOf(design: ReworkDesign29, id: string): ReworkPart29 {
  const part = design.parts.find((p) => p.id === id);
  if (!part) throw new Error(`rework part ${id}`);
  return part;
}
const base = {
  fill: REWORK_ACCENT_29,
  opacity: 1,
  role: 'integrated-structural-paint',
  ariaHidden: true,
} as const;
export function rectNode(
  id: string,
  x: number,
  y: number,
  width: number,
  height: number,
  radius?: number,
): SceneRect29 {
  return { ...base, id, kind: 'rect', x, y, width, height, ...(radius === undefined ? {} : { radius }) };
}
export function pathNode(id: string, points: ScenePath29['points'], strokeWidth: number): ScenePath29 {
  return { ...base, id, kind: 'polyline', points, fill: 'none', stroke: REWORK_ACCENT_29, strokeWidth };
}
export function ellipseNode(
  id: string,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  filled: boolean,
): SceneEllipse29 {
  return {
    ...base,
    id,
    kind: 'ellipse',
    cx,
    cy,
    rx,
    ry,
    ...(filled ? {} : { fill: 'none', stroke: REWORK_ACCENT_29, strokeWidth: 3 }),
  };
}

/** The two sample reading regions: name (slot 0) over role (slot 1), each on its own opaque ground. */
export function readingNodes(): readonly (SceneRect29 | SceneWords29)[] {
  const ground = (id: string, x: number, y: number, width: number, height: number): SceneRect29 => ({
    id,
    kind: 'rect',
    x,
    y,
    width,
    height,
    fill: REWORK_GROUND_29,
    opacity: 1,
    role: 'opaque-reading-ground',
    radius: 0,
  });
  const words = (
    slot: 0 | 1,
    g: string,
    x: number,
    y: number,
    width: number,
    height: number,
    size: number,
  ): SceneWords29 => ({
    id: `words-${String(slot)}`,
    kind: 'text',
    x,
    y,
    width,
    height,
    fontSize: size,
    lineHeight: height,
    font: 'Noto Sans',
    weight: slot === 0 ? 700 : 400,
    fill: '#f5f8ff',
    opacity: 1,
    slot,
    ground: g,
    casing: 'as-typed',
    clip: 'none',
    holdTransform: 'none',
    align: 'left',
    role: 'placeholder-words',
  });
  return [
    ground('ground-0', 0.04 * W29, 0.1 * H29, 0.62 * W29, 0.42 * H29),
    ground('ground-1', 0.04 * W29, 0.56 * H29, 0.42 * W29, 0.3 * H29),
    words(0, 'ground-0', 0.05 * W29, 0.12 * H29, 0.6 * W29, 0.38 * H29, 56),
    words(1, 'ground-1', 0.05 * W29, 0.58 * H29, 0.4 * W29, 0.26 * H29, 32),
  ];
}
export function refsFor(
  nodes: readonly { id: string }[],
  map: Record<string, ReworkNodeRef29>,
): ReadonlyMap<string, ReworkNodeRef29> {
  const refs = new Map<string, ReworkNodeRef29>();
  for (const node of nodes) refs.set(node.id, map[node.id] ?? { part: '', index: 0, count: 1 });
  return refs;
}
