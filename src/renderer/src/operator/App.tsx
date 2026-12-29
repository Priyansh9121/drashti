import { MovingLight31 } from '../appearance/MovingLight';
import { CaptionCleanHost } from '../video-captions/CaptionCleanHost';
import { PersistentLive } from './live/PersistentLive';
import { closeToolWindowsAsPracticeBegins, connectToolWindowChanges } from './tools/tool-windows';
import { ChatPopup } from '../chat/ChatPop';
import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import type { AppInfo } from '../../../shared/help/app-info';
import { connectEngine } from '../engine/engine-store';
import { watchComing } from '../library/import/coming-store';
import { importPaths, watchImports } from '../library/import/import-store';
import { loadLibrary, watchLibrary } from '../library/list/library-store';
import { connectExtras } from '../library/import/extras-store';
import { connectSmart } from '../playlists/panel/smart-store';
import { connectSaves } from '../markers/save-store';
import { connectPictureLooks } from '../render/slide/picture-looks';
import { MediaInfoDialog } from '../library/list/MediaInfoDialog';
import { RemoveConfirm, RemoveItemsConfirm, RemovePlaylistConfirm } from '../library/list/RemoveConfirm';
import { MediaRemoveConfirm } from '../library/list/media-removal';
import { UndoBar } from '../library/undo/UndoBar';
import { WordsEditor } from '../library/words/WordsEditor';
import { addWordsPrintToMenu } from '../library/words/words-print';
import { connectSlideEditorSaves } from '../editor/open-editor';
import { connectAppearance } from '../appearance/appearance-store';
import { undoRemoval } from '../library/undo/undo';
import { ArrangementWallpapers } from '../wallpapers/ArrangementWallpapers';
import {
  dropFolders,
  loadTree,
  openImportDestination,
  watchPlaylists,
} from '../playlists/panel/playlist-store';
import { Flying31 } from '../playlists/rows/Flying31';
import { closeDashboard, useNodes } from '../nodes/nodes-store';
import { connectScreens, useScreens } from '../screens/screens-store';
import { cancelAsk, connectScreenSwitches } from './top-bar/screen-switches-store';
import { runAction, undoSimple, useTaskProgress } from './actions';
import { tell } from './notices/notice-store';
import type { OperatorAction } from '../../../shared/controls/keymap';
import { shortcutText } from '../../../shared/controls/keymap';
import { addFileMenuItems } from '../files/file-menu';
import { QuickBar } from '../quick-bar/QuickBar';
import { connectQuickBar, pressQuick, quickMenuItems, useQuickBar } from '../quick-bar/quick-bar-store';
import { Header } from './top-bar/Header';
import { LayerBar } from './live/LayerBar';
import { PracticeShow } from '../practice/PracticeShow';
import { practiceKey, stopPractice, usePractice } from '../practice/practice-store';
import { closeWelcome, openWelcome, Welcome } from '../setup/Welcome';
import { Middle } from './layout/Middle';
import { ArrangementListColumn } from './layout/columns/ArrangementLeftColumn';
import { ArrangementLiveTools } from './layout/columns/ArrangementLiveTools';
import { useArrangementColumnState } from './layout/columns/arrangement-column-state';
import { toggleLeftColumn } from './layout/columns/left-fold';
import { JumpBox } from './keys/JumpBox';
import { FileMenu } from '../files/FileMenu';
import { answerUndo } from '../ui/panels/edit-undo';
import { holdOpening } from '../ui/movement/motion';
import { StoppedScreens } from '../screens/StoppedScreens';
import { EngineUnread } from './start/EngineUnread';
import { NoSoundNotice } from '../stream/NoSoundNotice';
import { StreamPageStopped } from '../stream/StreamPageStopped';
import { SoundPlayerStopped } from './notices/SoundPlayerStopped';
import { ReadyDialog } from './tools/ReadyDialog';
import { QrSlideDialog } from '../library/import/QrSlideDialog';
import { M3uReport } from '../playlists/add/m3u-actions';
import { VideoInputNotice } from '../video-inputs/VideoInputNotice';
import { connectVideoInputs } from '../video-inputs/video-inputs-store';
import { GuidesDialog } from '../help/GuidesDialog';
import { showGuides } from '../help/guides-store';
import { ManualDialog } from '../help/ManualDialog';
import { AboutDialog } from '../help/AboutDialog';
import { showAbout } from '../help/about-store';
import { connectKeyHints } from '../help/help-store';
import { ReportDialog } from '../help/LazyReportDialog';
import { NetworkPanel } from '../network/LazyNetworkPanel';
import {
  AppearanceDialog,
  BackupsDialog,
  CombineVideosDialog,
  EditVideoDialog,
  EventsOutDialog,
  KeysSheet,
  MarkersDialog,
  OpeningDialog,
  PictureEditor,
  PipDialog,
  PipLayoutEditor,
  ScreensDashboard,
  ScreensPanel,
  SetupWizard,
  SoundPictureDialog,
  StreamPanel,
  StreamSettings,
  useDialogsWarm,
  VideoInputDialog,
} from './LazyDialogs';
import { showReport } from '../help/report-store';
import { showManual } from '../help/manual-store';
import { toggleToolPanel } from './tools/tool-panel-store';
import { toolDockStore } from './tools/tool-dock-store';
import { toolForMenu } from './live/live-tools';
import { RecoveryBanner } from './start/RecoveryBanner';
import { AccessEndsNotice } from '../access/AccessEndsNotice';
import { StageMessageControl } from './tools/StageControls';
import { InputOnAudience } from './live/InputOnAudience';
import { AppInfoMark, NoticeArea } from './notices/StatusBar';
import { ScreenSwitchAsk } from './top-bar/ScreenSwitches';
import { TimersPanel } from './timers/TimersPanel';
import { MessagesPanel } from './messages/MessagesSection';
import { StageLayoutEditor } from '../stage/LazyStageLayoutEditor';
import { connectSound } from '../sound/sound-store';
import { setMidiHandler, startMidi } from '../midi/midi-store';
import { MidiDialogHost } from '../midi/MidiTool';
import { MidiSection, OscSection, openTool, QrCodeSection, VideoInputsSection } from './start/SetupTools';
import { askWhereFilesGo, DropNewDialog } from '../playlists/add/DropNewDialog';
import { OscControl } from '../osc/OscControl';
import { connectOsc } from '../osc/osc-store';
import { LowerThirdsPanel } from '../lower-thirds/LowerThirdsPanel';
import { closeStudioAsPracticeBegins } from '../lower-thirds/lower-thirds-store';
import { runBack } from './actions';
import { confirmWork31 } from './keys/confirm-work';
import { CalendarDialog } from '../calendar/CalendarDialog';
import { isTyping, useKeymap } from './keys/useKeymap';
import { KeepScreensQuestion } from './top-bar/KeepScreens';
import { connectKeepScreens } from './top-bar/keep-screens-store';
import type { OperatorMode } from '../../../shared/controls/mode';
import { connectMode, useMode } from './top-bar/mode-store';
import { startToday } from './today/today-store';
import { connectSingleKeys, useSingleKeys } from './keys/single-keys-store';
import { closeProDialogs } from './start/pro-dialogs';
import { useStartMarks } from './start/start-marks';
import { DropFolderDialog } from '../drop/DropFolderDialog';
import { UpdatesDialog } from '../updates/UpdatesDialog';
import { LinkDialog } from '../links/LinkDialog';
import { showKeysSheet } from './keys/keys-sheet-store';
import { SimpleApp } from '../simple/SimpleApp';
import { SimpleFeaturesDialog } from '../simple/SimpleFeaturesDialog';
import { connectSimpleFeatures } from '../simple/simple-features-store';
import { connectStageColours } from './tools/stage-colours';
import { openSetup } from '../setup/setup-store';
import { connectNetwork, useNetwork } from '../network/network-store';
import { ChatSection } from '../chat/ChatSection';
import { connectStream, useStream } from '../stream/stream-store';

// The window is still opening until its first data is in and drawn: taken as this code loads (ui/movement/motion.ts).
const firstData = holdOpening();
let readFirst: () => void = () => undefined;
const firstRead = new Promise<void>((resolve) => {
  readFirst = resolve;
});
/** The window is drawn by then, whatever has not been read yet (ms). */
const FIRST_READ_MS = 2000;

/**
 * Whether what the first drawing shows has been read: the library, the playlists and, in Pro Mode, whether Today greets.
 * Drawn before it, an older iMac showed the empty library's page, then the real one, then Today, within 0.3 s (its
 * recording, 29 Dec 2026).
 */
function useFirstRead(mode: OperatorMode | null): boolean {
  const [read, setRead] = useState(false);
  useEffect(() => {
    if (mode === null) return;
    const done = () => {
      setRead(true);
    };
    const limit = setTimeout(done, FIRST_READ_MS);
    void Promise.all([firstRead, mode === 'pro' ? startToday() : null]).then(done);
    return () => {
      clearTimeout(limit);
    };
  }, [mode]);
  useEffect(() => {
    if (read) void firstRead.then(firstData);
  }, [read]);
  return read;
}

/** Everything that keeps the window up to date, connected once as it opens. */
function useConnections(setInfo: (info: AppInfo) => void): void {
  useEffect(confirmWork31, []);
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
    watchComing();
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
    // The window opens settled with what its first data shows (ui/movement/motion.ts).
    void Promise.allSettled([loadLibrary(), loadTree()]).then(readFirst);
    // Edit > Undo: in a field with something typed, the typing (ui/panels/edit-undo.ts); elsewhere it brings back
    // the last removal, or in Simple Mode puts back what Clear all took down while Put it back is offered, else (Session
    // 55, Part 18: Simple Mode deletes, renames and drags its playlist's rows too) brings back the last of those.
    const offUndo = answerUndo({
      undo: () => {
        // From a field never the hall: what Clear all took down comes back by its own button there.
        if (useMode.getState().mode === 'simple' && !isTyping(document.activeElement)) void undoSimple();
        else void undoRemoval();
      },
    });
    // Slides saved in the slide editor's window (Session 55, Part 17a): one change for Undo here.
    const offEditorSaves = connectSlideEditorSaves();
    // Things the main process tells the operator (for example where diagnostics were saved).
    const offNotice = window.drashti.app.onNotice(tell);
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
      if (text) tell(text);
    });
    // Files dropped where nothing takes them are never opened as a page (Pro Mode imports them,
    // below; Simple Mode into its one playlist, Session 55, Part 18). Heard as they come, too: ui/lists/drags-over.ts.
    const ignoreDrop = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) e.preventDefault();
    };
    window.addEventListener('dragenter', ignoreDrop);
    window.addEventListener('dragover', ignoreDrop);
    window.addEventListener('drop', ignoreDrop);
    void window.drashti.app.getInfo().then(setInfo);
    return () => {
      offUndo();
      offEditorSaves();
      offNotice();
      offReport();
      offAbout();
      offProgress();
      offKeys();
      offGuides();
      offManual();
      window.removeEventListener('dragenter', ignoreDrop);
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
  // Before the window's first drawing: a key never shows and then goes as it opens. Here, for as long as the window is
  // there: from the bar, which each mode draws for itself, its mark on <html> went and came back at every change of Pro
  // and Simple, and each time every icon, key and button was styled again.
  useLayoutEffect(() => connectKeyHints(window), []);
  const read = useFirstRead(mode);
  // Rare dialogs' and panels' chunks once the window has drawn and is idle (LazyDialogs.tsx).
  useDialogsWarm();
  // Where its start's time went, for the log (question 36 of Session 54).
  useStartMarks(mode !== null, keysKnown, info !== null, read);
  if (mode === null || !keysKnown || !read) return null;
  return (
    <>
      <PersistentLive>
        {mode === 'simple' ? <SimpleApp info={info} /> : <ProApp info={info} />}
      </PersistentLive>
      <CaptionCleanHost />
      <Flying31 />
      <OscControl />
      {/* Keep these screens? (Session 50): in either mode, after a change that put an output on a display. */}
      <KeepScreensQuestion platform={info?.platform ?? 'darwin'} />
    </>
  );
}

function ProApp({ info }: { info: AppInfo | null }) {
  const [screensOpen, setScreensOpen] = useState(false);
  const { columnSizes, onColumnResize } = useArrangementColumnState();
  const pinCount = useQuickBar((state) => state.pins.length);
  const dashboardOpen = useNodes((s) => s.dashboard);
  const streamOpen = useStream((s) => s.panelOpen);
  const networkOpen = useNetwork((s) => s.open);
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
      if (action === 'foldPlaylists') {
        toggleLeftColumn();
        return;
      }
      if (action === 'allTools') {
        toggleToolPanel();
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
  useEffect(() => addFileMenuItems(quickMenuItems, { at: 'more' }), []);
  // Print words… and Save words as PDF… (a singers' sheet, alpha.22) on a library presentation, Pro Mode's only.
  useEffect(() => addWordsPrintToMenu(), []);
  // Files dropped anywhere on the window are imported, as on the presentation list (which takes
  // its own drops): an operator drags a deck onto Drashti, wherever it lands (Session 16). A folder becomes a smart
  // playlist following it, at once, nothing asked (Session 56, the owner's item 5). Into the open playlist; with none
  // open, a small window asks for a new playlist or folder for them (Session 60, x36: playlists/add/DropNewDialog.tsx).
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
    window.addEventListener('dragenter', over);
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', over);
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
      // A question about turning a screen off (Session 50) is Pro Mode's: it goes with it, as its windows do.
      cancelAsk();
      closeProDialogs();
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

  // Original native controls, rendered once in the current Pro/practice shell.
  const quickBar = pinCount > 0 ? <QuickBar platform={platform} run={run} /> : null;
  const bottomBar = <LayerBar platform={platform} run={run} arranged={!practising} />;
  // In a low window it gives 6 px of the empty room over it, so that the open tool keeps its 140 (ui-live-size.spec.ts).
  const liveAccessory = (
    <InputOnAudience className="px-3 pt-2 [@media(max-height:779px)]:pt-0.5" compact give="row" />
  );
  const alerts = (
    <>
      <AccessEndsNotice />
      <EngineUnread />
      <StoppedScreens />
      <NoSoundNotice />
      <StreamPageStopped />
      <SoundPlayerStopped />
      <VideoInputNotice platform={platform} />
      <RecoveryBanner />
    </>
  );

  return (
    <div
      className="relative flex h-full bg-ink min-h-[540px] [@media(min-height:480px)]:min-h-[480px] min-w-[960px] flex-col"
      data-light-ground=""
    >
      <MovingLight31 bar={practising ? 'practice' : 'show'} />
      {practising ? <Header platform={platform} onOpenScreens={openScreens} /> : null}
      {practising ? (
        <PracticeShow platform={platform} run={run} alerts={alerts} />
      ) : (
        <ArrangementLiveTools
          platform={platform}
          run={run}
          onOpenScreens={openScreens}
          screensOpen={screensOpen}
          onOpenSound={openScreens}
          columnSizes={columnSizes}
          onColumnResize={onColumnResize}
          liveAccessory={liveAccessory}
          slots={{
            left: <ArrangementListColumn platform={platform} foot={<UndoBar platform={platform} />} />,
            middle: <Middle platform={platform} />,
            wallpaper: <ArrangementWallpapers platform={platform} run={run} />,
            alerts,
            quickBar,
            bar: bottomBar,
          }}
          renderTool={(id) => {
            switch (id) {
              // The canonical owner9 composition supplies the one original AudioGroup.
              case 'audio':
                return null;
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
              case 'qr-code':
                return <QrCodeSection />;
              case 'midi':
                return <MidiSection />;
              case 'osc':
                return <OscSection />;
            }
          }}
        />
      )}
      <NoticeArea platform={platform} onOpenScreens={openScreens} />
      <LinkDialog />
      <ChatPopup />
      {practising ? (
        <>
          {quickBar}
          {bottomBar}
        </>
      ) : null}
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
