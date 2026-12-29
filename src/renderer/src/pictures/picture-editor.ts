import { create } from 'zustand';
import type { OnSlide } from '../../../shared/slides/picture-on-slide';
import { addFileMenuItems } from '../files/file-menu';
import { useNotice } from '../operator/actions';
import { savePictureItems } from './save-picture';

/* What opens the Picture editor, and Save picture… beside it: the editor itself comes late (operator/LazyDialogs.tsx). */
export const usePictureEditor = create<{ media: { id: string; name: string } | null }>(() => ({
  media: null,
}));

export function openPictureEditor(media: { id: string; name: string }): void {
  usePictureEditor.setState({ media });
}

export const closePictureEditor = () => {
  usePictureEditor.setState({ media: null });
};

/** Save picture… (Session 55, Part 5): the main process asks where; a notice says where it went, or why not. */
async function savePictureOf(mediaId: string, name: string, onSlide?: OnSlide): Promise<void> {
  const result = await (onSlide
    ? window.drashti.media.savePicture(mediaId, name, onSlide)
    : window.drashti.media.savePicture(mediaId, name));
  if (result.ok) {
    const file = result.path.split(/[\\/]/u).at(-1) ?? result.path;
    useNotice.setState({ text: `Saved the picture as “${file}”.` });
  } else if (!('cancelled' in result)) useNotice.setState({ text: result.message });
}

/** Save picture… in the one right-click menu, while the operator window is open (Session 55, Part 5). */
export const addSavePictureToMenu = () =>
  addFileMenuItems(
    (target) =>
      savePictureItems(target, (mediaId, name, onSlide) => {
        void savePictureOf(mediaId, name, onSlide);
      }),
    { at: 'more' },
  );
