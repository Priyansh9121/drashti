import { importSucceeded30, runWork30 } from '../operator/start/operator-work';
import { create } from 'zustand';
import type { Wallpaper, WallpaperResult, WallpapersView } from '../../../shared/wallpapers/wallpapers';
import { refusedWords } from '../../../shared/wallpapers/wallpapers';
import { askRenameWithUndo } from '../files/rename-in-window';
import { useConvert } from '../library/videos/convert-store';
import { copyFor } from '../library/videos/converting';
import { importPaths } from '../library/import/import-store';
import { showImportNotice } from '../library/import/import-notices';
import { atOnce, backIn } from '../library/undo/at-once';
import { changesMade, inParts, pushRemoval, type UndoAnswer } from '../library/undo/undo';
import { useNotice } from '../operator/actions';
import { drawQuotes } from './quote-pictures';

/*
 * The wallpapers in the operator window (Session 55, Part 6; their place in the Playlists panel:
 * WallpapersPanel.tsx): the library's, as the main process says them, and what the window does with them. Files
 * dropped from the Finder or Explorer, or picked with Import…, are imported as any import is and each becomes a
 * wallpaper (or, dropped on one, more pictures for it); anything not a picture is said, with why. Choosing,
 * renaming, deleting (Undo) and editing a wallpaper's pictures and timing are the main process's; each change can be
 * undone from the undo bar. The idle rotation's quotes still to be drawn as pictures are drawn here (quote-pictures.ts).
 */

export const useWallpapers = create<{
  initialReadSettled: boolean;
  view: WallpapersView | null;
  /** The wallpaper whose pictures and timing are being changed, or null. */
  editing: string | null;
  /** The chosen one, asked about before it is deleted (it is on the screens whenever nothing is up). */
  asking: { id: string; name: string } | null;
}>(() => ({ view: null, initialReadSettled: false, editing: null, asking: null }));

const api = () => window.drashti.wallpapers;

/** The wallpapers as Main has them, and laid over them what is on its way there (library/undo/at-once.ts). */
const views = atOnce<WallpapersView | null>(
  () => useWallpapers.getState().view,
  (view) => {
    useWallpapers.setState({ view });
  },
);

function shown(view: WallpapersView): void {
  views.told(view);
  useWallpapers.setState((s) => ({
    initialReadSettled: true,
    // One deleted elsewhere (or by Undo) is no longer edited or asked about.
    editing: s.editing !== null && view.wallpapers.some((w) => w.id === s.editing) ? s.editing : null,
  }));
  if (view.quotesToDraw) void drawQuotes(view.quotesToDraw);
}

let watching = false;

/** Follow the wallpapers from the main process (once for the window). */
export function watchWallpapers(): void {
  if (watching) return;
  watching = true;
  api().onChanged(shown);
  void api()
    .view()
    .then(shown)
    .catch(() => useWallpapers.setState({ initialReadSettled: true }));
}

/** A change that failed says why, in the window's notice line; true when it worked. */
function settled(result: WallpaperResult): result is { ok: true; ids: string[] } {
  if (!result.ok) useNotice.setState({ text: result.message });
  return result.ok;
}

const wallpaperOf = (id: string): Wallpaper | undefined =>
  useWallpapers.getState().view?.wallpapers.find((w) => w.id === id);

/** Pictures in the library as wallpapers (one each), or into one (`into`), with Undo. */
export async function addWallpapers(
  mediaIds: readonly string[],
  into: string | null = null,
  since?: number,
): Promise<boolean> {
  if (mediaIds.length === 0) return false;
  const before = into === null ? null : (wallpaperOf(into)?.pictures.map((p) => p.mediaId) ?? null);
  const result = await api().add([...mediaIds], into);
  if (!settled(result)) return false;
  if (into !== null && before !== null) {
    const name = wallpaperOf(into)?.name ?? 'the wallpaper';
    const text = `Added ${String(mediaIds.length)} picture${mediaIds.length === 1 ? '' : 's'} to “${name}”`;
    pushRemoval({ text, restore: () => api().setPictures(into, before) }, since);
    return true;
  }
  const names = result.ids.map((id) => wallpaperOf(id)?.name ?? '');
  const text =
    result.ids.length === 1
      ? `Added the wallpaper “${names[0] ?? ''}”`
      : `Added ${String(result.ids.length)} wallpapers`;
  pushRemoval({ text, restore: inParts(result.ids.map((id) => () => api().remove(id))) }, since);
  return true;
}

/**
 * Files from the computer (dropped, or picked with Import…): the pictures imported as any import is, then each a
 * wallpaper (or into `into`); anything else is said, with why, in the window's notice line.
 */
export async function addWallpaperFiles(
  paths: readonly string[],
  into: string | null = null,
): Promise<boolean> {
  if (paths.length === 0) return false;
  const since = changesMade();
  const sorted = await api().sortFiles([...paths]);
  for (const refused of sorted.refused) {
    const message = refusedWords([refused]);
    if (message !== null) showImportNotice(message);
  }
  const placement = { succeeded: false };
  const imported = await importPaths(
    sorted.pictures,
    undefined,
    async (made) => {
      const jobs = useConvert.getState().jobs;
      const ids = made.flatMap((item) => (item.kind === 'media' ? [copyFor(item.mediaId, jobs)] : []));
      placement.succeeded = await addWallpapers(ids, into, since);
    },
    undefined,
    true,
  );
  return placement.succeeded && sorted.refused.length === 0 && importSucceeded30(imported);
}

/** Import…: the system's dialog for pictures. */
export async function importWallpapers(
  into: string | null = null,
  scope = 'wallpaper-import',
): Promise<void> {
  const paths = await api().pickFiles();
  if (paths.length === 0) return;
  await runWork30(
    scope,
    () => addWallpaperFiles(paths, into),
    (success) => success,
  );
}

/** Choose one (null: none, so the screens show black with nothing up). */
export async function chooseWallpaper(id: string | null): Promise<void> {
  settled(await api().choose(id));
}

/**
 * A picture in the library made the wallpaper in use (Make a background's Use it); one Undo takes both back. One that
 * is a wallpaper already is only chosen.
 */
export async function putUpAsWallpaper(mediaId: string): Promise<void> {
  const view = useWallpapers.getState().view;
  const before = view?.chosenId ?? null;
  const already = view?.wallpapers.find((w) => w.pictures.length === 1 && w.pictures[0]?.mediaId === mediaId);
  const added = already ? null : await api().add([mediaId], null);
  const id = already?.id ?? (added && settled(added) ? added.ids[0] : undefined);
  if (id === undefined || id === before) return;
  await chooseWallpaper(id);
  pushRemoval({
    text: `“${wallpaperOf(id)?.name ?? 'The background'}” is the wallpaper`,
    restore: inParts([() => api().choose(before), ...(already ? [] : [() => api().remove(id)])]),
  });
}

/** Rename one (asked, with Undo, as a file's: Session 58, X3). */
export function renameWallpaper(wallpaper: Wallpaper): void {
  askRenameWithUndo('the wallpaper', wallpaper.name, (to) => api().rename(wallpaper.id, to));
}

/** Delete one, with Undo: the chosen one is asked about first (it is on the screens whenever nothing is up). */
export function requestDeleteWallpaper(wallpaper: Wallpaper): void {
  if (useWallpapers.getState().view?.chosenId === wallpaper.id)
    useWallpapers.setState({ asking: { id: wallpaper.id, name: wallpaper.name } });
  else void deleteWallpaper(wallpaper.id, wallpaper.name);
}

export async function deleteWallpaper(id: string, name: string): Promise<void> {
  const { view } = useWallpapers.getState();
  useWallpapers.setState({ asking: null });
  // The one in use is on the screens whenever nothing is up: only Main's word takes it out of the list.
  const waits = view?.chosenId === id;
  let gone = false;
  await views.change(
    (now) => (now && !waits ? { ...now, wallpapers: now.wallpapers.filter((w) => w.id !== id) } : now),
    async () => {
      const result = await api().remove(id);
      gone = result.ok;
      return result;
    },
    {
      refused: (text) => {
        useNotice.setState({ text });
      },
      undo: {
        text: `Deleted the wallpaper “${name}”`,
        restore: () =>
          views.change(
            (now) =>
              now && { ...now, wallpapers: backIn(view?.wallpapers ?? [], new Set([id]))(now.wallpapers) },
            // In its turn: by then Main has said whether it is gone.
            async (): Promise<UndoAnswer> => (gone ? api().restore(id) : { ok: true }),
          ).answer,
      },
    },
  ).answer;
}

/** Its pictures in this order, and its timing, as the editor leaves them (one Undo for the change). */
export async function saveWallpaper(
  id: string,
  pictures: readonly string[],
  timing: { secondsEach: number; fadeMs: number },
): Promise<boolean> {
  const was = wallpaperOf(id);
  if (!was) return false;
  const before = was.pictures.map((p) => p.mediaId);
  const samePictures = before.length === pictures.length && before.every((p, i) => p === pictures[i]);
  const sameTiming = was.secondsEach === timing.secondsEach && was.fadeMs === timing.fadeMs;
  if (samePictures && sameTiming) return true;
  if (!samePictures && !settled(await api().setPictures(id, [...pictures]))) return false;
  if (!sameTiming && !settled(await api().setTiming(id, timing))) return false;
  pushRemoval({
    text: `Changed the wallpaper “${was.name}”`,
    restore: inParts([
      ...(samePictures ? [] : [() => api().setPictures(id, before)]),
      ...(sameTiming
        ? []
        : [() => api().setTiming(id, { secondsEach: was.secondsEach, fadeMs: was.fadeMs })]),
    ]),
  });
  return true;
}
