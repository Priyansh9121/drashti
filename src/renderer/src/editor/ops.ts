import type {
  Glow,
  Lang,
  Rect,
  MediaElement,
  Outline,
  ShapeElement,
  ShapeKind,
  SlideBackdrop,
  SlideElement,
  TextAlign,
  TextElement,
  TextRun,
  TextShadow,
  TimerElement,
  VerticalAlign,
} from '../../../shared/slides/model';
import {
  type EditDoc,
  type EditSlide,
  legacyFontOf,
  type SlideLook,
  slidesOf,
} from '../../../shared/decks/slide-edit';
import { newGroupColor } from '../../../shared/slides/group-colors';
import { editingCanvas } from '../../../shared/pdf/document-page';
import { readableOn } from '../../../shared/stage/stage-message';
import { mainLang } from '../../../shared/words/text-runs';
import { boundsOf, centerOf, normalizeAngle, overlaps, type Point, rotatePoint } from './canvas/geometry';
import { freshGroups } from '../../../shared/decks/element-groups';
import { NEW_TEXT_LINE_HEIGHT } from '../../../shared/slides/model';
import { DEFAULT_DRAWING } from '../../../shared/slides/shape-path';
import {
  BUILT_IN_TIMER_LOOK,
  timerElement,
  timerLayoutElements,
  type TimerLayout,
} from '../../../shared/messages-and-timers/timer-slides';

/*
 * What the slide editor does to its document, as pure functions: each
 * returns a new document (or element) and leaves the old one as it was, so
 * Undo is keeping the old one.
 */

/** A fresh id for something new (the main process gives it its stored id when saved). */
export const newId = (): string => crypto.randomUUID();

/** What people call what is in the list: the pages of a PDF, else slides (a page put among slides is one of them). */
export function slideWord(doc: EditDoc | null): 'slide' | 'page' {
  const all = doc ? slidesOf(doc) : [];
  return all.filter((s) => s.documentPage?.ext === 'pdf').length * 2 > all.length ? 'page' : 'slide';
}

export function findSlide(doc: EditDoc, slideId: string | null): EditSlide | undefined {
  if (slideId === null) return undefined;
  if (doc.master?.id === slideId) return doc.master;
  for (const g of doc.groups) for (const s of g.slides) if (s.id === slideId) return s;
  return undefined;
}

export function mapSlide(doc: EditDoc, slideId: string, fn: (slide: EditSlide) => EditSlide): EditDoc {
  if (doc.master?.id === slideId) return { ...doc, master: fn(doc.master) };
  return {
    ...doc,
    groups: doc.groups.map((g) =>
      g.slides.some((s) => s.id === slideId)
        ? { ...g, slides: g.slides.map((s) => (s.id === slideId ? fn(s) : s)) }
        : g,
    ),
  };
}

/** Change some elements of a slide. */
export function mapElements(
  doc: EditDoc,
  slideId: string,
  ids: readonly string[],
  fn: (el: SlideElement) => SlideElement,
): EditDoc {
  const set = new Set(ids);
  return mapSlide(doc, slideId, (s) => ({
    ...s,
    elements: s.elements.map((el) => (set.has(el.id) ? fn(el) : el)),
  }));
}

const round = (n: number) => Math.round(n * 100) / 100;

export function moveElements(doc: EditDoc, slideId: string, ids: readonly string[], d: Point): EditDoc {
  return mapElements(doc, slideId, ids, (el) => ({
    ...el,
    frame: { ...el.frame, x: round(el.frame.x + d.x), y: round(el.frame.y + d.y) },
  }));
}

/**
 * Several elements resized together: the box round them (`from`) becomes
 * `to`, and each keeps its place in it, its middle moving and its size
 * scaled with the box (words keep their size; a turned element keeps its turn).
 */
export function scaleElements(
  doc: EditDoc,
  slideId: string,
  ids: readonly string[],
  from: Rect,
  to: Rect,
): EditDoc {
  const sx = from.width > 0 ? to.width / from.width : 1;
  const sy = from.height > 0 ? to.height / from.height : 1;
  return mapElements(doc, slideId, ids, (el) => {
    const c = centerOf(el.frame);
    const middle = { x: to.x + (c.x - from.x) * sx, y: to.y + (c.y - from.y) * sy };
    // A frame a quarter turn round stretches the other way.
    const turned = Math.round(normalizeAngle(el.rotation ?? 0) / 90) % 2 === 1;
    const width = Math.max(1, el.frame.width * (turned ? sy : sx));
    const height = Math.max(1, el.frame.height * (turned ? sx : sy));
    return {
      ...el,
      frame: {
        x: round(middle.x - width / 2),
        y: round(middle.y - height / 2),
        width: round(width),
        height: round(height),
      },
    };
  });
}

/** Several elements turned together round `center`: each moves round it and turns by `degrees`. */
export function rotateElements(
  doc: EditDoc,
  slideId: string,
  ids: readonly string[],
  center: Point,
  degrees: number,
): EditDoc {
  return mapElements(doc, slideId, ids, (el) => {
    const c = rotatePoint(centerOf(el.frame), center, degrees);
    const turn = round(normalizeAngle((el.rotation ?? 0) + degrees));
    const { rotation: _old, ...rest } = el;
    const frame = { ...el.frame, x: round(c.x - el.frame.width / 2), y: round(c.y - el.frame.height / 2) };
    return turn === 0 || turn === 360 ? { ...rest, frame } : { ...rest, frame, rotation: turn };
  });
}

export function deleteElements(doc: EditDoc, slideId: string, ids: readonly string[]): EditDoc {
  const set = new Set(ids);
  return mapSlide(doc, slideId, (s) => ({ ...s, elements: s.elements.filter((el) => !set.has(el.id)) }));
}

/** Put a new element on top of the others. */
export function addElement(doc: EditDoc, slideId: string, el: SlideElement): EditDoc {
  return mapSlide(doc, slideId, (s) => ({ ...s, elements: [...s.elements, el] }));
}

/** Copy one object independently of its source slide's click animation. */
export function copyElement(el: SlideElement): SlideElement {
  const { sourceShapeId: _shape, sourceGroupIds: _groups, ...copy } = structuredClone(el);
  return { ...copy, id: newId() };
}

/** Copies of some elements, a little down and to the right, on top; returns the copies' ids. */
export function duplicateElements(
  doc: EditDoc,
  slideId: string,
  ids: readonly string[],
  offset = 24,
): { doc: EditDoc; ids: string[] } {
  const slide = findSlide(doc, slideId);
  if (!slide) return { doc, ids: [] };
  const copies = freshGroups(
    slide.elements
      .filter((el) => ids.includes(el.id))
      .map((el) => ({
        ...copyElement(el),
        frame: { ...el.frame, x: el.frame.x + offset, y: el.frame.y + offset },
      })),
  );
  return {
    doc: mapSlide(doc, slideId, (s) => ({ ...s, elements: [...s.elements, ...copies] })),
    ids: copies.map((c) => c.id),
  };
}

export type Arrange = 'front' | 'forward' | 'backward' | 'back';

export function canMoveInOrder(
  elements: readonly SlideElement[],
  selected: readonly string[],
  step: 1 | -1,
): boolean {
  const ids = new Set(selected);
  return elements.some((element, i) => {
    const next = elements[i + step];
    return ids.has(element.id) && next !== undefined && !ids.has(next.id);
  });
}

/** Bring elements to the front or one step forward, or send them back (the order is bottom to top). */
export function arrange(doc: EditDoc, slideId: string, ids: readonly string[], how: Arrange): EditDoc {
  const set = new Set(ids);
  return mapSlide(doc, slideId, (s) => {
    const list = [...s.elements];
    if (how === 'front' || how === 'back') {
      const moving = list.filter((el) => set.has(el.id));
      const rest = list.filter((el) => !set.has(el.id));
      return { ...s, elements: how === 'front' ? [...rest, ...moving] : [...moving, ...rest] };
    }
    // One step: each chosen element swaps with the next one that is not chosen.
    const step = how === 'forward' ? 1 : -1;
    const order = list.map((_, i) => i);
    if (step > 0) order.reverse();
    for (const i of order) {
      const j = i + step;
      const a = list[i];
      const b = list[j];
      if (a && b && set.has(a.id) && !set.has(b.id)) [list[i], list[j]] = [b, a];
    }
    return { ...s, elements: list };
  });
}

// ---- new elements in the presentation's look ------------------------------------------

/**
 * Where new words go: the theme's own place while nothing is there, else the tallest free band across the slide, so they
 * never land on words already there (alpha.31). A slide with no room for a line: the theme's place after all.
 */
function placeForWords(theme: Rect, others: readonly SlideElement[], size: { height: number }): Rect {
  const lines = others
    .filter((el) => !el.hidden && el.frame.height < size.height * 0.9)
    .map(({ frame }) => ({ from: frame.y, to: frame.y + frame.height }))
    .sort((a, b) => a.from - b.from);
  if (!lines.some((l) => l.from < theme.y + theme.height && l.to > theme.y)) return { ...theme };
  let [from, best] = [0, { y: 0, height: 0 }];
  for (const line of [...lines, { from: size.height, to: size.height }]) {
    if (line.from - from > best.height) best = { y: from, height: line.from - from };
    from = Math.max(from, line.to);
  }
  const [room, edge] = [best.height, size.height * 0.03];
  if (room < size.height * 0.15) return { ...theme };
  const height = Math.min(room - 2 * edge, size.height * 0.3);
  return { ...theme, y: Math.round(best.y + (room - height) / 2), height: Math.round(height) };
}

/** A new, empty text box in the theme's style, and in its place where the slide has nothing there. */
export function newTextBox(
  look: SlideLook,
  others: readonly SlideElement[] = [],
  size: { height: number } = { height: 0 },
): TextElement {
  return {
    id: newId(),
    kind: 'text',
    frame: placeForWords(look.frame, others, size),
    text: '',
    lang: null,
    // New text gets room for Gujarati and Hindi marks (Sessions 31–36, I18N-2), whatever the theme had.
    style: { ...look.style, lineHeight: NEW_TEXT_LINE_HEIGHT },
  };
}

export function setShapeFill(element: SlideElement, fill: ShapeElement['fill']): SlideElement {
  if (element.kind !== 'shape') return element;
  const { gradient: _gradient, ...shape } = element;
  return { ...shape, fill };
}

export type ShapeChoice = ShapeKind | 'rounded';

/**
 * A new shape in the middle of the slide, in a colour that shows on any
 * slide (blue, as verses are): a box, a rounded one or an ellipse; a line in
 * the theme's text colour.
 */
export function newShape(
  choice: ShapeChoice,
  look: SlideLook,
  size: { width: number; height: number },
): ShapeElement {
  const icon = choice === 'star' || choice === 'heart' || choice === 'check';
  const width = icon
    ? Math.round(Math.min(size.width * 0.4, size.height * 0.3))
    : Math.round(size.width * 0.4);
  const height = choice === 'line' ? 20 : Math.round(size.height * 0.3);
  const frame = {
    x: Math.round((size.width - width) / 2),
    y: Math.round((size.height - height) / 2),
    width,
    height,
  };
  const base = { id: newId(), kind: 'shape' as const, frame, cornerRadius: 0, opacity: 1 };
  if (choice === 'line')
    return { ...base, shape: 'line', fill: null, outline: { color: look.style.color, width: 6 } };
  if (choice === 'path')
    return {
      ...base,
      shape: 'path',
      path: structuredClone(DEFAULT_DRAWING),
      fill: null,
      outline: { color: look.style.color, width: 6 },
    };
  return {
    ...base,
    shape: choice === 'rounded' ? 'rectangle' : choice,
    fill: '#3e63dd',
    cornerRadius: choice === 'rounded' ? Math.round(Math.min(width, height) * 0.12) : 0,
  };
}

/** A picture or video at its own proportions, centred on the drop point or on the slide. */
export function newMedia(
  media: { id: string; kind: 'image' | 'video'; width?: number; height?: number },
  size: { width: number; height: number },
  at?: Point,
): MediaElement {
  const ratio = media.width && media.height ? media.width / media.height : 16 / 9;
  let width = size.width * 0.5;
  let height = width / ratio;
  if (height > size.height * 0.6) {
    height = size.height * 0.6;
    width = height * ratio;
  }
  width = Math.max(1, Math.round(width));
  height = Math.max(1, Math.round(height));
  return {
    id: newId(),
    kind: media.kind,
    frame: {
      x: Math.round(Math.max(0, Math.min(size.width - width, (at?.x ?? size.width / 2) - width / 2))),
      y: Math.round(Math.max(0, Math.min(size.height - height, (at?.y ?? size.height / 2) - height / 2))),
      width,
      height,
    },
    mediaId: media.id,
    fit: 'fit',
    ...(media.kind === 'video' ? { loop: true } : {}),
  };
}

/**
 * A new Timer (Session 50) showing a timer: large (a fifth of the slide's height), in the middle, in the theme's
 * words (their font, weight, colour, shadow and outline).
 */
export function newTimerElement(
  timerId: string,
  look: SlideLook | null,
  size: { width: number; height: number },
): TimerElement {
  const width = Math.round(size.width * 0.6);
  const height = Math.round(size.height * 0.3);
  return timerElement(
    newId(),
    timerId,
    { x: Math.round((size.width - width) / 2), y: Math.round((size.height - height) / 2), width, height },
    look?.style ?? BUILT_IN_TIMER_LOOK,
    Math.round(size.height * 0.2),
    'middle',
  );
}

// ---- text styles for a whole box --------------------------------------------------------

/** A change to how text looks: a value sets it, undefined goes back to the box's (or default). */
export interface TextPatch {
  font?: string | null | undefined;
  size?: number | undefined;
  weight?: number | undefined;
  italic?: boolean | undefined;
  color?: string | undefined;
  shadow?: TextShadow | undefined;
  outline?: Outline | null | undefined;
  lang?: Lang | null | undefined;
  // Session 55 (Part 17a, the Words group): underlined, struck through, a glow, and space between letters.
  underline?: boolean | undefined;
  strike?: boolean | undefined;
  glow?: Glow | null | undefined;
  letterSpacing?: number | undefined;
}

/** Box-only settings. */
export interface BoxPatch {
  align?: TextAlign;
  verticalAlign?: VerticalAlign;
  lineHeight?: number;
  shrinkToFit?: boolean;
}

/** The run fields each text setting writes. */
const RUN_KEYS: Record<keyof TextPatch, keyof TextRun> = {
  font: 'font',
  size: 'size',
  weight: 'weight',
  italic: 'italic',
  color: 'color',
  shadow: 'shadow',
  outline: 'outline',
  lang: 'lang',
  underline: 'underline',
  strike: 'strike',
  glow: 'glow',
  letterSpacing: 'letterSpacing',
};

/**
 * Settings words have and a box has not (Session 55, Part 17a: italic since Session 7): set for the whole box, every
 * word gets them; a box of plain words gets a run to carry them.
 */
const WORD_ONLY = [
  'italic',
  'underline',
  'strike',
  'letterSpacing',
] as const satisfies readonly (keyof TextPatch)[];
const wordOnly = (k: keyof TextPatch): k is (typeof WORD_ONLY)[number] =>
  (WORD_ONLY as readonly string[]).includes(k);

/** A colour that may see through (#rrggbbaa): the picker changes the colour, and keeps how much it sees through. */
export function withSameAlpha(next: string, was: string | null | undefined): string {
  const alpha = was?.length === 9 ? was.slice(7) : '';
  return `${next}${alpha}`;
}

/** A run look with a change: set keys, and drop the ones changed to undefined (so they follow the box). */
export function patchRun(run: TextRun, patch: TextPatch): TextRun {
  const changes = (Object.entries(patch) as [keyof TextPatch, unknown][]).map(
    ([k, v]) => [RUN_KEYS[k], v] as const,
  );
  const changed = new Set<string>(changes.map(([k]) => k));
  return Object.fromEntries([
    ...Object.entries(run).filter(([k]) => !changed.has(k)),
    ...changes.filter(([, v]) => v !== undefined),
  ]) as unknown as TextRun;
}

/**
 * The box's own settings changed (align, line spacing, shrink-to-fit). Shrink-to-fit turned off takes PowerPoint's own
 * shrink of its words with it (style.sourceFit: closer lines, smaller words), as PowerPoint draws the words whole then
 * (Session 58, FT-5).
 */
export function boxSettings(el: TextElement, box: BoxPatch): TextElement {
  const style = { ...el.style, ...box };
  if (box.shrinkToFit === false) delete style.sourceFit;
  return { ...el, style };
}

/**
 * The whole box in a new style: the box takes it, and its words stop
 * overriding it (they follow the box). Words in a legacy font keep their
 * font and language: they only read right in that font.
 */
export function styleBox(el: TextElement, patch: TextPatch, box: BoxPatch = {}): TextElement {
  const style = { ...boxSettings(el, box).style };
  if ('font' in patch) style.fontFamily = patch.font ?? null;
  if (patch.size !== undefined) style.fontSize = patch.size;
  if (patch.weight !== undefined) style.fontWeight = patch.weight;
  if (patch.color !== undefined) style.color = patch.color;
  if ('shadow' in patch) style.shadow = patch.shadow ?? false;
  if ('outline' in patch) {
    if (patch.outline) style.outline = patch.outline;
    else delete style.outline;
  }
  // A glow (Session 55, Part 17a), as an outline.
  if ('glow' in patch) {
    if (patch.glow) style.glow = patch.glow;
    else delete style.glow;
  }
  // Italic, underline, strike through and letter spacing have no box setting: every word gets them. Everything else:
  // the words follow the box.
  const forWords: TextPatch = {};
  for (const k of Object.keys(patch) as (keyof TextPatch)[]) {
    if (k === 'letterSpacing')
      forWords.letterSpacing = patch.letterSpacing === 0 ? undefined : patch.letterSpacing;
    else if (wordOnly(k)) forWords[k] = patch[k] ? true : undefined;
    else forWords[k] = undefined;
  }
  let runs = el.runs?.map((r) =>
    patchRun(r, r.legacy ? { ...forWords, font: r.font, lang: r.lang } : forWords),
  );
  // Plain words given one of those: a run to carry it.
  const carried = Object.fromEntries(
    Object.entries(forWords).filter(([k, v]) => wordOnly(k as keyof TextPatch) && v !== undefined),
  );
  if (Object.keys(carried).length > 0 && (!runs || runs.length === 0)) runs = [{ text: el.text, ...carried }];
  const next: TextElement = { ...el, style };
  if ('lang' in patch) next.lang = patch.lang ?? null;
  if (runs?.some((r) => Object.keys(r).some((k) => k !== 'text'))) next.runs = runs;
  else delete next.runs;
  if (!('lang' in patch) && next.lang === null && runs) next.lang = mainLang(runs);
  return next;
}

// ---- slides and groups -----------------------------------------------------------------

/** The look for words on a ground: words whose colour would hardly show on it are black or white there. */
export function lookOn(look: SlideLook, ground: string | null): SlideLook {
  if (ground === null) return look;
  const words = (was: string) => {
    const color = readableOn(was, ground);
    return color === was ? {} : { color, shadow: false };
  };
  return {
    ...look,
    style: { ...look.style, ...words(look.style.color) },
    langs: Object.fromEntries(
      Object.entries(look.langs).map(([lang, run]) => [
        lang,
        { ...run, ...(run.color ? words(run.color) : {}) },
      ]),
    ),
  };
}

/** A blank slide (with the look's background colour), on the ground of the slide it comes `after`. */
export function newSlide(look: SlideLook | null, after?: EditSlide): EditSlide {
  return {
    id: newId(),
    label: '',
    notes: '',
    background: after?.background ?? look?.background ?? null,
    ...(after?.design?.backdrop ? { design: { backdrop: after.design.backdrop } } : {}),
    darken: look?.darken ?? null,
    enabled: true,
    transition: null,
    autoAdvanceMs: null,
    macroId: null,
    elements: [],
    cues: [],
  };
}

/**
 * New Timer Slide… (Session 50): a slide in the presentation's theme (its colour, darkening and words) with one
 * of the two ready layouts, Timer only or Timer with words (`words`, else "Starting in").
 */
export function newTimerSlide(
  layout: TimerLayout,
  timerId: string,
  look: SlideLook | null,
  size: { width: number; height: number },
  words?: string,
): EditSlide {
  return {
    ...newSlide(look),
    elements: timerLayoutElements(layout, timerId, look?.style ?? BUILT_IN_TIMER_LOOK, size, newId, words),
  };
}

/** A slide's place: its group and its index in the group. */
export function placeOf(doc: EditDoc, slideId: string): { group: number; index: number } | null {
  for (const [group, g] of doc.groups.entries()) {
    const index = g.slides.findIndex((s) => s.id === slideId);
    if (index >= 0) return { group, index };
  }
  return null;
}

/** Put a slide in a group at an index (taking it out of wherever it was). */
export function placeSlides(
  doc: EditDoc,
  slides: readonly EditSlide[],
  groupId: string,
  index: number,
): EditDoc {
  const ids = slides.map((s) => s.id);
  const without = removeSlides(doc, ids);
  return {
    ...without,
    groups: without.groups.map((g) => {
      if (g.id !== groupId) return g;
      const at = Math.max(0, Math.min(index, g.slides.length));
      return { ...g, slides: [...g.slides.slice(0, at), ...slides, ...g.slides.slice(at)] };
    }),
  };
}

/** Add a slide just after another (in its group). */
export function addSlideAfter(doc: EditDoc, afterId: string, slide: EditSlide): EditDoc {
  const at = placeOf(doc, afterId);
  const group = at ? doc.groups[at.group] : doc.groups.at(-1);
  if (!group) return { ...doc, groups: [{ id: newId(), name: '', color: null, slides: [slide] }] };
  const selected = at ? group.slides[at.index] : undefined;
  const added =
    !slide.pageSize && !slide.documentPage && (selected?.pageSize || selected?.documentPage?.ext === 'pdf')
      ? { ...slide, pageSize: selected.pageSize ?? editingCanvas(selected.documentPage, doc) }
      : slide;
  return placeSlides(doc, [added], group.id, at ? at.index + 1 : group.slides.length);
}

/** A copy of a slide, with new ids for it and everything on it. */
export function copySlide(slide: EditSlide): EditSlide {
  return {
    ...structuredClone(slide),
    id: newId(),
    elements: slide.elements.map((el) => ({ ...structuredClone(el), id: newId() })),
    ...(slide.ground ? { ground: slide.ground.map((el) => ({ ...structuredClone(el), id: newId() })) } : {}),
    cues: slide.cues.map((c) => ({ ...c, id: newId() })),
  };
}

export function removeSlides(doc: EditDoc, ids: readonly string[]): EditDoc {
  return {
    ...doc,
    groups: doc.groups.map((g) => ({ ...g, slides: g.slides.filter((s) => !ids.includes(s.id)) })),
  };
}
export const removeSlide = (doc: EditDoc, slideId: string): EditDoc => removeSlides(doc, [slideId]);

/** Slides taken out, and the slide to show then: the one after them, else before. Never every slide there is. */
export function takeOutSlides(doc: EditDoc, ids: readonly string[]): { doc: EditDoc; show: string } | null {
  const all = slidesOf(doc);
  const at = all.findIndex((s) => ids.includes(s.id));
  const next = [...all.slice(at + 1), ...all.slice(0, Math.max(0, at)).reverse()].find(
    (s) => !ids.includes(s.id),
  );
  return at < 0 || !next ? null : { doc: removeSlides(doc, ids), show: next.id };
}

/** Slides together, in their order, before the slide now at `index` of a group (at its end: its length). */
export function moveSlidesTo(doc: EditDoc, ids: readonly string[], groupId: string, index: number): EditDoc {
  const moving = slidesOf(doc).filter((s) => ids.includes(s.id));
  const group = doc.groups.find((g) => g.id === groupId);
  if (!group || moving.length === 0) return doc;
  // Those before the place no longer count once they are taken up.
  const at = index - group.slides.slice(0, index).filter((s) => ids.includes(s.id)).length;
  const next = placeSlides(doc, moving, groupId, at);
  const same = next.groups.every((g, i) => g.slides.every((s, j) => s === doc.groups[i]?.slides[j]));
  return same ? doc : next;
}

/**
 * Slides one place up or down in the order, together. At the edge of its group the first (or last) goes into the group
 * before or after, at its end or its start, and the others with it.
 */
export function moveSlidesBy(doc: EditDoc, ids: readonly string[], step: -1 | 1): EditDoc {
  const moving = slidesOf(doc).filter((s) => ids.includes(s.id));
  const lead = step < 0 ? moving[0] : moving.at(-1);
  const at = lead && placeOf(doc, lead.id);
  const group = at && doc.groups[at.group];
  if (!group) return doc;
  const index = at.index + (step < 0 ? -1 : 2);
  if (index >= 0 && index <= group.slides.length) return moveSlidesTo(doc, ids, group.id, index);
  const next = doc.groups[at.group + step];
  return next ? moveSlidesTo(doc, ids, next.id, step < 0 ? next.slides.length : 0) : doc;
}

/** Copies of slides, together after the last of them; their ids too. */
export function copySlides(doc: EditDoc, ids: readonly string[]): { doc: EditDoc; ids: string[] } {
  const originals = slidesOf(doc).filter((s) => ids.includes(s.id));
  let [next, after] = [doc, originals.at(-1)?.id ?? ''];
  const made: string[] = [];
  for (const original of originals) {
    const copy = copySlide(original);
    next = addSlideAfter(next, after, copy);
    after = copy.id;
    made.push(copy.id);
  }
  return { doc: next, ids: made };
}

const textLang = (el: SlideElement) => (el.kind === 'text' ? el.lang : undefined);
const canShareBox = (el: SlideElement): el is TextElement =>
  el.kind === 'text' && !el.hidden && el.text.trim() !== '' && legacyFontOf(el) === null;

/** A box with another's words on new lines under its own. */
function wordsUnder(over: TextElement, el: TextElement): TextElement {
  const lang = el.lang && el.lang !== over.lang ? { lang: el.lang } : {};
  const added = (el.runs ?? [{ text: el.text }]).map((r) => ({ ...lang, ...r }));
  return {
    ...over,
    text: `${over.text}\n${el.text}`,
    ...(over.runs || el.runs || el.lang !== over.lang
      ? { runs: [...(over.runs ?? [{ text: over.text }]), { text: '\n' }, ...added] }
      : {}),
    style: { ...over.style, shrinkToFit: true },
  };
}

/** Only slides made here: a PDF's page, or a deck's slide with its steps, stays one of its own. */
export function canJoinSlides(doc: EditDoc, ids: readonly string[]): boolean {
  const joining = slidesOf(doc).filter((s) => ids.includes(s.id));
  return joining.length > 1 && joining.every((s) => !s.documentPage && !s.ground && !s.deck);
}

/**
 * Slides made one, on the first of them. Words that would lie over its words go under them in their box (their own
 * language's, if it is there too), smaller where they would run past it; everything else keeps its place, pictures and
 * shapes behind the words.
 */
export function joinSlides(doc: EditDoc, ids: readonly string[]): EditDoc {
  const [first, ...others] = slidesOf(doc).filter((s) => ids.includes(s.id));
  if (!first) return doc;
  const joined = others.reduce<EditSlide>((into, slide) => {
    let elements = into.elements;
    const behind: SlideElement[] = [];
    for (const el of slide.elements) {
      const [over] = elements
        .filter(
          (w): w is TextElement => canShareBox(w) && canShareBox(el) && overlaps(boundsOf(w), boundsOf(el)),
        )
        .sort((a, b) => Number(b.lang === textLang(el)) - Number(a.lang === textLang(el)));
      if (el.kind !== 'text') behind.push(el);
      else if (!over) elements = [...elements, el];
      else elements = elements.map((w) => (w === over ? wordsUnder(over, el) : w));
    }
    const words = elements.findIndex((w) => w.kind === 'text');
    return {
      ...into,
      notes: [into.notes, slide.notes].filter(Boolean).join('\n'),
      elements: elements.toSpliced(Math.max(0, words), 0, ...behind),
      cues: [...into.cues, ...slide.cues.filter((c) => !into.cues.some((d) => d.kind === c.kind))],
    };
  }, first);
  return mapSlide(
    removeSlides(
      doc,
      others.map((s) => s.id),
    ),
    first.id,
    () => joined,
  );
}

/** The colours offered for groups (shared/slides/group-colors.ts): Chorus teal, Verse indigo, no red. */

/** A new group at the end, with one blank slide; returns the slide's id. */
export function addGroup(
  doc: EditDoc,
  name: string,
  look: SlideLook | null,
): { doc: EditDoc; slideId: string } {
  const slide = newSlide(look);
  const color = newGroupColor(name, new Set(doc.groups.map((g) => g.color)));
  return {
    doc: { ...doc, groups: [...doc.groups, { id: newId(), name, color, slides: [slide] }] },
    slideId: slide.id,
  };
}

export function changeGroup(
  doc: EditDoc,
  groupId: string,
  patch: { name?: string; color?: string | null },
): EditDoc {
  return { ...doc, groups: doc.groups.map((g) => (g.id === groupId ? { ...g, ...patch } : g)) };
}

export function removeGroup(doc: EditDoc, groupId: string): EditDoc {
  return { ...doc, groups: doc.groups.filter((g) => g.id !== groupId) };
}

/** Change a slide's own settings (label, notes, colour, hidden, transition, auto-advance, cues). */
export function changeSlide(
  doc: EditDoc,
  slideId: string,
  patch: Partial<Omit<EditSlide, 'id' | 'elements'>>,
): EditDoc {
  return mapSlide(doc, slideId, (s) => {
    if ('background' in patch && !('design' in patch) && s.design?.backdrop) {
      const { backdrop: _backdrop, ...design } = s.design;
      return { ...s, ...patch, design };
    }
    return { ...s, ...patch };
  });
}

// ---- a slide's background and sound (its cues) ------------------------------------------

interface CueSettings {
  media?: 'image' | 'video';
  fit?: 'fit' | 'fill' | 'stretch';
  loop?: boolean;
  volume?: number;
  /** A video input as the background (Session 51), by its own name: then the cue has no file. */
  input?: string;
}

/** A cue's settings, read leniently. */
export function cueSettings(cue: EditSlide['cues'][number]): CueSettings {
  try {
    const parsed: unknown = JSON.parse(cue.props);
    return typeof parsed === 'object' && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

/** What is behind a slide: a colour, a gradient or a picture; none of them, what the presentation has. */
export function setBackdrop(
  doc: EditDoc,
  slide: EditSlide,
  value: SlideBackdrop | null,
  colour: string | null = null,
): EditDoc {
  const { backdrop: _old, ...design } = slide.design ?? {};
  return changeSlide(doc, slide.id, {
    background: colour,
    design: { ...design, ...(value ? { backdrop: value } : {}) },
    cues: slide.cues.filter((c) => c.kind !== 'background'),
  });
}

/**
 * The slide's background picture or video (a cue: it goes on the background
 * layer when the slide goes live), a video input by its name (Session 51: no file, the name alone in its
 * settings, each computer putting up its own input of that name), or none. Other cues stay as they are. The slide's
 * own gradient or picture goes, as this goes for one of those (setBackdrop): it would lie over it.
 */
export function setBackgroundCue(
  slide: EditSlide,
  media:
    | { id: string; kind: 'image' | 'video'; fit: 'fit' | 'fill' | 'stretch'; loop: boolean }
    | { input: string }
    | null,
): EditSlide {
  const old = slide.cues.find((c) => c.kind === 'background');
  const others = slide.cues.filter((c) => c.kind !== 'background');
  if (!media) return { ...slide, cues: others };
  const { backdrop: _old, ...design } = slide.design ?? {};
  const cue = (mediaId: string | null, props: CueSettings) => ({
    ...slide,
    ...(slide.design ? { design } : {}),
    cues: [
      {
        id: old?.id ?? newId(),
        kind: 'background' as const,
        label: old?.label ?? '',
        mediaId,
        props: JSON.stringify(props),
      },
      ...others,
    ],
  });
  if ('input' in media) return cue(null, { input: media.input });
  // A picture's or video's own settings, never an input's name left from before.
  const { input: _input, ...before } = old ? cueSettings(old) : {};
  return cue(media.id, {
    ...before,
    media: media.kind,
    fit: media.fit,
    loop: media.kind === 'video' && media.loop,
  });
}

/**
 * The slide's sound (a cue on the audio layer), or none. Of two (an import can give a slide two), the last is the
 * one kept and changed (Session 54), as the editor shows it and the slide plays it.
 */
export function setSoundCue(
  slide: EditSlide,
  sound: { id: string; volume: number; loop: boolean } | null,
): EditSlide {
  const old = slide.cues.findLast((c) => c.kind === 'audio');
  const others = slide.cues.filter((c) => c.kind !== 'audio');
  if (!sound) return { ...slide, cues: others };
  const props = { ...(old ? cueSettings(old) : {}), volume: sound.volume, loop: sound.loop };
  return {
    ...slide,
    cues: [
      ...others,
      {
        id: old?.id ?? newId(),
        kind: 'audio',
        label: old?.label ?? '',
        mediaId: sound.id,
        props: JSON.stringify(props),
      },
    ],
  };
}

// ---- one slide's look for every slide ----------------------------------------------------

/**
 * Every other slide in this slide's look: its colour, its shapes (those
 * behind its first text box go behind, the rest in front), and for each
 * text box (first with first, second with second...) its place, turn and
 * style, with each language's words in the look they have here. Words
 * never change, pictures and videos stay, and words in a legacy font keep
 * their font.
 */
export function applyLookToAll(doc: EditDoc, slideId: string): EditDoc {
  const source = findSlide(doc, slideId);
  if (!source) return doc;
  const texts = source.elements.filter((e): e is TextElement => e.kind === 'text');
  const firstText = source.elements.findIndex((e) => e.kind === 'text');
  const shapes = source.elements.filter((e): e is ShapeElement => e.kind === 'shape');
  const behind = shapes.filter((s) => firstText < 0 || source.elements.indexOf(s) < firstText);
  const front = shapes.filter((s) => !behind.includes(s));
  const looks = new Map<Lang, Omit<TextRun, 'text' | 'lang' | 'legacy'>>();
  for (const t of texts)
    for (const run of t.runs ?? []) {
      if (!run.lang || run.legacy || looks.has(run.lang)) continue;
      const { text: _t, lang: _l, legacy: _g, ...look } = run;
      looks.set(run.lang, look);
    }
  const restyle = (el: TextElement, model: TextElement): TextElement => {
    // A box without runs is one run in its own language.
    const own = el.runs ?? (el.lang && looks.has(el.lang) ? [{ text: el.text, lang: el.lang }] : undefined);
    const runs = own?.map((r) => {
      if (r.legacy) return r;
      const look = r.lang ? looks.get(r.lang) : undefined;
      // The run takes its language's look from the model slide, or follows the box.
      const { text, lang, ...own } = r;
      const plain = Object.fromEntries(
        Object.entries(own).filter(
          ([k]) =>
            !['font', 'size', 'weight', 'italic', 'color', 'letterSpacing', 'shadow', 'outline'].includes(k),
        ),
      );
      return { text, ...(lang !== undefined ? { lang } : {}), ...plain, ...(look ?? {}) };
    });
    const next: TextElement = { ...el, frame: { ...model.frame }, style: structuredClone(model.style) };
    if (model.rotation) next.rotation = model.rotation;
    else delete next.rotation;
    if (runs?.some((r) => Object.keys(r).some((k) => k !== 'text'))) next.runs = runs;
    else delete next.runs;
    return next;
  };
  return {
    ...doc,
    groups: doc.groups.map((g) => ({
      ...g,
      slides: g.slides.map((s) => {
        if (s.id === source.id) return s;
        let n = 0;
        const kept = s.elements
          .filter((e) => e.kind !== 'shape')
          .map((e) => {
            if (e.kind !== 'text') return e;
            const model = texts[n++];
            return model ? restyle(e, model) : e;
          });
        return {
          ...s,
          background: source.background,
          ...(source.design?.backdrop || s.design?.backdrop
            ? {
                design: {
                  ...Object.fromEntries(Object.entries(s.design ?? {}).filter(([key]) => key !== 'backdrop')),
                  ...(source.design?.backdrop ? { backdrop: structuredClone(source.design.backdrop) } : {}),
                },
              }
            : {}),
          elements: [...behind.map(copyElement), ...kept, ...front.map(copyElement)],
        };
      }),
    })),
  };
}
