import { slideCanvas } from '../../../../shared/pdf/document-page';
import type { SlideElement } from '../../../../shared/slides/model';
import type { EditDoc, EditSlide } from '../../../../shared/decks/slide-edit';
import { lineUpElements, spaceElements } from '../tools/arrange-ops';
import { copyElements, pasteElements } from '../words/clipboard';
import { commit, sayDone, useEditor } from '../editor-store';
import { type Alignment, boundsOf, centerOf, unionOf } from './geometry';
import type { Arrange } from '../ops';
import {
  arrange,
  deleteElements,
  duplicateElements,
  findSlide,
  mapElements,
  rotateElements,
  slideWord,
} from '../ops';
import { finishTextEditing } from '../words/TextBoxEditor';

/*
 * What is done to the things chosen on the slide, the same from the tools always in sight, the Arrange group, the
 * right-click menu, the side panel and the keys: one step for Undo each, and said in a line.
 */

/** What is chosen, in words: "The words", "The picture", "3 things". */
export function chosenName(elements: readonly SlideElement[]): string {
  const [only] = elements;
  if (!only || elements.length > 1) return `${String(elements.length)} things`;
  if (only.kind === 'text') return only.tableCell ? 'The table’s square' : 'The words';
  return { image: 'The picture', video: 'The video', shape: 'The shape', timer: 'The timer' }[only.kind];
}

/** The same as they are pointed at: "these words", "this picture", "these 3 things". */
export const theseNames = (elements: readonly SlideElement[]): string =>
  chosenName(elements)
    .replace(/^The words/u, 'these words')
    .replace(/^The /u, 'this ')
    .replace(/^\d/u, 'these $&');

function act(
  change: (
    doc: EditDoc,
    slide: EditSlide,
    ids: readonly string[],
  ) => { doc: EditDoc; select?: string[] } | null,
  said: (name: string, word: 'slide' | 'page') => string,
): void {
  finishTextEditing();
  const { doc, slideId, selection } = useEditor.getState();
  const slide = doc ? findSlide(doc, slideId) : undefined;
  if (!doc || !slide || selection.length === 0) return;
  const done = change(doc, slide, selection);
  if (!done) return;
  commit(done.doc, done.select ? { select: done.select } : {});
  if (useEditor.getState().doc !== doc)
    sayDone(said(chosenName(slide.elements.filter((e) => selection.includes(e.id))), slideWord(doc)));
}

export function copySelectedObjects(cut = false): void {
  const { doc, slideId, selection, editing } = useEditor.getState();
  if (!doc || !slideId || editing || copyElements(doc, slideId, selection) === 0) return;
  if (cut)
    act(
      (d, slide, ids) => ({ doc: deleteElements(d, slide.id, ids), select: [] }),
      (name) => `${name} cut. Paste puts it on any slide.`,
    );
  else sayDone('Copied. Paste puts it on any slide.');
}

export function pasteSelectedObjects(inPlace = false): void {
  const { doc, slideId, editing } = useEditor.getState();
  if (!doc || !slideId || editing) return;
  const pasted = pasteElements(doc, slideId, { inPlace });
  if (pasted) commit(pasted.doc, { select: pasted.ids });
}

export function duplicateSelectedObjects(): void {
  act(
    (doc, slide, ids) => {
      const copy = duplicateElements(doc, slide.id, ids);
      return { doc: copy.doc, select: copy.ids };
    },
    (name) => `${name} copied. Drag the copy where you want it.`,
  );
}

export function deleteSelectedObjects(): void {
  act(
    (doc, slide, ids) => ({ doc: deleteElements(doc, slide.id, ids), select: [] }),
    (name) => `${name} deleted.`,
  );
}

const ORDER_SAID: Record<Arrange, string> = {
  front: 'in front of everything',
  forward: 'one step nearer the front',
  backward: 'one step further back',
  back: 'behind everything',
};
export function orderSelected(how: Arrange): void {
  act(
    (doc, slide, ids) => ({ doc: arrange(doc, slide.id, ids, how) }),
    (name) => `${name}: ${ORDER_SAID[how]}.`,
  );
}

export function alignSelected(...how: Alignment[]): void {
  act(
    (doc, slide, ids) => ({ doc: how.reduce((d, one) => lineUpElements(d, slide.id, ids, one), doc) }),
    (name, word) => (how.length > 1 ? `${name}: in the middle of the ${word}.` : `${name}: lined up.`),
  );
}

export function spaceSelected(axis: 'x' | 'y'): void {
  act(
    (doc, slide, ids) => ({ doc: spaceElements(doc, slide.id, ids, axis) }),
    (name) => `${name}: spaced out evenly.`,
  );
}

export function turnSelected(degrees: number): void {
  act(
    (doc, slide, ids) => {
      const box = unionOf(slide.elements.filter((e) => ids.includes(e.id)).map(boundsOf));
      return box && { doc: rotateElements(doc, slide.id, ids, centerOf(box), degrees) };
    },
    (name) => `${name} turned.`,
  );
}

/** A picture or video as large as the slide, behind the words: what a picture is most often put in for. */
export function fillSlideWithSelected(): void {
  act(
    (doc, slide, ids) => {
      const { width, height } = slideCanvas(slide, doc);
      const filled = mapElements(doc, slide.id, ids, (el) => {
        if (el.kind !== 'image' && el.kind !== 'video') return el;
        const { rotation: _turn, ...rest } = el;
        return { ...rest, fit: 'fill' as const, frame: { x: 0, y: 0, width, height } };
      });
      return { doc: arrange(filled, slide.id, ids, 'back') };
    },
    (name, word) => `${name} fills the ${word}, behind the words.`,
  );
}
