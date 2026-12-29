import { create } from 'zustand';
import { kindRank, partsInFolderOrder } from '../../../shared/playlists/folder-order';
import type { ImportReport } from '../../../shared/library/import';
import { itemsMadeBy } from '../../../shared/playlists/import-items';
import {
  checkLink,
  DEFAULT_LINK_MAX_HEIGHT,
  linkKind,
  type LinkView,
  type LinkDownloadOptions,
  type YouTubeType,
  waitingKind,
} from '../../../shared/library/links';
import type { NewItem } from '../../../shared/playlists/playlists';
import { showImportFailures, showImportNotice } from '../library/import/import-notices';
import { importPaths, relinkMedia } from '../library/import/import-store';
import { changesMade } from '../library/undo/undo';
import { addSoundsMade } from '../music/audio-actions';
import { nameAfter } from '../playlists/add/add-made';
import { useMode } from '../operator/top-bar/mode-store';
import {
  dayDestination,
  importIntoPlaylist,
  loadTree,
  openPlaylist,
  usePlaylists,
} from '../playlists/panel/playlist-store';
import { landInPlaylist, linkPlaylistId } from './link-playlist';

interface AudioTarget {
  playlistId: string | null;
}

interface LinkRequest {
  url: string;
  playlistId: string | null;
  audio: AudioTarget | null;
  format: YouTubeType;
  options?: LinkDownloadOptions;
  /** When it was asked for, for its Undo's place (pushRemoval). */
  since: number;
}

interface LinkStore {
  view: LinkView | null;
  open: boolean;
  audio: AudioTarget | null;
  request: LinkRequest | null;
  /** A refusal shown inside the open link window. */
  problem: string | null;
}

export const useLinks = create<LinkStore>(() => ({
  view: null,
  open: false,
  audio: null,
  request: null,
  problem: null,
}));

/** The download's title, or the file's name without its extension. */
export function newPlaylistName(view: LinkView | null): string {
  const look = view?.look;
  if (look?.shape === 'video' || look?.shape === 'folder') return look.name.trim();
  return nameAfter(look?.name ?? 'Download');
}

function playlistItems(view: LinkView, report: ImportReport): NewItem[] {
  if (!view.folderFiles?.length) return itemsMadeBy(report.items, report.paths);
  // Keep a folder's grouping even when it is appended to a playlist the operator has open.
  return partsInFolderOrder(
    view.folderFiles,
    (file) => file.relative,
    (path) => (waitingKind(path) ? 5 : kindRank(path)),
  ).flatMap((part): NewItem[] => {
    const items = itemsMadeBy(
      report.items,
      part.entries.map((entry) => entry.path),
    );
    if (items.length === 0 || part.title === '') return items;
    return [{ kind: 'header', label: part.title }, ...items];
  });
}

async function takeImported(view: LinkView, request: LinkRequest): Promise<void> {
  const runId = view.runId;
  if (!runId) return;
  const report = await window.drashti.library.getImportReport(runId);
  if (!report) return;

  const playlistId = view.playlist?.id ?? request.playlistId;
  const options = view.kind === 'dropbox' ? { maxVideoHeight: DEFAULT_LINK_MAX_HEIGHT } : undefined;
  const { audio } = request;
  const retry = (paths: string[]) =>
    audio
      ? importPaths(paths, options, (made) => addSoundsMade(audio.playlistId, made))
      : playlistId
        ? importIntoPlaylist(playlistId, null, paths, null, options)
        : importPaths(paths, options, null);
  showImportFailures(report, retry, relinkMedia);

  if (view.playlist) {
    await loadTree();
    await openPlaylist(view.playlist.id);
    return;
  }
  const items = playlistItems(view, report);
  if (request.audio) {
    await addSoundsMade(request.audio.playlistId, items);
    return;
  }
  if (items.length === 0) return;
  const add = async () => {
    if (usePlaylists.getState().unread.playlists) await loadTree();
    if (usePlaylists.getState().unread.playlists) {
      showImportNotice('Drashti couldn’t read the playlists. The download is in the library.', add);
      return;
    }
    // Simple Mode with none open: the day's playlist, as anything else added there (alpha.33).
    if (request.playlistId === null && useMode.getState().mode === 'simple') {
      await dayDestination()(items);
      return;
    }
    const name = await landInPlaylist(
      request.playlistId
        ? { kind: 'playlist', id: request.playlistId }
        : { kind: 'new', name: newPlaylistName(view) },
      items,
      request.since,
    );
    if (!name) showImportNotice('Drashti couldn’t add the download to the playlist. Find it in the library.');
  };
  await add();
}

function heard(view: LinkView): void {
  const { request } = useLinks.getState();
  useLinks.setState({ view });
  if (view.link !== request?.url) return;
  if (view.phase !== 'done' && view.phase !== 'failed' && view.phase !== 'stopped') return;
  useLinks.setState({ request: null });
  if (view.phase === 'stopped') return;
  if (view.folderFallback && view.saved !== null)
    showImportNotice(
      'The previous downloads folder couldn’t be used. This download was saved in Drashti downloads.',
    );
  if (view.captions?.failed.length)
    showImportNotice(
      `Some captions could not be saved: ${view.captions.failed.join(', ')}. The video or sound was saved.`,
    );
  if (view.captions?.learningSkipped)
    showImportNotice(
      'The captions folder could not be used. Captions were saved beside the video or sound; the learning copy was skipped.',
    );
  for (const file of view.notTaken) showImportNotice(`“${file.name}”: ${file.reason}`);
  if (view.phase === 'failed') {
    showImportNotice(
      view.message ?? 'The download stopped. Try again.',
      view.saved === null && view.retryable ? () => start(request) : undefined,
    );
    return;
  }
  void takeImported(view, request).catch(() => {
    showImportNotice('Drashti could not read what the link brought in. Open the library to check.');
  });
}

let connected = false;

export function connectLinks(): void {
  if (connected) return;
  connected = true;
  window.drashti.links.onChanged(heard);
  window.drashti.links.onOpen(openLinkDialog);
  void window.drashti.links.view().then((view) => {
    if (useLinks.getState().view === null) useLinks.setState({ view });
  });
}

export function openLinkDialog(): void {
  connectLinks();
  if (!prepareWindow()) return;
  useLinks.setState({ open: true, audio: null });
}

/** Pasting from Audio takes a YouTube video's sound and adds the imported sounds to Audio. */
export function openLinkForAudio(playlistId: string | null): void {
  connectLinks();
  if (!prepareWindow()) return;
  useLinks.setState({ open: true, audio: { playlistId } });
}

function prepareWindow(): boolean {
  const { view, request } = useLinks.getState();
  if (request || (linkBusy(view) && view?.phase !== 'looking')) {
    showImportNotice('A link import is going on. Wait for it to finish, or stop it first.');
    return false;
  }
  useLinks.setState({ problem: null });
  void window.drashti.links.reset().then((result) => {
    if (result.ok) useLinks.setState({ view: result.view });
  });
  return true;
}

export function closeLinkDialog(): void {
  if (!useLinks.getState().request) void window.drashti.links.reset();
  useLinks.setState({ open: false, audio: null, problem: null });
}

function showLinkProblem(message: string): void {
  useLinks.setState({ problem: message });
  if (!useLinks.getState().open) showImportNotice(message);
}

async function start(request: LinkRequest): Promise<boolean> {
  const { view, request: pending } = useLinks.getState();
  if (pending || (linkBusy(view) && view?.phase !== 'looking')) {
    showLinkProblem('A link import is going on. Wait for it to finish, or stop it first.');
    return false;
  }
  useLinks.setState({ request, problem: null });
  try {
    const result = await window.drashti.links.start(
      request.url,
      request.format === 'mp3' || request.audio !== null,
      request.playlistId !== null,
      request.options,
    );
    if (result.ok) return true;
    showLinkProblem(result.message);
  } catch {
    showLinkProblem('Drashti could not start the download. Paste the link again.');
  }
  if (useLinks.getState().request === request) useLinks.setState({ request: null });
  return false;
}

/** Download was pressed: use the playlist open then as its destination. */
export async function importLink(
  text: string,
  options?: LinkDownloadOptions,
  format: YouTubeType = 'mp4',
): Promise<boolean> {
  connectLinks();
  const kind = linkKind(text);
  if (kind === null) {
    showLinkProblem('Paste a share link from YouTube or Dropbox.');
    return false;
  }
  const check = checkLink(kind, text);
  if (!check.ok) {
    showLinkProblem(check.message);
    return false;
  }
  const { audio } = useLinks.getState();
  return start({
    url: check.url,
    playlistId: audio ? null : linkPlaylistId(),
    audio,
    // Format never chooses the destination. Audio keeps MP3; Dropbox keeps its shared file's type.
    format: kind === 'youtube' && (audio !== null || format === 'mp3') ? 'mp3' : 'mp4',
    options,
    since: changesMade(),
  });
}

/** Checking a pasted link reads metadata only. */
export async function lookLink(text: string): Promise<void> {
  const { request, view } = useLinks.getState();
  if (request || (linkBusy(view) && view?.phase !== 'looking')) return;
  const kind = linkKind(text);
  const check = kind === null ? null : checkLink(kind, text);
  // The field shows invalid links immediately, with its accessible error description.
  if (!kind || !check?.ok) return;
  useLinks.setState({ problem: null });
  try {
    const result = await window.drashti.links.look(kind, check.url);
    if (result.ok) useLinks.setState({ view: result.view });
    else showLinkProblem(result.message);
  } catch {
    showLinkProblem('Drashti could not check the link. Paste it again.');
  }
}

export async function stopDownload(): Promise<void> {
  try {
    const result = await window.drashti.links.stop();
    if (!result.ok) showImportNotice(result.message);
  } catch {
    showImportNotice('Drashti could not stop the download. Try Stop again.');
  }
}

export const linkBusy = (view: LinkView | null): boolean =>
  view !== null &&
  ['looking', 'waiting', 'downloading', 'unpacking', 'converting', 'importing'].includes(view.phase);
