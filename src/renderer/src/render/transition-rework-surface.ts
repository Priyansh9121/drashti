import {
  TRANSITION_REWORKS,
  type TransitionReworkKind,
  type TransitionReworkScene,
} from '../../../shared/transition-reworks-29';
import type { Size } from '../../../shared/scaling';
import {
  createOutputEffectSession,
  type OutputEffectOptions,
  type OutputEffectBackend,
} from './output-effect-session';
import type { ReworkGPUFrame, ReworkReadingRect, TransitionReworkPaint } from './transition-rework-types';
import { loadThreeBackends, threeBackendsNow } from './three-effects';
import { transitionReworkSnapshot } from './transition-reworks';

export interface ReworkSurfaceOptions extends OutputEffectOptions {
  svg: SVGSVGElement;
  kind: TransitionReworkKind;
  idPrefix: string;
  palette: { accent: string; ground: string };
}
export interface ReworkSurface {
  paint: (
    frame: TransitionReworkPaint,
    progress: number,
    size: Size,
    readingRects?: readonly ReworkReadingRect[],
  ) => boolean | 'pending';
  dispose: () => void;
}
export type ReworkBackendFactory = (
  canvas: HTMLCanvasElement,
  scene: TransitionReworkScene,
  palette: ReworkSurfaceOptions['palette'],
) => OutputEffectBackend<ReworkGPUFrame>;
const NS = 'http://www.w3.org/2000/svg';
const NO_READING: readonly ReworkReadingRect[] = [];
const unloaded: ReworkBackendFactory = () => {
  throw new Error('The GPU backend has not loaded.');
};
/**
 * Seek-only abstract paint. This surface has no clock, text renderer, image capture or network/asset dependency. With no
 * `factory`, the three.js backend, loaded the first time a scene's surface needs it (three-effects.ts, sc-pstart): until
 * then, where its session may draw (a chip), the surface is pending and draws no scene.
 */
export function createTransitionReworkSurface(
  options: ReworkSurfaceOptions,
  factory?: ReworkBackendFactory,
): ReworkSurface | null {
  if (
    options.scope === 'operator' ||
    !options.active ||
    !options.visible ||
    (options.scope === 'preview' && options.reducedPreview)
  )
    return null;
  const metadata = TRANSITION_REWORKS.find((item) => item.kind === options.kind);
  const reference = transitionReworkSnapshot(options.kind, 0);
  if (!metadata || !reference) return null;
  const scene = 'scene' in metadata ? metadata.scene : undefined;
  const svg = options.svg,
    canvas = options.canvas;
  const node = (tag: string, attrs: Record<string, string> = {}) => {
    const element = svg.ownerDocument.createElementNS(NS, tag);
    for (const [key, value] of Object.entries(attrs)) element.setAttribute(key, value);
    return element;
  };
  const id = options.idPrefix.replace(/[^a-zA-Z0-9_-]/gu, '') + '-reading';
  const gradientId = id + '-light';
  const defs = node('defs');
  const mask = node('mask', {
    id,
    maskUnits: 'userSpaceOnUse',
    maskContentUnits: 'userSpaceOnUse',
    x: '0',
    y: '0',
    width: '1280',
    height: '720',
    'mask-type': 'luminance',
  });
  const maskSpace = node('g');
  maskSpace.appendChild(node('rect', { x: '0', y: '0', width: '1280', height: '720', fill: '#ffffff' }));
  mask.appendChild(maskSpace);
  defs.appendChild(mask);
  const canvasMask = scene
    ? node('mask', {
        id: id + '-canvas',
        maskUnits: 'objectBoundingBox',
        maskContentUnits: 'objectBoundingBox',
        x: '0',
        y: '0',
        width: '1',
        height: '1',
        'mask-type': 'luminance',
      })
    : null;
  const canvasSpace = canvasMask ? node('g', { transform: 'scale(0.00078125 0.001388888888888889)' }) : null;
  if (canvasMask && canvasSpace) {
    canvasSpace.appendChild(node('rect', { x: '0', y: '0', width: '1280', height: '720', fill: '#ffffff' }));
    canvasMask.appendChild(canvasSpace);
    defs.appendChild(canvasMask);
  }
  const gradient = node('radialGradient', { id: gradientId });
  gradient.appendChild(
    node('stop', { offset: '0', 'stop-color': options.palette.accent, 'stop-opacity': '1' }),
  );
  gradient.appendChild(
    node('stop', { offset: '1', 'stop-color': options.palette.accent, 'stop-opacity': '0' }),
  );
  defs.appendChild(gradient);
  const group = node('g', { mask: `url(#${id})` });
  svg.setAttribute('viewBox', '0 0 1280 720');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.appendChild(defs);
  svg.appendChild(group);
  const holes: { svg: SVGElement; canvas?: SVGElement }[] = [];
  const shapes = new Map<string, SVGElement>();
  if (!scene)
    for (const command of reference.decoration) {
      if (command.primitive === 'extruded-quad' || command.primitive === 'extruded-frame') continue;
      const shape = node(command.primitive, { 'data-rework-command': command.id });
      shapes.set(command.id, shape);
      group.appendChild(shape);
    }
  let closed = false,
    failed = false;
  canvas.style.display = 'none';
  svg.style.display = '';
  const hide = () => {
    canvas.style.display = 'none';
    group.style.display = 'none';
  };
  const failure = () => {
    hide();
    if (closed || failed) return;
    failed = true;
    options.onFailure?.();
  };
  const open = (make: ReworkBackendFactory) =>
    scene
      ? createOutputEffectSession<ReworkGPUFrame>(
          {
            ...options,
            onStop(reason) {
              hide();
              if (reason !== 'failed') closed = true;
              options.onStop?.(reason);
            },
            onFailure: failure,
          },
          (target) => make(target, scene, options.palette),
        )
      : null;
  const make = factory ?? threeBackendsNow()?.createTransitionReworkBackend;
  let waiting = scene !== undefined && make === undefined && options.gpu;
  let session = waiting ? null : open(make ?? unloaded);
  if (scene && !waiting && !session) failure();
  // Its scene at a frame: drawn on the canvas, shown through its mask; a draw that fails falls back.
  const drawScene = (frame: TransitionReworkPaint, progress: number, size: Size) => {
    if (!scene || !session?.draw(scene, { progress, size, commands: frame.commands })) {
      failure();
      return false;
    }
    canvas.style.mask = `url(#${id}-canvas)`;
    canvas.style.display = '';
    return true;
  };
  // The last frame asked for while three.js was on its way: drawn as it arrives, as a WebGL transition draws its own
  // (transition-shader-binding.ts). A held clock (a test's; the GPU's warm-up, sc-warm E188) asks for no other frame.
  let asked: { frame: TransitionReworkPaint; progress: number; size: Size } | null = null;
  if (waiting)
    loadThreeBackends().then(
      (backends) => {
        if (!waiting || closed || failed) return;
        waiting = false;
        session = open(backends.createTransitionReworkBackend);
        if (!session) failure();
        else if (asked) drawScene(asked.frame, asked.progress, asked.size);
        asked = null;
      },
      () => {
        waiting = false;
        failure();
      },
    );
  let previousReading: readonly ReworkReadingRect[] | undefined,
    readingWidth = 0,
    readingHeight = 0;
  const readingHoles = (rects: readonly ReworkReadingRect[], size: Size) => {
    if (rects === previousReading && readingWidth === size.width && readingHeight === size.height) return;
    previousReading = rects;
    readingWidth = size.width;
    readingHeight = size.height;
    const clean = rects.filter(
      (rect) =>
        [rect.x, rect.y, rect.width, rect.height].every(Number.isFinite) && rect.width > 0 && rect.height > 0,
    );
    while (holes.length > clean.length) {
      const old = holes.pop();
      old?.svg.remove();
      old?.canvas?.remove();
    }
    clean.forEach((rect, index) => {
      let hole = holes[index];
      if (!hole) {
        const attrs = { fill: '#000000', 'data-rework-reading-hole': String(index) };
        hole = { svg: node('rect', attrs), ...(canvasSpace ? { canvas: node('rect', attrs) } : {}) };
        holes.push(hole);
        maskSpace.appendChild(hole.svg);
        if (hole.canvas) canvasSpace?.appendChild(hole.canvas);
      }
      const sx = 1280 / size.width,
        sy = 720 / size.height;
      for (const [key, value] of Object.entries({
        x: rect.x * sx - 8,
        y: rect.y * sy - 8,
        width: rect.width * sx + 16,
        height: rect.height * sy + 16,
      })) {
        hole.svg.setAttribute(key, String(value));
        hole.canvas?.setAttribute(key, String(value));
      }
    });
  };
  return {
    paint(frame, progress, size, readingRects = NO_READING) {
      if (closed || failed || frame.kind !== options.kind) return false;
      if (
        ![progress, size.width, size.height].every(Number.isFinite) ||
        size.width <= 0 ||
        size.height <= 0
      ) {
        failure();
        session?.dispose();
        return false;
      }
      readingHoles(readingRects, size);
      if (scene) {
        if (waiting) {
          asked = { frame, progress, size };
          return 'pending';
        }
        return drawScene(frame, progress, size);
      }
      for (const command of frame.commands) {
        const shape = shapes.get(command.id);
        if (!shape || !Number.isFinite(command.opacity)) {
          failure();
          return false;
        }
        const attrs = command.attributes;
        for (const [key, value] of Object.entries(attrs)) {
          if (key === 'rotate' || key === 'gradient') continue;
          if (key === 'points' && typeof value === 'object')
            shape.setAttribute('points', value.map((point) => point.join(',')).join(' '));
          else if (typeof value === 'number' || typeof value === 'string')
            shape.setAttribute(key === 'strokeWidth' ? 'stroke-width' : key, String(value));
        }
        shape.setAttribute(
          'fill',
          attrs['fill'] === 'none'
            ? 'none'
            : attrs['gradient'] === 'bounded-radial-light'
              ? `url(#${gradientId})`
              : options.palette.accent,
        );
        shape.setAttribute('stroke', attrs['fill'] === 'none' ? options.palette.accent : 'none');
        shape.setAttribute('opacity', String(command.opacity));
        const rotate = attrs['rotate'];
        if (typeof rotate === 'number') {
          const cx = Number(attrs['cx'] ?? Number(attrs['x'] ?? 0) + Number(attrs['width'] ?? 0) / 2);
          const cy = Number(attrs['cy'] ?? Number(attrs['y'] ?? 0) + Number(attrs['height'] ?? 0) / 2);
          shape.setAttribute('transform', `rotate(${String(rotate)} ${String(cx)} ${String(cy)})`);
        } else shape.setAttribute('transform', '');
      }
      return true;
    },
    dispose() {
      session?.dispose();
      closed = true;
      hide();
      canvas.style.mask = '';
      defs.remove();
      group.remove();
      shapes.clear();
      holes.length = 0;
    },
  };
}
