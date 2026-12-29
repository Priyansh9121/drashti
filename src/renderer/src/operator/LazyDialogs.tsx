import { useEffect, useState } from 'react';
import { useAppearance } from '../appearance/appearance-store';
import { connectBackups, useBackups } from '../backups/backups-store';
import { connectEventsOut, useEventsOut } from '../events/events-store';
import { reportDialog } from '../help/LazyReportDialog';
import { addCombineToMenu, followCombines, useCombineVideos } from '../library/videos/combine-videos';
import { useEditVideo } from '../library/videos/edit-video';
import { addSoundPictureToMenu, useSoundPicture } from '../library/videos/sound-picture';
import { useMarkersDialog } from '../markers/markers-dialog';
import { networkPanel } from '../network/LazyNetworkPanel';
import { addSavePictureToMenu, usePictureEditor } from '../pictures/picture-editor';
import { openPipLayouts, usePipLayouts } from '../pip-layouts/pip-layouts-store';
import { templateDialogs } from '../playlists/add/LazyTemplateDialogs';
import { loadLowerThirdDrawing } from '../render/lower-third/lower-third-drawing-load';
import { handsOff } from '../render/warm-up/hands-off';
import { onceDrawnAndIdle } from '../render/warm-up/once-drawn-idle';
import { refreshStill } from '../render/video/stills';
import { useSetup } from '../setup/setup-store';
import { stageLayoutEditor } from '../stage/LazyStageLayoutEditor';
import { useStream } from '../stream/stream-store';
import { chunk31 } from '../ui/chunk';
import { readyToLeave } from '../ui/movement/motion';
import { useVideoInputs } from '../video-inputs/video-inputs-store';
import { toolPanel } from './tools/AllTools';
import { useKeysSheet } from './keys/keys-sheet-store';
import { newTimerSlide } from './tools/LazyNewTimerSlide';
import { slideChanges } from './tools/LazySlideChanges';
import { messagesPanel } from './messages/MessagesSection';
import { usePipUi } from './pip/pip-store';
import { readAhead31 } from './read-ahead';
import { stageScreen } from './tools/StageControls';
import { timeField, timerLook } from './timers/TimersPanel';

/*
 * The operator window's rare dialogs and three of its panels, each a chunk of its own (ui/chunk.ts; sc-pstart, for the
 * owner's older Intel Macs: the window's start, tests/e2e/start-and-quit/page-weight.spec.ts). What each does while closed stays here,
 * from the window's start (a store's connection, a right-click menu's item, Edit Video's stills); what it shows when
 * open is a chunk, asked for once the window has drawn and is idle, so it is there before it is first opened. The
 * playlists' template dialogs, the Network panel, the library's New timer slide and Slide changes, Report a Problem, the stage layout
 * editor, the messages, a timer's look, the field for a time and the stage's small picture likewise, each from its own
 * file.
 */
const appearance = chunk31(() => import('../appearance/AppearanceDialog'));
const streamSettings = chunk31(() => import('../stream/StreamSettings'));
const editVideo = chunk31(() => import('../library/videos/EditVideoDialog'));
const streamPanel = chunk31(() => import('../stream/StreamPanel'));
const videoInput = chunk31(() => import('../video-inputs/VideoInputDialog'));
const combine = chunk31(() => import('../library/videos/CombineVideosDialog'));
const openings = chunk31(() => import('../opening/openings'));
const eventsOut = chunk31(() => import('../events/EventsOutDialog'));
const soundPicture = chunk31(() => import('../library/videos/SoundPictureDialog'));
const screens = chunk31(() => import('../screens/ScreensPanel'));
const dashboard = chunk31(() => import('../nodes/ScreensDashboard'));
const setup = chunk31(() => import('../setup/SetupWizard'));
const pipLayouts = chunk31(() => import('../pip-layouts/PipLayoutEditor'));
const markers = chunk31(() => import('../markers/MarkersDialog'));
const keysSheet = chunk31(() => import('./keys/KeysSheet'));
const pictureEditor = chunk31(() => import('../pictures/PictureEditor'));
const backups = chunk31(() => import('../backups/BackupsDialog'));
const pip = chunk31(() => import('./pip/PipDialog'));

const AppearanceSheet = appearance.part((m) => m.AppearanceSheet);
const SettingsDialog = streamSettings.part((m) => m.SettingsDialog);
const LoadEditor = editVideo.part((m) => m.LoadEditor);
const StreamPanelNow = streamPanel.part((m) => m.StreamPanel);
const InputChooser = videoInput.part((m) => m.InputChooser);
const Combine = combine.part((m) => m.Combine);
const OpeningWindow = openings.part((m) => m.OpeningWindow);
const EventsOutForm = eventsOut.part((m) => m.EventsOutForm);
const SoundPictureWindow = soundPicture.part((m) => m.SoundPictureWindow);
const Setup = setup.part((m) => m.SetupWizard);
const PipLayouts = pipLayouts.part((m) => m.PipLayoutEditor);
const Markers = markers.part((m) => m.MarkersDialog);
const Keys = keysSheet.part((m) => m.KeysSheet);
const PictureEditorNow = pictureEditor.part((m) => m.PictureEditor);
const Backups = backups.part((m) => m.BackupsForm);
const Pip = pip.part((m) => m.PipDialog);

/**
 * The window's own until 25 Dec 2026, and small: all read at its first idle moment, before the others, so that a press
 * as soon as the window stands there finds them (tests/e2e/start-and-quit/late-dialogs.spec.ts).
 */
const FIRST = [markers, timerLook, timeField, pictureEditor, pip, backups];

/** In the order they are read ahead: first the one opened when a screen in the hall is wrong. */
const WARM = [
  screens,
  toolPanel,
  appearance,
  streamSettings,
  editVideo,
  streamPanel,
  networkPanel,
  videoInput,
  combine,
  eventsOut,
  soundPicture,
  dashboard,
  setup,
  pipLayouts,
  templateDialogs,
  newTimerSlide,
  slideChanges,
  reportDialog,
  stageLayoutEditor,
  messagesPanel,
  stageScreen,
];

/**
 * Their chunks, asked for once the operator window has drawn and is idle, after FIRST and the lower third's drawing (which
 * the first Take needs, render/lower-third/lower-third-drawing-load.ts) have loaded: the first at the next idle moment then, the others
 * one by one, giving way to somebody at work in the window (read-ahead.ts).
 */
export function useDialogsWarm(): void {
  useEffect(() => {
    if (typeof requestAnimationFrame !== 'function') return;
    let gone = false;
    // The keys' sheet alone is one press away from the start (?): asked for at once, not at the first idle moment.
    keysSheet.load().catch(() => undefined);
    let cancel = onceDrawnAndIdle(() => {
      void Promise.allSettled(FIRST.map((chunk) => chunk.load()))
        .then(loadLowerThirdDrawing)
        .catch(() => undefined)
        .then(() => {
          if (gone) return;
          cancel = onceDrawnAndIdle(() => {
            // Their styles are in the page then.
            void readAhead31(WARM, () => gone).then(() => readyToLeave(handsOff, () => gone));
          });
        });
    });
    return () => {
      gone = true;
      cancel();
    };
  }, []);
}

export function AppearanceDialog() {
  const open = useAppearance((s) => s.open);
  const view = useAppearance((s) => s.view);
  if (!open) return null;
  return <AppearanceSheet view={view} />;
}

export function StreamSettings() {
  const open = useStream((s) => s.settingsOpen);
  if (!open) return null;
  return <SettingsDialog />;
}

export function StreamPanel() {
  return <StreamPanelNow />;
}

export function EditVideoDialog() {
  const file = useEditVideo((s) => s.file);
  const row = useEditVideo((s) => s.row);
  useEffect(() => window.drashti.media.onVideoEdit((edit) => refreshStill(edit.mediaId)), []);
  if (!file) return null;
  return <LoadEditor key={row?.itemId ?? file.id} mediaId={file.id} name={file.name} row={row} />;
}

export function VideoInputDialog({ platform }: { platform: string }) {
  const dialog = useVideoInputs((s) => s.dialog);
  if (!dialog) return null;
  return <InputChooser key={dialog.editing?.id ?? 'new'} editing={dialog.editing} platform={platform} />;
}

export function CombineVideosDialog() {
  const videos = useCombineVideos((s) => s.videos);
  const left = useCombineVideos((s) => s.left);
  const into = useCombineVideos((s) => s.into);
  useEffect(() => {
    // One still going as this page opened is followed to its end.
    void followCombines();
    return addCombineToMenu();
  }, []);
  if (!videos) return null;
  return <Combine key={videos.map((v) => v.id).join(' ')} initial={videos} left={left} into={into} />;
}

/** File › Opening…: only the computer with the owner's openings is ever told to open it, so nothing is read ahead. */
export function OpeningDialog() {
  const [opened, setOpened] = useState(0);
  useEffect(
    () =>
      window.drashti.opening.onOpen(() => {
        setOpened((n) => n + 1);
      }),
    [],
  );
  return opened > 0 && <OpeningWindow key={opened} />;
}

export function EventsOutDialog() {
  const open = useEventsOut((s) => s.open);
  const view = useEventsOut((s) => s.view);
  useEffect(() => {
    connectEventsOut();
  }, []);
  if (!open || !view) return null;
  return <EventsOutForm view={view} />;
}

export function SoundPictureDialog() {
  const file = useSoundPicture((s) => s.file);
  useEffect(() => {
    addSoundPictureToMenu();
  }, []);
  if (!file) return null;
  return <SoundPictureWindow key={file.id} id={file.id} name={file.name} video={file.kind === 'video'} />;
}

export const ScreensPanel = screens.part((m) => m.ScreensPanel);
export const ScreensDashboard = dashboard.part((m) => m.ScreensDashboard);

export function SetupWizard({ platform }: { platform: string }) {
  const open = useSetup((s) => s.open);
  if (!open) return null;
  return <Setup platform={platform} />;
}

export function PipLayoutEditor({ platform }: { platform: string }) {
  const open = usePipLayouts((s) => s.open);
  // Edit layouts… in any window (the Picture in Picture window's, when it joins): Main asks this window to open it.
  useEffect(() => window.drashti.pip.onEditLayouts(({ layoutId }) => openPipLayouts(layoutId)), []);
  if (!open) return null;
  return <PipLayouts platform={platform} />;
}

export function MarkersDialog({ copies = true }: { copies?: boolean }) {
  const media = useMarkersDialog((s) => s.media);
  const trim = useMarkersDialog((s) => s.trim);
  if (!media) return null;
  return <Markers media={media} trim={trim} copies={copies} />;
}

export function KeysSheet({ platform, simple = false }: { platform: string; simple?: boolean }) {
  const open = useKeysSheet((s) => s.open);
  if (!open) return null;
  return <Keys platform={platform} simple={simple} />;
}

export function PictureEditor() {
  const media = usePictureEditor((s) => s.media);
  useEffect(() => addSavePictureToMenu(), []);
  if (!media) return null;
  return <PictureEditorNow media={media} />;
}

export function BackupsDialog() {
  const open = useBackups((s) => s.open);
  const view = useBackups((s) => s.view);
  useEffect(() => {
    connectBackups();
  }, []);
  if (!open || !view) return null;
  return <Backups view={view} />;
}

export function PipDialog() {
  const open = usePipUi((s) => s.open);
  if (!open) return null;
  return <Pip />;
}
