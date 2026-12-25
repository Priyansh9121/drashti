import { z } from 'zod';
import type {
  Darken,
  Lang,
  Rect,
  SlideDesign,
  SlideElement,
  TextRun,
  TextStyle,
  Transition,
} from '../slides/model';
import { SLIDES_MOST } from '../slides/model';
import {
  autoAdvanceSchema,
  darkenSchema,
  hexColorSchema,
  idSchema,
  slideElementSchema,
  slideDesignSchema,
  transitionSchema,
} from '../slides/model-schema';
import { VIDEO_INPUT_NAME_MAX } from '../video-and-sound/video-inputs';
import type { DeckSlide } from './deck';
import { deckSlideSchema } from './deck-schema';
import { isGround } from '../pdf/page-ground';
import { editorGuidesSchema, type EditorGuides } from '../help/editor-guides';
import {
  documentPageSchema,
  pageSizeSchema,
  type DocumentPageRef,
  type PageSize,
} from '../pdf/document-page';

/*
 * The slide editor's document (PLAN.md 5.2, Session 7): a presentation's
 * groups and slides with everything on them, as the editor changes it. The
 * main process makes it from what is stored and puts the edited one back,
 * keeping every row the editor did not change exactly as it was.
 */

/**
 * Something a slide does when it goes live besides its picture. The editor
 * changes background and sound cues; the others (clears, messages...) are
 * carried along as they are.
 */
export interface EditCue {
  id: string;
  kind: 'background' | 'audio' | 'media' | 'clear' | 'message' | 'timer' | 'other';
  label: string;
  /** The media library item it plays, if any. */
  mediaId: string | null;
  /**
   * Its settings as stored (JSON): fit and loop for a background, volume and loop for a sound; for a video input as
   * the background (Session 51), no file and the input's own name: {"input": "Input 1"} (cueInputName).
   */
  props: string;
}

/** A cue's settings, or none when they do not read as an object. */
function settingsOf(props: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(props);
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

/**
 * The video input a slide's background cue names (Session 51), by the input's own name: a background cue with no
 * file and the name in its settings. Each computer puts up its own input of that name (shared/video-and-sound/video-inputs.ts
 * inputNamed). Null for any other cue, and for a background whose file was removed for good (no name in it).
 */
export function cueInputName(cue: { kind: string; mediaId: string | null; props: string }): string | null {
  if (cue.kind !== 'background' || cue.mediaId !== null) return null;
  const input = settingsOf(cue.props)['input'];
  return typeof input === 'string' && input.trim() !== '' ? input.trim() : null;
}

export interface EditSlide {
  documentPage?: DocumentPageRef;
  pageSize?: PageSize;
  /** Main's opened occurrence, retained by an editor copy; never stored or sent to a player. */
  sourceOccurrenceId?: string;
  id: string;
  label: string;
  notes: string;
  /** A colour behind everything on the slide, or null. */
  background: string | null;
  /** Darkening behind the words (Sessions 31–36, SLD-3), or null for none. */
  darken: Darken | null;
  /** Hidden slides are kept, but skipped in the show. */
  enabled: boolean;
  /** Its own transition, or null for the presentation's. */
  transition: Transition | null;
  autoAdvanceMs: number | null;
  /** A macro it runs when it goes up (its cue); null for none. */
  macroId: string | null;
  /** Bottom to top. */
  elements: SlideElement[];
  /**
   * What a PDF's page lies on, under what is put on it: its picture as the PDF prints it, then a patch at each of its
   * own words that was changed (page-picture.ts).
   */
  ground?: SlideElement[];
  cues: EditCue[];
  /** Guides belong to this slide's editor view, never its rendered picture. */
  guides?: EditorGuides;
  design?: SlideDesign;
  /**
   * A slide made from a PowerPoint or Keynote deck with its animations (Session 54, C2): its steps, its own transition
   * and media, as its import stored them, and Drashti's own transitions on it and its clicks, which the editor sets
   * (only those are saved from here). Left out for any other slide.
   */
  deck?: DeckSlide;
}

export interface EditGroup {
  id: string;
  name: string;
  color: string | null;
  slides: EditSlide[];
}

export interface EditDoc {
  presentationId: string;
  name: string;
  /** The slides' size (fixed: slides are laid out on it). */
  width: number;
  height: number;
  /** The transition for slides without their own, or null for Drashti's default. */
  transition: Transition | null;
  loop: boolean;
  groups: EditGroup[];
  /** One shared canvas behind the presentation's own slides; never a playable slide. */
  master?: EditSlide | null;
}

/** How a line in a language looks: a run's style without its words. */
export type RunLook = Omit<TextRun, 'text' | 'lang' | 'legacy'>;

/** How new text looks in this presentation: its theme's text box, styles and background. */
export interface SlideLook {
  frame: Rect;
  style: TextStyle;
  /** Per language, how its lines look (font, size, weight, colour). */
  langs: Partial<Record<Lang, RunLook>>;
  /** The colour behind the text, or null. */
  background: string | null;
  /** Darkening behind the words a theme gives new slides (Sessions 31–36, SLD-3); left out or null for none. */
  darken?: Darken | null;
}

export interface EditSourceRequest {
  requestId: string;
  slideId: string | null;
}

/** The slides as they are stored, whatever file they came from: none of it is read again (the main window's). */
export interface EditStoredRequest {
  stored: true;
}

export type EditSourceUpdate = { requestId: string } & (
  { pages: EditSlide[]; settled: string[] } | { issues: string[] }
);

export type EditSlidesResult =
  | {
      ok: true;
      doc: EditDoc;
      /** When the presentation was last changed: a save checks nothing else changed it meanwhile. */
      stamp: string;
      /** How new text looks: the presentation's theme. */
      look: SlideLook;
      /** Elements that could not be read: kept as they are, but not shown here. */
      unreadable: number;
      /** Limits of a source document's editable derivative, shown before its objects are changed. */
      sourceIssues?: string[];
      /** Saved pictures still being prepared for this editor request. */
      preparingSource?: string[];
      /** The slide editor's window has these slides open: a change belongs there (EditStoredRequest). */
      inEditor?: true;
    }
  | { ok: false; message: string };

/** A slide nobody touched since the slides were read or last saved: Main has it. */
export interface SameSlide {
  id: string;
  same: true;
}
/** The slides as they are sent to be saved: whole those that were changed, by their id the others. */
export interface SentDoc extends Omit<EditDoc, 'groups'> {
  groups: (Omit<EditGroup, 'slides'> & { slides: (EditSlide | SameSlide)[] })[];
}
export const isWhole = (slide: EditSlide | SameSlide): slide is EditSlide => !('same' in slide);

/** Only what was changed since `opened`: a page of 400 is saved as one page is. */
export function onlyChanged(doc: EditDoc, opened: EditDoc | null): SentDoc {
  // What is said of all the slides together is in each of them.
  if (!opened || doc.master !== opened.master || doc.width !== opened.width || doc.height !== opened.height)
    return doc;
  const had = new Set(slidesOf(opened));
  return {
    ...doc,
    groups: doc.groups.map((group) => ({
      ...group,
      slides: group.slides.map((slide) => (had.has(slide) ? { id: slide.id, same: true } : slide)),
    })),
  };
}

/** What the window needs to go on after a save, with the slides it has. */
export interface SlidesNow {
  stamp: string;
  look: SlideLook;
  /** The library's ids for what was new. */
  ids: [from: string, to: string][];
  /** The pages of a file that are Drashti's own from now on, and what is left of their deck. */
  own: { id: string; deck?: DeckSlide }[];
}

export type SaveSlidesResult =
  | { ok: true; revisionId: string; now: SlidesNow }
  /**
   * `changedElsewhere`: the presentation changed since the editor opened it; saving again with force overwrites that.
   * `sendAll`: Main has not every slide that was only named; all of them whole are taken.
   */
  | { ok: false; message: string; changedElsewhere?: boolean; sendAll?: boolean };

/**
 * The slide editor's window (Session 55, Part 17a): a window of its own, so the show goes on in the operator window
 * while slides are edited. Opened on a presentation, at a slide (or its first).
 */
export interface EditSlidesOpen {
  presentationId: string;
  slideId: string | null;
}

/** The window's name, before the presentation's is known (then "<name> – Edit slides"). */
export const SLIDE_EDITOR_TITLE = 'Drashti Edit Slides';

/** The window's name for a presentation's slides. */
export const slideEditorTitle = (name: string): string => `${name} – Edit slides`;

/** A save in the slide editor's window, for the operator window's Undo (one change, put back as it was). */
export interface SlidesSaved {
  presentationId: string;
  name: string;
  revisionId: string;
}

/** Elements copied in the slide editor, with the size of the slides they came from (Session 55: kept by main). */
export interface CopiedElements {
  elements: SlideElement[];
  width: number;
  height: number;
}

export const copiedElementsSchema: z.ZodType<CopiedElements> = z.object({
  elements: z.array(slideElementSchema).max(500),
  width: z.number().int().min(16).max(16384),
  height: z.number().int().min(16).max(16384),
});

// ---- checks for a save arriving over IPC ----------------------------------------------

// As long as an import may bring them in: a name with its number, a section named by a whole line, a talk as notes.
const nameSchema = z.string().max(2_000);

const cueSchema: z.ZodType<EditCue> = z
  .object({
    id: idSchema,
    kind: z.enum(['background', 'audio', 'media', 'clear', 'message', 'timer', 'other']),
    label: z.string().max(500),
    mediaId: idSchema.nullable(),
    props: z
      .string()
      .max(20_000)
      .refine((text) => {
        try {
          const parsed: unknown = JSON.parse(text);
          return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed);
        } catch {
          return false;
        }
      }, 'cue settings must be a JSON object'),
  })
  .refine((cue) => {
    // A video input named as the background (Session 51): a name an input can have, on a background with no file.
    const input = settingsOf(cue.props)['input'];
    if (input === undefined) return true;
    return (
      cue.kind === 'background' &&
      cue.mediaId === null &&
      typeof input === 'string' &&
      input.trim() !== '' &&
      input.length <= VIDEO_INPUT_NAME_MAX
    );
  }, 'a video input as the background needs its name, and no file');

/** What lies under a PDF page's words: its picture and the patches on it. */
export const groundSchema = z.array(slideElementSchema).max(2000).refine(isGround);

const slideSchema: z.ZodType<EditSlide> = z.object({
  documentPage: documentPageSchema.optional(),
  pageSize: pageSizeSchema.optional(),
  sourceOccurrenceId: idSchema.optional(),
  guides: editorGuidesSchema.optional(),
  design: slideDesignSchema.optional(),
  id: idSchema,
  label: nameSchema,
  notes: z.string().max(100_000),
  background: hexColorSchema.nullable(),
  // Documents saved before darkening have none.
  darken: darkenSchema.nullable().default(null),
  enabled: z.boolean(),
  transition: transitionSchema.nullable(),
  autoAdvanceMs: autoAdvanceSchema.nullable(),
  // Documents saved before macro cues have none.
  macroId: idSchema.nullable().default(null),
  // Up to 500 read from a PDF's page, and what is put on it.
  elements: z.array(slideElementSchema).max(1000),
  ground: groundSchema.optional(),
  cues: z.array(cueSchema).max(100),
  // A deck's slide (Session 54, C2); documents saved before have none.
  deck: deckSlideSchema.optional(),
});

/** Whether the library takes a slide as it is: what is saved is checked by the same rules. */
export const canBeSaved = (slide: EditSlide): boolean => slideSchema.safeParse(slide).success;

export function masterFromJson(text: string | null | undefined): EditSlide | undefined {
  if (!text) return undefined;
  try {
    const parsed = slideSchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

/** The ids of a slide and of all that is in it. */
export const idsIn = (s: EditSlide | SameSlide): string[] => [
  s.id,
  ...(isWhole(s)
    ? [...(s.ground ?? []).map((e) => e.id), ...s.elements.map((e) => e.id), ...s.cues.map((c) => c.id)]
    : []),
];

const docOf = <S extends EditSlide | SameSlide>(slide: z.ZodType<S>) =>
  z
    .object({
      presentationId: idSchema,
      name: nameSchema,
      width: z.number().int().min(16).max(16384),
      height: z.number().int().min(16).max(16384),
      transition: transitionSchema.nullable(),
      loop: z.boolean(),
      master: slideSchema.nullable().optional(),
      groups: z
        .array(
          z.object({
            id: idSchema,
            name: nameSchema,
            color: hexColorSchema.nullable(),
            slides: z.array(slide).max(SLIDES_MOST),
          }),
        )
        // As many as slides: a file may name a section for each.
        .max(SLIDES_MOST),
    })
    .refine((d) => d.groups.reduce((n, g) => n + g.slides.length, 0) <= SLIDES_MOST, 'too many slides')
    .refine((d) => {
      // Every id once: groups, slides, elements and cues.
      const ids = [
        ...d.groups.flatMap((g) => [g.id, ...g.slides.flatMap(idsIn)]),
        ...(d.master ? idsIn(d.master) : []),
      ];
      return new Set(ids).size === ids.length;
    }, 'an id is used twice');

export const editDocSchema: z.ZodType<EditDoc> = docOf(slideSchema);
export const sentDocSchema: z.ZodType<SentDoc> = docOf(
  z.union([z.object({ id: idSchema, same: z.literal(true) }).strict(), slideSchema]),
);

/** Every slide in the editor's order (groups in order, then their slides). */
export function slidesOf(doc: EditDoc): EditSlide[] {
  return doc.groups.flatMap((g) => g.slides);
}

/** Every editable canvas, with the master once, before the playable slides. */
export function editableSlidesOf(doc: EditDoc): EditSlide[] {
  return [...(doc.master ? [doc.master] : []), ...slidesOf(doc)];
}

/** Text that only reads right in a legacy font: its box can be moved and resized, not edited. */
export function legacyFontOf(el: SlideElement): string | null {
  if (el.kind !== 'text') return null;
  const run = el.runs?.find((r) => r.legacy);
  return run ? (run.font ?? 'a legacy font') : null;
}

/** An imported PDF available as an insertion source; no filesystem path crosses IPC. */
export interface PdfPageSource {
  id: string;
  name: string;
  pages: number;
}
export type InsertPdfPagesResult =
  { ok: true; pages: EditSlide[]; issues: string[] } | { ok: false; message: string; cancelled?: true };

/** Explicitly replacing a saved source picture never writes the source or saves the presentation. */
export type LinkPdfPageResult =
  { ok: true; page: EditSlide; issues: string[] } | { ok: false; message: string };
