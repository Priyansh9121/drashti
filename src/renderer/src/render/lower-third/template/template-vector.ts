import { createElement, type ReactElement } from 'react';
import type {
  SceneNode29,
  TemplateScene29,
} from '../../../../../shared/lower-thirds/templates/lower-third-template-types';

type VectorNode29 = Exclude<SceneNode29, { kind: 'text' }>;
const colour = (value: string) => value === 'none' || /^#(?:[\da-f]{3}|[\da-f]{6}|[\da-f]{8})$/iu.test(value);
const finite = (...values: number[]) => values.every(Number.isFinite);

function valid(node: VectorNode29): boolean {
  if (!colour(node.fill) || !finite(node.opacity) || node.opacity < 0 || node.opacity > 1) return false;
  if (node.kind === 'rect')
    return (
      finite(node.x, node.y, node.width, node.height, node.radius ?? 0) &&
      node.width > 0 &&
      node.height > 0 &&
      (node.radius ?? 0) >= 0
    );
  if (
    (node.stroke !== undefined && !colour(node.stroke)) ||
    (node.strokeWidth !== undefined && (!finite(node.strokeWidth) || node.strokeWidth < 0))
  )
    return false;
  if (node.kind === 'ellipse')
    return finite(node.cx, node.cy, node.rx, node.ry) && node.rx > 0 && node.ry > 0;
  return (
    node.points.length >= (node.kind === 'polygon' ? 3 : 2) && node.points.every(([x, y]) => finite(x, y))
  );
}

function vector(node: VectorNode29): ReactElement {
  const geometry =
    node.kind === 'rect'
      ? { x: node.x, y: node.y, width: node.width, height: node.height, rx: node.radius ?? 0 }
      : node.kind === 'ellipse'
        ? { cx: node.cx, cy: node.cy, rx: node.rx, ry: node.ry }
        : { points: node.points.map(([x, y]) => `${String(x)},${String(y)}`).join(' ') };
  const stroke = node.kind === 'rect' ? undefined : node.stroke;
  const strokeWidth = node.kind === 'rect' ? 0 : (node.strokeWidth ?? 0);
  return createElement(
    'g',
    { key: node.id, 'data-lt29-target': node.id, 'data-lt29-role': 'paint' },
    createElement(node.kind, {
      ...geometry,
      'data-lt29-shape': '',
      fill: node.fill,
      stroke,
      strokeWidth,
      opacity: node.opacity,
    }),
    createElement(node.kind, {
      ...geometry,
      'data-lt29-light': '',
      fill: 'none',
      stroke: '#ffffff',
      strokeWidth: strokeWidth + 2,
      style: { opacity: 0 },
    }),
  );
}

/** Abstract paint only. Native words, reading floors and user media belong to their separate HTML targets. */
export function TemplateVectorPlane29({ scene }: { scene: TemplateScene29 }): ReactElement | null {
  if (!finite(scene.width, scene.height) || scene.width <= 0 || scene.height <= 0) return null;
  const ids = new Set<string>();
  const paint: VectorNode29[] = [];
  for (const node of scene.nodes) {
    if (!node.id || ids.has(node.id)) return null;
    ids.add(node.id);
    if (node.kind === 'text' || node.role !== 'integrated-structural-paint') continue;
    if (!valid(node)) return null;
    paint.push(node);
  }
  return createElement(
    'svg',
    {
      'aria-hidden': true,
      focusable: false,
      'data-lt29-ornaments': '',
      viewBox: `0 0 ${String(scene.width)} ${String(scene.height)}`,
      preserveAspectRatio: 'none',
      style: { position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' },
    },
    ...paint.map(vector),
  );
}
