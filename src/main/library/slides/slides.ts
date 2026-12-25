import { randomUUID } from 'node:crypto';
import { translationForSource } from '../../../shared/library/prepared-translations';
import type { SlideElement } from '../../../shared/slides/model';
import type { EditCue, EditDoc, SentDoc } from '../../../shared/decks/slide-edit';
import { editorGuidesFromJson, type EditorGuides } from '../../../shared/help/editor-guides';
import type { ContentRows, CueRow, ElementRow, GroupRow, SlideRow } from '../../db/library/content';
import { transitionFromJson, transitionToJson } from '../../db/library/content';
import { elementFromRow } from '../../db/library/presentations';
import { darkenFromJson, slideDesignFromJson } from '../../../shared/slides/model-schema';
import { isWhole, masterFromJson } from '../../../shared/decks/slide-edit';
import type { DeckSlide } from '../../../shared/decks/deck';
import { deckFromJson } from '../../../shared/decks/deck-schema';
import { documentPageFromJson, pageSizeFromJson } from '../../../shared/pdf/document-page';
import { drawnElements, takeGround } from '../../../shared/pdf/page-picture';

/*
 * The slide editor's document, made from a presentation's stored rows, and
 * an edited document put back. Putting it back is lossless: every group,
 * slide, element and cue the editor did not change keeps its stored row
 * exactly (its own data byte for byte), elements that could not be read stay
 * where they were, and an edited element keeps any data Drashti does not
 * know about. Anything new gets its id here, never from the window.
 */

/** Equal as plain data, key order aside. */
export function sameData(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a).filter((k) => (a as Record<string, unknown>)[k] !== undefined);
  const kb = Object.keys(b).filter((k) => (b as Record<string, unknown>)[k] !== undefined);
  if (ka.length !== kb.length) return false;
  return ka.every((k) => sameData((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

const byPosition = <T extends { position: number }>(list: readonly T[]) =>
  [...list].sort((x, y) => x.position - y.position);

function bySlide<T extends { slide_id: string; position: number }>(rows: readonly T[]): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const row of byPosition(rows)) {
    const list = map.get(row.slide_id) ?? [];
    list.push(row);
    map.set(row.slide_id, list);
  }
  return map;
}

const cueOf = (c: CueRow): EditCue => ({
  id: c.id,
  kind: c.kind as EditCue['kind'],
  label: c.label,
  mediaId: c.media_id,
  props: c.props,
});

/** The editor's document for a presentation; elements that cannot be read are counted, not included. */
export function editDocOf(rows: ContentRows, name: string): { doc: EditDoc; unreadable: number } {
  const elements = bySlide(rows.elements);
  const cues = bySlide(rows.cues);
  let unreadable = 0;
  const groups = byPosition(rows.groups).map((g) => ({
    id: g.id,
    name: g.name,
    color: g.color,
    slides: byPosition(rows.slides.filter((s) => s.group_id === g.id)).map((s) => ({
      id: s.id,
      label: s.label,
      notes: s.notes,
      background: s.background,
      darken: darkenFromJson(s.darken),
      enabled: s.enabled === 1,
      transition: transitionFromJson(s.transition),
      autoAdvanceMs: s.auto_advance_ms,
      macroId: s.macro_id,
      ...takeGround(
        (elements.get(s.id) ?? []).flatMap((row): SlideElement[] => {
          const el = elementFromRow(row);
          if (!el) unreadable++;
          return el ? [el] : [];
        }),
      ),
      cues: (cues.get(s.id) ?? []).map(cueOf),
      // A deck's slide (Session 54, C2), as its import stored it.
      ...deckOf(s.deck),
      ...guidesOf(s.editor_guides),
      ...(documentPageFromJson(s.document_page)
        ? { documentPage: documentPageFromJson(s.document_page), sourceOccurrenceId: s.id }
        : {}),
      ...(slideDesignFromJson(s.editor_design) ? { design: slideDesignFromJson(s.editor_design) } : {}),
      ...(pageSizeFromJson(s.page_size) ? { pageSize: pageSizeFromJson(s.page_size) } : {}),
    })),
  }));
  return {
    doc: {
      presentationId: rows.presentationId,
      name,
      width: rows.width,
      height: rows.height,
      transition: transitionFromJson(rows.transition),
      loop: rows.loop === 1,
      groups,
      ...(masterFromJson(rows.editorMaster) ? { master: masterFromJson(rows.editorMaster) } : {}),
    },
    unreadable,
  };
}

/** A deck's slide as stored, for the editor's document (Session 54, C2); none when it has none, or it does not read. */
function deckOf(text: string | null | undefined): { deck?: DeckSlide } {
  const deck = deckFromJson(text);
  return deck ? { deck } : {};
}

function guidesOf(text: string | null | undefined): { guides?: EditorGuides } {
  const guides = editorGuidesFromJson(text);
  return guides ? { guides } : {};
}

/**
 * A deck's slide as stored after an edit (Session 54, C2): exactly as stored while Drashti's transitions on it and its
 * clicks are as they were; otherwise as stored (whatever it holds, read or not) with the editor's transitions in place
 * of its own, the rest never the window's. A slide new to the presentation (a deck's slide copied) takes the
 * document's. A slide whose document has none keeps what it has: the editor never takes a deck away.
 */
function deckRow(deck: DeckSlide | undefined, old: SlideRow | undefined): { deck?: string | null } {
  // A slide made in the editor (no row before it, a copy of a deck's slide too) is no deck's: only an import makes one.
  if (!old) return {};
  const stored = old.deck;
  // Nothing to keep or give: a row read with no deck stays as it was read.
  if (!deck) return stored === undefined ? {} : { deck: stored };
  const was = deckFromJson(stored);
  if (!was || stored == null) return { deck: JSON.stringify(deck) };
  if (sameData(was.drashti, deck.drashti) && sameData(was.stepTransitions, deck.stepTransitions))
    return { deck: stored };
  const { drashti: _drashti, stepTransitions: _steps, ...kept } = parseObject(stored);
  const steps =
    deck.stepTransitions && Object.keys(deck.stepTransitions).length > 0 ? deck.stepTransitions : null;
  return {
    deck: JSON.stringify({
      ...kept,
      ...(deck.drashti ? { drashti: deck.drashti } : {}),
      ...(steps ? { stepTransitions: steps } : {}),
    }),
  };
}

/** The keys of an element's stored data that Drashti knows, per kind (the rest are kept as they are). */
const PLACEMENT_KEYS = ['groupId', 'flipX', 'flipY', 'motion', 'name', 'hidden', 'ofPage'] as const;
// An optional setting the editor clears, such as a picture clip or video play bar, must stay cleared on save.
const MEDIA_KEYS = new Set([
  ...PLACEMENT_KEYS,
  'mediaId',
  'fit',
  'loop',
  'opacity',
  'volume',
  'playBar',
  'crop',
  'pictureClip',
]);
const KNOWN: Record<SlideElement['kind'], ReadonlySet<string>> = {
  text: new Set([
    ...PLACEMENT_KEYS,
    'text',
    'lang',
    'style',
    'runs',
    'opacity',
    'everyScreen',
    'tableCell',
    'translations',
    'translationDisplay',
  ]),
  shape: new Set([
    ...PLACEMENT_KEYS,
    'shape',
    'path',
    'fill',
    'gradient',
    'cornerRadius',
    'opacity',
    'outline',
  ]),
  image: MEDIA_KEYS,
  video: MEDIA_KEYS,
  // A timer on a slide (Session 50).
  timer: new Set([...PLACEMENT_KEYS, 'timerId', 'style', 'lastMinute', 'atZero', 'opacity']),
};

function parseObject(text: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(text);
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

/** An element's own data: everything but its id, kind, place and turn (which have columns of their own). */
function ownData(el: SlideElement): Record<string, unknown> {
  const { id: _id, kind: _kind, frame: _frame, rotation: _rotation, ...props } = el;
  return props;
}

/**
 * A stored row for an element the editor changed (or made). When only its
 * place or turn changed, its own data is kept exactly as stored; otherwise
 * data Drashti does not know about is kept beside the new data.
 */
export function rowOf(
  el: SlideElement,
  id: string,
  slideId: string,
  old: ElementRow | undefined,
): ElementRow {
  const { kind, frame, rotation } = el;
  const current =
    el.kind === 'text' && el.translations
      ? {
          ...el,
          translations: el.translations.map((value) =>
            translationForSource(value, el.runs?.length ? el.runs.map((run) => run.text).join('') : el.text),
          ),
        }
      : el;
  const props = ownData(current);
  const was = old ? elementFromRow(old) : null;
  const unknown = old
    ? Object.fromEntries(Object.entries(parseObject(old.props)).filter(([k]) => !KNOWN[kind].has(k)))
    : {};
  const data =
    old && was?.kind === kind && sameData(ownData(was), props)
      ? old.props
      : JSON.stringify({ ...unknown, ...props });
  return {
    id,
    slide_id: slideId,
    position: 0,
    kind,
    x: frame.x,
    y: frame.y,
    width: frame.width,
    height: frame.height,
    rotation: rotation ?? 0,
    props: data,
  };
}

/**
 * The presentation's rows with the edited document put in: its groups,
 * slides, elements and cues, its transition and loop. Arrangements keep the
 * groups that are still there; everything else is as it was. `names` takes the
 * ids given here to what was new.
 */
export function applySlideEdit(
  before: ContentRows,
  doc: SentDoc,
  newId: () => string = randomUUID,
  names = new Map<string, string>(),
): ContentRows {
  // Ids the presentation already has stay; anything new gets an id from here.
  const own = (ids: readonly string[]) => new Set(ids);
  const oldMaster = masterFromJson(before.editorMaster);
  const known = {
    group: own(before.groups.map((g) => g.id)),
    slide: own([...before.slides.map((s) => s.id), ...(oldMaster ? [oldMaster.id] : [])]),
    element: own([...before.elements.map((e) => e.id), ...(oldMaster?.elements.map((e) => e.id) ?? [])]),
    cue: own([...before.cues.map((c) => c.id), ...(oldMaster?.cues.map((c) => c.id) ?? [])]),
  };
  const idFor = (kind: keyof typeof known, id: string): string => {
    if (known[kind].has(id)) return id;
    let made = names.get(id);
    if (!made) {
      made = newId();
      names.set(id, made);
    }
    return made;
  };

  const oldSlides = new Map(before.slides.map((s) => [s.id, s]));
  const oldElements = new Map(before.elements.map((e) => [e.id, e]));
  const oldCues = new Map(before.cues.map((c) => [c.id, c]));
  const oldElementsBySlide = bySlide(before.elements);
  const oldCuesBySlide = bySlide(before.cues);

  const groups: GroupRow[] = [];
  const slides: SlideRow[] = [];
  const elements: ElementRow[] = [];
  const cues: CueRow[] = [];
  doc.groups.forEach((g, gi) => {
    const groupId = idFor('group', g.id);
    groups.push({ id: groupId, name: g.name, color: g.color, position: gi });
    g.slides.forEach((s, si) => {
      const slideId = idFor('slide', s.id);
      const old = oldSlides.get(s.id);
      if (!isWhole(s)) {
        // Untouched: as it is stored, at its place now.
        if (old) slides.push({ ...old, group_id: groupId, position: si });
        elements.push(...(oldElementsBySlide.get(s.id) ?? []));
        cues.push(...(oldCuesBySlide.get(s.id) ?? []));
        return;
      }
      slides.push({
        id: slideId,
        group_id: groupId,
        position: si,
        label: s.label,
        notes: s.notes,
        background: s.background,
        darken: s.darken ? JSON.stringify(s.darken) : null,
        // A transition as stored stays exactly as it was when it means the same.
        transition:
          old && sameData(transitionFromJson(old.transition), s.transition)
            ? old.transition
            : transitionToJson(s.transition),
        auto_advance_ms: s.autoAdvanceMs,
        enabled: s.enabled ? 1 : 0,
        macro_id: s.macroId,
        // A deck's slide (Session 54, C2): as stored, with Drashti's transitions as the editor set them.
        ...(s.documentPage?.edited
          ? s.deck?.motion
            ? { deck: JSON.stringify(s.deck) }
            : { deck: null }
          : !old && s.documentPage && s.deck
            ? { deck: JSON.stringify(s.deck) }
            : deckRow(s.deck, old)),
        ...(s.guides
          ? { editor_guides: JSON.stringify(s.guides) }
          : old?.editor_guides !== undefined
            ? { editor_guides: null }
            : {}),
        ...(s.design
          ? {
              editor_design: sameData(slideDesignFromJson(old?.editor_design), s.design)
                ? old?.editor_design
                : JSON.stringify(s.design),
            }
          : old?.editor_design !== undefined
            ? { editor_design: null }
            : {}),
        ...(s.documentPage
          ? {
              document_page: sameData(documentPageFromJson(old?.document_page), s.documentPage)
                ? old?.document_page
                : JSON.stringify(s.documentPage),
            }
          : old?.document_page !== undefined
            ? { document_page: old.document_page }
            : {}),
        ...(s.pageSize
          ? {
              page_size: sameData(pageSizeFromJson(old?.page_size), s.pageSize)
                ? old?.page_size
                : JSON.stringify(s.pageSize),
            }
          : old?.page_size !== undefined
            ? { page_size: null }
            : {}),
      });
      const list: ElementRow[] = drawnElements(s).map((el) => {
        const was = oldElements.get(el.id);
        const parsed = was ? elementFromRow(was) : null;
        // Unchanged: the stored row exactly as it was (its own data byte for byte).
        if (was && parsed && sameData(parsed, el)) return { ...was, slide_id: slideId };
        return rowOf(el, idFor('element', el.id), slideId, was);
      });
      // Elements that could not be read stay at their place among the others.
      if (old) {
        (oldElementsBySlide.get(old.id) ?? []).forEach((row, at) => {
          if (!elementFromRow(row)) list.splice(Math.min(at, list.length), 0, { ...row, slide_id: slideId });
        });
      }
      list.forEach((row, position) => elements.push({ ...row, position }));
      s.cues.forEach((c, position) => {
        const was = oldCues.get(c.id);
        const same =
          was?.kind === c.kind &&
          was.label === c.label &&
          was.media_id === c.mediaId &&
          (was.props === c.props || sameData(parseObject(was.props), parseObject(c.props)));
        cues.push(
          same
            ? { ...was, slide_id: slideId, position }
            : {
                id: idFor('cue', c.id),
                slide_id: slideId,
                position,
                kind: c.kind,
                label: c.label,
                media_id: c.mediaId,
                props: c.props,
              },
        );
      });
    });
  });
  const groupIds = new Set(groups.map((g) => g.id));
  return {
    ...before,
    width: doc.width,
    height: doc.height,
    ...(doc.master !== undefined
      ? {
          editorMaster:
            doc.master === null
              ? null
              : sameData(oldMaster, doc.master)
                ? before.editorMaster
                : JSON.stringify({
                    ...parseObject(before.editorMaster ?? '{}'),
                    ...doc.master,
                    id: idFor('slide', doc.master.id),
                    elements: doc.master.elements.map((el) => ({ ...el, id: idFor('element', el.id) })),
                    cues: doc.master.cues.map((c) => ({ ...c, id: idFor('cue', c.id) })),
                  }),
        }
      : {}),
    transition: sameData(transitionFromJson(before.transition), doc.transition)
      ? before.transition
      : transitionToJson(doc.transition),
    loop: doc.loop ? 1 : 0,
    groups,
    slides,
    elements,
    cues,
    // Arrangements keep the groups that are left, in their order.
    arrangementEntries: before.arrangements.flatMap((a) =>
      byPosition(
        before.arrangementEntries.filter((e) => e.arrangement_id === a.id && groupIds.has(e.group_id)),
      ).map((e, position) => ({ ...e, position })),
    ),
  };
}

/** The rows of these slides alone, with all that is said of the presentation itself. */
export function rowsOf(rows: ContentRows, slides: ReadonlySet<string>): ContentRows {
  return {
    ...rows,
    slides: rows.slides.filter((s) => slides.has(s.id)),
    elements: rows.elements.filter((e) => slides.has(e.slide_id)),
    cues: rows.cues.filter((c) => slides.has(c.slide_id)),
  };
}

/** Every media item an edited document uses (elements and cues), to check they are in the library. */
export function mediaIdsOf(doc: EditDoc): string[] {
  const ids = new Set<string>();
  for (const s of [...doc.groups.flatMap((g) => g.slides), ...(doc.master ? [doc.master] : [])]) {
    if (s.design?.backdrop?.kind === 'picture') ids.add(s.design.backdrop.mediaId);
    for (const el of drawnElements(s)) if (el.kind === 'image' || el.kind === 'video') ids.add(el.mediaId);
    for (const c of s.cues) if (c.mediaId) ids.add(c.mediaId);
  }
  return [...ids];
}
