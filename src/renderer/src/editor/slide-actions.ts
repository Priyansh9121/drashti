import type { EditDoc } from '../../../shared/slide-edit';
import { slidesOf } from '../../../shared/slide-edit';
import { plural } from '../ui/text';
import { chooseSlides, setChosenSlides, slidesToActOn } from './chosen-slides';
import { commit, currentLook, sayDone, showSlide, tell, useEditor } from './editor-store';
import {
  addSlideAfter,
  copySlides,
  findSlide,
  joinSlides,
  mapSlide,
  moveSlidesBy,
  newSlide,
  takeOutSlides,
} from './ops';
import { finishTextEditing } from './TextBoxEditor';

/*
 * What is done to slides (alpha.31), the same from the slide list's buttons, its menu, its keys and the Slides tools: to
 * the slides chosen, or else the one shown; one step for Undo each, and said in a line.
 */

interface Done {
  doc: EditDoc;
  said: string;
  show?: string;
  chosen?: readonly string[];
}

export function actOnSlides(
  act: (doc: EditDoc, ids: readonly string[]) => Done | null,
  these?: readonly string[],
): void {
  finishTextEditing();
  const s = useEditor.getState();
  const { doc } = s;
  const ids = these ?? slidesToActOn(s);
  const done = doc && ids.length > 0 ? act(doc, ids) : null;
  if (!done) return;
  commit(done.doc, { select: [] });
  // Refused (a page still being prepared says so itself), or nothing changed.
  if (useEditor.getState().doc === doc) return;
  if (done.show) showSlide(done.show);
  if (done.chosen) setChosenSlides(done.chosen);
  sayDone(done.said.charAt(0).toUpperCase() + done.said.slice(1));
}

/** What people call what is in the list: the pages of a PDF, else slides (a page put among slides is one of them). */
export function slideWord(doc: EditDoc | null): 'slide' | 'page' {
  const all = doc ? slidesOf(doc) : [];
  return all.filter((s) => s.documentPage?.ext === 'pdf').length * 2 > all.length ? 'page' : 'slide';
}

/** A slide by its number, or how many: "slide 4", "3 slides". */
export function named(doc: EditDoc, ids: readonly string[]): string {
  const word = slideWord(doc);
  const at = slidesOf(doc).findIndex((s) => s.id === ids[0]);
  return ids.length === 1 ? `${word} ${String(at + 1)}` : plural(ids.length, word);
}

export function addNewSlide(): void {
  actOnSlides((doc, ids) => {
    const look = currentLook();
    const last = ids.at(-1) ?? '';
    const made = newSlide(look && doc.master ? { ...look, background: null } : look, findSlide(doc, last));
    const next = addSlideAfter(doc, last, made);
    return { doc: next, show: made.id, said: `${named(next, [made.id])} is new.` };
  });
}

export function copyChosenSlides(): void {
  actOnSlides((doc, ids) => {
    const { doc: next, ids: made } = copySlides(doc, ids);
    const said =
      made.length === 1
        ? `${named(doc, ids)} copied: the copy is ${named(next, made)}.`
        : `${named(doc, ids)} copied, after the last of them.`;
    return { doc: next, show: made[0], chosen: made.length > 1 ? made : [], said };
  });
}

/** Slides made one: the chosen ones, or the one shown and the one after it. */
export function joinTheseSlides(these: readonly string[]): void {
  actOnSlides((doc, ids) => {
    const next = joinSlides(doc, ids);
    return {
      doc: next,
      show: ids[0],
      said: `${named(doc, ids)} are now one: ${named(next, ids.slice(0, 1))}.`,
    };
  }, these);
  chooseSlides(false);
}

export function moveChosenSlides(step: -1 | 1): void {
  actOnSlides((doc, ids) => movedSlides(doc, moveSlidesBy(doc, ids, step), ids));
}

/** Slides moved, said by where the one now is. */
export function movedSlides(before: EditDoc, after: EditDoc, ids: readonly string[]): Done {
  const said =
    ids.length === 1 ? `${named(before, ids)} is now ${named(after, ids)}.` : `${named(before, ids)} moved.`;
  return { doc: after, said };
}

export function deleteSlides(these?: readonly string[]): void {
  actOnSlides((doc, ids) => {
    const left = takeOutSlides(doc, ids);
    if (!left) {
      tell(`A presentation keeps at least one ${slideWord(doc)}. Add another before you delete these.`);
      return null;
    }
    return { ...left, said: `${named(doc, ids)} deleted.` };
  }, these);
  chooseSlides(false);
}
export const deleteChosenSlides = (): void => deleteSlides();

/** Hidden in the show, or shown again: all as the first of them is not now. */
export function hideChosenSlides(): void {
  actOnSlides((doc, ids) => {
    const enabled = !findSlide(doc, ids[0] ?? null)?.enabled;
    const next = ids.reduce((d, id) => mapSlide(d, id, (s) => ({ ...s, enabled })), doc);
    return {
      doc: next,
      said: `${named(doc, ids)} ${enabled ? 'shown in the show again' : 'hidden: the show goes past'}.`,
    };
  });
}
