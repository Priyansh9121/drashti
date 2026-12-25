import { useEffect, useState } from 'react';
import { type EditDoc, type EditSlidesResult, onlyChanged } from '../../../../shared/decks/slide-edit';
import { openSlideEditor } from '../../editor/open-editor';
import { SlideChanges } from '../../editor/tools/SlideChanges';
import { useNotice } from '../../operator/notices/notice-store';
import { selectPresentation, useLibrary } from './library-store';
import { pushRemoval } from '../undo/undo';

/** The slides as the library has them now; null when it has not, or the slide editor has them: it is brought forward. */
async function slidesHere(id: string, name: string): Promise<Extract<EditSlidesResult, { ok: true }> | null> {
  const now = await window.drashti.library.slidesForEdit(id, { stored: true });
  if (now.ok && !now.inEditor) return now;
  if (now.ok) await openSlideEditor(id, name);
  useNotice.setState({
    text: now.ok ? `“${name}” is open in Edit slides. Press Slide changes… there.` : now.message,
  });
  return null;
}

/**
 * Slide changes from the main window, for all the slides of the presentation open there: saved at once, as one change
 * for Undo. Nothing on the screens changes by it: it plays from the next Next.
 */
export function SlideChangesInLibrary({
  presentationId,
  name,
  onClose,
}: {
  presentationId: string;
  name: string;
  onClose: () => void;
}) {
  const [doc, setDoc] = useState<EditDoc | null>(null);
  useEffect(() => {
    let gone = false;
    void slidesHere(presentationId, name)
      .catch(() => {
        useNotice.setState({ text: 'The slides could not be read. Press Slide changes… again.' });
        return null;
      })
      .then((now) => {
        if (gone) return;
        if (now) setDoc(now.doc);
        else onClose();
      });
    return () => {
      gone = true;
    };
    // As it is opened: what the slides are by the choice is read then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const save = async (change: (doc: EditDoc) => EditDoc, said: string) => {
    const now = await slidesHere(presentationId, name);
    const next = now && change(now.doc);
    if (!next || next === now.doc) return;
    const saved = await window.drashti.library.saveSlides(
      presentationId,
      onlyChanged(next, now.doc),
      now.stamp,
      false,
    );
    if (saved.ok)
      pushRemoval({
        text: `${said} of “${name}”`,
        again: true,
        restore: async () => {
          const back = await window.drashti.library.restoreRevision(saved.revisionId);
          if (back.ok && useLibrary.getState().selectedId === presentationId)
            await selectPresentation(presentationId);
          return back;
        },
      });
    else useNotice.setState({ text: saved.message });
  };
  return (
    doc && (
      <SlideChanges
        doc={doc}
        onChange={(change, said) => {
          save(change, said).catch(() => {
            useNotice.setState({ text: 'The slide changes could not be saved. Try again.' });
          });
        }}
        onClose={onClose}
      />
    )
  );
}
