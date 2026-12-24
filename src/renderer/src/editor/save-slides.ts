import { type EditDoc, slidesOf } from '../../../shared/slide-edit';
import { closeSlideEditor, type EditStep, isDirty, readSlides, useEditor } from './editor-store';
import { findSlide } from './ops';
import { newNames, renamed } from './saved-names';
import { pauseTyping } from './TextBoxEditor';

export interface Saving {
  /** Over a change made somewhere else since the slides were opened. */
  force?: boolean;
  /** Go on with the slides here; else the editor closes. */
  stay?: boolean;
}

/** Save the changes as one change for the operator window's Undo (main tells it: Session 55, Part 17a). */
export async function saveSlides({ force = false, stay = false }: Saving = {}): Promise<void> {
  const s = useEditor.getState();
  if (s.sourceConversion) return;
  if (!s.open || !s.doc || s.saving) return;
  if (!isDirty(s)) {
    if (!stay) closeSlideEditor();
    return;
  }
  useEditor.setState({ saving: true, problem: null, conflict: null });
  const result = await window.drashti.library.saveSlides(s.open.presentationId, s.doc, s.stamp, force);
  if (!result.ok) {
    useEditor.setState(
      result.changedElsewhere
        ? { saving: false, conflict: { words: result.message, stay } }
        : { saving: false, problem: result.message },
    );
    return;
  }
  if (stay) await goOnFrom(s.doc);
  else closeSlideEditor();
}

/**
 * The same slides, saved: read again quietly for the ids and the mark of this save, everything staying where it is, and
 * what was changed meanwhile a change to save. The pages of a file come as they are read anew, their objects with them,
 * so their Undo begins again; everything else keeps its own.
 */
async function goOnFrom(saved: EditDoc): Promise<void> {
  await readSlides(saved.presentationId, useEditor.getState().slideId, (read) => {
    const names = newNames(saved, read.doc);
    const name = (id: string) => names.get(id) ?? id;
    const { editing, slideId } = useEditor.getState();
    const typeOn = (editing && names.has(editing)) || (slideId && names.has(slideId)) ? pauseTyping() : null;
    const s = useEditor.getState();
    const own = !read.preparingSource && !slidesOf(read.doc).some((slide) => slide.documentPage);
    const opened = own ? renamed(saved, names) : read.doc;
    const steps = (all: EditStep[]) =>
      own ? all.map((step) => ('outside' in step ? step : renamed(step, names))) : [];
    const doc = s.doc === saved || !s.doc ? opened : renamed(s.doc, names);
    const shown = s.slideId && name(s.slideId);
    const things = new Set(findSlide(doc, shown)?.elements.map((el) => el.id));
    useEditor.setState({
      saving: false,
      doc,
      opened,
      stamp: read.stamp,
      look: read.look,
      unreadable: read.unreadable,
      sourceIssues: read.sourceIssues ?? [],
      preparingSource: new Set(read.preparingSource),
      slideId: shown,
      masterReturnId: s.masterReturnId && name(s.masterReturnId),
      chosenSlides: s.chosenSlides.map(name),
      selection: s.selection.map(name).filter((id) => things.has(id)),
      made: s.made.map(name),
      past: steps(s.past),
      future: steps(s.future),
      gesture: s.gesture && renamed(s.gesture, names),
      coalesce: null,
    });
    typeOn?.(name);
  });
}
