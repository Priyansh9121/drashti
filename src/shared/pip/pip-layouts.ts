import { z } from 'zod';
import type { PipPlace, PipSize } from '../engine/state';
import type { Rect } from '../slides/model';
import { hexColorSchema } from '../slides/model-schema';
import { cleanNameSchema } from '../words/rename-name';
import type { Size } from '../screens/scaling';

/*
 * Picture in Picture's layouts (alpha.28, P10). The owner: three built in (slides big + speaker small, side by side,
 * speaker big + slides small), plus "Edit layouts…" for his own, editable like the stage screen's layouts.
 *
 * A layout is two boxes on the audience screen, as fractions of it: the slides (what is live, the show as the main
 * picture draws it) and the speaker (the box's own picture: a camera, a picture or video, or the slides), bottom to
 * top, over a colour. Slides big, speaker small is the box as it always was (Session 50): the box up then carries no
 * layout and sits at its place (a corner or where it was dragged, Small, Medium or Large), Swap as before. Every other
 * layout goes on the box up whole (shared/engine/state.ts PipLayer.layout, its id the engine's layoutId), so every
 * screen, a node's and a phone's too, draws it without the library. With a layout, Swap gives each box the other's
 * place and puts the other in front; the pictures stay in their boxes.
 */

export type PipLayoutBoxKind = 'slides' | 'speaker';
export const PIP_LAYOUT_BOX_KINDS = ['slides', 'speaker'] as const satisfies readonly PipLayoutBoxKind[];

/** A box on the audience screen, as fractions of the screen (0 to 1, from its top left). */
export interface PipLayoutBox {
  kind: PipLayoutBoxKind;
  x: number;
  y: number;
  width: number;
  height: number;
  /** A thin white line round it. */
  border: boolean;
  /** Rounded corners. */
  rounded: boolean;
}

export interface PipLayout {
  /** The built-ins' own ('slides-big', 'side-by-side', 'speaker-big'), or a new one for each of the operator's. */
  id: string;
  name: string;
  /** Behind the boxes: #rrggbb. */
  background: string;
  /** Bottom to top: one slides box and one speaker box. */
  boxes: PipLayoutBox[];
}

/** What a page knows of the layouts: the operator's own (the built-ins are BUILT_IN_PIP_LAYOUTS) and the chosen one. */
export interface PipLayoutsState {
  own: PipLayout[];
  chosenId: string;
}

export type PipLayoutsResult =
  { ok: true; state: PipLayoutsState; id?: string } | { ok: false; message: string };

export const PIP_SLIDES_BIG = 'slides-big';
export const PIP_SIDE_BY_SIDE = 'side-by-side';
export const PIP_SPEAKER_BIG = 'speaker-big';
export const DEFAULT_PIP_LAYOUT_ID = PIP_SLIDES_BIG;

/** The editor's canvas: a layout's boxes are placed on it in pixels, as a stage layout's are. */
export const PIP_CANVAS: Size = { width: 1920, height: 1080 };

/** The smallest a box is each way: a twentieth of the screen. */
export const PIP_BOX_MIN = 0.05;

/** The most layouts of his own the library keeps. */
export const MAX_PIP_LAYOUTS = 40;

/** A box's width as a share of the screen's, by the box's size (render/pip-box/pip.ts PIP_WIDTH: the same). */
const PLACE_WIDTH: Record<PipSize, number> = { small: 1 / 4, medium: 1 / 3, large: 2 / 5 };
/** A box in a corner keeps this far in from the screen's edges: a share of its height (render/pip-box/pip.ts PIP_MARGIN). */
const PLACE_MARGIN = 0.04;

const fraction = (n: number) => Math.round(n * 10_000) / 10_000;
const clamp = (n: number, min: number, max: number) => Math.min(Math.max(n, min), Math.max(min, max));

/**
 * The box as it always was, as a layout (Slides big, speaker small): the slides whole, the speaker over them at its
 * place on a 16:9 screen, its border and corners the place's.
 */
export function pipLayoutOfPlace(place: PipPlace): PipLayout {
  const width = fraction(PLACE_WIDTH[place.size]);
  // At 16:9 on a 16:9 screen, a box's height is the same share of the screen's height as its width of the width.
  const height = width;
  const mx = (PLACE_MARGIN * PIP_CANVAS.height) / PIP_CANVAS.width;
  const my = PLACE_MARGIN;
  const corner = place.corner;
  const x = corner ? (corner.endsWith('right') ? 1 - mx - width : mx) : clamp(place.x, 0, 1 - width);
  const y = corner ? (corner.startsWith('bottom') ? 1 - my - height : my) : clamp(place.y, 0, 1 - height);
  return {
    id: PIP_SLIDES_BIG,
    name: 'Slides big, speaker small',
    background: '#000000',
    boxes: [
      { kind: 'slides', x: 0, y: 0, width: 1, height: 1, border: false, rounded: false },
      {
        kind: 'speaker',
        x: fraction(x),
        y: fraction(y),
        width,
        height,
        border: place.border,
        rounded: place.rounded,
      },
    ],
  };
}

/** Where a new box goes (shared/pip/pip.ts DEFAULT_PIP_PLACE), here to keep this file free of the engine's lists. */
const FIRST_PLACE: PipPlace = {
  corner: 'bottom-right',
  x: 0,
  y: 0,
  size: 'medium',
  border: true,
  rounded: true,
  motion: 'fade',
};

const third = fraction(1 / 3);
const cornerX = fraction(1 - (PLACE_MARGIN * PIP_CANVAS.height) / PIP_CANVAS.width - third);

export const BUILT_IN_PIP_LAYOUTS: readonly PipLayout[] = [
  pipLayoutOfPlace(FIRST_PLACE),
  {
    id: PIP_SIDE_BY_SIDE,
    name: 'Side by side',
    background: '#000000',
    boxes: [
      // The slides at 16:9, the speaker taller than wide enough for a person, each on its own side.
      { kind: 'slides', x: 0.02, y: 0.19, width: 0.62, height: 0.62, border: true, rounded: true },
      { kind: 'speaker', x: 0.66, y: 0.25, width: 0.32, height: 0.5, border: true, rounded: true },
    ],
  },
  {
    id: PIP_SPEAKER_BIG,
    name: 'Speaker big, slides small',
    background: '#000000',
    boxes: [
      { kind: 'speaker', x: 0, y: 0, width: 1, height: 1, border: false, rounded: false },
      // In the top right, clear of the speaker's face and of a lower third.
      {
        kind: 'slides',
        x: cornerX,
        y: PLACE_MARGIN,
        width: third,
        height: third,
        border: true,
        rounded: true,
      },
    ],
  },
];

/** A built-in layout by its id. */
export function builtInPipLayout(id: 'slides-big' | 'side-by-side' | 'speaker-big'): PipLayout {
  const layout = BUILT_IN_PIP_LAYOUTS.find((l) => l.id === id);
  if (!layout) throw new Error(`No built-in layout ${id}`);
  return layout;
}

export const isBuiltInPipLayout = (id: string): boolean => BUILT_IN_PIP_LAYOUTS.some((l) => l.id === id);

/** Every layout to choose from: the built-ins first, then the operator's own. */
export const allPipLayouts = (own: readonly PipLayout[]): PipLayout[] => [...BUILT_IN_PIP_LAYOUTS, ...own];

export const findPipLayout = (id: string, own: readonly PipLayout[]): PipLayout | null =>
  allPipLayouts(own).find((l) => l.id === id) ?? null;

/** The layout the box up is drawn in (the engine's layoutId): Slides big with none up, or one carrying no layout. */
export const pipLayoutIdOf = (layer: { layout?: PipLayout } | null | undefined): string =>
  layer?.layout?.id ?? PIP_SLIDES_BIG;

/** A box's place on a screen of this size, in whole pixels. */
export function pipBoxPixels(box: Pick<PipLayoutBox, 'x' | 'y' | 'width' | 'height'>, screen: Size): Rect {
  return {
    x: Math.round(box.x * screen.width),
    y: Math.round(box.y * screen.height),
    width: Math.round(box.width * screen.width),
    height: Math.round(box.height * screen.height),
  };
}

/** A box on the editor's 1920 × 1080 canvas. */
export const pipBoxOnCanvas = (box: Pick<PipLayoutBox, 'x' | 'y' | 'width' | 'height'>): Rect => ({
  x: box.x * PIP_CANVAS.width,
  y: box.y * PIP_CANVAS.height,
  width: box.width * PIP_CANVAS.width,
  height: box.height * PIP_CANVAS.height,
});

/** A place on the editor's canvas as a box's fractions, to four places. */
export const pipBoxFromCanvas = (r: Rect): Rect => ({
  x: fraction(r.x / PIP_CANVAS.width),
  y: fraction(r.y / PIP_CANVAS.height),
  width: fraction(r.width / PIP_CANVAS.width),
  height: fraction(r.height / PIP_CANVAS.height),
});

/** The layout with one box placed here: wholly on the screen, no smaller than PIP_BOX_MIN each way. */
export function pipLayoutWithBox(layout: PipLayout, kind: PipLayoutBoxKind, frame: Rect): PipLayout {
  const width = fraction(clamp(frame.width, PIP_BOX_MIN, 1));
  const height = fraction(clamp(frame.height, PIP_BOX_MIN, 1));
  const x = fraction(clamp(frame.x, 0, 1 - width));
  const y = fraction(clamp(frame.y, 0, 1 - height));
  return { ...layout, boxes: layout.boxes.map((b) => (b.kind === kind ? { ...b, x, y, width, height } : b)) };
}

/** The layout with one box's border or corners changed. */
export function pipLayoutWithLook(
  layout: PipLayout,
  kind: PipLayoutBoxKind,
  look: Partial<Pick<PipLayoutBox, 'border' | 'rounded'>>,
): PipLayout {
  return { ...layout, boxes: layout.boxes.map((b) => (b.kind === kind ? { ...b, ...look } : b)) };
}

/** Bring to front: the box over the other. */
export function pipLayoutWithFront(layout: PipLayout, kind: PipLayoutBoxKind): PipLayout {
  return {
    ...layout,
    boxes: [...layout.boxes.filter((b) => b.kind !== kind), ...layout.boxes.filter((b) => b.kind === kind)],
  };
}

/**
 * Both boxes as a layout draws them, and which is in front: as made, or swapped (each box in the other's place, with
 * its border and corners, and the other in front).
 */
export function pipLayoutBoxes(
  layout: PipLayout,
  swapped: boolean,
): { slides: PipLayoutBox; speaker: PipLayoutBox; front: PipLayoutBoxKind } {
  const full: PipLayoutBox = {
    kind: 'slides',
    x: 0,
    y: 0,
    width: 1,
    height: 1,
    border: false,
    rounded: false,
  };
  const slides = layout.boxes.find((b) => b.kind === 'slides') ?? full;
  const speaker = layout.boxes.find((b) => b.kind === 'speaker') ?? { ...full, kind: 'speaker' };
  const front = layout.boxes.at(-1)?.kind ?? 'speaker';
  if (!swapped) return { slides, speaker, front };
  return {
    slides: { ...speaker, kind: 'slides' },
    speaker: { ...slides, kind: 'speaker' },
    front: front === 'slides' ? 'speaker' : 'slides',
  };
}

/** A name no layout has yet: the name itself, else with 2, 3… after it. */
export function freshPipLayoutName(name: string, own: readonly PipLayout[]): string {
  const taken = new Set(allPipLayouts(own).map((l) => l.name.toLocaleLowerCase()));
  if (!taken.has(name.toLocaleLowerCase())) return name;
  for (let n = 2; ; n++) {
    const next = `${name} ${String(n)}`;
    if (!taken.has(next.toLocaleLowerCase())) return next;
  }
}

/** New: a layout of his own to place as he likes, starting as Side by side. */
export function newPipLayout(id: string, name: string): PipLayout {
  const side = BUILT_IN_PIP_LAYOUTS[1] ?? pipLayoutOfPlace(FIRST_PLACE);
  return { ...side, id, name, boxes: side.boxes.map((b) => ({ ...b })) };
}

/** Duplicate: the same boxes under a free name ("… copy"). */
export function duplicatePipLayout(from: PipLayout, id: string, own: readonly PipLayout[]): PipLayout {
  return {
    ...from,
    id,
    name: freshPipLayoutName(`${from.name} copy`, own),
    boxes: from.boxes.map((b) => ({ ...b })),
  };
}

// ---- what a layout keeps, read whole and in bounds (from a page, the library or another computer) --------------

/** A layout's name as the operator gives it: cleaned as Rename… cleans a name. */
export const pipLayoutNameSchema = cleanNameSchema(60);

/** A layout's id: a built-in's or a new one's (the library makes it), as text of 1 to 128 characters. */
export const pipLayoutIdSchema = z.string().min(1).max(128);

/** Rounding to four places may put a box a hair over the edge. */
const EDGE = 1e-6;

const pipLayoutBoxSchema: z.ZodType<PipLayoutBox> = z
  .object({
    kind: z.enum(PIP_LAYOUT_BOX_KINDS),
    x: z.number().min(0).max(1),
    y: z.number().min(0).max(1),
    width: z.number().min(PIP_BOX_MIN).max(1),
    height: z.number().min(PIP_BOX_MIN).max(1),
    border: z.boolean(),
    rounded: z.boolean(),
  })
  .strict()
  .refine((b) => b.x + b.width <= 1 + EDGE && b.y + b.height <= 1 + EDGE, 'a box goes off the screen');

export const pipLayoutSchema = z
  .object({
    id: pipLayoutIdSchema,
    name: pipLayoutNameSchema,
    background: hexColorSchema,
    boxes: z
      .array(pipLayoutBoxSchema)
      .length(2)
      .refine(
        (boxes) => PIP_LAYOUT_BOX_KINDS.every((k) => boxes.some((b) => b.kind === k)),
        'one of each box',
      ),
  })
  .strict();
