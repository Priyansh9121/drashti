import { asSaved } from '../../../shared/decks/as-saved';
import {
  canBeSaved,
  type EditDoc,
  type EditSlide,
  onlyChanged,
  type SlidesNow,
  slidesOf,
} from '../../../shared/decks/slide-edit';
import { closeSlideEditor, type EditStep, isDirty, useEditor } from './editor-store';
import { findSlide, mapSlide } from './ops';
import { named } from './slide-actions';
import { pauseTyping } from './words/TextBoxEditor';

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
  useEditor.setState({ saving: true, sent: s.doc, problem: null, conflict: null });
  const { library } = window.drashti;
  const { presentationId } = s.open;
  // Over somebody else's change all of it goes: what Main has is then not what was opened.
  let result = await library.saveSlides(
    presentationId,
    force ? s.doc : onlyChanged(s.doc, s.opened),
    s.stamp,
    force,
  );
  if (!result.ok && result.sendAll) result = await library.saveSlides(presentationId, s.doc, s.stamp, force);
  // Closed meanwhile (the changes thrown away), or other slides opened: the answer is not about what is here now.
  if (useEditor.getState().open !== s.open) return;
  if (!result.ok) {
    if (!result.changedElsewhere && (await saveTheOthers(s.doc, s.opened, force))) return;
    useEditor.setState(
      result.changedElsewhere
        ? { saving: false, conflict: { words: result.message, stay } }
        : { saving: false, problem: result.message },
    );
    return;
  }
  // What was changed while it saved keeps the window open: the library does not have it.
  if (stay || changedSince()) goOnFrom(s.doc, result.now);
  else closeSlideEditor();
}

const changedSince = (): boolean => {
  const { doc, sent, editing, typing, bringing } = useEditor.getState();
  return doc !== sent || bringing || (editing !== null && typing.undo > 0);
};

const withSlides = (doc: EditDoc, slides: readonly EditSlide[]): EditDoc =>
  slides.reduce((all, slide) => mapSlide(all, slide.id, () => slide), doc);

/**
 * What of the slides the library refuses goes back to what was saved of it, one step for Undo, and all the others are
 * saved: nobody's work waits for one page. The editor stays open to say which. False where that is not what was wrong.
 */
async function saveTheOthers(doc: EditDoc, opened: EditDoc | null, force: boolean): Promise<boolean> {
  const refused = slidesOf(doc).filter((slide) => !canBeSaved(slide));
  const which = refused.map(({ id }) => named(doc, [id])).join(', ');
  const back = refused.flatMap(({ id }) => (opened && findSlide(opened, id)) ?? []);
  if (!which || back.some((slide) => !canBeSaved(slide))) return false;
  if (back.length < refused.length) {
    const problem = `Nothing is saved yet: ${which} cannot be saved. Delete it, then save again.`;
    useEditor.setState({ saving: false, problem });
    return true;
  }
  useEditor.setState((s) => {
    const now = s.doc ?? doc;
    const past = [...s.past, now];
    return {
      saving: false,
      doc: withSlides(now, back),
      past,
      future: [],
      coalesce: null,
      selection: [],
      editing: null,
    };
  });
  await saveSlides({ force, stay: true });
  const s = useEditor.getState();
  if (!s.doc || s.problem !== null) return true;
  const [its, it] = refused.length === 1 ? ['its', 'it is as it was'] : ['their', 'they are as they were'];
  const words = `${which.charAt(0).toUpperCase()}${which.slice(1)} could not be saved with ${its} last changes, so ${it} before. Undo brings them back.`;
  // Not saved after all: asked with that question, for Save anyway saves without them.
  if (s.conflict) useEditor.setState({ conflict: { ...s.conflict, words: `${words} ${s.conflict.words}` } });
  else useEditor.setState({ problem: words });
  return true;
}

/**
 * The same slides, saved: everything stays where it is, its Undo too, and what was changed meanwhile is a change to
 * save.
 */
function goOnFrom(saved: EditDoc, now: SlidesNow): void {
  const names = new Map(now.ids);
  const name = (id: string) => names.get(id) ?? id;
  const { editing, slideId } = useEditor.getState();
  const typeOn = (editing && names.has(editing)) || (slideId && names.has(slideId)) ? pauseTyping() : null;
  const s = useEditor.getState();
  const settled = asSaved(now);
  const steps = (all: EditStep[]) => all.map((step) => ('outside' in step ? step : settled(step)));
  // A page linked to its file stays so once it is saved: Undo goes back no further than that.
  const pages = new Set(slidesOf(saved).flatMap(({ id, documentPage }) => (documentPage ? [id] : [])));
  const linking = s.past.findLastIndex(
    (step) =>
      !('outside' in step) && slidesOf(step).some(({ id, documentPage }) => !documentPage && pages.has(id)),
  );
  const doc = settled(s.doc ?? saved);
  const shown = s.slideId && name(s.slideId);
  const things = new Set(findSlide(doc, shown)?.elements.map((el) => el.id));
  useEditor.setState({
    saving: false,
    doc,
    opened: settled(s.sent ?? saved),
    stamp: now.stamp,
    look: now.look,
    slideId: shown,
    masterReturnId: s.masterReturnId && name(s.masterReturnId),
    chosenSlides: s.chosenSlides.map(name),
    selection: s.selection.map(name).filter((id) => things.has(id)),
    made: s.made.map(name),
    past: steps(s.past.slice(linking + 1)),
    future: steps(s.future),
    gesture: s.gesture && settled(s.gesture),
    coalesce: null,
  });
  typeOn?.(name);
}
