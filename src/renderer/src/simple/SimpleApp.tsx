import { ConsoleBrandTile, ConsoleModeGroup } from '../ui/buttons/ConsoleHeaderParts';
import { LivePreviewSlot } from '../operator/live/PersistentLive';
import { ChatPopup } from '../chat/ChatPop';
import { FilePlus, Link2 } from '../ui/drawing/icons';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppInfo } from '../../../shared/help/app-info';
import type { OperatorAction } from '../../../shared/controls/keymap';
import { shortcutText, SIMPLE_KEYMAP } from '../../../shared/controls/keymap';
import type { PlaylistItemInfo } from '../../../shared/playlists/playlists';
import { AccessEndsNotice } from '../access/AccessEndsNotice';
import { useAccess } from '../access/access-store';
import { FileMenu } from '../files/FileMenu';
import { GuidesDialog } from '../help/GuidesDialog';
import { ManualDialog } from '../help/ManualDialog';
import { AboutDialog } from '../help/AboutDialog';
import { ReportDialog } from '../help/LazyReportDialog';
import { useLibrary } from '../library/list/library-store';
import { RemoveItemsConfirm, RemovePlaylistConfirm } from '../library/list/RemoveConfirm';
import { UndoBar } from '../library/undo/UndoBar';
import { LinkDialog } from '../links/LinkDialog';
import { openLinkDialog } from '../links/link-store';
import { importPaths, importWithDialog } from '../library/import/import-store';
import { takeOff31 } from '../motion/cards/fly';
import { MediaInfoDialog } from '../library/list/MediaInfoDialog';
import { ResumeOffers } from '../markers/ResumeOffers';
import { PlayingBars } from '../markers/PlayingBars';
import { setMidiHandler } from '../midi/midi-store';
import { AudioGroup } from '../music/AudioGroup';
import { SoundLevels } from '../sound/SoundLevels';
import { NetworkBadge } from '../network/NetworkBadge';
import { OscBadge } from '../osc/OscControl';
import { useNodes } from '../nodes/nodes-store';
import { playItem, runSimpleAction, useNotice } from '../operator/actions';
import { EngineUnread } from '../operator/start/EngineUnread';
import { JumpBox } from '../operator/keys/JumpBox';
import { LayerBar } from '../operator/live/LayerBar';
import { KeysSheet, MarkersDialog, ScreensDashboard } from '../operator/LazyDialogs';
import { Columns, LeftColumn } from '../operator/layout/Layout';
import { SpaceButtons } from '../operator/layout/LibrarySheet';
import { LiveColumn } from '../operator/live/LiveColumn';
import { ToolDock } from '../operator/tools/ToolDock';
import { LiveLines } from '../operator/live/LivePreview';
import { leaveSimpleMode } from '../operator/top-bar/mode-store';
import { useDoubleClickSwitch } from '../operator/top-bar/mode-switch';
import { NextBack } from '../operator/keys/NextBack';
import { RecoveryBanner } from '../operator/start/RecoveryBanner';
import { AppInfoMark, NoticeArea, TodayCalendar } from '../operator/notices/StatusBar';
import { AccessOfflineNotice } from '../access/AccessOfflineNotice';
import { openDashboard } from '../nodes/nodes-store';
import { TopPip } from '../operator/top-bar/Header';
import { ScreensSummary } from '../operator/notices/StatusLine';
import { LiveStatus } from '../operator/notices/StatusLine';
import { useKeymap } from '../operator/keys/useKeymap';
import { OpenPlaylist } from '../playlists/panel/OpenPlaylist';
import { PlaylistFolders, usePlaylistFolders } from '../playlists/panel/PlaylistFolders';
import { PlaylistPanel } from '../playlists/panel/PlaylistPanel';
import {
  chooseLive,
  closePlaylist,
  dayDestination,
  dropFolders,
  importIntoPlaylist,
  nodeOf,
  loadTree,
  openPlaylist,
  playlistsUnread,
  usePlaylists,
} from '../playlists/panel/playlist-store';
import { PlaylistsUnread } from '../playlists/panel/PlaylistsUnread';
import { startRepeat } from '../playlists/rows/repeat-actions';
import { StoppedScreens } from '../screens/StoppedScreens';
import { NoSoundNotice } from '../stream/NoSoundNotice';
import { OnAirBadges } from '../stream/OnAirBadges';
import { RecordButton } from '../stream/RecordButton';
import { StreamPageStopped } from '../stream/StreamPageStopped';
import { SoundPlayerStopped } from '../operator/notices/SoundPlayerStopped';
import { Button } from '../ui/buttons/Button';
import { LookMotion } from '../appearance/LookMotion';
import { MovingLight31 } from '../appearance/MovingLight';
import { HeaderStates } from '../ui/drawing/Decoration';
import { LineFigure } from '../ui/drawing/LineFigure';
import { CentredPlace, EmptyState, Loading } from '../ui/panels/States';
import { Tooltip } from '../ui/panels/Tooltip';
import { GujaratiName } from '../ui/drawing/Mark';
import { wordmarkClass } from '../operator/top-bar/top-bar';
import { VideoInputNotice } from '../video-inputs/VideoInputNotice';
import { WallpapersPanel } from '../wallpapers/WallpapersPanel';
import { SimpleFirstRun } from './SimpleFirstRun';
import { SimpleFeatureSections } from './SimpleFeatureSections';
import { OperateOnly, useSimpleFeatures } from './simple-features-store';
import { SabhaFlowPanel } from '../sabha-flow/SabhaFlowPanel';
import { useFlowPanel } from '../sabha-flow/flow-store';

/*
 * Simple Mode (PLAN.md section 3; Session 55, Part 18: for a small sabha in the hall, or anywhere with one projector):
 * Pro Mode's window with everything taken out but what such a sabha needs, so a volunteer who has seen Pro Mode finds
 * everything where it was.
 * - The middle: the open playlist (as it comes, the one open when Drashti switched to Simple Mode; with none open, an
 *   empty place whose first thing added makes the day's: the main process says which, main/playlists/simple-playlist.ts), as Pro Mode's middle shows it:
 *   PDFs and decks as rows, pictures, videos and sounds; one click puts a row up; rows dragged about, with Undo; Add
 *   files… and From a Link… above it, and files dropped on it (or anywhere on the window: at its end) bring things
 *   in; a folder dropped becomes a smart playlist (Session 56); a row's right-click menu has Rename and Delete, and
 *   (Session 56, the owner: Pro Mode's own) Trim, Trim black and silence, Even loudness, When it ends and Edit
 *   slides… (Pro's slide editor).
 * - The left (Session 56, the owner's item 14): Pro Mode's playlists, with folders and smart playlists (New, Rename,
 *   Delete with Undo; a click opens one in the middle), the open folder playlist's folders under them, the wallpapers
 *   (Part 6) under both, and the Undo bar at the foot.
 * - The right: LIVE, Next and Back, the time bar (Play while something is paused: Session 54's question 14), and
 *   (Session 56) Pro Mode's Audio under them; no keys line (the owner: "Remove the keys line"), the bar's buttons show
 *   their keys.
 * - Along the bottom: Clear all (and Put it back after it), Slide, Background and Audio (Session 56), the Wallpaper
 *   and Black-out.
 * - Nothing else: no stream, no stage controls, no messages, timers or lower thirds, no screen setup (the screens set
 *   themselves, Part 1). The main process refuses the rest too (main/modes/simple-mode.ts): of the playlists, Simple Mode
 *   changes what Pro Mode's left column and a row's menu do, never a template, a slot or a share.
 * - Since alpha.22 (Pro Mode's Edit › Simple Mode Features…, the owner's "only 1-2 and max 3"): up to three of Pro
 *   Mode's tools under LIVE, each Pro Mode's own section under Audio, folded to begin with, with only what runs the
 *   show (simple/SimpleFeatureSections.tsx). The Sabha flow (alpha.23), when chosen, is at the top of the left column,
 *   as in Pro Mode, without what sets it up. Picture in Picture, chosen until an admin changes it (alpha.31), is the
 *   button at the top of the window alone, which opens its own window.
 * Back to Pro Mode: a double-click on Pro Mode at the top right, nothing typed (the owner's answer to question 12,
 * changed on 29 Oct 2026); from the keyboard, Enter twice. With Simple access (Part 19) there is no way to Pro Mode:
 * one line says so in its place, and the main process refuses it whatever asks.
 */

/** What Next says when it has nothing to start because the playlist could not be read (Session 39). */
const NEXT_UNREAD =
  'Next has nothing to start: Drashti couldn’t read the playlist. Press Try again beside it.';

// A video input item (Session 51) goes up through the playlist, as its Next does; Simple Mode never chooses one in
// Media (the engine refuses showInput).
const playable = (i: PlaylistItemInfo) =>
  (i.kind === 'presentation' && i.presentationName !== null) ||
  (i.kind === 'media' && !i.missing) ||
  (i.kind === 'input' && !i.missing);

/** This computer's access is Simple Mode only, as the list last said (Session 55). */
const useSimpleAccess = (): boolean => useAccess((s) => s.view?.mode === 'simple');

/**
 * The playlist Simple Mode opens as it comes (Session 56, the owner's item 14): what Pro Mode had open, or none
 * (alpha.33), as the main process says (main/playlists/simple-playlist.ts), opened in the middle once. After that
 * the volunteer opens any playlist on the left, as in Pro Mode, and none is forced back (until Session 56 the one
 * playlist was kept open there). True while that first answer is still to come.
 */
function useComingPlaylist(): boolean {
  const [coming, setComing] = useState(true);
  // What Pro Mode had open as Simple Mode came (null: none), for when it goes.
  const proHad = useRef(usePlaylists.getState().openId);
  // The playlist Simple Mode came with, once the main process said.
  const cameWith = useRef<string | null>(null);
  useEffect(() => {
    // Still the Simple Mode that asked (a switch back before the answer leaves it be).
    let gone = false;
    const asked = () => !gone;
    // Simple Mode shows the playlists, never the templates Pro Mode may have had in view.
    if (usePlaylists.getState().view !== 'playlists') usePlaylists.setState({ view: 'playlists' });
    void (async () => {
      const id = await window.drashti.app.simplePlaylist().catch(() => null);
      if (!asked()) return;
      cameWith.current = id;
      if (id !== null && !usePlaylists.getState().tree.some((n) => n.id === id)) await loadTree();
      if (asked() && id !== null && usePlaylists.getState().openId !== id) await openPlaylist(id);
      // None: never what Pro Mode had there that is no playlist (a template).
      if (asked() && id === null && usePlaylists.getState().openId !== null) closePlaylist();
      if (asked()) setComing(false);
    })();
    return () => {
      gone = true;
    };
  }, []);
  // Leaving Simple Mode with the playlist it came with still empty (nothing brought in), Pro Mode shows what it had open
  // before rather than an empty one; any other stays open there, what the volunteer worked on.
  useEffect(
    () => () => {
      chooseLive();
      const { openId: open, items, unread } = usePlaylists.getState();
      const had = proHad.current;
      // Pro Mode's template, which Simple Mode does not open, shows there again.
      if (open === null && cameWith.current === null && nodeOf(had)?.template) void openPlaylist(had ?? '');
      if (open === null || open !== cameWith.current || open === had) return;
      if (items.length > 0 || unread.itemsOf === open) return;
      if (had === null) closePlaylist();
      else void openPlaylist(had);
    },
    [],
  );
  return coming;
}

/**
 * Files dropped anywhere on the window (not on a row, or on the wallpapers, which take their own): at the end of the
 * open playlist; with none open, the first makes the day's playlist (alpha.33; until then the small window of Session
 * 60's x36, which Pro Mode has). A folder (Session
 * 56, the owner's item 5): a smart playlist following it, at once, nothing asked.
 */
function useDropsIntoPlaylist(): void {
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
      const playlistId = usePlaylists.getState().openId;
      const paths = Array.from(e.dataTransfer.files)
        .map((f) => window.drashti.files.pathFor(f))
        .filter((p) => p !== '');
      void dropFolders(paths, (files) => {
        if (playlistId !== null) return importIntoPlaylist(playlistId, null, files);
        return importPaths(files, undefined, dayDestination());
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
}

/**
 * The way back to Pro Mode (Session 55, Part 18; the owner, 11 Nov 2026: a double-click each way, nothing else): one
 * click says to double-click it; from the keyboard, Enter twice (mode-switch.ts). Small and at the top right, far from
 * the show's controls (Session 20).
 */
function ProModeButton() {
  const toPro = useDoubleClickSwitch('Pro Mode', () => {
    void leaveSimpleMode().then((message) => {
      if (message !== null) useNotice.setState({ text: message });
    });
  });
  return (
    <ConsoleModeGroup mode="simple" toggle={toPro}>
      <Tooltip content="Double-click (or press Enter twice) to switch to Pro Mode" side="bottom">
        <Button
          className="shrink-0"
          data-testid="simple-leave"
          aria-label="Pro Mode"
          data-console-mode-action=""
          onClick={toPro.onClick}
          onDoubleClick={toPro.onDoubleClick}
          data-space-next=""
        >
          <span className="console-mode-label-full">Pro Mode</span>
          <span className="console-mode-label-short" aria-hidden="true">
            Pro
          </span>
        </Button>
      </Tooltip>
    </ConsoleModeGroup>
  );
}

export function SimpleApp({ info }: { info: AppInfo | null }) {
  const platform = info?.platform ?? 'darwin';
  const simpleAccess = useSimpleAccess();
  const dashboardOpen = useNodes((s) => s.dashboard);
  const coming = useComingPlaylist();
  useDropsIntoPlaylist();
  // The open folder playlist's folders under the playlists, as in Pro Mode (Session 56).
  const byFolder = usePlaylistFolders();
  // The Sabha flow (alpha.23), when chosen in Pro Mode's Simple Mode Features…: its button at the top of the left
  // column, its space over the playlists (alpha.27 flowspace27).
  const flowChosen = useSimpleFeatures((s) => s.chosen.includes('sabha-flow'));
  const flowOpen = useFlowPanel((s) => s.open);
  const pipHere = useSimpleFeatures((s) => s.chosen.includes('picture-in-picture'));
  const items = usePlaylists((s) => s.items);
  const openId = usePlaylists((s) => s.openId);
  const treeUnread = usePlaylists((s) => s.unread.playlists);
  const repeating = usePlaylists((s) => s.tree.find((n) => n.id === s.openId)?.kind === 'repeat');
  // Next with nothing live starts the playlist: the row chosen (a click on a presentation's name chooses it, as in Pro
  // Mode), else its first that can play; a Repeat Slides playlist (Session 26d) starts going round.
  const unread = usePlaylists(playlistsUnread);
  const start = useCallback(async () => {
    // Nothing to start while the playlist could not be read (Session 39): say why, never nothing at all.
    if (unread) {
      useNotice.setState({ text: NEXT_UNREAD });
      return;
    }
    if (openId && repeating) return startRepeat(openId);
    const chosen = useLibrary.getState().item;
    const first =
      (chosen?.playlistId === openId ? items.find((i) => i.id === chosen.id && playable(i)) : undefined) ??
      items.find(playable);
    if (openId && first) await playItem(openId, first.id);
  }, [items, openId, repeating, unread]);
  const run = useCallback(
    (action: OperatorAction) => {
      void runSimpleAction(action, start);
    },
    [start],
  );
  useKeymap(platform, run, SIMPLE_KEYMAP);
  // A MIDI controller's pads do Simple Mode's own actions, the Wallpaper's too (a pad mapped to the Logo before
  // Session 55 is read as it); a pad mapped to a macro before Session 44 does nothing.
  useEffect(() => {
    setMidiHandler((action) => {
      if (action.kind === 'next') run('next');
      else if (action.kind === 'back') run('previous');
      else if (action.kind === 'clearAll') run('clearAll');
      else if (action.kind === 'blackout') run('toggleBlackout');
      else if (action.kind === 'wallpaper') run('toggleWallpaper');
    });
    return () => {
      setMidiHandler(null);
    };
  }, [run]);
  return (
    // As Pro Mode's (Session 15): never narrower or shorter than the columns need (arrangement-grid.css).
    <div
      className="relative flex h-full min-h-[540px] min-w-[960px] flex-col bg-ink [@media(min-height:480px)]:min-h-[480px]"
      data-testid="simple-mode"
      data-light-ground=""
    >
      <MovingLight31 />
      <header
        className="flex h-12 shrink-0 items-center gap-4 border-b border-line bg-header px-4 text-on-header"
        data-header=""
      >
        <LookMotion />
        {/* As Pro Mode's top bar: the name, no diya before it (the owner, 11 Dec 2026: "Both of those"), and its Gujarati
            name after it as there, where the bar has room (alpha.28 UI pass, P1: audit topbar T8; "Drashti" alone until
            then, in a bar with far more room than Pro Mode's). */}
        <div className="flex shrink-0 items-center gap-2.5">
          <ConsoleBrandTile />
          <h1 className="shrink-0 font-display text-base font-bold tracking-wide">Drashti</h1>
          <GujaratiName className={wordmarkClass(false)} />
        </div>
        <HeaderStates>
          <OnAirBadges />
          <NetworkBadge />
          <OscBadge />
          {/* Its end is cut, if it must be, rather than drawn over the way out beside it. */}
          <div className="min-w-0 flex-1 overflow-hidden">
            <LiveStatus />
          </div>
          {/* The access list not answering (alpha.28.1: in the status bar until then), last of the states, as in Pro Mode:
              what is live gives it its room. */}
          <AccessOfflineNotice />
        </HeaderStates>
        {/* The way back to Pro Mode (Session 20: small, at the top, far from the show's controls; Windows hides the
            menu bar). With Simple access (Session 55) there is none: one line says so in its place. */}
        {/* How many screens show, opening the screens dashboard (alpha.28.1: in the status bar until then). */}
        {pipHere && <TopPip />}
        <ScreensSummary onOpen={openDashboard} />
        {/* Today's date and festivals (alpha.28.1: in the status bar until then): Pro Mode has it at the end of the left
            column's space buttons, which Simple Mode shows only with the Sabha flow chosen; here it is always in sight. */}
        <TodayCalendar />
        {simpleAccess ? (
          // In the header's measured muted words (alpha.28 UI pass, P1: audit topbar T7; 80 % of on-header until then,
          // under 4.5:1 in looks where on-header sits near the floor), its why in the window's own tooltip.
          <Tooltip content="The person who approves access can give this computer Pro access." side="bottom">
            <span className="shrink-0 text-sm text-on-header-muted" data-testid="simple-access">
              Simple Mode only on this computer
            </span>
          </Tooltip>
        ) : (
          <ProModeButton />
        )}
      </header>
      <KeysSheet platform={platform} simple />
      <Columns
        left={
          // Pro Mode's left column but the library (Session 56, the owner's item 14: "Several playlists on the left,
          // with folders, as in Pro Mode, and smart playlists"): the playlists, the open folder playlist's folders under
          // them, the wallpapers (Part 6) under both, and Undo at the foot.
          <LeftColumn
            // The Sabha flow (alpha.23; its own space, alpha.27 flowspace27), as in Pro Mode, without Choose PDF…,
            // Replace… or Remove (OperateOnly): its button alone at the top, no library here.
            head={
              flowChosen ? (
                <OperateOnly.Provider value={true}>
                  <SpaceButtons library={false} flow calendar={false} />
                </OperateOnly.Provider>
              ) : null
            }
            top={<PlaylistPanel platform={platform} simple />}
            bottom={byFolder ? <PlaylistFolders /> : null}
            wallpapers={<WallpapersPanel />}
            over={
              flowChosen ? (
                <OperateOnly.Provider value={true}>
                  <SabhaFlowPanel />
                </OperateOnly.Provider>
              ) : null
            }
            covered={flowChosen && flowOpen}
            foot={<UndoBar platform={platform} />}
          />
        }
        alerts={
          // When access ends (Session 54): in the flow, never over the show's controls. No internet is said in the top
          // bar, as in Pro Mode (alpha.24).
          <>
            <AccessEndsNotice />
            <RecoveryBanner />
            {/* A hall screen that stopped (Session 26h), or no sound on the stream (Session 31): in the flow, so
                they never cover the show's controls. */}
            <EngineUnread />
            <StoppedScreens />
            {/* A display plugged in, given its job by itself (Session 55), and Stage on with no Stage screen: said in the
                status bar, as in Pro Mode (alpha.24), with no Change… (Simple Mode changes no screen). */}
            <NoSoundNotice />
            <StreamPageStopped />
            {/* Drashti's sound stopped: its sound player kept failing (x53): said here too. */}
            <SoundPlayerStopped />
            <VideoInputNotice platform={platform} />
            {/* Here too (alpha.31): they go as the first slide goes live, and LIVE, Back and Next stay where they are. */}
            <SimpleFirstRun platform={platform} />
          </>
        }
        middle={
          <main aria-label="Playlist" className="flex min-h-0 flex-1 flex-col">
            <div className="flex min-h-0 flex-1 flex-col bg-panel" data-testid="centre-playlist">
              {openId !== null ? (
                <OpenPlaylist platform={platform} simple />
              ) : treeUnread ? (
                <div className="p-3">
                  <PlaylistsUnread what="playlists" size="lg" />
                </div>
              ) : coming ? (
                <Loading label="Opening the playlist…" className="flex-1" />
              ) : (
                // None open (Session 56: its open one deleted, or the last one): empty, never a stale one.
                <CentredPlace data-testid="no-playlist-open">
                  <EmptyState
                    figure={<LineFigure name="shelf" />}
                    title="No playlist open"
                    action={
                      <span className="flex flex-wrap justify-center gap-2">
                        <Button
                          size="sm"
                          icon={FilePlus}
                          data-testid="empty-add-files"
                          onClick={() => void importWithDialog('files', dayDestination(takeOff31()))}
                        >
                          Add files…
                        </Button>
                        <Button
                          size="sm"
                          icon={Link2}
                          data-testid="empty-from-link"
                          onClick={openLinkDialog}
                        >
                          From a Link…
                        </Button>
                      </span>
                    }
                  >
                    Drop files here: the first makes a new playlist. Or open one on the left.
                  </EmptyState>
                </CentredPlace>
              )}
            </div>
          </main>
        }
        right={
          // Pro Mode's live column (alpha.21): the LIVE block stands still, Audio scrolls under it (LiveColumn, which
          // holds what is placed out of the flow in it: Session 56).
          <LiveColumn
            still={
              <>
                <LivePreviewSlot />
                {/* Oops's key (F9) still acts here; its button is Pro Mode's. */}
                {/* What Next puts up, in words under them (Session 54: a file it misses named before it goes up). */}
                <NextBack
                  platform={platform}
                  run={run}
                  oops={false}
                  canStart={items.some(playable)}
                  caption
                />
                {/* The time bar for what plays (Session 54), under Next and Back: Play while paused (question 14).
                One wrapped bar's room is kept while bars are up (alpha.25, liverows2), so an extra bar moves nothing;
                with none up, no room is. The live zoom's buttons were under it, and kept that room open with no bar in
                it, until alpha.31 (operator/live/PersistentLive.tsx). */}
                <PlayingBars className="px-3 pt-2" under={null} />
                {/* LIVE's own rows and lines (alpha.24, liverows), as in Pro Mode: under Next, Back and the bars. */}
                <LiveLines />
                {/* Resume where it stopped (alpha.20; the owner's "Yes, all A" to Q60-39: Simple Mode has it too). */}
                <ResumeOffers />
                {/* Record (Session 56, the owner's item 19): sound or video, on air or off, under the time bar and above
                Audio; its folder is chosen in Pro Mode. Then the sound's Audio and Video levels and mutes (X33), as in
                Pro Mode: the block's last, 6 px over its line (alpha.27, item 1). Below 700 px tall the two share one row
                under the line, Record its icon alone (alpha.28, ui29 P4e, the owner's "Compact LIVE block", as the mutes
                are): LIVE's whole picture still leaves the sections their room in Windows' 1008 × 681 and stands in CI's
                1024 × 645 (video-cue-still.spec.ts, ui-live-size.spec.ts). Record's cell keeps no room after it there
                (pr-0, in the Depth look too: look-depth.css), and the strip is the container its levels measure
                ("strip"): where a scrollbar's room leaves it less than they need side by side, they go one under the
                other (SoundLevels.tsx; simple-sound-strip.spec.ts). */}
                <div className="[@media(max-height:699px)]:mt-1.5 [@media(max-height:699px)]:flex [@media(max-height:699px)]:items-center [@media(max-height:699px)]:border-t [@media(max-height:699px)]:border-line">
                  <div
                    className="px-3 pt-[calc(0.5rem_-_var(--live-give-row,0px))] [@media(max-height:699px)]:shrink-0 [@media(max-height:699px)]:empty:hidden [@media(max-height:699px)]:pt-0 [@media(max-height:699px)]:pr-0"
                    data-live-give="row"
                    data-simple-record=""
                  >
                    <RecordButton compact />
                  </div>
                  <div className="@container/strip mt-1.5 border-t border-line [@media(max-height:699px)]:mt-0 [@media(max-height:699px)]:min-w-0 [@media(max-height:699px)]:flex-1 [@media(max-height:699px)]:border-t-0">
                    <SoundLevels />
                  </div>
                </div>
              </>
            }
            rest={
              <ToolDock
                mode="simple"
                renderSlots={(slot) => (
                  <>
                    {slot('audio', <AudioGroup platform={platform} />)}
                    <SimpleFeatureSections platform={platform} renderSlot={slot} />
                  </>
                )}
              />
            }
          />
        }
      />
      <NoticeArea platform={platform} onOpenScreens={null} />
      <LinkDialog />
      {/* A chat message's popup (alpha.24): over the middle column's foot, just above Simple Mode's show buttons. */}
      <ChatPopup />
      <LayerBar platform={platform} run={run} simple />
      {/* No status bar since alpha.28.1 (the owner: "also remove this line from bottom"): its parts are in the top bar,
          LIVE's Audio row, the left column and the notices' cards (operator/notices/StatusBar.tsx). */}
      <AppInfoMark info={info} />
      {/* A row's right-click menu, its Delete's question when it is up, and From a Link…. */}
      <FileMenu platform={platform} />
      {/* A playlist video's Trim prepares a new cut for its row (Session 57). */}
      <MarkersDialog copies={false} />
      {/* Media information… (alpha.20; the owner's "Yes, all A" to Q60-39: Simple Mode has it too). */}
      <MediaInfoDialog platform={platform} simple />
      <RemoveItemsConfirm undoKey={shortcutText('undo', platform)} />
      {/* Delete… of a playlist or a folder (Session 56), asked first, with Undo. */}
      <RemovePlaylistConfirm undoKey={shortcutText('undo', platform)} />
      <GuidesDialog />
      {/* The Drashti Manual (x37, Session 60): Help › Drashti Manual…, as in Pro Mode. */}
      <ManualDialog />
      <ReportDialog />
      {/* Help › About Drashti (alpha.28, ui29 P13), as in Pro Mode. */}
      <AboutDialog />
      {/* Jump by number (Session 55, Part 4): a row's number and Enter, as in Pro Mode. */}
      <JumpBox />
      {dashboardOpen && <ScreensDashboard simple onSetUp={null} />}
    </div>
  );
}
