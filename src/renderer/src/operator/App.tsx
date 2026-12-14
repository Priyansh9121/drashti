import { closeToolWindowsAsPracticeBegins, connectToolWindowChanges } from './tool-windows';
import { ChatPopup } from '../chat/ChatPop';
import { EditVideoDialog } from '../library/EditVideoDialog';
import { CombineVideosDialog } from '../library/CombineVideosDialog';
import { SoundPictureDialog } from '../library/SoundPictureDialog';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { COMPACT_WINDOW } from './live-stand';
import type { AppInfo } from '../../../shared/app-info';
import { connectEngine } from '../engine/engine-store';
import { importPaths, watchImports } from '../library/import-store';
import { loadLibrary, useLibraryTab, watchLibrary } from '../library/library-store';
import { useDragging } from '../playlists/drag';
import { connectExtras } from '../library/extras-store';
import { connectSmart } from '../playlists/smart-store';
import { connectSaves } from '../markers/save-store';
import { connectPictureLooks } from '../render/picture-looks';
import { PictureEditor } from '../pictures/PictureEditor';
import { MediaInfoDialog } from '../library/MediaInfoDialog';
import { ResumeOffers } from '../markers/ResumeOffers';
import { RemoveConfirm, RemoveItemsConfirm, RemovePlaylistConfirm } from '../library/RemoveConfirm';
import { MediaRemoveConfirm } from '../library/media-removal';
import { UndoBar } from '../library/UndoBar';
import { WordsEditor } from '../library/WordsEditor';
import { addWordsPrintToMenu } from '../library/words-print';
import { connectSlideEditorSaves } from '../editor/open-editor';
import { AppearanceDialog } from '../appearance/AppearanceDialog';
import { connectAppearance } from '../appearance/appearance-store';
import { undoRemoval } from '../library/undo';
import { PlaylistPanel } from '../playlists/PlaylistPanel';
import { WallpapersPanel } from '../wallpapers/WallpapersPanel';
import { dropFolders, loadTree, openImportDestination, watchPlaylists } from '../playlists/playlist-store';
import { ScreensPanel } from '../screens/ScreensPanel';
import { ScreensDashboard } from '../nodes/ScreensDashboard';
import { closeDashboard, useNodes } from '../nodes/nodes-store';
import { connectScreens, useScreens } from '../screens/screens-store';
import { cancelAsk, connectScreenSwitches } from './screen-switches-store';
import { runAction, undoSimple, useNotice, useTaskProgress } from './actions';
import type { OperatorAction } from '../../../shared/keymap';
import { shortcutText } from '../../../shared/keymap';
import { addFileMenuItems } from '../files/file-menu';
import { QuickBar } from '../quick-bar/QuickBar';
import { connectQuickBar, pressQuick, quickMenuItems } from '../quick-bar/quick-bar-store';
import { Header } from './Header';
import { LayerBar } from './LayerBar';
import { NextBack, Oops } from './NextBack';
import { LiveZoomControls } from './LiveZoom';
import { VideoCueStrip } from './VideoCueStrip';
import { PracticeShow } from '../practice/PracticeShow';
import { practiceKey, stopPractice, usePractice } from '../practice/practice-store';
import { closeWelcome, openWelcome, Welcome } from '../setup/Welcome';
import { Columns, LeftColumn } from './Layout';
import { Middle } from './Middle';
import { JumpBox } from './JumpBox';
import { FileMenu } from '../files/FileMenu';
import { holdOpening } from '../ui/motion';
import { StoppedScreens } from '../screens/StoppedScreens';
import { EngineUnread } from './EngineUnread';
import { NoSoundNotice } from '../stream/NoSoundNotice';
import { StreamPageStopped } from '../stream/StreamPageStopped';
import { SoundPlayerStopped } from './SoundPlayerStopped';
import { ReadyDialog } from './ReadyDialog';
import { QrSlideDialog } from '../library/QrSlideDialog';
import { M3uReport } from '../playlists/m3u-actions';
import { PipDialog } from './PipDialog';
import { VideoInputDialog } from '../video-inputs/VideoInputDialog';
import { VideoInputNotice } from '../video-inputs/VideoInputNotice';
import { connectVideoInputs } from '../video-inputs/video-inputs-store';
import { GuidesDialog } from '../help/GuidesDialog';
import { showGuides } from '../help/guides-store';
import { ManualDialog } from '../help/ManualDialog';
import { AboutDialog } from '../help/AboutDialog';
import { showAbout } from '../help/about-store';
import { ReportDialog } from '../help/LazyReportDialog';
import { showReport } from '../help/report-store';
import { showManual } from '../help/manual-store';
import { LiveColumn } from './LiveColumn';
import { ToolDock } from './ToolDock';
import { toolDockStore } from './tool-dock-store';
import { toolForMenu } from './live-tools';
import { LiveLines, LivePreview } from './LivePreview';
import { LibrarySheet, SpaceButtons } from './LibrarySheet';
import { PlaylistFolders, usePlaylistFolders } from '../playlists/PlaylistFolders';
import { RecoveryBanner } from './RecoveryBanner';
import { AccessEndsNotice } from '../access/AccessEndsNotice';
import { StageMessageControl } from './StageControls';
import { InputOnAudience } from './InputOnAudience';
import { AppInfoMark, NoticeArea } from './StatusBar';
import { ScreenSwitchAsk } from './ScreenSwitches';
import { TimersPanel } from './TimersPanel';
import { MessagesPanel } from './MessagesSection';
import { StageLayoutEditor } from '../stage/LazyStageLayoutEditor';
import { PipLayoutEditor } from '../pip-layouts/PipLayoutEditor';
import { undoStage, useStageLayouts } from '../stage/stage-layouts-store';
import { AudioGroup } from '../music/AudioGroup';
import { SoundLevels } from '../sound/SoundLevels';
import { connectSound } from '../sound/sound-store';
import { setMidiHandler, startMidi } from '../midi/midi-store';
import { MidiDialogHost } from '../midi/MidiTool';
import { MidiSection, OscSection, openTool, QrCodeSection, VideoInputsSection } from './SetupTools';
import { askWhereFilesGo, DropNewDialog } from '../playlists/DropNewDialog';
import { OscControl } from '../osc/OscControl';
import { connectOsc } from '../osc/osc-store';
import { LowerThirdsPanel } from '../lower-thirds/LowerThirdsPanel';
import { closeStudioAsPracticeBegins } from '../lower-thirds/lower-thirds-store';
import { runBack } from './actions';
import { CalendarDialog } from '../calendar/CalendarDialog';
import { openCalendar } from '../calendar/calendar-store';
import { isTyping, useKeymap } from './useKeymap';
import { KeepScreensQuestion } from './KeepScreens';
import { connectKeepScreens } from './keep-screens-store';
import { connectMode, useMode } from './mode-store';
import { connectSingleKeys, useSingleKeys } from './single-keys-store';
import { useStartMarks } from './start-marks';
import { BackupsDialog } from '../backups/BackupsDialog';
import { EventsOutDialog } from '../events/EventsOutDialog';
import { DropFolderDialog } from '../drop/DropFolderDialog';
import { OpeningDialog } from '../opening/OpeningDialog';
import { CaptionsDialog } from '../captions/CaptionsDialog';
import { ModelPacksDialog } from '../model-packs/ModelPacksDialog';
import { UpdatesDialog } from '../updates/UpdatesDialog';
import { LinkDialog } from '../links/LinkDialog';
import { KeysSheet, showKeysSheet } from './KeysSheet';
import { MarkerJumps, MarkersDialog } from '../markers/MarkersDialog';
import { PlayingBars } from '../markers/PlayingBars';
import { SimpleApp } from '../simple/SimpleApp';
import { SimpleFeaturesDialog } from '../simple/SimpleFeaturesDialog';
import { connectSimpleFeatures } from '../simple/simple-features-store';
import { connectStageColours } from './stage-colours';
import { SetupWizard } from '../setup/SetupWizard';
import { openSetup } from '../setup/setup-store';
import { StreamPanel } from '../stream/StreamPanel';
import { NetworkPanel } from '../network/NetworkPanel';
import { connectNetwork, useNetwork } from '../network/network-store';
import { ChatSection } from '../chat/ChatSection';
import { StreamSettings } from '../stream/StreamSettings';
import { SabhaFlowPanel } from '../sabha-flow/SabhaFlowPanel';
import { useFlowPanel } from '../sabha-flow/flow-store';
import { connectStream, useStream } from '../stream/stream-store';

// The window is still opening until its first data is in: taken as this code loads (ui/motion.ts).
const firstData = holdOpening();

/** Everything that keeps the window up to date, connected once as it opens. */
function useConnections(setInfo: (info: AppInfo) => void): void {
  useEffect(() => {
    // These two answers let the operator window draw. Ask before the other startup work.
    connectMode();
    connectSingleKeys();
    connectEngine('says', { deferCueCleanup: true });
    connectScreens();
    // Audience and Stage (Session 50): in both modes (Simple Mode's status bar turns one on).
    connectScreenSwitches();
    connectKeepScreens();
    connectStream();
    connectVideoInputs();
    connectNetwork();
    connectOsc();
    watchLibrary();
    watchImports();
    watchPlaylists();
    connectExtras();
    connectSmart();
    connectSaves();
    connectPictureLooks();
    // Simple Mode Features (alpha.22): which of Pro Mode's tools Simple Mode has, and Edit's window for them.
    connectSimpleFeatures();
    // The stage message's colours chosen on this computer (alpha.22): told to the show, in either mode.
    connectStageColours();
    connectAppearance();
    // Session 55, Part 7: Audio's Music steps aside, and the menus' Even loudness and Trim black and silence.
    connectSound();
    // The quick bar's pins (Session 55, Part 8): Pro Mode shows them; kept with the library.
    connectQuickBar();
    void startMidi();
    // The window opens settled with what its first data shows (ui/motion.ts).
    void Promise.allSettled([loadLibrary(), loadTree()]).then(firstData);
    // Edit > Undo: in a text field the window undoes the typing itself; elsewhere it brings back
    // the last removal, or in Simple Mode puts back what Clear all took down while Put it back is offered, else (Session
    // 55, Part 18: Simple Mode deletes, renames and drags its playlist's rows too) brings back the last of those.
    const offUndo = window.drashti.app.onUndo(() => {
      if (isTyping(document.activeElement)) return;
      // The stage layout editor's own steps (Session 55). (The slide editor has a window of its own since Session 55,
      // Part 17a, its Undo its own.)
      if (useStageLayouts.getState().open) void undoStage();
      else if (useMode.getState().mode === 'simple') void undoSimple();
      else void undoRemoval();
    });
    // Slides saved in the slide editor's window (Session 55, Part 17a): one change for Undo here.
    const offEditorSaves = connectSlideEditorSaves();
    const offToolCalendar = window.drashti.tools.onCalendar(openCalendar);
    // Things the main process tells the operator (for example where diagnostics were saved).
    const offNotice = window.drashti.app.onNotice((text, mediaId) => {
      useNotice.setState({ text, media: mediaId === undefined ? null : { text, mediaId } });
    });
    const offProgress = window.drashti.app.onProgress((next) => {
      useTaskProgress.setState({ progress: next });
    });
    // Help > Keyboard Shortcuts… (both Pro and Simple Mode).
    const offKeys = window.drashti.app.onShowKeys(showKeysSheet);
    // Help > Guides… (both modes, Sessions 31–36).
    const offGuides = window.drashti.app.onShowGuides(() => {
      showGuides();
    });
    // Help › Drashti Manual… (both modes, x37, Session 60).
    const offManual = window.drashti.app.onShowManual(() => {
      showManual();
    });
    // Help › Report a Problem… (both modes, x49).
    const offReport = window.drashti.app.onShowReport(() => {
      void showReport();
    });
    // Help › About Drashti (both modes, alpha.28 P13).
    const offAbout = window.drashti.app.onShowAbout(showAbout);
    // How a restore went, told once as the page opens.
    void window.drashti.app.startNotice().then((text) => {
      if (text) useNotice.setState({ text });
    });
    // Files dropped where nothing takes them are never opened as a page (Pro Mode imports them,
    // below; Simple Mode into its one playlist, Session 55, Part 18).
    const ignoreDrop = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) e.preventDefault();
    };
    window.addEventListener('dragover', ignoreDrop);
    window.addEventListener('drop', ignoreDrop);
    void window.drashti.app.getInfo().then(setInfo);
    return () => {
      offUndo();
      offEditorSaves();
      offToolCalendar();
      offNotice();
      offReport();
      offAbout();
      offProgress();
      offKeys();
      offGuides();
      offManual();
      window.removeEventListener('dragover', ignoreDrop);
      window.removeEventListener('drop', ignoreDrop);
    };
  }, [setInfo]);
}

export function App() {
  const [info, setInfo] = useState<AppInfo | null>(null);
  const mode = useMode((s) => s.mode);
  // Whether B, . and ? act (Session 37): known before the window shows, so no key is heard before then.
  // Both always come: a request that fails takes the safe default (Session 38), never a blank window.
  const keysKnown = useSingleKeys((s) => s.on !== null);
  useConnections(setInfo);
  // Where its start's time went, for the log (question 36 of Session 54).
  useStartMarks(mode !== null, keysKnown, info !== null);
  if (mode === null || !keysKnown) return null;
  return (
    <>
      {mode === 'simple' ? <SimpleApp info={info} /> : <ProApp info={info} />}
      <OscControl />
      {/* Keep these screens? (Session 50): in either mode, after a change that put an output on a display. */}
      <KeepScreensQuestion platform={info?.platform ?? 'darwin'} />
    </>
  );
}

/**
 * Whether the window is below 700 px tall (live-stand.ts COMPACT_WINDOW, the same line as the LIVE block's
 * `[@media(max-height:699px)]`), heard as it crosses the line: where ProApp puts the levels in the LIVE block (alpha.28,
 * a28-live-steady).
 */
function useCompactWindow(): boolean {
  return useSyncExternalStore(hearCompactWindow, isCompactWindow, () => false);
}

function hearCompactWindow(changed: () => void): () => void {
  if (typeof matchMedia !== 'function') return () => undefined;
  const list = matchMedia(COMPACT_WINDOW);
  list.addEventListener('change', changed);
  return () => {
    list.removeEventListener('change', changed);
  };
}

function isCompactWindow(): boolean {
  return typeof matchMedia === 'function' && matchMedia(COMPACT_WINDOW).matches;
}

function ProApp({ info }: { info: AppInfo | null }) {
  const [screensOpen, setScreensOpen] = useState(false);
  const compact = useCompactWindow();
  // The chosen video input on the audience in one press (Session 55), and the sound's Audio and Video levels and mutes
  // (X33), seen with Audio folded too: one place in the LIVE block or the other by the window's height (useCompactWindow).
  const levels = (
    <div className="[@media(max-height:699px)]:mt-1.5 [@media(max-height:699px)]:flex [@media(max-height:699px)]:items-center [@media(max-height:699px)]:border-t [@media(max-height:699px)]:border-line">
      <InputOnAudience
        className="px-3 pt-[calc(0.5rem_-_var(--live-give-row,0px))] [@media(max-height:699px)]:shrink-0 [@media(max-height:699px)]:pt-0 [@media(max-height:699px)]:pr-0"
        compact
        give="row"
      />
      <div className="mt-1.5 border-t border-line [@media(max-height:699px)]:mt-0 [@media(max-height:699px)]:min-w-0 [@media(max-height:699px)]:flex-1 [@media(max-height:699px)]:border-t-0">
        <SoundLevels
          onOpenSound={() => {
            setScreensOpen(true);
          }}
        />
      </div>
    </div>
  );
  const byFolder = usePlaylistFolders();
  // The library's sheet over the playlists, unless it stands aside for a drag from it (Session 44).
  const libraryOpen = useLibraryTab((s) => s.open);
  const libraryAside = useDragging((s) => s.aside);
  const libraryOver = libraryOpen && !libraryAside;
  const dashboardOpen = useNodes((s) => s.dashboard);
  const streamOpen = useStream((s) => s.panelOpen);
  const networkOpen = useNetwork((s) => s.open);
  // The Sabha flow's space (alpha.27 flowspace27): open or shut, remembered on this computer.
  const flowOpen = useFlowPanel((s) => s.open);
  const platform = info?.platform ?? 'darwin';

  const openScreens = useCallback(() => {
    setScreensOpen(true);
  }, []);
  // Asked from elsewhere (alpha.22: Set up Stage screen…, in the Stage screen panel and the line under the top bar).
  useEffect(
    () =>
      useScreens.subscribe((now, before) => {
        if (now.openAsked !== before.openAsked) setScreensOpen(true);
      }),
    [],
  );
  const practising = usePractice((s) => s.on);
  const run = useCallback(
    (action: OperatorAction, slot?: number) => {
      // The practice show takes the show's keys while it is on (Session 26g): never the engine's. Screens, the keys
      // sheet, Uncover, and Audience and Stage (Session 50: real displays, not a step of the show) still act.
      const windowOnly =
        action === 'openScreens' ||
        action === 'showKeys' ||
        action === 'uncoverControls' ||
        action === 'toggleAudience' ||
        action === 'toggleStage';
      if (!windowOnly && practiceKey(action)) return;
      // The quick bar's pins (Session 55, Part 8): a click on one, or Alt+1 to Alt+8.
      if (action === 'quickBar') {
        if (slot !== undefined) void pressQuick(slot);
        return;
      }
      void runAction(action, { openScreens, showKeys: showKeysSheet });
    },
    [openScreens],
  );
  useKeymap(platform, run);
  // The menu bar's Tools menu (Session 60, x36): its item's window, here.
  useEffect(
    () =>
      window.drashti.app.onShowTool((item) => {
        try {
          // Ready? (alpha.27) and Picture in Picture (alpha.28 P8) are windows of their own, no tool under LIVE:
          // openTool opens them.
          if (item !== 'ready' && item !== 'picture-in-picture')
            toolDockStore.request(toolForMenu(item), 'external');
        } finally {
          // Drawer admission can be deferred by a modal; the menu's existing dialog action still runs once.
          openTool(item);
        }
      }),
    [],
  );
  // A Lower Thirds studio open already closes as the practice show begins (rc4 review 9): it works the hall.
  useEffect(() => closeStudioAsPracticeBegins(), []);
  // So do the Messages and Timers windows (review 10): popped out, they work the hall too.
  useEffect(() => closeToolWindowsAsPracticeBegins(), []);
  // A message changed in its own small window (alpha.28, P11): its Undo is here.
  useEffect(() => connectToolWindowChanges(), []);
  // Pin to the quick bar (Session 55, Part 8) in the one right-click menu, while Pro Mode's window is up.
  useEffect(() => addFileMenuItems(quickMenuItems), []);
  // Print words… and Save words as PDF… (a singers' sheet, alpha.22) on a library presentation, Pro Mode's only.
  useEffect(() => addWordsPrintToMenu(), []);
  // Files dropped anywhere on the window are imported, as on the presentation list (which takes
  // its own drops): an operator drags a deck onto Drashti, wherever it lands (Session 16). A folder becomes a smart
  // playlist following it, at once, nothing asked (Session 56, the owner's item 5). Into the open playlist; with none
  // open, a small window asks for a new playlist or folder for them (Session 60, x36: playlists/DropNewDialog.tsx).
  useEffect(() => {
    const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes('Files') === true;
    const over = (e: DragEvent) => {
      if (!hasFiles(e) || !e.dataTransfer) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    };
    const drop = (e: DragEvent) => {
      if (!hasFiles(e) || !e.dataTransfer) return;
      e.preventDefault();
      const paths = Array.from(e.dataTransfer.files)
        .map((f) => window.drashti.files.pathFor(f))
        .filter((p) => p !== '');
      const destination = openImportDestination();
      if (paths.length > 0)
        void dropFolders(paths, (files) => {
          if (destination !== null) return importPaths(files, undefined, destination);
          askWhereFilesGo(files);
          return undefined;
        });
    };
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
    };
  }, []);
  // A MIDI controller's pads, as keys are.
  useEffect(() => {
    setMidiHandler((action) => {
      if (action.kind === 'next') run('next');
      else if (action.kind === 'back') {
        if (!practiceKey('back')) void runBack();
      } else if (action.kind === 'clearAll') run('clearAll');
      else if (action.kind === 'blackout') run('toggleBlackout');
      // The Wallpaper, in the Logo's place (Session 55): a pad mapped to the Logo before then is read as it.
      else if (action.kind === 'wallpaper') run('toggleWallpaper');
      // A pad mapped to a macro before Session 44 does nothing: macros are gone (the mapping is kept).
    });
    return () => {
      setMidiHandler(null);
    };
  }, [run]);
  // Leaving Pro Mode (for Simple Mode) ends a practice show: it never appears there.
  useEffect(
    () => () => {
      stopPractice();
      closeWelcome();
      // A question about turning a screen off (Session 50) is Pro Mode's: it goes with it.
      cancelAsk();
    },
    [],
  );
  // The first start's welcome (Session 26g), once per library; else the setup wizard by itself on a
  // first start as before; and the wizard from View > Set Up Screens… (Pro Mode only), which also
  // ends a practice show.
  useEffect(() => {
    void window.drashti.setup.state().then((state) => {
      if (state.welcome) openWelcome();
      else if (state.firstRun) void openSetup(1);
    });
    return window.drashti.setup.onOpen(() => {
      setScreensOpen(false);
      stopPractice();
      closeWelcome();
      // Straight to the displays (Session 44): one click each, the rest after them.
      void openSetup(1);
    });
  }, []);

  return (
    // Never narrower or shorter than the columns need (Session 15): with the text made larger (200%
    // on a 1280 × 720 display leaves 640 × 360) the window scrolls rather than cutting the Live column off.
    <div className="flex h-full bg-ink min-h-[540px] min-w-[960px] flex-col">
      <Header platform={platform} onOpenScreens={openScreens} />
      {/* When access ends (Session 54): in the flow, so it never covers the show controls. No internet is said in the
          status bar, in place of the version (alpha.24, the owner's QA24-ACCESS-STRIP A). */}
      <AccessEndsNotice />
      {/* A hall screen that stopped (Session 26h): in the flow, so it never covers the show controls. */}
      <EngineUnread />
      <StoppedScreens />
      {/* A display plugged in, given its job by itself (Session 55), and Stage on with no Stage screen: said in the
          status bar (alpha.24, lead 2's screensaid), so nothing here moves as it comes. */}
      <NoSoundNotice />
      <StreamPageStopped />
      {/* Drashti's sound stopped: its sound player kept failing (x53): in the flow too. */}
      <SoundPlayerStopped />
      <VideoInputNotice platform={platform} />
      <RecoveryBanner />
      {practising ? (
        <PracticeShow platform={platform} run={run} />
      ) : (
        <Columns
          left={
            // Session 44: the playlists have the whole column, the open folder playlist's folders under them,
            // and the library opens over both from the Library button; the Sabha flow (alpha.27 flowspace27, the
            // owner's O31: "a space of its own … like clicking library opens a new GUI") opens over them from its
            // button beside it, one space at a time; this window only, never a screen.
            <LeftColumn
              head={<SpaceButtons library flow />}
              top={<PlaylistPanel platform={platform} />}
              bottom={byFolder ? <PlaylistFolders /> : null}
              // The wallpapers (Session 55, Part 6), under the playlists, just above the bar of clears.
              wallpapers={<WallpapersPanel />}
              over={
                <>
                  <LibrarySheet platform={platform} />
                  <SabhaFlowPanel />
                </>
              }
              covered={libraryOver || flowOpen}
              foot={<UndoBar platform={platform} />}
            />
          }
          middle={
            // The open playlist, the whole middle (Session 55, Part 4: the slides area under it went); no playlist
            // open, the library's chosen presentation as rows.
            <Middle platform={platform} />
          }
          right={
            // The LIVE block stands still and what is under it scrolls (alpha.21, the owner's "this stays still
            // everything else is scrollable in this window"): LiveColumn.
            <LiveColumn
              still={
                <>
                  {/* Oops beside the LIVE word (alpha.28 UI P5, Direction A). */}
                  <LivePreview oops={<Oops platform={platform} run={run} />} />
                  {/* The live zoom's buttons on Up next's line while a picture is up (alpha.27, the owner's review of 8
                  Dec, item 1; Oops's line until alpha.28): 24 px, so nothing moves as they come and go and no bar
                  moves them. */}
                  <NextBack platform={platform} run={run} tools={<LiveZoomControls />} />
                  {/* The levels (`levels`) right under Up next from 700 px tall (alpha.28, a28-live-steady, the LIVE
                  column audit's L1): until then the time bars' room, the cued video's card and LIVE's own rows came above
                  them, so a video going live dropped the levels, their mutes and the input's button (a show control) 76
                  px, and a pointer left on the Audio slider was then over the video's time bar. Everything that comes and
                  goes is under them there; the block is as tall as before in every state. 6 px over its line (alpha.27,
                  the owner's review of 8 Dec, item 1: the gap over the levels; it was 12 px, and in Depth, where the line
                  is not drawn, 21 px of nothing between Oops and Audio). Below 700 px tall (useCompactWindow) they stay
                  the block's last, as before: one row there (alpha.28, ui29 P4e, the owner's "Yes, both" of 11 Dec), the
                  input's button its icon alone before the levels, as Simple Mode's Record, so LIVE keeps its whole
                  picture and stands in CI's 1024 × 645 with a video input chosen; and above the bars they would put the
                  cued video's Go 46 px lower, under a notice at 1024 × 645 (video-cue-still.spec.ts). The UI pass's live
                  column (P4) had them there in a slim 33 px row, but that still put Go under a long notice stack's 72 px
                  (a25-ui3-followups.spec.ts, the notices' floor in LiveColumn.tsx), so for alpha.28 they stay last here
                  (the lead, 12 Dec); another place below 700 px is the art director's, after the release. */}
                  {compact ? null : levels}
                  {/* The time bar for what plays (Session 54), under Next and Back (and the levels) so they never move.
                  Under it (`under`) the cued video's card (alpha.24, lead 2's cuestill: it came above the picture,
                  moving it 66 px); Go stays in sight at CI's 1024 × 645 with a video's bar up and every section open
                  (video-cue-still.spec.ts). One wrapped bar's room is kept while bars or the card are up (alpha.25,
                  liverows2), so the first, growing or extra bar never moves Go or Cancel: the card's video starts with
                  its bar on Go. Extra bars scroll within it. No bars and no card leave no kept room: a picture alone no
                  longer keeps it (alpha.27, item 1: its zoom buttons opened the room, 68 px with no bar in it). */}
                  <PlayingBars className="px-3 pt-2" under={<VideoCueStrip />} />
                  {/* LIVE's own rows and lines (alpha.24, liverows): under the show controls, so they never move them. */}
                  <LiveLines />
                  {/* Resume where it stopped (alpha.20): "Resume at …" for a long file's first 30 s. */}
                  <ResumeOffers />
                  <MarkerJumps />
                  {/* Below 700 px tall, the levels the block's last (above, at `compact ? null : levels`). */}
                  {compact ? levels : null}
                </>
              }
              rest={
                <ToolDock
                  mode="pro"
                  renderTool={(id) => {
                    switch (id) {
                      case 'audio':
                        return <AudioGroup platform={platform} section />;
                      case 'stage':
                        return <StageMessageControl />;
                      case 'messages':
                        return <MessagesPanel />;
                      case 'chat':
                        return <ChatSection />;
                      case 'timers':
                        return <TimersPanel />;
                      case 'lower-thirds':
                        return <LowerThirdsPanel platform={platform} />;
                      case 'video-inputs':
                        return <VideoInputsSection />;
                      // Not a Pro tool: Picture in Picture is the top bar's alone (the owner, 11 Dec 2026: "only
                      // keep on top"; tool-dock-state.ts PRO_TOOL_IDS).
                      case 'picture-in-picture':
                        return null;
                      case 'qr-code':
                        return <QrCodeSection />;
                      case 'midi':
                        return <MidiSection />;
                      case 'osc':
                        return <OscSection />;
                    }
                  }}
                />
              }
            />
          }
        />
      )}
      <NoticeArea platform={platform} onOpenScreens={openScreens} />
      <LinkDialog />
      {/* A chat message's popup (alpha.24): over the middle column's foot, so above the quick bar and the bar of clears
      together, over none of their buttons; without the columns (the practice show), just above them. */}
      <ChatPopup />
      {/* The quick bar (Session 55, Part 8), just above the bar of clears: hidden when empty. */}
      <QuickBar platform={platform} run={run} />
      <LayerBar platform={platform} run={run} />
      {/* No status bar since alpha.28.1 (the owner: "also remove this line from bottom"): each of its parts has a home
          of its own (StatusBar.tsx), so the bar of clears is the window's last line. */}
      <AppInfoMark info={info} />

      <RemoveConfirm undoKey={shortcutText('undo', platform)} />
      <RemovePlaylistConfirm undoKey={shortcutText('undo', platform)} />
      <MediaRemoveConfirm undoKey={shortcutText('undo', platform)} />
      {/* Session 55 (Part 14): a playlist's rows taken out, asked first when one is up, or a folder. */}
      <RemoveItemsConfirm undoKey={shortcutText('undo', platform)} />
      {/* The one right-click menu (Part 14), and jump by number (Part 4). */}
      <FileMenu platform={platform} />
      <JumpBox />
      <WordsEditor platform={platform} />
      <SetupWizard platform={platform} />
      <Welcome />
      <AppearanceDialog />
      <VideoInputDialog platform={platform} />
      <PipDialog />
      {/* Edit › Simple Mode Features… (alpha.22). */}
      <SimpleFeaturesDialog />
      {/* The MIDI controller's section, or Tools › MIDI Controller… (Session 60, x36). */}
      <MidiDialogHost />
      {/* Files dropped with no playlist open: a new playlist or folder for them (Session 60, x36). */}
      <DropNewDialog />
      {/* Ready? and New › QR code… (Session 55, Part 8). */}
      <ReadyDialog />
      <QrSlideDialog />
      {/* An audio playlist file's entries not taken (Audio's + › Import): here, not in Audio, so it is said at once
      with Audio folded, and never comes up later as Audio opens (alpha.22's review). */}
      <M3uReport audio />
      {streamOpen && <StreamPanel />}
      {networkOpen && <NetworkPanel />}
      <StreamSettings />
      <StageLayoutEditor platform={platform} />
      {/* Picture in Picture's layouts (alpha.28, P10): Edit layouts… in any window opens it here. */}
      <PipLayoutEditor platform={platform} />
      <CalendarDialog />
      <BackupsDialog />
      <EventsOutDialog />
      <DropFolderDialog />
      {/* File › Opening… (Session 55). */}
      <OpeningDialog />
      {/* File › Live Captions… (Session 55, Part 10). */}
      <CaptionsDialog />
      {/* Help › Caption and Translation Models… (alpha.22, cap-pack). */}
      <ModelPacksDialog />
      <UpdatesDialog />
      <KeysSheet platform={platform} />
      <ScreenSwitchAsk platform={platform} />
      <GuidesDialog />
      <ManualDialog />
      <ReportDialog />
      <AboutDialog />
      <MarkersDialog />
      <PictureEditor />
      {/* Media information… (alpha.20, Q60-34 item 1): a video's or a sound's file, as FFmpeg reads it. */}
      <MediaInfoDialog platform={platform} />
      {/* Sound and picture… (alpha.20): a file's own tone and delays (Pro Mode). */}
      <SoundPictureDialog />
      <EditVideoDialog />
      <CombineVideosDialog />
      {dashboardOpen && (
        <ScreensDashboard
          simple={false}
          onSetUp={() => {
            closeDashboard();
            setScreensOpen(true);
          }}
        />
      )}
      {screensOpen && (
        <ScreensPanel
          platform={platform}
          onClose={() => {
            setScreensOpen(false);
          }}
        />
      )}
    </div>
  );
}
