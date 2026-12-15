import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { useAppearance } from '../appearance/appearance-store';
import { connectCaptions, useCaptions } from '../captions/captions-store';
import { connectEventsOut, useEventsOut } from '../events/events-store';
import { addCombineToMenu, useCombineVideos } from '../library/combine-videos';
import { addEditVideoToMenu, useEditVideo } from '../library/edit-video';
import { addSoundPictureToMenu, useSoundPicture } from '../library/sound-picture';
import { connectModelPacks, useModelPacks } from '../model-packs/model-packs-store';
import { loadNetworkPanel } from '../network/LazyNetworkPanel';
import { connectOpening, useOpening } from '../opening/opening-store';
import { loadTemplateDialogs } from '../playlists/LazyTemplateDialogs';
import { loadLowerThirdDrawing } from '../render/lower-third-drawing-load';
import { onceDrawnAndIdle } from '../render/once-drawn-idle';
import { refreshStill } from '../render/stills';
import { useStream } from '../stream/stream-store';
import { useVideoInputs } from '../video-inputs/video-inputs-store';
import { loadNewTimerSlide } from './LazyNewTimerSlide';

/*
 * The operator window's rare dialogs and two of its panels, each a chunk of its own (sc-pstart, for the owner's older
 * Intel Macs: the window's start, tests/e2e/page-weight.spec.ts), as the Report a Problem dialog and the stage layout
 * editor already were. What each does while closed stays here, from the window's start (a store's connection, a
 * right-click menu's item, Edit Video's stills); what it shows when open is a chunk, asked for once the window has
 * drawn and is idle, so it is there before it is first opened. Opened sooner, it shows once its chunk is there. The
 * playlists' template dialogs, the Network panel and the library's New timer slide likewise (LazyTemplateDialogs.tsx,
 * LazyNetworkPanel.tsx, LazyNewTimerSlide.tsx).
 */
const loadAppearance = () => import('../appearance/AppearanceDialog');
const loadStreamSettings = () => import('../stream/StreamSettings');
const loadCaptions = () => import('../captions/CaptionsDialog');
const loadEditVideo = () => import('../library/EditVideoDialog');
const loadStreamPanel = () => import('../stream/StreamPanel');
const loadVideoInput = () => import('../video-inputs/VideoInputDialog');
const loadCombine = () => import('../library/CombineVideosDialog');
const loadOpening = () => import('../opening/OpeningDialog');
const loadEventsOut = () => import('../events/EventsOutDialog');
const loadModelPacks = () => import('../model-packs/ModelPacksDialog');
const loadSoundPicture = () => import('../library/SoundPictureDialog');

const AppearanceSheet = lazy(() => loadAppearance().then((m) => ({ default: m.AppearanceSheet })));
const SettingsDialog = lazy(() => loadStreamSettings().then((m) => ({ default: m.SettingsDialog })));
const CaptionsForm = lazy(() => loadCaptions().then((m) => ({ default: m.CaptionsForm })));
const LoadEditor = lazy(() => loadEditVideo().then((m) => ({ default: m.LoadEditor })));
const StreamPanelNow = lazy(() => loadStreamPanel().then((m) => ({ default: m.StreamPanel })));
const InputChooser = lazy(() => loadVideoInput().then((m) => ({ default: m.InputChooser })));
const Combine = lazy(() => loadCombine().then((m) => ({ default: m.Combine })));
const OpeningForm = lazy(() => loadOpening().then((m) => ({ default: m.OpeningForm })));
const EventsOutForm = lazy(() => loadEventsOut().then((m) => ({ default: m.EventsOutForm })));
const PacksForm = lazy(() => loadModelPacks().then((m) => ({ default: m.PacksForm })));
const SoundPictureWindow = lazy(() => loadSoundPicture().then((m) => ({ default: m.SoundPictureWindow })));

const WARM = [
  loadAppearance,
  loadStreamSettings,
  loadCaptions,
  loadEditVideo,
  loadStreamPanel,
  loadNetworkPanel,
  loadVideoInput,
  loadCombine,
  loadOpening,
  loadEventsOut,
  loadModelPacks,
  loadSoundPicture,
  loadTemplateDialogs,
  loadNewTimerSlide,
];

/**
 * Their chunks, asked for once the operator window has drawn and is idle, after the lower third's drawing (which the
 * first Take needs, render/lower-third-drawing-load.ts) has loaded: at the next idle moment then.
 */
export function useDialogsWarm(): void {
  useEffect(() => {
    if (typeof requestAnimationFrame !== 'function') return;
    let gone = false;
    let cancel = onceDrawnAndIdle(() => {
      void loadLowerThirdDrawing()
        .catch(() => undefined)
        .then(() => {
          if (gone) return;
          cancel = onceDrawnAndIdle(() => {
            for (const load of WARM) void load().catch(() => undefined);
          });
        });
    });
    return () => {
      gone = true;
      cancel();
    };
  }, []);
}

/** Drawn once its chunk is there: nothing until then. */
const Later = ({ children }: { children: ReactNode }) => <Suspense fallback={null}>{children}</Suspense>;

export function AppearanceDialog() {
  const open = useAppearance((s) => s.open);
  const view = useAppearance((s) => s.view);
  if (!open) return null;
  return (
    <Later>
      <AppearanceSheet view={view} />
    </Later>
  );
}

export function StreamSettings() {
  const open = useStream((s) => s.settingsOpen);
  if (!open) return null;
  return (
    <Later>
      <SettingsDialog />
    </Later>
  );
}

export function StreamPanel() {
  return (
    <Later>
      <StreamPanelNow />
    </Later>
  );
}

export function CaptionsDialog() {
  const open = useCaptions((s) => s.open);
  const view = useCaptions((s) => s.view);
  useEffect(() => {
    connectCaptions();
  }, []);
  if (!open || !view) return null;
  return (
    <Later>
      <CaptionsForm view={view} />
    </Later>
  );
}

export function EditVideoDialog() {
  const file = useEditVideo((s) => s.file);
  useEffect(() => addEditVideoToMenu(), []);
  useEffect(() => window.drashti.media.onVideoEdit((edit) => refreshStill(edit.mediaId)), []);
  if (!file) return null;
  return (
    <Later>
      <LoadEditor key={file.id} mediaId={file.id} name={file.name} />
    </Later>
  );
}

export function VideoInputDialog({ platform }: { platform: string }) {
  const dialog = useVideoInputs((s) => s.dialog);
  if (!dialog) return null;
  return (
    <Later>
      <InputChooser key={dialog.editing?.id ?? 'new'} editing={dialog.editing} platform={platform} />
    </Later>
  );
}

export function CombineVideosDialog() {
  const videos = useCombineVideos((s) => s.videos);
  const left = useCombineVideos((s) => s.left);
  const into = useCombineVideos((s) => s.into);
  useEffect(() => addCombineToMenu(), []);
  if (!videos) return null;
  return (
    <Later>
      <Combine key={videos.map((v) => v.id).join(' ')} initial={videos} left={left} into={into} />
    </Later>
  );
}

export function OpeningDialog() {
  const open = useOpening((s) => s.open);
  const view = useOpening((s) => s.view);
  useEffect(() => {
    connectOpening();
  }, []);
  if (!open || !view) return null;
  return (
    <Later>
      <OpeningForm view={view} />
    </Later>
  );
}

export function EventsOutDialog() {
  const open = useEventsOut((s) => s.open);
  const view = useEventsOut((s) => s.view);
  useEffect(() => {
    connectEventsOut();
  }, []);
  if (!open || !view) return null;
  return (
    <Later>
      <EventsOutForm view={view} />
    </Later>
  );
}

export function ModelPacksDialog() {
  const open = useModelPacks((s) => s.open);
  const status = useModelPacks((s) => s.status);
  useEffect(() => {
    connectModelPacks();
  }, []);
  if (!open || !status) return null;
  return (
    <Later>
      <PacksForm status={status} />
    </Later>
  );
}

export function SoundPictureDialog() {
  const file = useSoundPicture((s) => s.file);
  useEffect(() => {
    addSoundPictureToMenu();
  }, []);
  if (!file) return null;
  return (
    <Later>
      <SoundPictureWindow key={file.id} id={file.id} name={file.name} video={file.kind === 'video'} />
    </Later>
  );
}
