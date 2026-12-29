import type { IpcMainInvokeEvent } from 'electron';
import { IPC } from '../../../shared/bridge/ipc';
import { MEDIA_ID_PATTERN } from '../../../shared/video-and-sound/media';
import {
  preparedVideoRecipe,
  saveVideoEditSchema,
  type VideoEditResult,
  type VideoEditSnapshot,
} from '../../../shared/video-and-sound/video-edit';
import type { VideoEditsRepo } from '../../db/media/video-edits';
import type { SourceWrite } from '../../documents/source-write';
import { handle } from '../../ipc/handle';
import type { EditPoints } from './edit-points';

interface Deps {
  repo: Pick<VideoEditsRepo, 'sourceId' | 'read' | 'save'>;
  fromOperator(event: IpcMainInvokeEvent): boolean;
  available(mediaId: string): boolean;
  changed(edit: VideoEditSnapshot): void;
  write: SourceWrite;
  appendScenes?(mediaId: string, times: number[], save: () => VideoEditResult): VideoEditResult;
  markersChanged?(): void;
  /** The trim, kept as the video's start and end points (edit-points.ts). */
  points?: Pick<EditPoints, 'shown' | 'keep'>;
}
const refused: VideoEditResult = {
  ok: false,
  message: 'Choose a ready local video in the operator window, then open Edit video… again.',
};

/** A page can name only a library ID and validated recipe, never a source or destination path. */
export function registerEditVideoIpc(deps: Deps): void {
  /** An edit as its window shows it: with the trim the video plays between. */
  const shown = (edit: VideoEditSnapshot): VideoEditSnapshot =>
    deps.points
      ? { ...edit, recipe: { ...edit.recipe, trim: deps.points.shown(edit.mediaId, edit.recipe.trim) } }
      : edit;
  handle(IPC.media.videoEdit, (event, id): VideoEditResult => {
    if (!deps.fromOperator(event) || typeof id !== 'string' || !MEDIA_ID_PATTERN.test(id)) return refused;
    try {
      const source = deps.repo.sourceId(id);
      if (!deps.available(source)) return refused;
      const edit = deps.repo.read(source);
      if (edit?.readyMediaId && edit.readyMediaId !== source && !deps.available(edit.readyMediaId))
        return {
          ok: true,
          edit: {
            ...shown(edit),
            state: 'failed',
            readyMediaId: null,
            message:
              'The prepared video’s file is missing. Press Save to prepare the saved edits again; the original is kept.',
          },
        };
      return edit ? { ok: true, edit: shown(edit) } : refused;
    } catch {
      return {
        ok: false,
        message: 'The saved video edits could not be read. Restore a library backup or choose another video.',
      };
    }
  });
  handle(IPC.media.setVideoEdit, async (event, input): Promise<VideoEditResult> => {
    const parsed = saveVideoEditSchema.safeParse(input);
    if (!deps.fromOperator(event) || !parsed.success) return refused;
    try {
      const result = await deps.write(
        {
          signal: new AbortController().signal,
          allowed: () => deps.fromOperator(event) && deps.available(deps.repo.sourceId(parsed.data.mediaId)),
        },
        () => {
          const request = parsed.data;
          const source = deps.repo.sourceId(request.mediaId);
          const save = () =>
            deps.points
              ? deps.points.keep(source, request.recipe.trim, request.markers, () =>
                  deps.repo.save({ ...request, recipe: preparedVideoRecipe(request.recipe) }),
                )
              : deps.repo.save(request);
          if (!request.sceneMarkers?.length) return save();
          if (!deps.appendScenes)
            return {
              ok: false as const,
              message: 'The scene markers could not be saved. Keep this window open and try Save again.',
            };
          return deps.appendScenes(source, request.sceneMarkers, save);
        },
      );
      if (result.ok) {
        deps.changed(shown(result.edit));
        if (parsed.data.sceneMarkers?.length) deps.markersChanged?.();
        return { ok: true, edit: shown(result.edit) };
      }
      return result;
    } catch {
      return {
        ok: false,
        message:
          'The video edits could not be saved. Keep this window open and try Save again when the library is available.',
      };
    }
  });
}
