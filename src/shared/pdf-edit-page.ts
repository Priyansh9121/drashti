import { pdfWordBaseline, pdfWordFont, WORDS_AS_PRINTED } from './pdf-word-font';
import { saidReader } from './pdf-said';
import { type PdfFont, type PdfLine, pdfLinesOf } from './pdf-words';
import { mergeRuns } from './text-runs';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import type { NativePathCommand, ShapeElement, SlideElement, TextElement } from './model';

export interface EditablePdfControl {
  checkpoint?(): Promise<void>;
  maxAssetBytes?: number;
}

export interface EditablePdfPage {
  width: number;
  height: number;
  elements: SlideElement[];
  assets: { id: string; png: Uint8Array }[];
}

/** A drawing surface supplied by PDF.js in a hidden page or its Node factory. */
interface DrawingCanvas {
  width: number;
  height: number;
  toBuffer?: (mime: string) => Uint8Array;
  toBlob?: (callback: (blob: { arrayBuffer(): Promise<ArrayBuffer> } | null) => void, mime: string) => void;
}
interface DrawingContext {
  font: string;
  fillStyle: unknown;
  strokeStyle: unknown;
  lineWidth: number;
  lineCap: string;
  lineJoin: string;
  miterLimit: number;
  globalAlpha: number;
  globalCompositeOperation: string;
  getTransform(): { a: number; b: number; c: number; d: number; e: number; f: number };
  measureText(text: string): { width: number };
  getImageData(x: number, y: number, width: number, height: number): { data: Uint8ClampedArray };
  fillText: (...args: unknown[]) => unknown;
  strokeText: (...args: unknown[]) => unknown;
  fill: (...args: unknown[]) => unknown;
  stroke: (...args: unknown[]) => unknown;
  drawImage: (...args: unknown[]) => unknown;
  fillRect: (...args: unknown[]) => unknown;
  strokeRect: (...args: unknown[]) => unknown;
  clip: (...args: unknown[]) => unknown;
  save: (...args: unknown[]) => unknown;
  restore: (...args: unknown[]) => unknown;
}
interface CanvasFactory {
  create(width: number, height: number): { canvas: DrawingCanvas; context: DrawingContext };
  destroy(target: { canvas: DrawingCanvas; context: DrawingContext }): void;
}
/** How a piece of a line looks. */
interface Look {
  color: string;
  alpha: number;
  weight: number;
  italic: boolean;
}
interface PaintCall {
  method: string;
  matrix: Matrix;
  fill: string;
  alpha: number;
  composite: string;
  clip?: ClipBounds | null;
}
const PAINT = ['fillText', 'strokeText', 'fill', 'stroke', 'drawImage', 'fillRect', 'strokeRect'] as const;
type ContextMethod = (typeof PAINT)[number] | 'save' | 'restore' | 'clip';
type Matrix = [number, number, number, number, number, number];
type ClipBounds = [left: number, top: number, right: number, bottom: number];
// Bound the destination pixels of all isolated renders. Each object scan fits inside its render.
const MAX_EFFECT_RASTER_PIXELS = 64 * 1024 * 1024;
// Large pages made editable by small areas can otherwise replay a 20,000-op list 500 times.
const MAX_EFFECT_REPLAY_OPERATIONS = 2_000_000;
const EFFECT_BUDGET_ERROR = 'This page has too much clipped or masked paint to edit safely.';
interface RasterArea {
  x: number;
  y: number;
  width: number;
  height: number;
}
interface PaintBatch {
  area: RasterArea;
  objects: Map<number, RasterArea>;
}

function unionBounds(a: ClipBounds, b: ClipBounds): ClipBounds {
  return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
}

function areaBounds({ x, y, width, height }: RasterArea): ClipBounds {
  return [x, y, x + width, y + height];
}

function areaOf([left, top, right, bottom]: ClipBounds): RasterArea {
  return { x: left, y: top, width: right - left, height: bottom - top };
}

function rasterArea(bounds: ClipBounds | null | undefined, page: RasterArea): RasterArea {
  if (!bounds?.every(Number.isFinite)) return page;
  // Leave room for antialiasing and PDF.js's image rounding at each edge.
  const [left, top, right, bottom] = bounds;
  const area = areaOf([
    Math.max(0, Math.floor(left) - 2),
    Math.max(0, Math.floor(top) - 2),
    Math.min(page.width, Math.ceil(right) + 2),
    Math.min(page.height, Math.ceil(bottom) + 2),
  ]);
  if (area.width <= 0 || area.height <= 0 || (area.width === page.width && area.height === page.height))
    return page;
  return area;
}

function overlap(a: RasterArea, b: RasterArea): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

function paintBatches(areas: ReadonlyMap<number, RasterArea>, page: RasterArea): PaintBatch[] {
  let pixels = 0;
  for (const area of areas.values()) pixels += area.width * area.height;
  if (pixels > MAX_EFFECT_RASTER_PIXELS) throw new Error(EFFECT_BUDGET_ERROR);

  const batches: PaintBatch[] = [];
  for (const [index, area] of areas) {
    // No object can paint into another object's crop. Keep the full operator order and graphics state.
    let shared = false;
    if (area !== page) {
      for (const batch of batches) {
        if (batch.area === page || [...batch.objects.values()].some((other) => overlap(area, other)))
          continue;
        const combined = areaOf(unionBounds(areaBounds(area), areaBounds(batch.area)));
        const extra =
          combined.width * combined.height - batch.area.width * batch.area.height - area.width * area.height;
        if (pixels + extra > MAX_EFFECT_RASTER_PIXELS) continue;
        pixels += extra;
        batch.area = combined;
        batch.objects.set(index, area);
        shared = true;
        break;
      }
    }
    if (!shared) batches.push({ area, objects: new Map([[index, area]]) });
  }
  return batches;
}

function transformedBounds(
  [left, top, right, bottom]: ClipBounds,
  { a, b, c, d, e, f }: ReturnType<DrawingContext['getTransform']>,
): ClipBounds {
  return [
    Math.min(a * left, a * right) + Math.min(c * top, c * bottom) + e,
    Math.min(b * left, b * right) + Math.min(d * top, d * bottom) + f,
    Math.max(a * left, a * right) + Math.max(c * top, c * bottom) + e,
    Math.max(b * left, b * right) + Math.max(d * top, d * bottom) + f,
  ];
}

function imageBounds(args: unknown[]): ClipBounds | undefined {
  const [image] = args;
  let x: unknown, y: unknown, width: unknown, height: unknown;
  if (args.length === 3 && image && typeof image === 'object' && 'width' in image && 'height' in image) {
    [, x, y] = args;
    ({ width, height } = image);
  } else if (args.length === 5) [, x, y, width, height] = args;
  else if (args.length === 9) [, , , , , x, y, width, height] = args;
  if (
    typeof x !== 'number' ||
    typeof y !== 'number' ||
    typeof width !== 'number' ||
    typeof height !== 'number'
  )
    return undefined;
  return [Math.min(x, x + width), Math.min(y, y + height), Math.max(x, x + width), Math.max(y, y + height)];
}

function observedBounds(
  method: (typeof PAINT)[number],
  args: unknown[],
  ctx: DrawingContext,
  path: ClipBounds | undefined,
  pathTransform: ReturnType<DrawingContext['getTransform']> | undefined,
): ClipBounds | undefined {
  if (method === 'drawImage' || method === 'fill') {
    const matrix = ctx.getTransform();
    // Moving a tilted fill or picture to another raster origin can change its antialiased edges.
    const { a, b, c, d } = matrix;
    if ((b !== 0 || c !== 0) && (a !== 0 || d !== 0)) return undefined;
    if (method === 'fill')
      return path && typeof ctx.fillStyle === 'string' ? transformedBounds(path, matrix) : undefined;
    const image = imageBounds(args);
    return image && transformedBounds(image, matrix);
  }
  if (!path) return undefined;
  if (method !== 'stroke' || !pathTransform || typeof ctx.strokeStyle !== 'string') return undefined;
  // PDF.js can rescale the pen for hairlines. The centerline uses the original transform.
  const [left, top, right, bottom] = transformedBounds(path, pathTransform);
  const { a, b, c, d } = ctx.getTransform();
  // Rescaled non-axis-aligned strokes use a different Path2D. Keep the page's raster origin.
  if (b !== 0 || c !== 0) return undefined;
  const join = ctx.lineJoin === 'miter' ? ctx.miterLimit : 1;
  const cap = ctx.lineCap === 'square' ? Math.SQRT2 : 1;
  const radius = (ctx.lineWidth / 2) * Math.max(1, join, cap);
  const x = radius * Math.hypot(a, c);
  const y = radius * Math.hypot(b, d);
  return [left - x, top - y, right + x, bottom + y];
}

function paintedBounds(pixels: Uint8ClampedArray, width: number, height: number): RasterArea | undefined {
  let left = width,
    top = height,
    right = -1,
    bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (pixels[(y * width + x) * 4 + 3] === 0) continue;
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
    }
  }
  return right < left ? undefined : areaOf([left, top, right + 1, bottom + 1]);
}

function colorOf(value: string): string | null {
  if (/^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/iu.test(value)) return value;
  if (/^#[0-9a-f]{3}$/iu.test(value)) return value.replace(/[0-9a-f]/giu, (c) => c + c);
  const rgb = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)$/u.exec(value);
  if (!rgb) return null;
  return (
    '#' +
    rgb
      .slice(1, 4)
      .map((n) => Math.min(255, Number(n)).toString(16).padStart(2, '0'))
      .join('')
  );
}

// Simple native fills use the same normalized drawing path on every player.
function nativePdfCommands(value: unknown): NativePathCommand[] | null {
  // PDF.js6.4 mutates this Float32Array into a Path2D during first render.
  if (!(value instanceof Float32Array)) return null;
  const result: NativePathCommand[] = [];
  let index = 0;
  const number = (): number | null => {
    const item = value[index++];
    return item !== undefined && Number.isFinite(item) ? item : null;
  };
  while (index < value.length) {
    if (result.length >= 4096) return null;
    const op = number();
    if (op === 4) {
      if (!result.length) return null;
      result.push({ op: 'Z' });
      continue;
    }
    const x1 = number(),
      y1 = number();
    if (x1 === null || y1 === null) return null;
    if (op === 0 || op === 1) result.push({ op: op === 0 ? 'M' : 'L', x: x1, y: y1 });
    else if (op === 2) {
      const x2 = number(),
        y2 = number(),
        x = number(),
        y = number();
      if (x2 === null || y2 === null || x === null || y === null) return null;
      result.push({ op: 'C', x1, y1, x2, y2, x, y });
    } else if (op === 3) {
      const x = number(),
        y = number();
      if (x === null || y === null) return null;
      result.push({ op: 'Q', x1, y1, x, y });
    } else return null;
  }
  return result.length >= 2 && result[0]?.op === 'M' ? result : null;
}
function pointInPdfPaint(x: number, y: number, matrix: Matrix, scale: number): { x: number; y: number } {
  return {
    x: (matrix[0] * x + matrix[2] * y + matrix[4]) / scale,
    y: (matrix[1] * x + matrix[3] * y + matrix[5]) / scale,
  };
}
function rectangleBounds(commands: readonly NativePathCommand[]): ClipBounds | undefined {
  const [a, b, c, d, end] = commands;
  if (
    commands.length !== 5 ||
    a?.op !== 'M' ||
    b?.op !== 'L' ||
    c?.op !== 'L' ||
    d?.op !== 'L' ||
    end?.op !== 'Z'
  )
    return undefined;
  const verticalFirst = a.x === b.x && b.y === c.y && c.x === d.x && d.y === a.y;
  const horizontalFirst = a.y === b.y && b.x === c.x && c.y === d.y && d.x === a.x;
  if (!verticalFirst && !horizontalFirst) return undefined;
  return [Math.min(a.x, c.x), Math.min(a.y, c.y), Math.max(a.x, c.x), Math.max(a.y, c.y)];
}

function formBounds(value: unknown): ClipBounds | undefined {
  if (!Array.isArray(value) && !(value instanceof Float32Array)) return undefined;
  const bounds: readonly unknown[] = value instanceof Float32Array ? Array.from(value) : value;
  if (bounds.length !== 4) return undefined;
  const [x1, y1, x2, y2] = bounds;
  if (
    typeof x1 !== 'number' ||
    typeof y1 !== 'number' ||
    typeof x2 !== 'number' ||
    typeof y2 !== 'number' ||
    ![x1, y1, x2, y2].every(Number.isFinite)
  )
    return undefined;
  return [Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)];
}

function intersectClip(
  current: ClipBounds | null | undefined,
  bounds: ClipBounds | undefined,
  ctx: DrawingContext,
  scale: number,
): ClipBounds | null {
  if (current === null || !bounds) return null;
  const { a, b, c, d, e, f } = ctx.getTransform();
  if ((b !== 0 || c !== 0) && (a !== 0 || d !== 0)) return null;
  const matrix: Matrix = [a, b, c, d, e, f];
  const p = pointInPdfPaint(bounds[0], bounds[1], matrix, scale);
  const q = pointInPdfPaint(bounds[2], bounds[3], matrix, scale);
  return [
    Math.max(Math.min(p.x, q.x), current?.[0] ?? -Infinity),
    Math.max(Math.min(p.y, q.y), current?.[1] ?? -Infinity),
    Math.min(Math.max(p.x, q.x), current?.[2] ?? Infinity),
    Math.min(Math.max(p.y, q.y), current?.[3] ?? Infinity),
  ];
}

function mappedPdfCommands(
  commands: readonly NativePathCommand[],
  matrix: Matrix,
  scale: number,
): NativePathCommand[] {
  return commands.map((command): NativePathCommand => {
    if (command.op === 'Z') return command;
    const end = pointInPdfPaint(command.x, command.y, matrix, scale);
    if (command.op === 'C') {
      const first = pointInPdfPaint(command.x1, command.y1, matrix, scale);
      const second = pointInPdfPaint(command.x2, command.y2, matrix, scale);
      return { op: 'C', x1: first.x, y1: first.y, x2: second.x, y2: second.y, ...end };
    }
    if (command.op === 'Q') {
      const first = pointInPdfPaint(command.x1, command.y1, matrix, scale);
      return { op: 'Q', x1: first.x, y1: first.y, ...end };
    }
    return { op: command.op, ...end };
  });
}
function pdfCommandPoints(commands: readonly NativePathCommand[]): { x: number; y: number }[] {
  const points: { x: number; y: number }[] = [];
  for (const command of commands) {
    if (command.op === 'Z') continue;
    points.push({ x: command.x, y: command.y });
    if (command.op === 'C' || command.op === 'Q') points.push({ x: command.x1, y: command.y1 });
    if (command.op === 'C') points.push({ x: command.x2, y: command.y2 });
  }
  return points;
}
function pointBounds(points: readonly { x: number; y: number }[]): ClipBounds {
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity;
  for (const { x, y } of points) {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  return [left, top, right, bottom];
}

function nativePdfPath(
  index: number,
  commands: NativePathCommand[],
  call: PaintCall,
  scale: number,
  fillRule: 'nonzero' | 'evenodd',
): ShapeElement | null {
  const fill = colorOf(call.fill);
  if (
    !fill ||
    call.composite !== 'source-over' ||
    !Number.isFinite(call.alpha) ||
    call.alpha < 0 ||
    call.alpha > 1
  )
    return null;
  const absolute = mappedPdfCommands(commands, call.matrix, scale);
  const points = pdfCommandPoints(absolute);
  if (!points.length || points.some((point) => !Number.isFinite(point.x) || !Number.isFinite(point.y)))
    return null;
  const [left, top, right, bottom] = pointBounds(points);
  const width = right - left,
    height = bottom - top;
  if (width <= 0 || height <= 0 || width > 16384 || height > 16384) return null;
  // Subtract before dividing: exact extrema map to0/1 without a matrix's
  // cancellation producing1+epsilon outside the normalized path schema.
  const normalized = absolute.map((command): NativePathCommand => {
    if (command.op === 'Z') return command;
    const end = { x: (command.x - left) / width, y: (command.y - top) / height };
    if (command.op === 'C') {
      return {
        op: 'C',
        x1: (command.x1 - left) / width,
        y1: (command.y1 - top) / height,
        x2: (command.x2 - left) / width,
        y2: (command.y2 - top) / height,
        ...end,
      };
    }
    if (command.op === 'Q') {
      return { op: 'Q', x1: (command.x1 - left) / width, y1: (command.y1 - top) / height, ...end };
    }
    return { op: command.op, ...end };
  });
  return {
    id: 'pdf-path-' + String(index),
    kind: 'shape',
    shape: 'path',
    frame: { x: left, y: top, width, height },
    fill,
    cornerRadius: 0,
    opacity: call.alpha,
    path: { commands: normalized, fillRule, lineCap: 'butt', lineJoin: 'miter' },
  };
}

async function pngOf(canvas: DrawingCanvas): Promise<Uint8Array> {
  if (canvas.toBuffer) return new Uint8Array(canvas.toBuffer('image/png'));
  const encode = canvas.toBlob;
  if (!encode) throw new Error('No PNG encoder is available for the editable page.');
  return new Promise((resolve, reject) =>
    encode.call(
      canvas,
      (blob) => {
        if (!blob) reject(new Error('An editable PDF object could not be drawn.'));
        else void blob.arrayBuffer().then((bytes) => resolve(new Uint8Array(bytes)), reject);
      },
      'image/png',
    ),
  );
}

const saidOf = new WeakMap<PDFDocumentProxy, ReturnType<typeof saidReader>>();
/** What a page's marked parts say, from the file as it is; it is taken apart once, for the first page that needs it. */
function saidOn(doc: PDFDocumentProxy, page: PDFPageProxy) {
  const reader = saidOf.get(doc) ?? saidReader(() => doc.getData());
  saidOf.set(doc, reader);
  return reader(page.pageNumber - 1);
}

/**
 * Run every PDF operator so text advances and graphics state remain correct.
 * Separate paint on the page canvas, leaving clips and masks active in PDF.js.
 * Backdrop-dependent compositing needs the original page and stays in saved playback.
 */
export async function editablePdfPage(
  doc: PDFDocumentProxy,
  page: PDFPageProxy,
  ops: Readonly<Record<string, number>>,
  control: EditablePdfControl = {},
): Promise<EditablePdfPage> {
  await control.checkpoint?.();
  let assetBytes = 0;
  const base = page.getViewport({ scale: 1 });
  if (base.width < 16 || base.height < 16 || base.width > 16384 || base.height > 16384)
    throw new Error('This PDF page is outside the editable size limit.');
  const scale = Math.min(2, 2048 / Math.max(base.width, base.height));
  const viewport = page.getViewport({ scale });
  const width = Math.ceil(viewport.width),
    height = Math.ceil(viewport.height);
  const list = await page.getOperatorList({ annotationMode: 0 });
  const argsAt = (index: number): unknown[] => {
    const value: unknown = list.argsArray[index];
    return Array.isArray(value) ? (value as unknown[]) : [];
  };
  if (list.fnArray.length > 20_000) throw new Error('This page has too many objects to edit safely.');
  const factory = doc.canvasFactory as CanvasFactory;
  const show = new Set([
    ops['showText'],
    ops['showSpacedText'],
    ops['nextLineShowText'],
    ops['nextLineSetSpacingShowText'],
  ]);
  const strokes = new Set([
    ops['stroke'],
    ops['closeStroke'],
    ops['fillStroke'],
    ops['eoFillStroke'],
    ops['closeFillStroke'],
    ops['closeEOFillStroke'],
  ]);
  const imagePaint = new Set([
    ops['paintImageXObject'],
    ops['paintImageXObjectRepeat'],
    ops['paintInlineImageXObject'],
    ops['paintInlineImageXObjectGroup'],
    ops['paintImageMaskXObject'],
    ops['paintImageMaskXObjectRepeat'],
    ops['paintImageMaskXObjectGroup'],
  ]);
  const pathClips = new Set([ops['clip'], ops['eoClip']]);
  const scopes = new Set([ops['beginGroup'], ops['beginSMaskGroup'], ops['paintFormXObjectBegin']]);
  const ends = new Set([ops['restore'], ops['endGroup'], ops['endSMaskGroup'], ops['paintFormXObjectEnd']]);
  const imageMasks = new Set([
    ops['paintImageMaskXObject'],
    ops['paintImageMaskXObjectGroup'],
    ops['paintImageMaskXObjectRepeat'],
    ops['paintSolidColorImageMask'],
  ]);
  // Source v6 packed snapshots must precede the first reference render.
  const pathSnapshots = new Map<number, { commands: NativePathCommand[]; fillRule: 'nonzero' | 'evenodd' }>();
  const pathBounds = new Map<number, ClipBounds>();
  const strokedPaths = new Set<number>();
  const softMaskChanges = new Map<number, boolean>();
  const clipBounds = new Map<number, ClipBounds>();
  const groupOwners = new Map<number, number>();
  const groupEnds = new Map<number, number>();
  const textMasks = new Set<number>();
  const groupedWords = new Set<number>();
  const textModes: number[] = [];
  let groupDepth = 0;
  let outerGroup = 0;
  let textMode = 0;
  let clipsNextPath = false;
  let hasEffects = false;
  for (const [index, fn] of list.fnArray.entries()) {
    if (index % 128 === 0) await control.checkpoint?.();
    const args = argsAt(index);
    if (scopes.has(fn) || fn === ops['save']) textModes.push(textMode);
    if (ends.has(fn)) {
      textMode = textModes.pop() ?? 0;
      clipsNextPath = false;
    }
    if (scopes.has(fn) || pathClips.has(fn) || imageMasks.has(fn)) hasEffects = true;
    if (pathClips.has(fn)) clipsNextPath = true;
    if (fn === ops['paintFormXObjectBegin']) {
      const bounds = formBounds(args[1]);
      if (bounds) clipBounds.set(index, bounds);
    }
    if (fn === ops['setTextRenderingMode']) {
      textMode = Number(args[0]);
      if (textMode >= 4) hasEffects = true;
    }
    if (fn === ops['beginGroup']) {
      if (groupDepth === 0) outerGroup = index;
      groupDepth++;
    }
    if (groupDepth) {
      groupOwners.set(index, outerGroup);
      if (fn === ops['endGroup'] && --groupDepth === 0) groupEnds.set(outerGroup, index);
    }
    if (show.has(fn)) {
      if (textMode >= 4) textMasks.add(index);
      if (groupDepth && textMode !== 3 && textMode !== 7) groupedWords.add(index);
    }
    if (fn === ops['setGState']) {
      const states: unknown = args[0];
      if (!Array.isArray(states)) throw new Error('This page has an unsupported graphics state.');
      const entries: readonly unknown[] = states;
      for (const state of entries) {
        if (!Array.isArray(state)) throw new Error('This page has an unsupported graphics state.');
        const key: unknown = state[0],
          value: unknown = state[1];
        if (key === 'BM' && value !== 'source-over')
          throw new Error(
            'This page uses backdrop-dependent compositing that cannot be separated safely. Its saved playback is unchanged.',
          );
        if (key === 'TR' && value !== null)
          throw new Error(
            'This page uses transfer effects that cannot be separated safely. Its saved playback is unchanged.',
          );
        if (key === 'SMask') {
          const enabled = value !== false;
          softMaskChanges.set(index, enabled);
          if (enabled) hasEffects = true;
        }
      }
    }
    if (fn !== ops['constructPath']) continue;
    const clipping = clipsNextPath;
    clipsNextPath = false;
    const paint: unknown = args[0],
      wrapped: unknown = args[1];
    const filling = paint === ops['fill'] || paint === ops['eoFill'];
    const stroking = typeof paint === 'number' && strokes.has(paint);
    if ((!filling && !stroking && !clipping) || !Array.isArray(wrapped)) continue;
    const source: unknown = wrapped[0];
    const commands = nativePdfCommands(source);
    if (!commands) continue;
    if (filling || stroking) pathBounds.set(index, pointBounds(pdfCommandPoints(commands)));
    if (stroking) strokedPaths.add(index);
    if (clipping) {
      const bounds = rectangleBounds(commands);
      if (bounds) clipBounds.set(index, bounds);
    }
    if (filling)
      pathSnapshots.set(index, { commands, fillRule: paint === ops['eoFill'] ? 'evenodd' : 'nonzero' });
  }
  const fontOf = (name: string) =>
    page.commonObjs.has(name) ? (page.commonObjs.get(name) as PdfFont) : undefined;
  const lines = pdfLinesOf({
    fnArray: list.fnArray,
    argsArray: list.argsArray as unknown[],
    ops,
    page: base.transform as number[],
    font: fontOf,
    said: list.argsArray.some((args) => Array.isArray(args) && args[0] === 'Span')
      ? await saidOn(doc, page)
      : [],
  });
  /** The first paint order of each object, for its others: a line is one, and lines painted by one order are too. */
  const owners = new Map<number, number>();
  const linesOf = new Map<number, PdfLine[]>();
  /** As far as the ink of these lines can reach. */
  const lineBounds = new Map<number, ClipBounds>();
  for (const line of lines) {
    const { shows, start, end, baseline, size } = line;
    const owner = owners.get(shows[0] ?? -1) ?? shows[0] ?? -1;
    for (const index of shows) owners.set(index, owner);
    linesOf.set(owner, [...(linesOf.get(owner) ?? []), line]);
    const ink = [start - size, baseline - size * 1.5, end + size, baseline + size * 0.8].map(
      (at) => at * scale,
    ) as ClipBounds;
    const before = lineBounds.get(owner);
    lineBounds.set(owner, before ? unionBounds(before, ink) : ink);
  }
  // Hundreds of small drawings, a chart's or a border's, are one thing where nothing else is painted between them.
  if (pathBounds.size + linesOf.size > 400) {
    let owner: number | undefined;
    for (const [index, fn] of list.fnArray.entries()) {
      if (pathBounds.has(index) && !groupOwners.has(index)) owners.set(index, (owner ??= index));
      else if (
        show.has(fn) ||
        imagePaint.has(fn) ||
        groupOwners.has(index) ||
        fn === ops['shadingFill'] ||
        fn === ops['paintSolidColorImageMask'] ||
        (fn === ops['constructPath'] && argsAt(index)[0] !== ops['endPath'])
      )
        owner = undefined;
    }
  }
  const pathCalls = new Map<number, PaintCall[]>();
  /** Letters with an outline: of their own colour it only makes them bold. */
  const outlinedText = new Map<number, 'bold' | 'other'>();

  const calls = new Map<number, PaintCall[]>();
  const painted = new Set<number>();
  /** What is painted with letters in it: a group is painted whole, as its last order. */
  const wordOwners = new Set([...groupedWords].map((index) => groupEnds.get(groupOwners.get(index) ?? -1)));
  const paintBounds = new Map<number, ClipBounds | null>();
  const checkpoint = control.checkpoint?.bind(control);
  const wholePage = { x: 0, y: 0, width, height };
  async function render(
    allowed?: ReadonlyMap<number, RasterArea>,
    area: RasterArea = wholePage,
  ): Promise<ReturnType<CanvasFactory['create']>> {
    const target = factory.create(area.width, area.height);
    const ctx = target.context;
    const originals = new Map<ContextMethod, DrawingContext[ContextMethod]>();
    let current: number | null = null;
    let paintOwner: number | null = null;
    let inGroup = false;
    let pathTransform: ReturnType<DrawingContext['getTransform']> | undefined;
    let stopped = false;
    let clip: ClipBounds | null | undefined;
    let softMask = false;
    const observe = (method: ContextMethod, allow: (args: unknown[]) => boolean) => {
      const old = ctx[method];
      originals.set(method, old);
      Object.defineProperty(ctx, method, {
        configurable: true,
        writable: true,
        value: (...args: unknown[]) => {
          if (allow(args)) return Reflect.apply(old, ctx, args);
          return undefined;
        },
      });
    };
    try {
      if (hasEffects && !allowed) {
        // PDF.js mirrors real clip operations from the mask canvas to the page canvas.
        const stack: { clip: typeof clip; softMask: boolean }[] = [];
        observe('save', () => {
          stack.push({ clip, softMask });
          return true;
        });
        observe('restore', () => {
          const state = stack.pop();
          clip = state?.clip;
          softMask = state?.softMask ?? false;
          return true;
        });
        observe('clip', () => {
          // A letter drawn as a picture of its own font cuts itself to its place.
          if (current !== null && show.has(list.fnArray[current])) return true;
          // PDF.js may also mirror a temporary clip inside mask compositing. Its save/restore
          // confines that clip to the composite, while a PDF clipping path remains active.
          clip = intersectClip(clip, current === null ? undefined : clipBounds.get(current), ctx, scale);
          return true;
        });
      }
      for (const method of PAINT) {
        observe(method, (args) => {
          if (stopped) return false;
          if (current === null || paintOwner === null) return true;
          if (ctx.globalCompositeOperation !== 'source-over')
            throw new Error(
              'This page uses backdrop-dependent compositing that cannot be separated safely. Its saved playback is unchanged.',
            );
          if (allowed) return allowed.has(paintOwner);
          painted.add(paintOwner);
          if (hasEffects) {
            const previous = paintBounds.get(paintOwner);
            if (previous !== null) {
              // Groups and unsupported drawing calls keep the whole surface. Other bounds come
              // from this object's geometry and the clip active when it actually draws.
              const fn = list.fnArray[current];
              let bounds: ClipBounds | undefined;
              if (!inGroup && show.has(fn)) bounds = lineBounds.get(paintOwner);
              else if (!inGroup && !softMask && (method !== 'drawImage' || imagePaint.has(fn)))
                bounds = observedBounds(method, args, ctx, pathBounds.get(current), pathTransform);
              if (bounds && clip) {
                bounds = [
                  Math.max(bounds[0], clip[0] * scale),
                  Math.max(bounds[1], clip[1] * scale),
                  Math.min(bounds[2], clip[2] * scale),
                  Math.min(bounds[3], clip[3] * scale),
                ];
                if (bounds[0] > bounds[2] || bounds[1] > bounds[3]) bounds = undefined;
              }
              paintBounds.set(
                paintOwner,
                bounds ? (previous ? unionBounds(previous, bounds) : bounds) : null,
              );
            }
          }
          const isText = show.has(list.fnArray[current]);
          if (isText) wordOwners.add(paintOwner);
          if (
            isText &&
            (method === 'strokeText' || method === 'stroke') &&
            outlinedText.get(current) !== 'other'
          )
            outlinedText.set(current, ctx.strokeStyle === ctx.fillStyle ? 'bold' : 'other');
          if (!hasEffects && pathSnapshots.has(current) && method === 'fill') {
            const m = ctx.getTransform();
            const values = pathCalls.get(current) ?? [];
            values.push({
              method,
              matrix: [m.a, m.b, m.c, m.d, m.e, m.f],
              fill: typeof ctx.fillStyle === 'string' ? ctx.fillStyle : '',
              alpha: ctx.globalAlpha,
              composite: ctx.globalCompositeOperation,
            });
            pathCalls.set(current, values);
          }
          if (
            isText &&
            !textMasks.has(current) &&
            !groupedWords.has(current) &&
            (method === 'fillText' || method === 'fill')
          ) {
            const m = ctx.getTransform();
            const values = calls.get(current) ?? [];
            values.push({
              method,
              matrix: [m.a, m.b, m.c, m.d, m.e, m.f],
              fill: typeof ctx.fillStyle === 'string' ? ctx.fillStyle : '',
              alpha: ctx.globalAlpha,
              composite: ctx.globalCompositeOperation,
              clip: softMask ? null : clip,
            });
            calls.set(current, values);
          }
          return true;
        });
      }
      const task = page.render({
        // Reuse the factory's transparent context. PDF.js otherwise requests an opaque canvas.
        canvas: null,
        canvasContext: ctx as never,
        viewport,
        transform: area.x || area.y ? [1, 0, 0, 1, -area.x, -area.y] : undefined,
        annotationMode: 0,
        background: 'rgba(0,0,0,0)',
        operationsFilter(index, actual) {
          if (actual.fnArray[index] !== list.fnArray[index])
            throw new Error('This page cannot be separated reliably.');
          current = index;
          if (!allowed) softMask = softMaskChanges.get(index) ?? softMask;
          const group = groupOwners.get(index);
          inGroup = group !== undefined;
          paintOwner = group === undefined ? (owners.get(index) ?? index) : (groupEnds.get(group) ?? group);
          if (!allowed && hasEffects && !inGroup && strokedPaths.has(index))
            pathTransform = ctx.getTransform();
          return true;
        },
      });
      if (checkpoint) {
        const stop = new Promise<never>((_resolve, reject) => {
          task.onContinue = (resume: () => void) => {
            void Promise.resolve()
              .then(checkpoint)
              .then(resume, (reason: unknown) => {
                stopped = true;
                try {
                  task.cancel();
                } catch {
                  // PDF.js can throw before it settles its render promise.
                } finally {
                  reject(reason instanceof Error ? reason : new Error(String(reason)));
                }
              });
          };
        });
        // Racing also handles a late rejection from the PDF.js task after the stop wins.
        await Promise.race([
          stop,
          task.promise.catch((error: unknown) => {
            if (!stopped) throw error;
            // The checkpoint rejection supplies the reason for a cancelled task.
            return stop;
          }),
        ]);
      } else {
        await task.promise;
      }
      return target;
    } catch (error) {
      factory.destroy(target);
      throw error;
    } finally {
      for (const [method, old] of originals)
        Object.defineProperty(ctx, method, { configurable: true, writable: true, value: old });
    }
  }

  const reference = await render();
  factory.destroy(reference);
  if (painted.size > 500)
    throw new Error('This page has too many separately painted objects to edit safely.');
  const native = new Map<number, SlideElement>();
  for (const [index, path] of pathSnapshots) {
    const values = pathCalls.get(index);
    if (values?.length !== 1 || owners.has(index)) continue;
    await control.checkpoint?.();
    const call = values[0];
    if (!call) continue;
    const shape = nativePdfPath(index, path.commands, call, scale, path.fillRule);
    if (shape) native.set(index, shape);
  }
  /** Alone in the middle of the page, as a title is: it stays there when its words change. */
  const inTheMiddle = (line: PdfLine) =>
    Math.abs(line.start + line.end - base.width) < 2 &&
    lines.every((other) => other === line || Math.abs(other.start - line.start) > line.size * 0.1);
  /** A line as words to change, or null where it has to stay as it is printed. */
  const wordsOf = (line: PdfLine, id: string): TextElement | null => {
    const { start: x, end, baseline, size } = line;
    if (!line.sure || size < 1 || size > 1000 || end <= x) return null;
    // Allow text fully inside a rectangular clip, as a page's margin or a table's cell is; keep cropped ink as printed.
    const cut = (clip: ClipBounds | null) =>
      clip === null ||
      x < clip[0] - 0.5 ||
      baseline - size * 0.75 < clip[1] ||
      end > clip[2] + 0.5 ||
      baseline + size * 0.25 > clip[3];
    const lookOf = (index: number, name: string): Look | null => {
      const values = calls.get(index) ?? [];
      const [call] = values;
      const color = call && colorOf(call.fill);
      if (
        !color ||
        outlinedText.get(index) === 'other' ||
        values.some(
          ({ composite, fill, clip }) =>
            composite !== 'source-over' || fill !== call.fill || (clip !== undefined && cut(clip)),
        )
      )
        return null;
      const font = fontOf(name);
      return {
        color,
        alpha: call.alpha,
        weight:
          outlinedText.has(index) || font?.bold || font?.black || /bold|black|heavy/iu.test(font?.name ?? '')
            ? 700
            : 400,
        italic: font?.italic === true || /italic|oblique/iu.test(font?.name ?? ''),
      };
    };
    let look: Look | null = null;
    const letters = line.letters.map(({ text, show: index, font }) => {
      // A space may be a move only: it is as the word before it.
      if (text.trim()) look = lookOf(index, font);
      return { text, look };
    });
    const main = letters.find((letter) => letter.look)?.look;
    // Letters that are not printed, or only partly, are none to change.
    if (!main || letters.some((letter) => letter.look?.alpha !== main.alpha)) return null;
    const runs = mergeRuns(
      letters.map(({ text, look }) => ({
        text,
        ...(look && look.color !== main.color ? { color: look.color } : {}),
        ...(look && look.weight !== main.weight ? { weight: look.weight } : {}),
        ...(look?.italic ? { italic: true } : {}),
      })),
    );
    const { fallbackName, name = '' } =
      fontOf(line.letters.find(({ text }) => text.trim())?.font ?? '') ?? {};
    const font = pdfWordFont(line.text, fallbackName === 'serif' || /krishna/iu.test(name));
    return {
      id,
      kind: 'text',
      text: line.text,
      lang: font.lang,
      // Its letters stand on the PDF's own line.
      frame: {
        x,
        y: baseline - size * pdfWordBaseline(font.family),
        width: end - x,
        height: size * 1.2,
      },
      style: {
        fontFamily: font.family,
        fontSize: size,
        fontWeight: main.weight,
        color: main.color,
        align: inTheMiddle(line) ? 'center' : 'left',
        verticalAlign: 'top',
        lineHeight: 1,
        shadow: false,
        noWrap: true,
      },
      ...(runs.length > 1 || Object.keys(runs[0] ?? {}).length > 1 ? { runs } : {}),
      ...(main.alpha < 1 ? { opacity: main.alpha } : {}),
    };
  };
  for (const [owner, own] of linesOf) {
    const words = own.map((line, n) => wordsOf(line, `pdf-text-${owner}${n ? `-${n}` : ''}`));
    // Their places in the page's order are one after another, between this paint and the next.
    if (words.every((each) => each !== null))
      for (const [n, each] of words.entries()) native.set(owner + n / words.length, each);
  }
  const areas = new Map<number, RasterArea>();
  for (const index of [...painted].sort((a, b) => a - b)) {
    if (!native.has(index)) areas.set(index, rasterArea(paintBounds.get(index), wholePage));
  }
  if (native.size + areas.size > 500)
    throw new Error('This page has too many separately painted objects to edit safely.');
  const batches = hasEffects
    ? paintBatches(areas, wholePage)
    : Array.from(areas, ([index, area]) => ({ area, objects: new Map([[index, area]]) }));
  // Pages already within the whole-page budget keep their existing limits.
  if (
    hasEffects &&
    areas.size * width * height > MAX_EFFECT_RASTER_PIXELS &&
    batches.length * list.fnArray.length > MAX_EFFECT_REPLAY_OPERATIONS
  )
    throw new Error(EFFECT_BUDGET_ERROR);

  const assets: EditablePdfPage['assets'] = [];
  for (const batch of batches) {
    await control.checkpoint?.();
    const target = await render(batch.objects, batch.area);
    try {
      for (const [index, area] of batch.objects) {
        await control.checkpoint?.();
        const x = area.x - batch.area.x,
          y = area.y - batch.area.y;
        const pixels = target.context.getImageData(x, y, area.width, area.height).data;
        const ink = paintedBounds(pixels, area.width, area.height);
        if (!ink) continue;
        const crop = factory.create(ink.width, ink.height);
        try {
          crop.context.drawImage(
            target.canvas,
            x + ink.x,
            y + ink.y,
            ink.width,
            ink.height,
            0,
            0,
            ink.width,
            ink.height,
          );
          const id = `pdf-paint-${index}`;
          const png = await pngOf(crop.canvas);
          assetBytes += png.byteLength;
          if (assetBytes > (control.maxAssetBytes ?? Infinity))
            throw new Error('This page exceeds the editable object byte limit.');
          assets.push({ id, png });
          native.set(index, {
            id,
            kind: 'image',
            ...(wordOwners.has(index) ? { name: WORDS_AS_PRINTED } : {}),
            mediaId: id,
            fit: 'stretch',
            frame: {
              x: (area.x + ink.x) / scale,
              y: (area.y + ink.y) / scale,
              width: ink.width / scale,
              height: ink.height / scale,
            },
          });
        } finally {
          factory.destroy(crop);
        }
      }
    } finally {
      factory.destroy(target);
    }
  }
  const elements = [...native].sort(([a], [b]) => a - b).map(([, element]) => element);
  const assetOrder = new Map(elements.map(({ id }, index) => [id, index]));
  assets.sort((a, b) => (assetOrder.get(a.id) ?? 0) - (assetOrder.get(b.id) ?? 0));
  return { width: base.width, height: base.height, elements, assets };
}
