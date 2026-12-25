import type { ListMark, TextElement } from '../../../shared/slides/model';
import { isIndic, isNumberMark } from '../../../shared/slides/model';
import { legacyFontOf } from '../../../shared/decks/slide-edit';
import { withoutSourceFit } from '../../../shared/decks/source-fit';
import { lineListOf, shiftListLevel, withLinesListed } from '../../../shared/words/text-lists';
import { boxLines } from '../../../shared/words/tracks';
import { commit, useEditor, useEditorLook } from './editor-store';
import type { BoxPatch, TextPatch } from './ops';
import { findSlide, mapElements, styleBox } from './ops';
import {
  formatEditedParagraphs,
  formatTextBox,
  indentLine,
  listLines,
  outdentLine,
  restyle,
  restyleAll,
  selectedList,
  selectedLook,
} from './words/runs-doc';
import { activeText } from './words/TextBoxEditor';

/** The first choice of letters: no font of the box's own, each language's ("The language's own" said it to nobody). */
export const USUAL_FONT = 'Usual';

/** The sizes Bigger and Smaller step through (slide pixels: a slide is 1080 lines tall). */
const SIZES = [
  12, 16, 20, 24, 28, 32, 36, 40, 44, 48, 54, 60, 66, 72, 80, 88, 96, 108, 120, 132, 144, 160, 180, 200, 240,
  280, 320, 400,
];

/**
 * How the chosen text boxes' words look, or the words selected in the one typed in, and what changes them: one way of it
 * for the few tools always in sight (QuickTools.tsx) and all of them (WordsGroup.tsx).
 */
export function useWords() {
  const doc = useEditor((s) => s.doc);
  const slideId = useEditor((s) => s.slideId);
  const selection = useEditor((s) => s.selection);
  const editing = useEditor((s) => s.editing);
  const theme = useEditorLook();
  // The look at the caret changes as words are typed and selected.
  useEditor((s) => s.textTick);
  const slide = doc ? findSlide(doc, slideId) : undefined;
  const boxes =
    slide?.elements.filter(
      (e): e is TextElement => e.kind === 'text' && selection.includes(e.id) && legacyFontOf(e) === null,
    ) ?? [];
  const first = boxes[0];
  const active = editing !== null && first?.id === editing ? activeText() : null;
  const words = active !== null && !active.view.state.selection.empty;
  const look = active ? selectedLook(active.view.state) : {};
  const s = first?.style;
  const none = first === undefined || s === undefined;

  // What the tools show: the selected words' look over the box's.
  const shown = {
    font: look.font !== undefined ? look.font : (s?.fontFamily ?? null),
    size: look.size ?? s?.fontSize ?? 72,
    weight: look.weight ?? s?.fontWeight ?? 400,
    italic: look.italic ?? allRuns(first, (r) => r.italic === true),
    underline: look.underline ?? allRuns(first, (r) => r.underline === true),
    strike: look.strike ?? allRuns(first, (r) => r.strike === true),
    color: look.color ?? s?.color ?? '#ffffff',
    shadow: look.shadow ?? s?.shadow ?? false,
    outline: look.outline !== undefined ? look.outline : (s?.outline ?? null),
    glow: look.glow !== undefined ? look.glow : (s?.glow ?? null),
    letterSpacing: look.letterSpacing ?? firstRun(first)?.letterSpacing ?? 0,
  };
  // Every line (or the selected words) in Gujarati, Hindi or Sanskrit: drawn upright, so no italic or letter spacing.
  const langsHere = words
    ? [look.lang !== undefined ? look.lang : (first?.lang ?? null)]
    : boxes.flatMap((b) => boxLines(b).map((l) => l.lang ?? b.lang));
  const allIndic = langsHere.length > 0 && langsHere.every((l) => isIndic(l));
  const list = active
    ? selectedList(active.view.state)
    : first
      ? lineListOf(boxLines(first).find((l) => l.runs.length > 0)?.runs ?? [])
      : { mark: null, level: 0 };
  const bullets = list.mark !== null && !isNumberMark(list.mark);
  const numbers = list.mark !== null && isNumberMark(list.mark);

  /** A change to how words look: the selected words, or the whole of each box selected. */
  const apply = (patch: TextPatch, coalesce?: string) => {
    const now = useEditor.getState().doc;
    if (!now || !slide || none) return;
    if (active && words) {
      active.view.dispatch(restyle(active.view.state, patch));
      return;
    }
    commit(
      mapElements(
        now,
        slide.id,
        boxes.map((b) => b.id),
        (e) => (e.kind === 'text' && legacyFontOf(e) === null ? styleBox(e, patch) : e),
      ),
      coalesce ? { coalesce } : {},
    );
    // The words being typed follow the box too.
    if (active) {
      const clear: TextPatch = {};
      for (const k of Object.keys(patch) as (keyof TextPatch)[]) clear[k] = undefined;
      if ('italic' in patch) clear.italic = patch.italic ? true : undefined;
      if ('underline' in patch) clear.underline = patch.underline ? true : undefined;
      if ('strike' in patch) clear.strike = patch.strike ? true : undefined;
      if ('letterSpacing' in patch)
        clear.letterSpacing = patch.letterSpacing === 0 ? undefined : patch.letterSpacing;
      active.view.dispatch(restyleAll(active.view.state, clear));
    }
  };
  /** A change to each box selected as a whole: alignment, place, line spacing. */
  const applyBox = (box: BoxPatch, coalesce?: string) => {
    const now = useEditor.getState().doc;
    if (!now || !slide || none) return;
    commit(
      mapElements(
        now,
        slide.id,
        boxes.map((b) => b.id),
        // A line spacing set here replaces a deck's own shrink of it (Session 58, PF-4b).
        (e) =>
          e.kind !== 'text'
            ? e
            : box.lineHeight === undefined
              ? formatTextBox(e, box)
              : withoutSourceFit(formatTextBox(e, box)),
      ),
      coalesce ? { coalesce } : {},
    );
    if (active) {
      const draft = formatEditedParagraphs(active.view.state, box);
      if (draft.docChanged) active.view.dispatch(draft);
    }
  };
  /** Bullets or numbering: the lines typed in (the selection's), or every line of each box selected. */
  const setList = (next: { mark: ListMark } | null) => {
    const now = useEditor.getState().doc;
    if (!now || !slide || none) return;
    if (active) {
      active.view.dispatch(listLines(active.view.state, next));
      active.view.focus();
      return;
    }
    commit(
      mapElements(
        now,
        slide.id,
        boxes.map((b) => b.id),
        (e) => (e.kind === 'text' && legacyFontOf(e) === null ? withLinesListed(e, 'all', next) : e),
      ),
    );
  };
  const shiftLevel = (by: 1 | -1) => {
    const now = useEditor.getState().doc;
    if (!now || !slide || none) return;
    if (active) {
      (by > 0 ? indentLine : outdentLine)(active.view.state, active.view.dispatch);
      active.view.focus();
      return;
    }
    commit(
      mapElements(
        now,
        slide.id,
        boxes.map((b) => b.id),
        (e) => (e.kind === 'text' ? shiftListLevel(e, by) : e),
      ),
    );
  };
  const bold = shown.weight >= 650;
  /** Bold off: the box's own weight when that is not bold, else regular (or the theme's, when it is not bold). */
  const plainWeight = () => {
    const boxWeight = s?.fontWeight ?? 400;
    if (words && boxWeight < 650) return undefined;
    const themeWeight = theme?.style.fontWeight ?? 400;
    return boxWeight < 650 ? boxWeight : themeWeight < 650 ? themeWeight : 400;
  };
  const step = (by: 1 | -1) => {
    const now = shown.size;
    const next =
      by > 0 ? SIZES.find((x) => x > now + 0.01) : [...SIZES].reverse().find((x) => x < now - 0.01);
    if (next !== undefined) apply({ size: next });
  };
  return {
    none,
    /** The first box chosen: what the tools show is its. */
    first,
    shown,
    allIndic,
    list,
    bullets,
    numbers,
    bold,
    apply,
    applyBox,
    setList,
    shiftLevel,
    step,
    setBold: () => apply({ weight: bold ? plainWeight() : 700 }),
  };
}

/** Whether every run of a box with words has a setting (false for a box without runs). */
function allRuns(
  el: TextElement | undefined,
  has: (r: NonNullable<TextElement['runs']>[number]) => boolean,
): boolean {
  const runs = el?.runs?.filter((r) => r.text.trim() !== '') ?? [];
  return runs.length > 0 && runs.every(has);
}

/** A box's first run with words. */
const firstRun = (el: TextElement | undefined) => el?.runs?.find((r) => r.text.trim() !== '');
