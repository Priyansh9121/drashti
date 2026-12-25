import type { TransitionReworkKind } from '../../../../../shared/slides/transition-reworks';
import type { Size } from '../../../../../shared/screens/scaling';
import type { ReworkReadingRect, TransitionReworkPaint } from './transition-rework-types';
import { transitionReworkSnapshot } from './transition-reworks';

export interface ReworkSurfaceOptions {
  svg: SVGSVGElement;
  kind: TransitionReworkKind;
  scope: 'output' | 'operator';
  active: boolean;
  visible: boolean;
  idPrefix: string;
  accent: string;
  onFailure?: () => void;
}
export interface ReworkSurface {
  paint: (
    frame: TransitionReworkPaint,
    progress: number,
    size: Size,
    readingRects?: readonly ReworkReadingRect[],
  ) => boolean;
  dispose: () => void;
}
const NS = 'http://www.w3.org/2000/svg';
const NO_READING: readonly ReworkReadingRect[] = [];
/** Seek-only abstract paint. This surface has no clock, text renderer, image capture or network/asset dependency. */
export function createTransitionReworkSurface(options: ReworkSurfaceOptions): ReworkSurface | null {
  if (options.scope === 'operator' || !options.active || !options.visible) return null;
  const reference = transitionReworkSnapshot(options.kind, 0);
  if (!reference) return null;
  const svg = options.svg;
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
  const gradient = node('radialGradient', { id: gradientId });
  gradient.appendChild(node('stop', { offset: '0', 'stop-color': options.accent, 'stop-opacity': '1' }));
  gradient.appendChild(node('stop', { offset: '1', 'stop-color': options.accent, 'stop-opacity': '0' }));
  defs.appendChild(gradient);
  const group = node('g', { mask: `url(#${id})` });
  svg.setAttribute('viewBox', '0 0 1280 720');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.appendChild(defs);
  svg.appendChild(group);
  const holes: SVGElement[] = [];
  const shapes = new Map<string, SVGElement>();
  for (const command of reference.decoration) {
    const shape = node(command.primitive, { 'data-rework-command': command.id });
    shapes.set(command.id, shape);
    group.appendChild(shape);
  }
  let closed = false,
    failed = false;
  svg.style.display = '';
  const failure = () => {
    group.style.display = 'none';
    if (closed || failed) return;
    failed = true;
    options.onFailure?.();
  };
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
      holes.pop()?.remove();
    }
    clean.forEach((rect, index) => {
      let hole = holes[index];
      if (!hole) {
        hole = node('rect', { fill: '#000000', 'data-rework-reading-hole': String(index) });
        holes.push(hole);
        maskSpace.appendChild(hole);
      }
      const sx = 1280 / size.width,
        sy = 720 / size.height;
      for (const [key, value] of Object.entries({
        x: rect.x * sx - 8,
        y: rect.y * sy - 8,
        width: rect.width * sx + 16,
        height: rect.height * sy + 16,
      }))
        hole.setAttribute(key, String(value));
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
        return false;
      }
      readingHoles(readingRects, size);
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
              : options.accent,
        );
        shape.setAttribute('stroke', attrs['fill'] === 'none' ? options.accent : 'none');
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
      closed = true;
      defs.remove();
      group.remove();
      shapes.clear();
      holes.length = 0;
    },
  };
}
