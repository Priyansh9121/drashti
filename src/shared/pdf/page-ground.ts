import type { NativePathCommand, Rect, SlideElement, TextElement } from '../slides/model';
import { pdfWordBaseline } from './pdf-word-font';

/*
 * What lies under one of a PDF page's own words, cut to their place (alpha.31): laid over the page's picture it hides
 * them, and the page round them stays as the PDF prints it. Made of the page's own paper, shapes and pictures.
 */

/** Of the page's ground: its picture, or a patch on that. */
export const ofGround = (element: SlideElement) => element.ofPage === 'picture' || element.ofPage === 'patch';
/** The page's picture first, then only patches. */
export const isGround = (elements: readonly SlideElement[]): boolean =>
  elements[0]?.kind === 'image' &&
  elements.every((element, at) => element.ofPage === (at === 0 ? 'picture' : 'patch'));

interface Point {
  x: number;
  y: number;
}

const round = (n: number) => Math.round(n * 1e4) / 1e4;
const middle = (r: Rect): Point => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });

function turned(p: Point, about: Point, degrees = 0): Point {
  if (!degrees) return p;
  const [sin, cos] = [Math.sin((degrees * Math.PI) / 180), Math.cos((degrees * Math.PI) / 180)];
  const [x, y] = [p.x - about.x, p.y - about.y];
  return { x: about.x + x * cos - y * sin, y: about.y + x * sin + y * cos };
}

function boundsOf(points: readonly Point[]): Rect {
  const [xs, ys] = [points.map((p) => p.x), points.map((p) => p.y)];
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return { x: round(x), y: round(y), width: round(Math.max(...xs) - x), height: round(Math.max(...ys) - y) };
}

const turnedRect = (r: Rect, about: Point, degrees = 0): Rect =>
  boundsOf(
    [
      { x: r.x, y: r.y },
      { x: r.x + r.width, y: r.y + r.height },
    ].map((p) => turned(p, about, degrees)),
  );

/** Where an object is seen, turned as it is. */
export const seenAt = ({ frame, rotation }: SlideElement): Rect => turnedRect(frame, middle(frame), rotation);

/** What two places have in common, or null. */
export function common(a: Rect, b: Rect): Rect | null {
  const [x, y] = [Math.max(a.x, b.x), Math.max(a.y, b.y)];
  const width = Math.min(a.x + a.width, b.x + b.width) - x;
  const height = Math.min(a.y + a.height, b.y + b.height) - y;
  return width > 0.001 && height > 0.001 ? { x, y, width, height } : null;
}

/** As far as an object's ink can reach on the page: letters stand out of their line, above and below it. */
export function reachOf(element: SlideElement): Rect {
  const { frame } = element;
  const size = element.kind === 'text' ? element.style.fontSize : 0;
  const top = element.kind === 'text' ? pdfWordBaseline(element.style.fontFamily) - 1.05 : 0;
  const ink = size
    ? {
        x: frame.x - 0.15 * size,
        y: frame.y + top * size,
        width: frame.width + 0.3 * size,
        height: 1.47 * size,
      }
    : { x: frame.x - 0.5, y: frame.y - 0.5, width: frame.width + 1, height: frame.height + 1 };
  return turnedRect(ink, middle(frame), element.rotation);
}

/** The place of some words without what belongs to the lines round them; null where others lie over them. */
function ownPlace(own: SlideElement, others: readonly TextElement[]): Rect | null {
  let place = reachOf(own);
  for (const other of others) {
    const theirs = reachOf(other);
    const both = common(place, theirs);
    if (!both) continue;
    const beside = both.width / Math.min(place.width, theirs.width);
    const under = both.height / Math.min(place.height, theirs.height);
    if (Math.min(beside, under) > 0.4) return null;
    const [mine, their, cut] = [middle(place), middle(theirs), middle(both)];
    const [right, bottom] = [place.x + place.width, place.y + place.height];
    if (under <= beside)
      place =
        their.y < mine.y
          ? { ...place, y: cut.y, height: bottom - cut.y }
          : { ...place, height: cut.y - place.y };
    else
      place =
        their.x < mine.x
          ? { ...place, x: cut.x, width: right - cut.x }
          : { ...place, width: cut.x - place.x };
  }
  return place;
}

/** A path's outlines as straight lines, on the page. */
function outlines(commands: readonly NativePathCommand[], onPage: (p: Point) => Point): Point[][] {
  const lines: Point[][] = [];
  // A drawing of many curves has small ones: fewer lines each, so a piece of it stays within what a path may hold.
  const steps = Math.min(16, Math.max(1, Math.floor(2048 / commands.length)));
  let at: Point = { x: 0, y: 0 };
  for (const c of commands) {
    if (c.op === 'Z') continue;
    const line = lines.at(-1);
    const from = at;
    at = { x: c.x, y: c.y };
    if (!line || c.op === 'M') lines.push([onPage(at)]);
    else if (!('x1' in c)) line.push(onPage(at));
    else
      for (let i = 1; i <= steps; i++) {
        const [t, u] = [i / steps, 1 - i / steps];
        const bend = (a: number, b: number, d: number | undefined, e: number) =>
          d === undefined
            ? u * u * a + 2 * u * t * b + t * t * e
            : u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * d + t * t * t * e;
        const [x2, y2] = c.op === 'C' ? [c.x2, c.y2] : [];
        line.push(onPage({ x: bend(from.x, c.x1, x2, c.x), y: bend(from.y, c.y1, y2, c.y) }));
      }
  }
  return lines;
}

/** An outline cut to a place: what of it is outside goes along the place's edge. */
function cutOutline(line: readonly Point[], place: Rect): Point[] {
  const [right, bottom] = [place.x + place.width, place.y + place.height];
  const edges: [(p: Point) => number, 1 | -1, number][] = [
    [(p) => p.x, 1, place.x],
    [(p) => p.x, -1, right],
    [(p) => p.y, 1, place.y],
    [(p) => p.y, -1, bottom],
  ];
  return edges.reduce<Point[]>(
    (points, [of, side, edge]) => {
      const inside = (p: Point) => (of(p) - edge) * side >= 0;
      return points.flatMap((p, i) => {
        const before = points.at(i - 1) ?? p;
        if (inside(p) === inside(before)) return inside(p) ? [p] : [];
        const t = (edge - of(before)) / (of(p) - of(before));
        const cut = { x: before.x + (p.x - before.x) * t, y: before.y + (p.y - before.y) * t };
        return inside(p) ? [cut, p] : [cut];
      });
    },
    [...line],
  );
}

const rect = (id: string, frame: Rect, fill: string): SlideElement => ({
  id,
  kind: 'shape',
  frame,
  fill,
  cornerRadius: 0,
  opacity: 1,
  ofPage: 'patch',
});

/** One of the page's shapes or pictures, cut to a place; null where nothing of it is there. */
function pieceOf(element: SlideElement, place: Rect, id: string): SlideElement | null {
  const { frame, rotation } = element;
  const both = common(seenAt(element), place);
  if (!both) return null;
  if (element.kind === 'shape' && element.path && element.fill !== null) {
    const lines = outlines(element.path.commands, (p) =>
      turned({ x: frame.x + p.x * frame.width, y: frame.y + p.y * frame.height }, middle(frame), rotation),
    )
      .map((line) => cutOutline(line, place))
      .filter((line) => line.length > 2);
    if (lines.length === 0) return null;
    const bounds = boundsOf(lines.flat());
    if (bounds.width < 0.001 || bounds.height < 0.001) return null;
    const share = (at: number, from: number, size: number) => Math.min(1, Math.max(0, (at - from) / size));
    return {
      id,
      kind: 'shape',
      shape: 'path',
      frame: bounds,
      fill: element.fill,
      cornerRadius: 0,
      opacity: element.opacity,
      path: {
        ...element.path,
        commands: lines.flatMap((line): NativePathCommand[] => [
          ...line.map((p, i) => ({
            op: i === 0 ? ('M' as const) : ('L' as const),
            x: share(p.x, bounds.x, bounds.width),
            y: share(p.y, bounds.y, bounds.height),
          })),
          { op: 'Z' },
        ]),
      },
      ofPage: 'patch',
    };
  }
  if (element.kind !== 'image') return null;
  // Its own share of the picture, in the picture's own turn; the piece turns round its own middle.
  const local = turnedRect(both, middle(frame), -(rotation ?? 0));
  const crop = element.crop ?? { x: 0, y: 0, width: 1, height: 1 };
  const at = middle(both);
  // Within the picture to the last digit: a place is rounded, and a share a hair outside would not be saved.
  const share = (from: number, size: number, start: number, whole: number, most: number) => {
    const first = Math.min(1, Math.max(0, start + (from / whole) * most));
    return [first, Math.min(1 - first, (size / whole) * most)] as const;
  };
  const [x, width] = share(local.x - frame.x, local.width, crop.x, frame.width, crop.width);
  const [y, height] = share(local.y - frame.y, local.height, crop.y, frame.height, crop.height);
  return {
    ...element,
    id,
    frame: {
      x: at.x - local.width / 2,
      y: at.y - local.height / 2,
      width: local.width,
      height: local.height,
    },
    crop: { x, y, width, height },
    ofPage: 'patch',
  };
}

/** Whether a piece alone is all that is seen of the ground at a place: one solid outline as large as the place. */
function hides(piece: SlideElement, place: Rect): boolean {
  if (piece.kind !== 'shape' || piece.opacity !== 1 || piece.fill?.length !== 7) return false;
  const points = piece.path?.commands.flatMap((c) => (c.op === 'Z' ? [] : [c])) ?? [];
  if (points.filter((c) => c.op === 'M').length !== 1) return false;
  const twice = points.reduce((sum, p, i) => {
    const q = points[(i + 1) % points.length] ?? p;
    return sum + p.x * q.y - q.x * p.y;
  }, 0);
  return (Math.abs(twice) / 2) * piece.frame.width * piece.frame.height > place.width * place.height * 0.9999;
}

/** Whether pieces side by side, as stripes are, leave nothing of a place to be seen between them. */
function fills(pieces: readonly SlideElement[], place: Rect): boolean {
  const parts = (at: 'x' | 'y', size: 'width' | 'height') =>
    [place, ...pieces.map((piece) => piece.frame)]
      .flatMap((frame) => [frame[at], frame[at] + frame[size]])
      .sort((a, b) => a - b)
      .flatMap((to, n, all) => {
        const from = all[n - 1] ?? to;
        return to - from > 0.05 ? [(from + to) / 2] : [];
      });
  const down = parts('y', 'height');
  return parts('x', 'width').every((x) =>
    down.every((y) =>
      pieces.some(({ frame: at }) => x > at.x && x < at.x + at.width && y > at.y && y < at.y + at.height),
    ),
  );
}

/** So far (of the letters' size) a piece ends within one that lies over all of it: no edge of it is seen round that. */
const HAIR = 0.08;

/**
 * What hides one of a page's own objects: the page's ground at its place. Null where it cannot be told from the page:
 * turned askew, or with other words over it.
 */
export function groundUnder(
  own: SlideElement,
  page: readonly SlideElement[],
  paper: string | null,
): SlideElement[] | null {
  const others = page.filter((element) => element !== own);
  if (paper === null || page.some((element) => (element.rotation ?? 0) % 90 !== 0)) return null;
  const place = ownPlace(
    own,
    others.filter((element): element is TextElement => element.kind === 'text'),
  );
  if (!place) return null;
  const hair = own.kind === 'text' ? HAIR * own.style.fontSize : 0;
  const within = (hairs: number): Rect => ({
    x: place.x + hairs * hair,
    y: place.y + hairs * hair,
    width: place.width - 2 * hairs * hair,
    height: place.height - 2 * hairs * hair,
  });
  const over = others.filter((element) => pieceOf(element, place, ''));
  const last = over.findLastIndex((element) => {
    const piece = pieceOf(element, place, '');
    return piece !== null && hides(piece, place);
  });
  // Where two stripes meet, a line of what is under them is seen: of a stripe's colour it is none.
  const stripes = over.slice(last + 1).flatMap((element) => {
    const piece = pieceOf(element, place, '');
    return piece?.kind === 'shape' && hides(piece, piece.frame) ? [piece] : [];
  });
  const stripe = fills(stripes, place) ? stripes[stripes.length >> 1]?.fill : null;
  const pieces: SlideElement[] = [];
  let hairs = 0;
  for (const element of over.slice(stripe ? last + 1 : Math.max(0, last)).reverse()) {
    const at = within(hairs);
    const piece = pieceOf(element, at, '');
    if (!piece) continue;
    const whole = piece.frame.width * piece.frame.height > at.width * at.height * 0.9999;
    // One that is seen through would be darker where nothing is under it.
    const solid = (element.opacity ?? 1) === 1;
    pieces.unshift((solid && !whole ? pieceOf(element, within(hairs - 1), '') : null) ?? piece);
    if (solid && whole) hairs = Math.min(2, hairs + 1);
  }
  if (stripe || last < 0) pieces.unshift(rect('', within(hairs), stripe ?? paper));
  return pieces.map((piece, n) => ({ ...piece, id: `${own.id}-ground-${String(n)}` }));
}
