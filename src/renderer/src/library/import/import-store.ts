import { importSucceeded30, progressWork30, runWork30 } from '../../operator/start/operator-work';
import { create } from 'zustand';
import type {
  AutomaticImportNotice,
  ComingMedia,
  ImportOptions,
  ImportProgress,
  ImportReport,
  ImportResult,
  ImportRunSummary,
} from '../../../../shared/library/import';
import type { RemoveResult } from '../../../../shared/library/library';
import { itemsMadeBy } from '../../../../shared/playlists/import-items';
import { onRowsGiven } from './coming-store';
import type { NewItem } from '../../../../shared/playlists/playlists';
import type { UsedIn } from '../../../../shared/video-and-sound/media-removal';
import { getCurrentEngineState } from '../../engine/engine-store';
import { somethingLive } from '../../engine/something-live';
import { useNotice } from '../../operator/actions';
import { leaveToday } from '../../operator/today/today-store';
import { openImportDestination, usePlaylists } from '../../playlists/panel/playlist-store';
import { showImportFailures, showImportNotice, showRefusedImports } from './import-notices';
import type { ShownItem } from '../list/library-store';
import {
  chooseNothing,
  clickPresentation,
  leaveItem,
  listedPresentations,
  loadLibrary,
  selectPresentation,
  showItem,
  useLibrary,
} from '../list/library-store';
import { backIn } from '../undo/at-once';
import { describeSome } from '../undo/undo';
import { dustAway31, gatherBack31 } from '../../motion/showpieces/dust';
import { burst31 } from '../../motion/showpieces/burst';
import { flownSince31, takeOff31 } from '../../motion/cards/fly';

/*
 * Imports, their reports, and removing presentations with Undo, as the
 * operator window sees them.
 */

interface Removal {
  ids: string[];
  names: string[];
}

/** A presentation's card in a playlist, as the middle shows it. */
type PresentationCard = ShownItem & { kind: 'presentation' };

interface ImportView {
  /** Runs going or waiting, by run id, in the order they started. */
  runs: Record<string, ImportProgress>;
  /** The last run this window started, once it ended. */
  finished: ImportRunSummary | null;
  /**
   * Presentations waiting for the operator to confirm removing them; `closes` when it was asked from the middle
   * (Session 50: Delete… in the menu of the presentation open there), which then shows nothing chosen;
   * `fromItem`, the playlist's card the middle showed it as (Session 51), for Undo to show again.
   */
  confirmRemove:
    | (Removal & {
        live: boolean;
        closes?: boolean;
        fromItem?: PresentationCard;
        /** The playlists that hold them (Session 55, Part 14): the question says which. */
        playlists?: UsedIn;
      })
    | null;
}

export const useImports = create<ImportView>(() => ({
  runs: {},
  finished: null,
  confirmRemove: null,
}));

let watching = false;

const withoutRun = (runs: Record<string, ImportProgress>, runId: string) =>
  Object.fromEntries(Object.entries(runs).filter(([id]) => id !== runId));

/** Told what part of an import's files is done; undefined while that says nothing (being found, or only one). */
type ImportShare = (share: number | undefined) => void;
/** This window's imports not heard of yet: the main process takes them, and says "queued", in the order asked. */
const asked: { share?: ImportShare }[] = [];
/** Who is told of each run that has been heard of. */
const shares = new Map<string, ImportShare>();

/** The files done, as they are: the button that asked for the run fills with them (importFromButton31). */
function tellShare({ runId, phase, done, total }: ImportProgress): void {
  if (phase === 'queued' && !(runId in useImports.getState().runs)) {
    const share = asked.shift()?.share;
    if (share) shares.set(runId, share);
  }
  const counted = total > 1 && (phase === 'importing' || phase === 'finished');
  shares.get(runId)?.(counted ? done / total : undefined);
  if (phase === 'finished') shares.delete(runId);
}

/** Follow import progress from the main process. */
export function watchImports(): void {
  if (watching) return;
  watching = true;
  window.drashti.library.onImportProgress((progress) => {
    tellShare(progress);
    useImports.setState((s) => ({
      runs:
        progress.phase === 'finished'
          ? withoutRun(s.runs, progress.runId)
          : { ...s.runs, [progress.runId]: progress },
    }));
  });
  window.drashti.library.onAutomaticImportNotice(showAutomaticImportNotice);
  void window.drashti.library
    .takeAutomaticImportNotices()
    .then((notices) => notices.forEach(showAutomaticImportNotice))
    .catch(() => undefined);
}

function showAutomaticImportNotice(notice: AutomaticImportNotice): void {
  if ('refused' in notice) {
    showRefusedImports(notice.refused);
    return;
  }
  void window.drashti.library
    .getImportReport(notice.runId)
    .then((report) => {
      if (report) showImportFailures(report, undefined, relinkMedia);
    })
    .catch(() => undefined);
}

/** Where an import's items go; `before`: a file of it that came earlier, whose place they come before. */
export type ImportDestination = (items: NewItem[], before?: string) => Promise<void>;

function finishedRun(run: ImportRunSummary): void {
  useImports.setState((s) => ({ finished: run, runs: withoutRun(s.runs, run.id) }));
}

/**
 * The one presentation an import brought is opened, as a finished New… is, so its first press is not on the slides
 * that were there before. Never with anything live, a playlist open, or something else chosen since (`before`).
 */
async function openBrought(items: ImportReport['items'], before: string | null): Promise<void> {
  const made = new Set(items.flatMap(({ target }) => (target?.kind === 'presentation' ? [target.id] : [])));
  const [id] = made;
  const state = getCurrentEngineState();
  if (!id || made.size > 1 || !state || somethingLive(state.layers)) return;
  const { selectedId } = useLibrary.getState();
  if (usePlaylists.getState().openId !== null || (selectedId !== before && selectedId !== id)) return;
  await loadLibrary();
  leaveToday();
  clickPresentation(id, { toggle: false, range: false });
}

/** Import dropped or picked files and add their playlist items at the destination captured at the start. */
export function importPaths(
  paths: string[],
  options?: ImportOptions,
  destination: ImportDestination | null = openImportDestination(),
  share?: ImportShare,
  /** The destination takes them only once they are copied (a wallpaper's pictures). */
  whole = false,
): Promise<ImportResult | null> {
  const delivered = new Set<string>();
  /** Files given their rows at once, by path. */
  const early = new Map<string, string>();
  let placing = Promise.resolve();
  const before = useLibrary.getState().selectedId;
  const placeFiles = async (run: ImportRunSummary, files: string[]) => {
    await placing;
    const report = await window.drashti.library.getImportReport(run.id).catch(() => null);
    if (!report) {
      showImportNotice('Drashti couldn’t read which files came in.', () => placeFiles(run, files));
      return;
    }
    if (destination) {
      const late = report.items.filter(
        (item) => !early.has(item.sourcePath) && (!item.target || !delivered.has(item.target.id)),
      );
      // A deck given between two videos stands between them, though they were there long before it.
      const parts: { made: NewItem[]; before?: string }[] = [];
      let some: string[] = [];
      const part = (before?: string) => {
        const made = itemsMadeBy(late, some);
        if (made.length > 0) parts.push({ made, ...(before === undefined ? {} : { before }) });
        some = [];
      };
      for (const file of files) {
        const at = early.get(file);
        if (at === undefined) some.push(file);
        else part(at);
      }
      part();
      if (parts.length > 0) {
        const place = async () => {
          for (let next = parts[0]; next; next = parts[0]) {
            await destination(next.made, next.before);
            parts.shift();
            for (const item of next.made) {
              if (item.kind === 'presentation') delivered.add(item.presentationId);
              if (item.kind === 'media') delivered.add(item.mediaId);
            }
          }
        };
        try {
          await place();
        } catch (error) {
          const message = error instanceof Error ? error.message : 'The imported files couldn’t be added.';
          showImportNotice(message, place);
        }
      }
    } else await openBrought(report.items, before);
    showImportFailures(report, importAgain, relinkMedia);
  };
  const importAgain = async (files: string[]): Promise<ImportResult | null> => {
    if (files.length === 0) return null;
    let result: ImportResult;
    const asking = { share };
    asked.push(asking);
    try {
      result = await window.drashti.library.importPaths(files, options);
    } catch {
      const message = 'Drashti couldn’t import the selected files. Select them again to retry the import.';
      showImportNotice(message);
      return { ok: false, message };
    } finally {
      // Ended without a run (refused at once): the next run is not its own.
      const unheard = asked.indexOf(asking);
      if (unheard >= 0) asked.splice(unheard, 1);
    }
    if (!result.ok) {
      if (result.message !== 'Cancelled before it started.') showImportNotice(result.message);
      return result;
    }
    finishedRun(result.run);
    const placing = performance.now();
    await placeFiles(result.run, files);
    // One thing to look at: files that fly into their playlist have had their showpiece, and paper fell over them.
    if (importSucceeded30(result) && !flownSince31(placing)) burst31('confetti', 'main');
    return result;
  };
  if (whole || !destination) return importAgain(paths);
  /** Rows given and not in the list yet: all that came while the last were put there go together. */
  let given: ComingMedia[] = [];
  const placeRows = async () => {
    const rows = given;
    given = [];
    if (rows.length === 0) return;
    const fresh = [...new Set(rows.map((r) => r.id))].filter((id) => !delivered.has(id));
    try {
      await destination(fresh.map((mediaId) => ({ kind: 'media', mediaId })));
    } catch {
      // Placed with the rest, once they are in.
      return;
    }
    for (const r of rows) {
      early.set(r.path, r.id);
      delivered.add(r.id);
    }
  };
  const off = onRowsGiven(paths, (rows) => {
    given.push(...rows);
    placing = placing.then(placeRows);
  });
  return importAgain(paths).finally(off);
}

/** An import a button asked for: it works until the import has ended, and fills with the files done. */
export const importFromButton31 = (
  workScope: string,
  paths: string[],
  destination: ImportDestination | null,
): Promise<ImportResult | null> =>
  runWork30(
    workScope,
    (id) =>
      importPaths(paths, undefined, destination, (share) => {
        progressWork30(workScope, id, share);
      }),
    importSucceeded30,
  );

/**
 * The Import button: a system dialog for files or a folder. What it makes goes where `destination` says, taken before
 * the dialog opens: the open playlist too by default, or null for the library only (the library's own Import…, Q57-11).
 */
export async function importWithDialog(
  kind: 'files' | 'folder',
  destination: ImportDestination | null = openImportDestination(takeOff31()),
  workScope?: string,
): Promise<void> {
  const paths = await window.drashti.library.pickImportPaths(kind);
  if (paths.length === 0) return;
  if (workScope) await importFromButton31(workScope, paths, destination);
  else await importPaths(paths, undefined, destination);
}

/** Search a folder chosen from a missing-media notice or from Ready. */
export async function relinkMedia(mediaIds?: string[]): Promise<boolean> {
  const result = await window.drashti.library.relinkMedia(mediaIds).catch(() => ({
    ok: false as const,
    message: 'Drashti couldn’t look for the missing files. Choose Find… again.',
  }));
  if (!result.ok) {
    if (result.message !== 'No folder was chosen.') showImportNotice(result.message);
    return false;
  }
  finishedRun(result.run);
  const report = await window.drashti.library.getImportReport(result.run.id).catch(() => null);
  if (!report) return false;
  showImportFailures(report, undefined, relinkMedia);
  return true;
}

export async function cancelImport(runId: string): Promise<void> {
  await window.drashti.library.cancelImport(runId);
}

export function dismissFinished(): void {
  useImports.setState({ finished: null });
}

// ---- removing presentations -------------------------------------------------

/**
 * Ask before removing the marked presentations (Delete in the list), or `of` (a row's trash button or
 * menu: the marked ones when it is one of them, else that one).
 */
export function requestRemoval(of?: string): Promise<void> {
  const { marked, selectedId, presentations } = useLibrary.getState();
  const ids =
    of !== undefined && !marked.includes(of)
      ? [of]
      : marked.length > 0
        ? marked
        : selectedId
          ? [selectedId]
          : [];
  if (ids.length === 0) return Promise.resolve();
  const names = ids.map((id) => presentations.find((p) => p.id === id)?.name ?? '').filter((n) => n !== '');
  return askIfUsed({ ids, names, live: false });
}

/**
 * Delete asks first only when what it deletes is on the screens or in a playlist, and says which (Session 55, Part
 * 14, the one right-click menu); otherwise it deletes at once, and Undo brings it back.
 */
async function askIfUsed(pending: NonNullable<ImportView['confirmRemove']>): Promise<void> {
  const usage = await window.drashti.library.presentationUsage(pending.ids).catch(() => null);
  const liveId = getCurrentEngineState()?.live.presentationId ?? null;
  const live = (usage?.live ?? false) || (liveId !== null && pending.ids.includes(liveId));
  const playlists = usage?.playlists ?? { names: [], count: 0 };
  useImports.setState({ confirmRemove: { ...pending, live, playlists } });
  // Used nowhere (or not known: asked, to be safe): deleted at once, with Undo.
  if (usage !== null && !live && playlists.count === 0) await confirmRemoval();
}

/**
 * Ask before deleting the presentation open in the middle (Session 50: Delete… in its header's menu): that one
 * alone, whatever else is marked in the library. The same question and the same Undo as the library's trash;
 * once it is deleted the middle shows nothing chosen, never the next presentation by itself.
 */
export function requestRemovalOfOpen(id: string, name: string): Promise<void> {
  // Open as a playlist's card (Session 51): that card is kept, for Undo.
  const { item } = useLibrary.getState();
  const fromItem = item?.kind === 'presentation' && item.presentationId === id ? item : undefined;
  return askIfUsed({
    ids: [id],
    names: [name],
    live: false,
    closes: true,
    ...(fromItem ? { fromItem } : {}),
  });
}

/**
 * The middle's menu entry for it (Session 51): "Delete from the library…" while a playlist item is open there,
 * so it is never taken for the item's own trash, which only takes the item out of its playlist; "Delete…" for a
 * presentation opened from the library.
 */
export const deleteOpenLabel = (item: ShownItem | null): string =>
  item ? 'Delete from the library…' : 'Delete…';

/**
 * The question's line on playlists (Session 51), the same from the library's trash and the middle's menu, and
 * true whether it is in a playlist or not: a deleted presentation's cards are not taken out (as deleted media's
 * are) but stay where they were, marked, and the show passes over them, until Undo brings it back.
 */
export const playlistCardsLine = (count: number): string =>
  count === 1
    ? 'Any playlist it is in keeps its card, marked Removed from the library, and Next goes past it.'
    : 'Any playlist they are in keeps their cards, marked Removed from the library, and Next goes past them.';

export function cancelRemoval(): void {
  useImports.setState({ confirmRemove: null });
}

export async function confirmRemoval(): Promise<void> {
  const pending = useImports.getState().confirmRemove;
  if (!pending) return;
  const { ids, names, fromItem } = pending;
  const { presentations: all, marked, anchorId } = useLibrary.getState();
  const gone = new Set(ids);
  useImports.setState({ confirmRemove: null });
  dustAway31(ids);
  const out = listedPresentations.change(
    (now) => now.filter((p) => !gone.has(p.id)),
    () => window.drashti.library.removePresentations(ids),
    {
      read: loadLibrary,
      refused: (text) => {
        useNotice.setState({ text });
        useLibrary.setState((s) => (s.marked.length === 0 ? { marked, anchorId } : s));
      },
      undo: {
        text: `Deleted ${describeSome(names, ids.length, 'presentation')}`,
        restore: async () => {
          gatherBack31(ids);
          const back = await listedPresentations.change(
            backIn(all, gone),
            async (): Promise<RemoveResult> => {
              const removed = await out.answer;
              return removed.ok
                ? window.drashti.library.restorePresentations([...removed.ids])
                : { ok: true, ids: [] };
            },
            { read: loadLibrary },
          ).over;
          if (back.ok) await chooseRestored([...back.ids], fromItem);
          else await loadLibrary();
          return back;
        },
      },
    },
  );
  const said = await out.answer;
  // Deleted from the middle (Session 50): it shows nothing chosen, as before anything is picked.
  if (pending.closes && said.ok && said.ids.includes(useLibrary.getState().selectedId ?? '')) chooseNothing();
  await out.over;
}

/** Is this card in the playlist open now (not closed, nor taken out of it, since)? */
function cardOpen(card: PresentationCard): boolean {
  const { openId, items } = usePlaylists.getState();
  return openId === card.playlistId && items.some((i) => i.id === card.id);
}

/**
 * After Undo of a removal: the presentations back are chosen. Deleted from a playlist's card (Session 51), the middle
 * shows that card again while its playlist is open with it, so a slide clicked there plays in the playlist, as before;
 * otherwise the presentation, as the library's trash leaves it.
 */
async function chooseRestored(ids: string[], fromItem?: PresentationCard): Promise<void> {
  const [first] = ids;
  if (first === undefined) return;
  if (fromItem && cardOpen(fromItem)) {
    await showItem(fromItem);
    return;
  }
  leaveItem();
  useLibrary.setState({ marked: ids, anchorId: first });
  await selectPresentation(first);
}
