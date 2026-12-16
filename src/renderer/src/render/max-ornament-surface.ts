import {
  ornamentFrame,
  isOrnamentFrame,
  readMaxOrnament,
  type MaxOrnamentSpec,
  type OrnamentClock,
  type OrnamentFrame,
  type OrnamentNode,
} from '../../../shared/max-ornament';
import type { Size } from '../../../shared/scaling';
import {
  createOutputEffectSession,
  type OutputEffectBackend,
  type OutputEffectFrame,
  type OutputEffectOptions,
} from './output-effect-session';
import { createMaxOrnamentBackend } from './max-ornament-backend';

export type OrnamentSurfaceMode = 'max' | 'pro' | 'standard' | 'stopped';
export interface MaxOrnamentGPUFrame extends OutputEffectFrame {
  current: OrnamentFrame;
  previous?: OrnamentFrame;
}
export interface MaxOrnamentSurfaceOptions extends OutputEffectOptions {
  fallback: SVGSVGElement;
  current: MaxOrnamentSpec;
  previous?: MaxOrnamentSpec;
  /** Supplied by the canonical template catalogue, including its source-audited legacy retier. */
  tier: 'standard' | 'pro' | 'max';
  onMode?: (mode: OrnamentSurfaceMode) => void;
}
export interface MaxOrnamentSurface {
  paint(clock: OrnamentClock, size: Size, authored?: MaxOrnamentPaintFrames): OrnamentSurfaceMode;
  dispose(): void;
}
export interface MaxOrnamentPaintFrames {
  /** Unique tracks owned by the LT/template builders. Both versions keep text outside the scene. */
  max: { current: OrnamentFrame; previous?: OrnamentFrame };
  pro: { current: OrnamentFrame; previous?: OrnamentFrame };
}
const SVG = 'http://www.w3.org/2000/svg';
const clamp = (p: number) => Math.max(0, Math.min(1, p));
const weight = (p: number) => {
  const u = clamp(p);
  return u * u * (3 - 2 * u);
};
const blend = (frame: OrnamentFrame, alpha: number, offset: number): OrnamentFrame => ({
  ...frame,
  nodes: frame.nodes.map((node) => ({ ...node, x: node.x + offset, opacity: node.opacity * alpha })),
});

/** The current and previous decorative volumes overlap throughout takeover; native words remain outside this API. */
function frames(
  current: MaxOrnamentSpec,
  previous: MaxOrnamentSpec | null,
  tier: MaxOrnamentSurfaceOptions['tier'],
  clock: OrnamentClock,
): MaxOrnamentGPUFrame {
  const reduced = clock.movement === 'reduced';
  const hold = { ...clock, phase: 'hold' as const };
  const base = ornamentFrame(
    current,
    tier === 'standard'
      ? { ...hold, elapsedMs: 0, movement: 'reduced' }
      : clock.phase === 'takeover'
        ? hold
        : clock,
  );
  const progress = clamp(clock.elapsedMs / Math.max(1, clock.lengthMs));
  if (tier === 'standard') {
    const alpha = reduced
      ? clock.phase === 'out'
        ? 0
        : 1
      : clock.phase === 'in'
        ? clamp(clock.elapsedMs / 250)
        : clock.phase === 'out'
          ? 1 - clamp(clock.elapsedMs / 180)
          : 1;
    return { progress, size: { width: 1, height: 1 }, current: blend(base, alpha, 0) };
  }
  if (clock.phase !== 'takeover' || !previous)
    return { progress, size: { width: 1, height: 1 }, current: base };
  const mix = reduced ? 1 : clock.movement === 'calm' ? progress : weight(progress);
  const distance = clock.movement === 'bold' ? 0.1 : 0;
  return {
    progress,
    size: { width: 1, height: 1 },
    current: blend(base, mix, -distance * (1 - mix)),
    previous: blend(ornamentFrame(previous, hold), 1 - mix, distance * mix),
  };
}

interface FlatVersion {
  root: SVGSVGElement;
  nodes: Map<string, { face: SVGGElement; centre: readonly [number, number] }>;
  spec: MaxOrnamentSpec;
}
function flatVersion(container: SVGGElement, spec: MaxOrnamentSpec): FlatVersion {
  const doc = container.ownerDocument;
  const root = doc.createElementNS(SVG, 'svg');
  root.setAttribute(
    'viewBox',
    `${String(spec.bounds.x)} ${String(spec.bounds.y)} ${String(spec.bounds.width)} ${String(spec.bounds.height)}`,
  );
  root.setAttribute('width', '100%');
  root.setAttribute('height', '100%');
  root.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  root.setAttribute('overflow', 'hidden');
  const nodes: FlatVersion['nodes'] = new Map();
  const centre = (node: OrnamentNode): readonly [number, number] =>
    node.kind === 'volume' || node.kind === 'points'
      ? node.anchor
      : node.kind === 'ellipse'
        ? [node.cx, node.cy]
        : node.kind === 'rect'
          ? [node.x + node.width / 2, node.y + node.height / 2]
          : [
              (Math.min(...node.points.map(([x]) => x)) + Math.max(...node.points.map(([x]) => x))) / 2,
              (Math.min(...node.points.map(([, y]) => y)) + Math.max(...node.points.map(([, y]) => y))) / 2,
            ];
  for (const node of spec.nodes) {
    const face = doc.createElementNS(SVG, 'g');
    if (node.kind === 'points') {
      // A point field's beads are placed per frame on the GPU only: its flat twin is the item's own (an empty face).
      root.appendChild(face);
      nodes.set(node.id, { face, centre: centre(node) });
      continue;
    }
    const volume = node.kind === 'volume';
    const shape = doc.createElementNS(SVG, volume ? 'polyline' : node.kind);
    shape.setAttribute('fill', volume ? 'none' : node.fill);
    shape.setAttribute('stroke', volume ? node.fill : node.stroke);
    shape.setAttribute('stroke-width', String(volume ? node.section : node.strokeWidth));
    shape.setAttribute('stroke-linejoin', 'round');
    shape.setAttribute('stroke-linecap', 'round');
    // A volume's flat twin: its path's outline on the page, at its section's width.
    if (node.kind === 'volume')
      shape.setAttribute(
        'points',
        node.path.map(([x, y]) => `${String(node.anchor[0] + x)},${String(node.anchor[1] + y)}`).join(' '),
      );
    else if (node.kind === 'polygon' || node.kind === 'polyline')
      shape.setAttribute('points', node.points.map((point) => point.join(',')).join(' '));
    else if (node.kind === 'rect') {
      for (const key of ['x', 'y', 'width', 'height'] as const) shape.setAttribute(key, String(node[key]));
      shape.setAttribute('rx', String(node.radius));
    } else for (const key of ['cx', 'cy', 'rx', 'ry'] as const) shape.setAttribute(key, String(node[key]));
    face.appendChild(shape);
    root.appendChild(face);
    nodes.set(node.id, { face, centre: centre(node) });
  }
  container.appendChild(root);
  return { root, nodes, spec };
}
function paintFlat(version: FlatVersion, frame: OrnamentFrame | undefined) {
  if (!frame) {
    version.root.setAttribute('opacity', '0');
    return;
  }
  // Group opacity exposes the takeover weight; individual node alpha retains its source opacity/build order.
  const alpha = Math.max(0, ...frame.nodes.map((node) => node.opacity));
  version.root.setAttribute('opacity', String(alpha));
  const unit = 1.6 / Math.max(version.spec.bounds.width, version.spec.bounds.height);
  for (const pose of frame.nodes) {
    const node = version.nodes.get(pose.id);
    if (!node) continue;
    const [cx, cy] = node.centre;
    node.face.setAttribute('opacity', String(alpha > 0 ? pose.opacity / alpha : 0));
    node.face.setAttribute(
      'transform',
      `translate(${String(cx + pose.x / unit)} ${String(cy - pose.y / unit)}) rotate(${String((-pose.rz * 180) / Math.PI)}) scale(${String(pose.scale)}) translate(${String(-cx)} ${String(-cy)})`,
    );
  }
}

/** No embedded preset art, glyph, logo, user text, image or symbol. Catalogue owners supply audited abstract geometry. */
export function createMaxOrnamentSurface(
  options: MaxOrnamentSurfaceOptions,
  factory: (canvas: HTMLCanvasElement) => OutputEffectBackend<MaxOrnamentGPUFrame> = (canvas) =>
    createMaxOrnamentBackend(canvas, options.current, options.previous),
): MaxOrnamentSurface | null {
  if (
    options.scope === 'operator' ||
    !options.active ||
    !options.visible ||
    (options.scope === 'preview' && options.reducedPreview)
  )
    return null;
  const current = readMaxOrnament(options.current);
  const previous = options.previous ? readMaxOrnament(options.previous) : null;
  if (!current || (options.previous && !previous)) return null;
  const owned = options.fallback.ownerDocument.createElementNS(SVG, 'g');
  owned.setAttribute('aria-hidden', 'true');
  options.fallback.appendChild(owned);
  const old = previous ? flatVersion(owned, previous) : null;
  const next = flatVersion(owned, current);
  let mode: OrnamentSurfaceMode = options.tier === 'standard' ? 'standard' : 'pro';
  let stopped = false;
  const isStopped = () => stopped;
  let last: MaxOrnamentGPUFrame = frames(current, previous, options.tier, {
    phase: 'hold',
    elapsedMs: 0,
    lengthMs: 1,
    movement: 'reduced',
  });
  let proFrame = last;
  let reducedKey = '';
  const showPro = () => {
    options.canvas.style.display = 'none';
    options.fallback.style.display = '';
    paintFlat(next, proFrame.current);
    if (old) paintFlat(old, proFrame.previous);
  };
  const change = (value: OrnamentSurfaceMode) => {
    if (mode !== value) {
      mode = value;
      options.onMode?.(value);
    }
  };
  const stop = () => {
    if (stopped) return;
    stopped = true;
    owned.remove();
    options.canvas.style.display = 'none';
    options.fallback.style.display = 'none';
    change('stopped');
  };
  showPro();
  const session =
    options.tier === 'max'
      ? createOutputEffectSession<MaxOrnamentGPUFrame>(
          {
            ...options,
            onStop(reason) {
              if (reason === 'superseded') stop();
              else if (!isStopped()) {
                change('pro');
                showPro();
              }
              options.onStop?.(reason);
            },
            onFailure() {
              change('pro');
              showPro();
              options.onFailure?.();
            },
          },
          factory,
        )
      : null;
  if (session) change('max');
  return {
    paint(clock, size, authored) {
      if (stopped) return 'stopped';
      if (
        !Number.isFinite(size.width) ||
        !Number.isFinite(size.height) ||
        size.width <= 0 ||
        size.height <= 0 ||
        !Number.isFinite(clock.elapsedMs) ||
        !Number.isFinite(clock.lengthMs)
      ) {
        stop();
        session?.dispose();
        return 'stopped';
      }
      last = { ...frames(current, previous, options.tier, clock), size };
      proFrame = last;
      if (authored && options.tier !== 'standard' && clock.movement !== 'reduced') {
        const valid = (candidate: MaxOrnamentPaintFrames['max']) =>
          isOrnamentFrame(current, candidate.current) &&
          (candidate.previous === undefined ||
            (previous !== null && isOrnamentFrame(previous, candidate.previous)));
        if (valid(authored.max) && valid(authored.pro)) {
          last = { ...last, ...authored.max };
          proFrame = { ...proFrame, ...authored.pro };
        } else {
          session?.dispose();
          change('pro');
          showPro();
          return mode;
        }
      }
      if (mode === 'max' && session) {
        // A Reduced audience frame is cut/still; the operator Reduced preview was gated before any construction.
        const key =
          clock.movement === 'reduced'
            ? `${clock.phase === 'out' ? 'gone' : 'landed'}:${String(size.width)}:${String(size.height)}`
            : '';
        if (key && key === reducedKey) return mode;
        if (session.draw('max-ornament', last)) {
          options.canvas.style.display = '';
          options.fallback.style.display = 'none';
          reducedKey = key;
          return mode;
        }
        if (isStopped()) return 'stopped';
        change('pro');
      }
      showPro();
      return mode;
    },
    dispose() {
      stop();
      session?.dispose();
    },
  };
}
