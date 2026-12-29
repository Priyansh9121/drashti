import { create } from 'zustand';
import type { RowTrimView } from '../../../../shared/video-and-sound/trim';

export interface EditVideoFile {
  id: string;
  name: string;
}

/** Edit video…: the video it is open on, and the playlist row whose trim it is (null: from Media, for every place). */
export const useEditVideo = create<{ file: EditVideoFile | null; row: RowTrimView | null }>(() => ({
  file: null,
  row: null,
}));
export const openEditVideo = ({ id, name }: EditVideoFile, row: RowTrimView | null = null) =>
  useEditVideo.setState({ file: { id, name }, row });
export const closeEditVideo = () => useEditVideo.setState({ file: null, row: null });
