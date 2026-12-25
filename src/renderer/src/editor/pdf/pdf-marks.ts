import type {
  NativePath,
  NativePathCommand,
  ShapeElement,
  SlideElement,
  TextElement,
} from '../../../../shared/slides/model';
import { WORDS_AS_PRINTED } from '../../../../shared/pdf/pdf-word-font';
import type { EditSlide, SlideLook } from '../../../../shared/decks/slide-edit';
import { luminance } from '../../../../shared/words/contrast';
import { boundsOf, type Point } from '../canvas/geometry';
import { newTextBox } from '../ops';

export type PdfMarkTool = 'highlight' | 'underline' | 'strike' | 'circle' | 'draw' | 'cover';
/** What a press on the page does: a mark is drawn, or words are put there. */
export type PdfCanvasTool = PdfMarkTool | 'write';

const rectanglePath = (): NativePath => ({
  commands: [
    { op: 'M', x: 0, y: 0 },
    { op: 'L', x: 1, y: 0 },
    { op: 'L', x: 1, y: 1 },
    { op: 'L', x: 0, y: 1 },
    { op: 'Z' },
  ],
  fillRule: 'nonzero',
  lineCap: 'butt',
  lineJoin: 'miter',
});

/** A ring, once round from its top. */
const NEAR = 0.5 - 0.5522847498 / 2;
const RING: NativePathCommand[] = [
  { op: 'M', x: 0.5, y: 0 },
  { op: 'C', x1: 1 - NEAR, y1: 0, x2: 1, y2: NEAR, x: 1, y: 0.5 },
  { op: 'C', x1: 1, y1: 1 - NEAR, x2: 1 - NEAR, y2: 1, x: 0.5, y: 1 },
  { op: 'C', x1: NEAR, y1: 1, x2: 0, y2: 1 - NEAR, x: 0, y: 0.5 },
  { op: 'C', x1: 0, y1: NEAR, x2: NEAR, y2: 0, x: 0.5, y: 0 },
];

/** A generated native mark; no document/history change occurs here. */
export function pdfMark(tool: PdfMarkTool, points: readonly Point[], id: string): ShapeElement | null {
  const first = points[0],
    last = points.at(-1);
  if (
    !first ||
    !last ||
    points.length < 2 ||
    points.length > 4096 ||
    points.some((point) => !Number.isFinite(point.x) || !Number.isFinite(point.y))
  )
    return null;
  const samples = tool === 'draw' ? points : [first, last];
  const xs = samples.map((point) => point.x),
    ys = samples.map((point) => point.y);
  const minX = Math.min(...xs),
    minY = Math.min(...ys);
  const spreadX = Math.max(...xs) - minX,
    spreadY = Math.max(...ys) - minY;
  if (spreadX === 0 && spreadY === 0) return null;
  if ((tool === 'highlight' || tool === 'cover' || tool === 'circle') && (spreadX === 0 || spreadY === 0))
    return null;
  if ((tool === 'underline' || tool === 'strike') && spreadX === 0) return null;
  // A horizontal/vertical stroke still has a real resizable native frame.
  const frame = {
    x: minX - (spreadX === 0 ? 0.5 : 0),
    y: minY - (spreadY === 0 ? 0.5 : 0),
    width: Math.max(1, spreadX),
    height: Math.max(1, spreadY),
  };
  if (tool === 'circle') {
    // Round what was dragged across, its corners too: a word stands inside its ring. Kept as a drawing, so it comes on,
    // shows in the hall and goes into a PDF as every drawn line does.
    const [moreX, moreY] = [spreadX * (Math.SQRT2 - 1), spreadY * (Math.SQRT2 - 1)];
    return {
      id,
      kind: 'shape',
      shape: 'path',
      frame: { x: minX - moreX / 2, y: minY - moreY / 2, width: spreadX + moreX, height: spreadY + moreY },
      cornerRadius: 0,
      opacity: 1,
      fill: null,
      outline: { color: '#c63030', width: 3 },
      pdfMark: { tool: 'draw' },
      path: { commands: RING, fillRule: 'nonzero', lineCap: 'round', lineJoin: 'round' },
    };
  }
  const base = { id, kind: 'shape' as const, frame, cornerRadius: 0, pdfMark: { tool } };
  if (tool === 'cover') return { ...base, shape: 'rectangle', fill: '#000000', opacity: 1 };
  if (tool === 'highlight')
    return { ...base, shape: 'path', path: rectanglePath(), fill: '#f4c542', opacity: 0.32 };
  if (tool === 'underline' || tool === 'strike') {
    const y = tool === 'underline' ? 1 : 0.5;
    return {
      ...base,
      shape: 'path',
      fill: null,
      opacity: 1,
      outline: { color: '#c63030', width: 2 },
      path: {
        commands: [
          { op: 'M', x: 0, y },
          { op: 'L', x: 1, y },
        ],
        fillRule: 'nonzero',
        lineCap: 'round',
        lineJoin: 'round',
      },
    };
  }
  const normalized = (value: number, start: number, length: number) =>
    Math.max(0, Math.min(1, (value - start) / length));
  return {
    ...base,
    shape: 'path',
    fill: null,
    opacity: 1,
    outline: { color: '#1763c0', width: 3 },
    path: {
      commands: samples.map((point, i) => ({
        op: i === 0 ? 'M' : 'L',
        x: normalized(point.x, frame.x, frame.width),
        y: normalized(point.y, frame.y, frame.height),
      })),
      fillRule: 'nonzero',
      lineCap: 'round',
      lineJoin: 'round',
    },
  };
}

/** Words put on a page where it was pressed: as big as the words round them, in ink that shows on the paper there. */
export function pdfWords(
  slide: EditSlide,
  page: { width: number; height: number },
  at: Point,
  look: SlideLook,
): TextElement {
  const box = newTextBox(look);
  const sizes = slide.elements
    .flatMap((el) => (el.kind === 'text' && el.text.trim() ? [el.style.fontSize] : []))
    .sort((a, b) => a - b);
  const fontSize = Math.max(page.height * 0.02, sizes[Math.floor(sizes.length / 2)] ?? page.height * 0.03);
  const under = slide.elements.findLast((el) => {
    if (el.kind !== 'shape' || el.hidden || !el.fill || el.opacity < 0.5) return false;
    const b = boundsOf(el);
    return at.x >= b.x && at.x <= b.x + b.width && at.y >= b.y && at.y <= b.y + b.height;
  });
  const paper = (under?.kind === 'shape' ? under.fill : null) ?? slide.background ?? '#ffffff';
  const height = fontSize * box.style.lineHeight * 1.2;
  const width = Math.max(fontSize * 6, Math.min(page.width * 0.5, page.width * 0.97 - at.x));
  return {
    ...box,
    frame: {
      x: Math.max(0, Math.min(at.x, page.width - width)),
      y: Math.max(0, Math.min(at.y - height / 2, page.height - height)),
      width,
      height,
    },
    style: {
      ...box.style,
      fontSize,
      color: luminance(paper) < 0.18 ? '#ffffff' : '#111111',
      align: 'left',
      verticalAlign: 'top',
      shadow: false,
      outline: null,
      glow: null,
    },
  };
}

/** A line for new words where printed ones cannot be changed: in their place, and as high as such lines are on the page. */
export function pdfLineAnew(
  slide: EditSlide,
  page: { width: number; height: number },
  printed: SlideElement,
  look: SlideLook,
): TextElement {
  const { x, y, width, height } = printed.frame;
  const box = pdfWords(slide, page, { x, y: y + height / 2 }, look);
  // One picture may hold several lines: it is no higher than most of the others.
  const heights = slide.elements
    .flatMap((el) => (el.name === WORDS_AS_PRINTED ? [el.frame.height] : []))
    .sort((a, b) => a - b);
  const fontSize = Math.min(height, heights[Math.floor(heights.length / 2)] ?? height);
  const line = fontSize * box.style.lineHeight;
  return {
    ...box,
    frame: { x, y: y + (fontSize - line) / 2, width, height: line * 1.2 },
    // As wide as its words, however long they are (page-picture.ts).
    style: { ...box.style, fontSize, noWrap: true, stretch: 1 },
  };
}
