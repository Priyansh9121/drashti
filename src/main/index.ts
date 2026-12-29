// First, before any other module's own code: a packaged Drashti refuses unsafe Chromium switches.
import './app/launch-guard';
import { LiveHealth } from './system/live-health';
import { parseLiveHealthReport } from '../shared/stream/live-health-report';
import { pageOf } from '../shared/bridge/bridge-page';
import { keyboardStays } from './windows/keyboard-stays';
import { OperatorToolWindows } from './windows/operator-tool-windows';
import { OwnWindowWords } from './windows/own-window-words';
import { handleToolWindowsClose } from './windows/tool-windows-close';
import { isToolWindowKind } from '../shared/controls/tool-windows';
import { droppedPdf } from './sabha-flow/dropped-pdf';
import { ONLY_A_PDF } from '../shared/sabha-flow/sabha-flow-drop';
import { editPlan } from './convert/edit/edit-plan';
import { editedClipSource } from './convert/clips/clip-edited-source';
import { withSceneMarkers } from './convert/edit/scene-marker-save';
import { VideoEditsRepo } from './db/media/video-edits';
import { prepareVideoEdits } from './engine/videos/video-edit-ready';
import { prepareVideoProxies } from './convert/lighter-copies/proxy-showing';
import { registerEditVideoIpc } from './convert/edit/edit-video-ipc';

import { copiesTestComputer, registerVideoCopies } from './convert/edit/video-copies-ipc';
import { VideoAnalysisService } from './convert/edit/video-analysis';
import { EditService } from './convert/edit/edit-service';
import { registerEditedFile } from './convert/edit/edit-files';
import { videoEditTimes } from '../shared/video-and-sound/video-edit-time';
import { soundForEditedVideo } from '../shared/video-and-sound/video-edit-sound';
import { type PlaybackSettings, playbackSettingsSchema, toneOf } from '../shared/playlists/playback-settings';
import { shapeOverride } from '../shared/video-and-sound/video-shape';
import { driveFull, fileProblem, isFull } from './plain-errors';
import { importM3u, M3uError, writeM3u, type M3uExportRow } from './playlists/m3u';
import { playlistPlayOptionsSchema } from '../shared/playlists/playlist-playback';
import type { M3uResult, M3uNotTaken } from '../shared/playlists/m3u';
import { itemsMadeBy } from '../shared/playlists/import-items';
import { isInside } from './media/contained';
import type { IpcMainInvokeEvent, Rectangle } from 'electron';
import {
  app,
  autoUpdater,
  BrowserWindow,
  clipboard,
  net as electronNet,
  shell,
  crashReporter,
  dialog,
  globalShortcut,
  nativeTheme,
  powerMonitor,
  powerSaveBlocker,
  protocol,
  safeStorage,
  screen as electronScreen,
  session,
  systemPreferences,
  webContents as allContents,
} from 'electron';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
  statSync,
  promises as fsPromises,
} from 'node:fs';
import { release as osRelease, tmpdir } from 'node:os';
import { isDeepStrictEqual } from 'node:util';
import { type ELDHistogram, monitorEventLoopDelay, PerformanceObserver } from 'node:perf_hooks';
import { basename, dirname, isAbsolute, join } from 'node:path';
import type { AppInfo, TaskProgress } from '../shared/help/app-info';

import { formatBytes, formatClock } from '../shared/words/format';
import type { ImportOptions, ImportResult } from '../shared/library/import';
import { loadedBooks } from '../shared/library/import';
import { type LibraryChange, listedKirtan, type NewFromWordsResult } from '../shared/library/library';
import { importOptionsSchema, importPathsOf, runIdSchema } from '../shared/library/import-schema';
import { isDraftWindow } from '../shared/bridge/drafts';
import { type EventChannel, type EventContract, IPC } from '../shared/bridge/ipc';
import { acceleratorFor, SINGLE_KEYS_TEXT } from '../shared/controls/keymap';
import {
  blurMediaId,
  blurOfId,
  copyMediaId,
  copyOfId,
  displayMediaId,
  displayOfId,
  IMAGE_FILE_FILTER,
  MEDIA_ID_PATTERN,
  MEDIA_SCHEME,
  unreadPictureWords,
  VIDEO_EXTENSIONS,
} from '../shared/video-and-sound/media';
import { NOT_USED } from '../shared/video-and-sound/media-removal';
import { mediaUpNow } from '../shared/nodes/node-media';
import { MediaRemoval, sweepQuiet, trashedTrimsNotice, TrimCleanup } from './library/media/media-removal';
import { hashOffMain } from './library/media/hash-off-main';
import { FileActions } from './library/media/file-actions';
import { extOf, importableExtensions, mediaKindOf, SOUND_EXTENSIONS } from './import/files/scan';
import { importPickerOptions } from './import/files/import-picker';
import { addToFolderParts, freeName, makeFolderPlaylist } from './playlists/folder-playlist';
import { syncFolderAudios } from './music/folder-audios';
import { idSchema } from '../shared/slides/model-schema';
import { z } from 'zod';
import type { OutputContext, ScreenRole, ScreensSaid } from '../shared/screens/screens';
import { missingFontsIn } from '../shared/screens/screens';
import { saidWith } from '../shared/screens/screens-said';
import { drawnGeometry } from '../shared/screens/screen-geometry';
import {
  NO_STAGE_SCREEN,
  type ScreenSwitch,
  stageDevicesPaired,
  switchFor,
} from '../shared/screens/screen-switches';
import type { MessageResult } from '../shared/messages-and-timers/messages';
import { keptTemplateSchema, messageTemplateSchema } from '../shared/messages-and-timers/message-checks';
import type { TimerResult } from '../shared/messages-and-timers/timers';
import { keptTimerSchema, timerFieldsSchema } from '../shared/messages-and-timers/timers';
import { startCountdownFields, startTimeGone } from '../shared/messages-and-timers/audience-timer';
import { START_COUNTDOWN_NAME, startTimeSchema } from '../shared/messages-and-timers/timer-look';
import type { RecoveryNotice } from '../shared/library/recovery';
import { audioDeviceSchema } from '../shared/video-and-sound/audio';
import type { SetupResult } from '../shared/help/setup';
import { setupPlanSchema } from '../shared/help/setup';
import type { ModeResult, OperatorMode } from '../shared/controls/mode';
import {
  isOperatorMode,
  simpleModeRefuses,
  simplePhoneRefusalText,
  simpleRefusalText,
} from '../shared/controls/mode';
import { ModeKeeper } from './modes/mode-keeper';
import { SimpleFeaturesKeeper } from './modes/simple-features';
import type { SimpleFeature } from '../shared/controls/simple-features';
import { SimplePlaylist, simplePlaylistName } from './playlists/simple-playlist';
import type { SimplePhoneScope } from './modes/simple-mode-phones';
import { groupLookIn, type Movement, NO_LOOK } from '../shared/controls/looks';
import { hallPicture, type StageLayout } from '../shared/stage/stage-layouts';
import { DEFAULT_THEME } from '../shared/slides/themes';
import { CLOCK_LOOK_MS, CLOCK_WORD_MS, ClockSteps } from './engine/timers/clock-step';
import type { SlideSource } from './engine/show/slide-source';
import type { Db } from './db/base/database';
import { LATEST_VERSION, leaveCopyingToImports, openDatabase } from './db/base/database';
import { ImportRepo } from './db/media/imports';
import { carryInputName } from './db/show/input-renames';
import { whenInputRenamed } from './video-inputs/input-renamed';
import { MediaRepo } from './db/media/media';
import { PlaylistRepo } from './db/playlists/playlists';
import { indexesAnew, indexesAnewAtStart } from './db/library/background-rebuild';
import { SearchIndex } from './db/library/search';
import { TimerRepo } from './db/show/timers';
import { ThemeRepo } from './db/library/themes';
import { ShastraRepo } from './db/library/shastra';
import { ShastraService } from './shastra/shastra-service';
import {
  isPassageId,
  passageIdSchema,
  referenceInputSchema,
  shastraSearchSchema,
} from '../shared/library/shastra';
import { FIT_EVERYWHERE, type FitTargets, fitTargets } from '../shared/library/shastra-slides';
import { MessageRepo } from './db/show/messages';
import { SettingsRepo } from './db/base/settings';
import { lastRead } from './db/library/last-read';
import { DbSlideSource, PresentationRepo } from './db/library/presentations';
import { ScreenRepo } from './db/show/screens';
import { LookRepo } from './db/show/looks';
import { LookService } from './looks/look-service';
import { StageLayoutRepo } from './db/show/stage-layouts';
import { StageLayoutService } from './stage/stage-layout-service';
import { givenSwitches, keyLogNote, startedWith } from './app/launch-policy';
import { anyTestSwitch, packaged, sw, swMs, swOn } from './app/switches';
import { readTestWav, streamTestSoundFile } from './sound/stream-test-sound';
import { scheduleClock } from './engine/schedule-clock';
import {
  CHROMIUM_FAKE_DEVICES,
  CHROMIUM_FAKE_SOUND_FILE,
  fakeMediaSelfTest,
  fakeSoundFeatures,
  fakeSoundSwitch,
} from './sound/fake-sound';
import { CalendarRepo } from './db/show/calendar';
import { CalendarService } from './calendar/calendar-service';
import { QuoteRepo } from './db/library/quotes';
import { oldIdleRotation, QuoteOfTheDay } from './idle/idle-service';
import { registerWallpapers } from './wallpapers/wallpaper-ipc';
import type { WallpaperService } from './wallpapers/wallpaper-service';
import { calendarIdSchema } from '../shared/calendar/calendar';
import { AudioPlaylistRepo } from './db/media/audio-playlists';
import { LowerThirdRepo } from './db/show/lower-thirds';
import { handleStudio, LowerThirdsStudio, studioLetsSimpleMode } from './lower-thirds/studio-window';
import { hallScreenOf, livePictureOf, StudioLive } from './lower-thirds/studio-live';
import { LiveCopy, liveCopyContext, stoppedHallHere, unseenInCopy, WAITING } from './lower-thirds/live-copy';
import { createLiveCopyWindow } from './lower-thirds/live-copy-window';
import { handleSlideEditor, SlideEditorWindow } from './library/slides/slide-editor-window';
import { MusicService } from './music/music-service';
import { startPerfMusic, startPerfSoundCue } from './music/perf-music';
import { musicPlaySchema } from '../shared/video-and-sound/music';
import type { MediaMarkers } from '../shared/markers';
import { mediaMarkersInputSchema, NO_MARKERS } from '../shared/markers';
import { evenGainDb, type SoundLevelsResult } from '../shared/video-and-sound/sound';
import {
  QUIT_DEADLINE_MS,
  type QuitDeadline,
  quitDeadline,
  UPDATE_DEADLINE_MS,
  watchQuit,
} from './app/quit-deadline';
import { SHOW_FAULT, UncaughtErrors } from './app/uncaught';
import { UpdateService } from './update/update-service';
import { electronUpdateFetch } from './update/electron-fetch';
import { defaultInstaller } from './update/installer';
import { UPDATE_BASE } from '../shared/help/updates';
import { lowerThirdInputSchema } from '../shared/lower-thirds/lower-thirds';
import { STUDIO_CLOSED_SIMPLE, STUDIO_KEPT_SIMPLE } from '../shared/lower-thirds/lower-third-words';
import {
  type MidiLearnable,
  type MidiSeen,
  midiSeenSchema,
  midiSettingsNow,
  midiSettingsSchema,
} from '../shared/controls/midi';
import { seedLibrary, seedOptions } from './db/base/seed';
import { removeUntouchedPlaceholders } from './library/placeholders';
import { removeUpgradeCopies } from './library/backup/upgrade-copies';
import { ShowEngine } from './engine/show/show-engine';
import {
  CueAcks,
  cuePagesChanged,
  cueParticipants,
  NodeCopies,
  nodeScreenCueWord,
  type CuePage,
  pageCueWord,
} from './engine/videos/cue-participants';
import { cueReadyWord } from './engine/videos/cue-ready-word';
import { runEngineCommand } from './ipc/engine-ipc';
import {
  handle,
  handlerTimes,
  handleSync,
  hearHandled,
  lockChannels,
  refusalFor,
  refusedLater,
  sayUnsaved,
  giveWayFor,
  setGiveWay,
  tellRequests,
} from './ipc/handle';
import { oneATurn } from './ipc/one-a-turn';
import { readOrDefault } from './ipc/read-or-default';
import { MainWatch, PerfProfile, watchedMedia } from './performance/perf-watch';
import { LockWatch } from './performance/perf-lock';
import { isPerfScenario, scenarioFor } from './performance/perf-scenarios';
import { isBusy, LaterWrites } from './db/base/later-writes';
import { SoundRepo } from './db/media/sound';
import { SoundLevelsKeeper } from './sound/levels';
import { SoundPass } from './sound/sound-pass';
import { automaticImportNotices, loadsOperatorPageAgain } from './import/work/automatic-notices';
import { ImportService } from './import/work/import-service';
import { spawnImportWorker } from './import/work/spawn-worker';
import { clearDeckLeftovers, OfficeCopies, officeCopiesFile } from './import/deck/leftovers';
import { deckAppsOf, readDeckAnimations, writeDeckAnimations } from './import/deck/deck-setting';
import { LinkService } from './links/link-service';
import {
  isComputersProblem,
  folderRefusal,
  isLibraryProblem,
  journalsWritable,
  libraryEmptied,
  libraryProblem,
  otherDrive,
  unsavedWords,
} from './library/library-problem';
import { ChangedPresentations, wroteNames } from './library/library-changes';
import { parsePlain } from '../shared/words/plain-parse';
import { DEFAULT_LINK_MAX_HEIGHT, isLinkHeight } from '../shared/library/links';
import { spawnDownloadWorker } from './links/spawn-worker';
import { AfterFirstWindow } from './app/after-first-window';
import { AudioOutput } from './audio/audio-output';
import {
  CrashJournal,
  childGoneWords,
  JOURNAL_FILE,
  journalNotice,
  watchdogJournal,
} from './logs/crash-journal';
import { GPU_STOPPED_TWICE, GpuStops } from './performance/gpu-stops';
import {
  crashFiles,
  KEEP_CRASH_FILES,
  keepNewestCrashFiles,
  SAVE_DIAGNOSTICS_DETAIL,
  startCrashReporter,
} from './logs/crash-files';
import {
  type CrashFilesChoice,
  type GraphicsInfo,
  libraryNames,
  writeDiagnosticsFile,
} from './logs/diagnostics';
import {
  flushLog,
  log,
  logDays,
  logFilesOf,
  onLogDaysChanged,
  setLogHeader,
  startLogCopy,
  startLogFile,
} from './logs/log';
import { CommandLog, requestLogged } from './logs/log-commands';
import { logPower } from './logs/power-log';
import { ShowStill } from './engine/show-still';
import { type DiagnosticsWho, installId } from './logs/log-who';
import { type LogPeriod, periodDays, periodText } from '../shared/help/log-period';
import { computerName } from './access/identity';
import {
  cannotPlayNotice,
  NO_FIRST_FRAME,
  NO_START_IN_TIME,
  noPictureNotice,
} from '../shared/screens/no-picture';
import {
  CannotPlay,
  type CannotPlayWhere,
  errorKindWords,
  HallWords,
  NodeCannotPlay,
  whereWords,
} from './media/playing/cannot-play';
import { stillUp } from '../shared/screens/not-on-screens';
import { LiveLinesFollow } from './media/playing/not-on-screens-follow';
import { phaseLine, windowStartLine } from './app/start-phases';
import { parseStartMarks } from '../shared/controls/start-marks';
import { heapAfterCollection } from './performance/heap-after-gc';
import {
  liveStateFiles,
  LiveStateWriter,
  quitOnPurpose,
  startupRecovery,
  type StartupRecovery,
  toRestore,
} from './recovery/live-state';
import {
  handleMediaRequest,
  MEDIA_SCHEME_PRIVILEGES,
  mediaRequestOf,
  openingCopyPath,
  openingSoundBytes,
} from './media/media-protocol';
import {
  openingFilmPlace,
  openingMotionPlace,
  openingPhotoPlace,
  openingPhotoThere,
} from './opening/opening-photo';
import { OPENING_FILM_PARTS, openingTimesOf } from '../shared/wallpapers/opening';
import { OpeningService } from './opening/opening-service';
import { keepSignInGround, readSignInGround } from './opening/sign-in-ground';
import { OpeningSoundSeen, type SoundAsksRead } from './opening/opening-sound-seen';
import { OpeningKeys, openingKeysLimitMs, openingWaitsToBeSeen } from './opening/opening-start';
import { MediaDetailsService } from './media/playing/media-details';
import { PlayHistory } from './media/playing/play-history';
import { editedPlayHistory } from './media/playing/edit-play-history';
import { editedSoundSettings } from './media/playing/edit-sound-settings';
import { takeSnapshot } from './media/pictures/snapshot';
import { playingSchema } from '../shared/engine/playing';
import { saveStill } from './media/pictures/stills';
import { SharpenedCopies } from './media/pictures/sharpened';
import { DisplayCopies } from './media/pictures/display-copies';
import { DisplayBlobFiles } from './pictures/display-blob-file';
import { handleDisplaySourceRequest } from './media/pictures/display-worker-source';
import { DEFAULT_DISPLAY_SIZE } from '../shared/slides/picture-display';
import { BlurredCopies, ffmpegBlurRun } from './media/pictures/blurred';
import { pictureCannotSeeThrough } from './media/pictures/see-through';
import { savedName, savePicture, savesAsJpeg } from './media/pictures/save-picture';
import { appearanceChoices, installLockedMenu, installMenu, installNodeMenu, menuFollows } from './menu/menu';
import { helpMenu } from './menu/help-menu';
import { choiceGuard, REPEAT_CHOICE_MS } from './menu/shown-keys';
import { runPerformanceTest, seedPerfLibrary } from './performance/perftest';
import { type PlaylistChanges, registerPlaylistIpc } from './playlists/playlist-ipc';
import { ContinueKeeper } from './playlists/continue-keeper';
import { CONTINUE_SETTING } from '../shared/calendar/today';
import { startupReads } from './ipc/startup-reads';
import { nodeWatch, SmartFolders } from './playlists/smart-folders';
import { RepeatSlides } from './playlists/repeat-slides';
import {
  framed,
  PLAIN,
  type PictureLook,
  pictureLookSchema,
  type PixelSize,
  sharpenStep,
} from '../shared/slides/picture-look';
import { lookOnSlide, onSlideSchema } from '../shared/slides/picture-on-slide';
import { audienceScreenSizes, type LocalOutput } from './media/pictures/copy-screen';
import { TrimSaves } from './convert/trim/trim-saves';
import { rowTrimRequestSchema, saveRequestSchema, trimSavedNotice } from '../shared/video-and-sound/trim';
import { TrimmedVideos } from './db/media/trimmed';
import { PlaylistTrims } from './convert/trim/playlist-trims';
import { conversionsLookAt, SaveWake } from './convert/edit/save-wake';
import { TRIM_RECORDS_FILE, TrimRecords } from './convert/trim/trim-records';
import { PIECES_FOLDER } from './convert/making/pieced-video';
import { audioTrimEstimatedBytes, queueTrimCopy, readTrimInfo } from './convert/trim/trim-copy';
import { exportMediaFile } from './convert/edit/export-file';
import { frameAtOrBefore } from './convert/edit/frame-at';
import { isRepeatId, repeatPresentationId } from '../shared/playlists/repeat';
import {
  applyPendingRestore,
  backupLibrary,
  LIBRARY_FILE,
  requestRestore,
  type RestoreOutcome,
  restoreNotShown,
  restoreSettled,
  rollBackRestore,
  withdrawRestore,
} from './library/backup/backup';
import { openInOrder } from './library/backup/in-order';
import { mendLibrary } from './library/pdf/pages';
import { keepAccessAfterRestore } from './library/backup/restore-access';
import type { BackupUi } from './library/backup/backup-ui';
import { backUp, handBackupRunning, restore } from './library/backup/backup-ui';
import { ScheduledBackups } from './backup/scheduled-backups';
import type { ScheduledBackupsView } from '../shared/library/backups';
import { checkInWorker, copyInWorker, readInWorker } from './backup/read-in-worker';
import { spawnBackupWorker } from './backup/spawn-backup-worker';
import { Revisions } from './library/slides/revisions';
import { styleNewText, themeLook } from './library/slides/themes';
import { defaultTransition, registerSlidesIpc, stampOf } from './library/slides/slides-ipc';
import { registerWordsIpc } from './library/words/words-ipc';

import { KirtanBundleExporter } from './import/kirtans/kirtan-bundle-export-service';
import { registerKirtanBundleIpc } from './library/kirtans/kirtan-bundle-ipc';
import { registerKirtansIpc } from './library/kirtans/kirtans-ipc';
import { registerArrangementIpc } from './library/arrangement-ipc';
import { runRelaunchSelfTest } from './app/relaunch-selftest';
import { createdGroupId, runWatchdogSelfTest, type SelfTestResult } from './app/selftest/selftest';
import {
  ACCESS_LIST_EDITS,
  SIMPLE_MODE_BOUNDED,
  SIMPLE_MODE_LOCKED,
  type SimpleScope,
  aPlaylistsPresentation,
  simpleModeBounds,
  simpleModeRefusals,
} from './modes/simple-mode';
import {
  applyPriority,
  describePriorities,
  describePriority,
  readPriority,
  writePriority,
} from './app/priority';
import { LibraryTurns, writeLockFree } from './db/base/write-lock';
import { writeOldLibrary } from './app/selftest/old-library-selftest';
import {
  createOutputWindow,
  createStagePreviewWindow,
  EXTRA_DISPLAY_ID,
  electronDisplays,
  listDisplays,
  pretendDisplaysChanged,
  setDisplayIdentities,
  setExtraDisplays,
  changeExtraDisplays,
  showDisplayNumber,
  watchDisplays,
} from './outputs/setup/electron-outputs';
import { DisplayIds, readAtOnce, standInReader, systemReader } from './outputs/setup/display-ids';
import { AutoScreens, NotUsedDisplays } from './outputs/setup/auto-screens';
import {
  type ControlsPlace,
  controlsToPutBack,
  COULD_NOT_GO_BACK,
  coveringScreens,
  KeepScreens,
} from './outputs/setup/keep-screens';
import { placeOperator } from './outputs/watch/operator-guard';
import { DISPLAY_DROP_MS, OutputManager } from './outputs/output-manager';
import { onQuitRefused, resumeAfterRefusal, type QuitResume } from './outputs/watch/quit-refused';
import { ScreensService } from './outputs/setup/screens-service';
import type { ScreensSetup } from './outputs/setup/screens-setup';
import { afterStop, WaitingFile } from './outputs/setup/screens-setup';
import { ScreenSwitchService, SwitchQuestion, switchOffBox } from './outputs/setup/screen-switches';
import { liveAnswer, revealPreview } from './outputs/setup/stage-preview';
import { keepStage, STAGE_SETTING, stageStartsOn } from './outputs/setup/stage-switch-setting';
import { coverBox } from './network/phones/desktop-consent';
import type { DesktopLibrary } from './network/phones/desktop-answers';
import { cameraNamesIn } from '../shared/phones/network-desktop';
import { SleepGuard } from './outputs/watch/sleep-guard';
import { IpcTransport } from './transport/ipc-transport';
import { AUDIO_PARTITION, createAudioWindow } from './windows/audio-window';
import { createPicturesWindow } from './pictures/pictures-window';
import { createSharpenWindow, pictureWorkerPriority } from './pictures/sharpen-window';
import { PdfPictures, pictureSize } from './pictures/pdf-pictures';
import { quickLookPictures } from './pictures/quicklook-pictures';
import { drawQuickLookSlides } from './pictures/quicklook-window';
import { FLOW_PAGE_ROOM, SabhaFlowStore } from './sabha-flow/sabha-flow-store';
import { sourceReader } from './documents/source-reader';
import { SourceReaderQueue } from './documents/source-reader-queue';
import { pptxReader } from './documents/pptx-reader-service';
import { spawnPptxReaderWorker } from './documents/spawn-pptx-reader-worker';
import { sourceWrite } from './documents/source-write';
import { SourceQuitGate } from './documents/source-quit-gate';
import { PdfPrintGeometry } from './documents/pdf-geometry-service';
import { systemFontFamilies } from './documents/system-fonts';
import { PdfCopySession } from './library/pdf/pdf-copy-session';
import { capturedPixelOrder } from './library/qr/pixel-order';
import { PdfEditor } from './library/pdf/pdf-editor';
import { createPdfCopyWindow } from './library/pdf/pdf-copy-window';
import { openGalleryWindow } from './windows/gallery-window';
import { createConsoleAppearanceService, NATIVE_AFTER_MS } from './appearance/appearance-service';
import { isNewInstall, ownSchema } from './appearance/appearance-file';
import { createOperatorWindow } from './windows/operator-window';
import { keepFilled, readFilled, sizeAtOnce } from './windows/filled';
import { fitControls, moveControls, placeWindow } from './windows/place-window';
import { gpuInfoUpdated, renderingGpuNow } from './windows/rendering-gpu';
import { performanceMode, profileHere } from './windows/web-preferences';
import { diagnosticsMarked, markedTitle } from './windows/diagnostics-mark';
import { holdSessionEnd, StopList, stopAtSessionEnd, stopTimes } from './app/lifecycle';
import { killAllLetGo } from './system/let-go';
import { hearRenderErrors } from './logs/render-errors-ipc';
import {
  CHECK_EVERY_MS,
  OPEN_GRACE_MS,
  OutputHeartbeat,
  REPORT_STALE_MS,
  TEST_GRACES,
  hearReport,
  videosIn,
} from './outputs/watch/heartbeat';
import { judgedOutputs } from './outputs/watch/judged-outputs';
import { deckClipsIn } from './outputs/warm-up/deck-clip-starting';
import { HEARTBEAT_KEEPS_A_PAGE } from '../shared/screens/screens-summary';
import { keepsRestartingLine, keptLine, restartsWords } from './outputs/watch/heartbeat-words';
import {
  quitDetail,
  RendererWatchdog,
  shouldConfirmQuit,
  watchdogLine,
  whyText,
  type WatchdogEvent,
  type WatchTarget,
} from './app/selftest/watchdog';
import { filesUp, KeepsFailing, keptFailingNotice, stillUpOn } from './app/keeps-failing';
import { allowHangStacks, applySessionSecurity, secureWebContents } from './windows/security';
import { installElectronHardening } from './windows/electron-hardening';
import { openSafeExternal } from './windows/external-url';
import { StreamProfileRepo } from './db/show/stream-profiles';
import { keptBy, NO_SECURE_STORAGE, StreamKeyStore } from './stream/key-store';
import { YOUTUBE_WORDS } from '../shared/stream/youtube';
import { electronGoogleTransport } from './youtube/electron-google-transport';
import { GOOGLE_ENDPOINTS, standInEndpoints } from './youtube/google-transport';
import { YouTubeService } from './youtube/youtube-service';
import { lookup as dnsLookup } from 'node:dns/promises';
import { EventsOut, NO_SECURE_STORAGE_EVENTS } from './events/events-service';
import { backupEvents, engineEvents, type ScreenState, screenEvents, streamEvents } from './events/sources';
import { spawnEventsWorker } from './events/spawn-worker';
import { DropFolder } from './import/files/drop-folder';
import type { FolderImport } from './import/files/import-stops';
import { DROP_SETTLE_MS } from '../shared/playlists/drop-folder';
import { SABHA_FLOW_LIMITS } from '../shared/sabha-flow/sabha-flow';
import { OPENING_SOUND_MAX_BYTES } from '../shared/wallpapers/opening';
import { applyStreamSessionSecurity, createProgramWindow, STREAM_PARTITION } from './stream/program-window';
import { createStreamSoundWindow } from './stream/sound/stream-sound-window';
import { StreamPageWarmUp } from './stream/stream-warm';
import { OutputsWarmedHere } from './outputs/warm-up/outputs-warm';
import { chipOf, drawingCode, WarmedBefore } from './outputs/warm-up/warmed-before';
import { applyCaptureRules } from './stream/capture-rules';
import { PipPlaces } from './pip/pip-places';
import { PipLayoutsLibrary } from './pip/pip-layouts';
import { handlePipLayouts } from './pip/pip-layouts-ipc';
import type { PipLayoutsState } from '../shared/pip/pip-layouts';
import { randomUUID } from 'node:crypto';
import { VideoInputsService } from './video-inputs/video-inputs-service';
import { electronCamera } from './video-inputs/electron-camera';
import { WirelessCamerasService } from './wireless-camera/camera-service';
import { CameraTlsStore } from './wireless-camera/tls-config';
import { pickCameraTls } from './wireless-camera/tls-picker';
import { CameraReceiverOwners } from './wireless-camera/receiver-owners';
import { registerCameraIpc } from './wireless-camera/ipc';
import { ZoomWindow } from './stream/zoom/zoom-window';
import { videoOutSender } from './video-out/sender';
import { spawnVideoOutWorker, videoOutChannel } from './video-out/spawn';
import { VideoOutService } from './video-out/video-out-service';
import { startAccessList } from './access/access-list-main';
import { StreamService } from './stream/stream-service';
import { endStream } from './stream/end-stream';
import { onFat } from './stream/recording/recording-drive';
import { Leftovers, leftoversFile } from './system/leftovers';
import { runPowerShell } from './system/powershell';
import { type Strain, watchStrain } from './system/strain';
import { type ReadyDeps, readyReport } from './ready/ready-facts';
import type { ReadyOutput } from '../shared/help/ready';
import {
  QUICK_BAR_MAX,
  type QuickBarResult,
  type QuickPin,
  quickPinsSchema,
  readQuickBar,
} from '../shared/controls/quick-bar';
import { LibraryPictures } from './library/media/library-pictures';
import { registerMadeBackgrounds } from './library/media/made-backgrounds';
import { QR_TEXT_MAX, qrSlideName, qrSlidePresentation, qrWords } from './library/qr/qr-slide';
import { pageSlidePresentation } from './library/pdf/page-slide';
import type { MadeSlidePlace, MakeSlideResult, SlidePlace } from '../shared/pdf/page-part';
import { QrService } from './library/qr/qr-service';
import { runQrJob } from './library/qr/qr-worker-run';
import { nfc } from '../shared/words/nfc';
import { GuideFiles, guidesDir } from './guides/guides';
import { ManualPrinter, readManual } from './guides/manual-service';
import { RunningOrderPrinter, runningOrderLines } from './playlists/running-order';
import { printWaits } from '../shared/words/print-waits';
import { WordsPrinter } from './guides/words-print';
import { isReportId, readReportDraft } from '../shared/help/report';
import { ReportService } from './report/report-service';
import { takeWindow } from './report/window-picture';
import { ErrorReports } from './error-reports/service';
import { ErrorReportRuntime } from './error-reports/runtime';
import { automaticIdentity } from './error-reports/identity';
import { manageErrorReports } from './error-reports/admin';
import { sendErrorReport } from './error-reports/transport';
import { electronTransport as errorReportTransport } from './access/electron-transport';
import { AccessStore as ErrorReportAccessStore } from './access/store';
import { runDiagnosticsText, runReportIntake, runReportJob } from './report/report-worker-run';
import { GUIDES, guideIdSchema, type GuideRead } from '../shared/help/guides';
import { watchLoadFailures } from './outputs/watch/load-failures';
import { screenOfPage } from './outputs/output-of-page';
import { screenLabels } from '../shared/screens/screen-labels';
import {
  followOutputs,
  WarmUpChoices,
  warmUpAtOnceLine,
  warmUpEndLine,
  warmUpEndOf,
  warmUpFact,
  warmsUp,
} from './outputs/warm-up/warm-up-choice';
import { findFfmpeg } from './stream/ffmpeg/ffmpeg-path';
import { ffmpegSelfTest } from './stream/ffmpeg/ffmpeg-selftest';
import { youtubeSelfTest } from './links/youtube-selftest';
import { findYoutubeTools, toolFolders, youtubeLaunch } from './links/youtube-tools';
import { spawnStreamWorker } from './stream/stream-worker';
import { AFTER_START_MS, ConvertService, readInfo } from './convert/plan/convert-service';
import { HevcAnswer, hevcKindsScript, playsHevcScript } from './convert/plan/plays-hevc';
import { askInOwnPage, type HevcPage } from './convert/plan/hevc-page';
import { transitionsEndAt } from '../shared/engine/transitions-running';
import { diskFreeBytes, UPLOADS_DIR } from './import/media/media-store';
import { removeStoppedImports } from './import/work/stopped-imports';
import { startPerfStream } from './stream/perf-stream';
import { type StreamQuitEnd, streamQuitHold } from './stream/quit-hold';
import { confirmedSchema } from '../shared/stream/stream-schema';
import type { StreamStatus } from '../shared/stream/stream';
import { CROSSFADE_HOLD_MS, type FrameGrid } from '../shared/video-and-sound/video-cue';
import { FanoutTransport, type EngineTransport } from '../shared/engine/transport';
import { stateWithoutCaptions, withoutCaptions } from '../shared/engine/captions-filter';

import { CaptionSettingsRepo } from './db/library/captions';

import { CaptionCleanWordsRepo } from './db/library/caption-clean-words';
import { registerCaptionCleanIpc } from './video-captions/caption-clean-ipc';
import { CaptionCleanService } from './video-captions/caption-clean-service';
import type { VideoCaptionTrack } from '../shared/captions/video-captions';
import { VideoCaptionsRepo } from './db/media/video-captions';
import { CaptionFileReader } from './video-captions/reader';
import { registerVideoCaptionIpc } from './video-captions/ipc';

import {
  type EngineState,
  nothingUp,
  nothingUpButMusic,
  rowVideoLive,
  rowAudioLive,
} from '../shared/engine/state';
import { saveWaitEndsAt, saveWaitsFor, stageMediaHolds } from '../shared/library/save-waits';
import { beginMediaRepointSession, resolveMediaRepoint } from './library/media/media-repoints';
import { verifiedRecoveredMedia } from './media/playing/recovered-media';
import { DeviceRepo } from './db/show/devices';
import { NetworkService } from './network/network-service';
import { WifiCredentialStore } from './network/wifi/wifi-credential-store';
import { registerWifiJoinIpc } from './network/wifi/wifi-join';
import { OscService } from './osc/service';
import { captureWithShowAbort } from './network/pictures/slide-picture';
import { PhoneFiles } from './network/phones/phone-files';
import { ChatLogs } from './chat/chat-logs';
import { ChatService } from './chat/chat-service';
import { ChatStore } from './chat/chat-store';
import { inProcessNetworkWorker, spawnNetworkWorker } from './network/network-worker';
import { startPerfDevices } from './network/perf-devices';
import { askLocalName, localName } from './network/server/local-name';
import { addressesFromFile, goesOutBy, localInterfaceAddresses } from './network/server/addresses';
import { phoneNames, PhoneTlsStore } from './network/phones/phone-tls';
import { previewSource } from './network/pictures/preview-source';
import { sharedSoundFile } from './network/sound/shared-sound';
import { devServerUrl, pagesSkipWarmUp, rendererDir } from './windows/renderer';
import { bringForward } from './windows/quit-question';
import { UnsavedDrafts } from './windows/unsaved-drafts';
import { pageAlive, sendToPage } from './windows/send';
import { quietTests, startQuietTests } from './windows/quiet';
import { keepRole, readRole, startingRole, writeRole } from './app/role';
import { removeOldRoles } from './app/old-roles';
import { startNode } from './node-mode/node-app';
import { narrowPrivateFiles } from './files/private-files';
import { NodeRepo } from './db/show/nodes';
import { NodeService } from './nodes/node-service';
import { PointAhead } from './playlists/point-ahead';
import { NOTHING_POINTED, roomToLoadAhead } from '../shared/playlists/point-ahead';
import { spawnLinkWorker } from './nodes/link-worker';
import { type IdentityLoad, loadIdentity, makeNewIdentity } from './nodes/identity';
import { RECENT_DAYS, WantedMedia } from './nodes/wanted-media';
import { startPerfNodes } from './nodes/perf-nodes';
import type { NodeOutputStatus, ScreenThumb } from '../shared/nodes/nodes';
import { hostname } from 'node:os';
import { cutText } from '../shared/words/text';
import { mainClockStyle } from './engine/clock-style';
import { STOPPED_REFUSAL } from '../shared/access/access';
import { createOpeningWindow } from './access/access-ipc';
import { anotherGmail } from './access/another-gmail';
import { askThisComputer, type BehindTheLock, prepareTheLock } from './access/behind-the-lock';
import { followAccess, showCounter, streamCounter } from './access/effects';
import { accessState, isLetIn, onAccessChange, simpleAccess } from './access/gate';

// Headless self-tests: run one, print the result, exit (see README). The performance test
// imports a few hundred placeholder files, so it gets a throwaway data folder of its own.
const selfTest = sw('DRASHTI_SELFTEST') === 'watchdog';
// A node's own watchdog self-test (Session 17): starts as a node, with the pairing in its data folder.
const nodeSelfTest = sw('DRASHTI_SELFTEST') === 'node-watchdog';
const perfTest = sw('DRASHTI_SELFTEST') === 'performance';
// Check the bundled programs (scripts/check-ffmpeg.mjs): print what works, and exit.
const ffmpegCheck = sw('DRASHTI_SELFTEST') === 'ffmpeg';
// The restart after a restore, for real (scripts/check-relaunch.mjs; see relaunch-selftest.ts).
const relaunchTest = sw('DRASHTI_SELFTEST') === 'restore-relaunch';
/**
 * Any self-test (Session 54, E review): it puts back no show after a crash, runs no schedule and imports nothing from
 * the drop folder: a computer not let in shows only the self-test's own placeholder content.
 */
const selfTestRun = sw('DRASHTI_SELFTEST') !== undefined;
// Tests (and multiple installs) can point Drashti at its own data folder.
const userDataOverride = sw('DRASHTI_USER_DATA_DIR');
/** This computer's own data folder, before any override (the performance check reads its settings). */
const homeData = app.getPath('userData');
if (userDataOverride) app.setPath('userData', userDataOverride);
else if (perfTest) app.setPath('userData', mkdtempSync(join(tmpdir(), 'drashti-perf-')));
/** Said before anything is written, and Drashti goes (as launch-guard: safe before ready). */
const cannotStart = (why: string): void => {
  dialog.showErrorBox('Drashti could not start', `${why}\n\nFolder: ${app.getPath('userData')}`);
  app.exit(0);
};
// Before the log and everything else that is written there: with that drive away its folder cannot even be made, and
// the start would end in the system's own words for a fault in the program.
const libraryDrive = otherDrive(app.getPath('userData'));
if (libraryDrive?.connected === false)
  cannotStart('The drive with your library is not connected. Connect it, then open Drashti again.');
// Tests only (never a packaged Drashti): every line into the test's own folder as well, kept when it fails (alpha.21).
const testLogCopy = packaged() ? undefined : sw('DRASHTI_TEST_LOG_COPY');
// The log goes to a rotating file in the data folder too (see log.ts), from the start, written in the background
// (B016): a busy disk never holds up the main process, which carries every slide change and lower third. The
// end-to-end tests read it as Drashti runs (each keeping a copy of it), so theirs is written at once.
try {
  startLogFile(join(app.getPath('userData'), 'logs'), { background: testLogCopy === undefined });
} catch {
  // Its folder cannot be made: nothing else can be written there either.
  cannotStart(
    folderRefusal(app.getPath('userData')) ??
      'Drashti cannot write in its folder. Ask the person who looks after this computer.',
  );
}
// This install's own id (alpha.21, logs for 100+ installs (b)), kept in the data folder; each new log file names it,
// with the version, the system and this computer, at its head.
const install = installId(app.getPath('userData'));
setLogHeader(
  () =>
    `Drashti ${app.getVersion()} on ${process.platform} ${osRelease()} ${process.arch}, computer “${computerName()}”, install ${install.id}${install.kept ? '' : ' (not kept: the data folder could not be written)'}`,
);
/**
 * Every show command, operator request and notice in the log (alpha.21, logs (a)): names, ids and numbers, never
 * words; written a turn after each was answered.
 */
const commandLog = new CommandLog({
  libraryNames: () => (db ? libraryNames(db) : []),
  write: (line) => {
    log.info(line);
  },
  now: () => Date.now(),
  setTimer: (ms, run) => {
    const t = setTimeout(run, ms);
    return () => {
      clearTimeout(t);
    };
  },
});
tellRequests({
  logged: requestLogged,
  tell: (channel, outcome, error) => {
    commandLog.request(channel, outcome, error);
  },
});
/** The log files of a period's days, oldest first (Save Diagnostics and Report a Problem, alpha.21 logs (c)). */
const periodLogFiles = (period: LogPeriod, now: number) => logFilesOf(periodDays(period, now));
if (testLogCopy) startLogCopy(testLogCopy);
log.info(phaseLine('the main process running'));
log.info(
  `Drashti ${app.getVersion()} (Electron ${process.versions.electron}, Chrome ${process.versions.chrome}, Node ${process.versions.node}) on ${process.platform} ${osRelease()} ${process.arch}${startedWith(givenSwitches(process.argv, process.platform))}${keyLogNote()}`,
);
/** Drashti is quitting: windows and processes going now are no problem (the crash journal). */
let quitting = false;
/** Source-only barrier, assigned when Main creates its document readers. */
let documentQuit: SourceQuitGate | null = null;
// The crash journal (Sessions 31–36, ROB-6): what went wrong, kept in the data folder as it happens, so the
// next start can say it even when Drashti itself stopped (crash-journal.ts).
const crashJournal = new CrashJournal(join(app.getPath('userData'), JOURNAL_FILE), (line) => {
  log.warn(line);
});
/** An uncaught error, as the journal keeps it: its name and message (the log has its stack). */
const errorWords = (what: string, error: unknown) =>
  `${what}: ${error instanceof Error ? `${error.name}: ${error.message}` : String(error)}`;
let automaticErrorRuntime: ErrorReportRuntime | null = null;
// Whoever started Drashti (a terminal, a helper) may go first, and the log's lines written there then fail: uncaught, each
// failure would be a line of its own, without end, and Drashti would never quit.
for (const out of [process.stdout, process.stderr]) out.on('error', () => undefined);
/** The log and the crash journal first; an automatic report (off unless the owner turned it on) only after them. */
const uncaught = (line: string, what: string) =>
  new UncaughtErrors((error, more) => {
    log.error(more > 0 ? `${line} (and ${String(more)} more times since it was last said)` : line, error);
    crashJournal.add(errorWords(what, error));
    automaticErrorRuntime?.crash();
  });
const uncaughtErrors = uncaught(
  'Uncaught exception in the main process',
  'an error in the main process that nothing caught',
);
const unhandledRejections = uncaught(
  'Unhandled promise rejection in the main process',
  'a promise in the main process failed and nothing caught it',
);
process.on('uncaughtException', (error) => {
  uncaughtErrors.came(error);
});
process.on('unhandledRejection', (reason) => {
  unhandledRejections.came(reason);
});
// What stops as Drashti quits, in one ordered list (lifecycle.ts, Session 23): run at will-quit, or
// before an exit that skips it (app.exit).
const stops = new StopList((name, error) => {
  log.error(`Quitting: ${name} did not stop cleanly`, error);
});
// The native children let go and not gone yet (robust27 R27-1: a conversion, a frame lookup or a recogniser stopped
// as the services stop): killed at once, the first step after every service, so none outlives Drashti.
stops.addLast('children let go', () => {
  killAllLetGo();
});
/** The last deadline of the quit under way (quit-deadline.ts). */
let lastDeadline: QuitDeadline | null = null;
/** Ends the watch over a quit's first part, while its windows close (watchQuit, quit-deadline.ts). */
let unwatchQuit: () => void = () => undefined;
/** Windows close from here, and closing one can stand still for ever (a hung graphics process), before will-quit. */
const watchClosing = (mark: Parameters<typeof watchQuit>[0]) => {
  const before = unwatchQuit;
  // First, as a watch's end looks at the disk.
  unwatchQuit = watchQuit(mark, testQuitDeadline ?? QUIT_DEADLINE_MS);
  before();
};
/** A restart asked for: what it does once nothing can refuse its quit any more, or once that was refused. */
let restarting: { sure: () => void; refused: () => void } | null = null;
/** Exit at once (self-tests, restarting as Main): everything still stops, in order, first. */
const exitNow = (code: number) => {
  quitting = true;
  const finish = () => {
    lastDeadline = quitDeadline(null);
    stops.run();
    void Promise.resolve(lastDeadline?.begun).then(() => {
      app.exit(code);
    });
  };
  const sourceQuit = documentQuit;
  if (!sourceQuit) {
    finish();
    return;
  }
  // A quit refused before is asked again (O1).
  void sourceQuit.drainForQuit().then((result) => {
    if (result.confirmed) finish();
    else log.error(`Source preparation did not confirm exit (${result.reason}); the library remains open.`);
  });
};
// Tests on a computer someone is using: never active, never covering the screen (windows/quiet.ts).
startQuietTests();
// Crash files (Sessions 31–36, ROB-6): a crash of any of Drashti's processes leaves a dump in the data
// folder's Crashpad folder (tests may name another: DRASHTI_TEST_CRASH_DUMPS), never sent anywhere. The
// newest five are kept (crash-files.ts). Not when running translated: there the crash reporter stopped the
// main process as the watchdog restarted a window (startCrashReporter).
const crashFilesDir = sw('DRASHTI_TEST_CRASH_DUMPS') ?? join(app.getPath('userData'), 'Crashpad');
app.setPath('crashDumps', crashFilesDir);
const crashFilesKept = startCrashReporter(
  app.runningUnderARM64Translation,
  () => {
    crashReporter.start({ uploadToServer: false, compress: false });
  },
  (line) => {
    log.info(line);
  },
);
keepNewestCrashFiles(crashFilesDir, KEEP_CRASH_FILES, (line) => {
  log.warn(line);
});
// A GPU or utility process that stops, on Main or a node, goes into the journal too: never as Drashti
// quits, when its processes go as they should.
app.on('before-quit', () => {
  quitting = true;
});
app.on('child-process-gone', (_event, details) => {
  const words = quitting ? null : childGoneWords(details);
  if (words) {
    crashJournal.add(words);
    // An intentionally killed utility is already in the local journal; it is not an automatic crash report.
    if (details.reason !== 'killed') automaticErrorRuntime?.crash();
  }
});

/** The GPU process's stops (Sessions 31–36, ROB-5): a second within 10 minutes is said. */
const gpuStops = new GpuStops();
/**
 * A video whose element failed on a page that draws the show (Q60-31): taken off after a short wait, unless a GPU
 * process stopped then (its videos load again by themselves). main/media/playing/cannot-play.ts.
 */
/** A paired computer's screen that could not play a video (Q60-44): told once for each node and showing. */
const nodeCannotPlay = new NodeCannotPlay();
/**
 * What the operator was told of, and LIVE names, for each showing up that one of this computer's screens could not play
 * (alpha.23, a22-halldrop; media/playing/cannot-play.ts): told again to the operator window as it changes.
 */
const hallWords = new HallWords();
let hallWordsChanged: (() => void) | null = null;
/** What Main does with LIVE's lines as things happen around them (media/playing/not-on-screens-follow.ts). */
const liveLines = new LiveLinesFollow(hallWords, () => {
  hallWordsChanged?.();
});
const cannotPlay = new CannotPlay({
  now: () => Date.now(),
  later: (ms, run) => {
    setTimeout(run, ms);
  },
});
/** Said to the operator (Main) once the GPU process has stopped twice within 10 minutes. */
let gpuStoppedTwice: ((text: string) => void) | null = null;
// The GPU process stopped (Sessions 31–36, ROB-5): Chromium starts another by itself, but the videos it was
// decoding fail. Every window that draws the show is told, and plays its failed videos again, from the
// engine's time. A second stop within 10 minutes is told to the operator, once.
app.on('child-process-gone', (_event, details) => {
  if (details.type !== 'GPU' || quitting) return;
  cannotPlay.gpuGone();
  liveLines.gpuStopped();
  // What the outputs' warm-ups made went with it: an output opened from now warms up again (outputs/warm-up/outputs-warm.ts).
  outputsWarmed.gpuGone();
  warmedBefore.gpuGone();
  log.warn(
    `The GPU process stopped (${details.reason}); its features now: ${JSON.stringify(app.getGPUFeatureStatus())}`,
  );
  for (const w of BrowserWindow.getAllWindows())
    if (!w.isDestroyed()) sendToPage(w, IPC.output.gpuRestarted, { at: Date.now() });
  if (gpuStops.stopped(Date.now())) gpuStoppedTwice?.(GPU_STOPPED_TWICE);
});

/** Tests only (never a packaged Drashti): Chromium's gpu_compositing as if it said this (warm-up.spec.ts). */
const testCompositing = sw('DRASHTI_TEST_GPU_COMPOSITING');
/**
 * Whether each output warms its graphics chip up (Session 57, outputs/warm-up/warm-up-choice.ts): not where Chromium draws
 * without one. Its status means nothing until its GPU process has said how it draws, so it is read from then.
 */
/** Chromium's feature status now (a test switch's in the tests): how it draws, once its GPU process has said. */
const gpuStatus = (): unknown =>
  testCompositing === undefined ? app.getGPUFeatureStatus() : { gpu_compositing: testCompositing };
const warmUps = new WarmUpChoices({
  status: gpuStatus,
  log: (line) => {
    log.info(line);
  },
});
/**
 * No warm-up of its own for an output once a hall screen here has drawn its warm-up whole since the GPU process last
 * started (bh-outputs, the lead's ruling of 16 Dec: X21 extended to the outputs, outputs/warm-up/outputs-warm.ts): a projector
 * turned on again, a screen moved, or a Stage screen given the Audience job draws the show at once, not black 3-7 s.
 */
const outputsWarmed = new OutputsWarmedHere(
  (line) => {
    log.info(line);
  },
  undefined,
  // Pages that draw at once, never warming up (translated, a test switch), take no turn (O47, sc-review-2).
  () => !pagesSkipWarmUp(),
);
/**
 * No warm-up at a start whose drawing an earlier one already made (alpha.31, outputs/warm-up/warmed-before.ts): the same Drashti,
 * Chromium, system, graphics chip and driver, drawn the same way on displays of the same colours.
 * Off for now: every start warms up, but in its own test (warmed-before.spec.ts, DRASHTI_TEST_WARMED_BEFORE=1). The
 * system's own store of what the chip made can be emptied with Chromium's kept (Windows disk clean-up), which only
 * timing the chip shows: measured on an M5, 810 ms to make a few kinds of drawing again, 16 ms to read them back.
 */
const skipsProven = !packaged() && sw('DRASHTI_TEST_WARMED_BEFORE') === '1';
const warmedBefore = new WarmedBefore({
  folder: app.getPath('userData'),
  kind: async () => {
    if (!skipsProven) return null;
    // On a Mac the complete details name the driver, and cost no more than the basic ones (windows/rendering-gpu.ts).
    const chip = chipOf(await app.getGPUInfo(process.platform === 'darwin' ? 'complete' : 'basic'));
    if (chip === null || !warmsUp(gpuStatus())) return null;
    const { electron, chrome } = process.versions;
    return JSON.stringify([
      [app.getVersion(), await drawingCode(rendererDir())],
      [electron, chrome, process.platform, osRelease(), process.getSystemVersion(), process.arch],
      chip,
      app.getGPUFeatureStatus(),
      [
        ...new Set(electronScreen.getAllDisplays().map((d) => `${d.colorSpace} ${String(d.colorDepth)}`)),
      ].sort(),
    ]);
  },
  log: (line) => {
    log.info(line);
  },
});
stops.add('warm-ups kept', () => {
  warmedBefore.quits();
});
/**
 * Tests only (never a packaged Drashti; warm-up.spec.ts): with DRASHTI_TEST_GPU_SAID=late, Chromium's word reaches
 * the outputs only when a test calls drashtiTestGpuSaid, every page's warm-up kept drawn till then
 * (windows/renderer.ts), so an output is told after its warm-up began, as on a slow computer. On Main's next turn, as
 * a test's call can arrive in the middle of Main's own work.
 */
const gpuSaidLate = !packaged() && sw('DRASHTI_TEST_GPU_SAID') === 'late';
app.on('gpu-info-update', () => {
  // The GPU Chromium draws with, for the 'auto' pages made after (sc-plow, B011; a Mac's GPU info only). Never on the
  // update a read of its own sets off (gpuInfoUpdated: sc-secrev, or each read starts the next).
  if (performanceMode() === 'auto')
    void gpuInfoUpdated({
      platform: process.platform,
      gpuInfo: (kind) => app.getGPUInfo(kind),
      log: (line) => {
        log.info(line);
      },
    })?.then(() => {
      // The windows made before it came are told too.
      appearance.chipMayHaveChanged();
    });
  if (gpuSaidLate) return;
  warmUps.gpuSaid();
  warmedBefore.gpuSaid();
  // A live appearance's touch waits for this word (Session 60).
  appearance.chipMayHaveChanged();
});
if (gpuSaidLate)
  (globalThis as { drashtiTestGpuSaid?: () => void }).drashtiTestGpuSaid = () => {
    setImmediate(() => {
      warmUps.gpuSaid();
      appearance.chipMayHaveChanged();
    });
  };

/**
 * Before Save Diagnostics (Sessions 31–36, ROB-6): with crash files kept, whether they go too, unticked as
 * it opens, since a crash file can hold anything Drashti had open (slide words, stream keys, Wi-Fi details);
 * null when the person cancels. With none kept, nothing to ask.
 */
async function chooseCrashFiles(): Promise<CrashFilesChoice | null> {
  const files = crashFiles(crashFilesDir);
  if (files.length === 0) return { files, included: false, kept: crashFilesKept };
  const bytes = files.reduce((sum, f) => sum + f.bytes, 0);
  const answer = await dialog.showMessageBox({
    type: 'question',
    message: 'Save diagnostics on the Desktop?',
    detail: SAVE_DIAGNOSTICS_DETAIL,
    checkboxLabel: `Include crash files: ${String(files.length)} (${formatBytes(bytes)})`,
    checkboxChecked: false,
    buttons: ['Save', 'Cancel'],
    defaultId: 0,
    cancelId: 1,
  });
  if (answer.response !== 0) return null;
  return { files, included: answer.checkboxChecked, kept: crashFilesKept };
}

/**
 * The graphics for Save Diagnostics (Session 60, the owner's Q60-37): how each feature draws, and Chromium's GPU
 * details if it gives them within 3 s (Save Diagnostics is asked for by hand, never mid-drawing; a slow answer is said).
 */
async function readGraphics(): Promise<GraphicsInfo> {
  const featureStatus = app.getGPUFeatureStatus() as unknown as Record<string, string>;
  const motion = {
    chosen: appearance.view().motion,
    reduced: systemPreferences.getAnimationSettings().prefersReducedMotion,
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const info = await Promise.race([
      app.getGPUInfo('complete'),
      new Promise<never>((_, refuse) => {
        timer = setTimeout(() => {
          refuse(new Error('not answered within 3 s'));
        }, 3000);
      }),
    ]);
    return { featureStatus, motion, info };
  } catch (error) {
    return {
      featureStatus,
      motion,
      info: null,
      problem: error instanceof Error ? error.message : String(error),
    };
  } finally {
    clearTimeout(timer);
  }
}

/** What the notice says once Diagnostics is saved. */
const savedDiagnosticsText = (path: string, crash: CrashFilesChoice) =>
  crash.included && crash.files.length > 0
    ? `Diagnostics saved on the Desktop, with ${String(crash.files.length)} crash ${crash.files.length === 1 ? 'file' : 'files'}: ${basename(path)}`
    : `Diagnostics saved on the Desktop: ${basename(path)}`;
// Development only: outputs as normal windows, for machines with one screen,
// optionally with pretend extra displays to try several outputs. Always so in quiet test mode.
const windowedOutputs = sw('DRASHTI_WINDOWED_OUTPUTS') === '1' || quietTests;
if (windowedOutputs) setExtraDisplays(Number(sw('DRASHTI_EXTRA_DISPLAYS') ?? 0) || 0);
// Tests only (never a packaged Drashti): pretend displays that come and go (Sessions 31–36, ROB-4).
if (windowedOutputs && !packaged() && sw('DRASHTI_TEST_DISPLAY_CHANGES') === '1')
  (globalThis as { drashtiTestDisplays?: (n: number) => void }).drashtiTestDisplays = changeExtraDisplays;
/**
 * Screens that set themselves (Session 55, outputs/setup/auto-screens.ts): a display plugged in is used at once. Always in
 * a packaged Drashti but in a self-test (which sets no screen of the library's by itself); tests not about it start
 * without it (DRASHTI_TEST_AUTO_SCREENS: '0', launchApp's own), and then no display's own identity is read either
 * (no child process at every test's start).
 */
const autoScreensOn = !selfTestRun && (packaged() || sw('DRASHTI_TEST_AUTO_SCREENS') !== '0');
/** Tests only: among the pretend displays alone ('pretend'), so a second real display here never changes a test. */
const autoPretendOnly = !packaged() && sw('DRASHTI_TEST_AUTO_SCREENS') === 'pretend';
/**
 * Tests only (never a packaged Drashti), with windowed outputs: a display that counts as the one the controls are on
 * (a pretend one), so a quiet test sees what covering the controls asks (Session 55: only that asks Keep these
 * screens?) and that the controls' display is never taken.
 */
const testControlsDisplay = ((): number | null => {
  const raw = windowedOutputs && !packaged() ? sw('DRASHTI_TEST_CONTROLS_DISPLAY') : undefined;
  const n = raw === undefined ? NaN : Number(raw);
  return Number.isSafeInteger(n) ? n : null;
})();
/**
 * Tests only (never a packaged Drashti): the pretend displays' own identities, by their place ("A,B": the first is
 * A's, the second B's), and a display the computer mirrors onto; a test changes them while Drashti runs
 * (drashtiTestDisplaySerials), as a projector moved to another port.
 */
let testSerials: string[] | null = !packaged()
  ? (sw('DRASHTI_TEST_DISPLAY_SERIALS')?.split(',') ?? null)
  : null;
const testMirroredOnto = !packaged() ? (sw('DRASHTI_TEST_MIRRORED_ONTO') ?? '') : '';
if (windowedOutputs && testSerials !== null)
  (globalThis as { drashtiTestDisplaySerials?: (serials: string[]) => void }).drashtiTestDisplaySerials = (
    serials,
  ) => {
    testSerials = serials;
    pretendDisplaysChanged();
  };
// A Diagnostics menu for the manual watchdog check (see README).
const diagnostics = sw('DRASHTI_DIAGNOSTICS') === '1';
// Automated tests cannot answer the quit confirmation.
const noQuitConfirm = sw('DRASHTI_NO_QUIT_CONFIRM') === '1';
// Tests only: after Restore Library… just quit (the test starts Drashti again itself).
const noRelaunch = sw('DRASHTI_TEST_NO_RELAUNCH') === '1';
// Log every permission a page checks or asks for (diagnosing sound output choice).
const logPermissions = sw('DRASHTI_LOG_PERMISSIONS') === '1';
// Tests only: answer media requests late, as a slow disk would (up to a minute: the opening's photo past its limit).
const mediaDelayMs = Math.min(60_000, Math.max(0, Number(sw('DRASHTI_TEST_MEDIA_DELAY_MS') ?? 0) || 0));
/**
 * A test switch (Q60-51): every media file sent at this many bytes a second, a quarter of it four times a second, as
 * from a slow disk or a busy computer: a video's first frame then comes late while it still loads. 0: as fast as it can.
 */
const mediaPaceBps = Math.max(0, Number(sw('DRASHTI_TEST_MEDIA_PACE_BPS') ?? 0) || 0);

/**
 * Bytes Main has sent of each library file as the pages load it, by its id (Q60-51): a video whose file is still coming
 * in is loading, even where its page can tell nothing else (on CI's Mac a slow file showed no buffered time, no frame,
 * no readiness step and no 'progress' event: x47-1120-205802-554). One number a file, for as long as Drashti runs.
 * Counted as the file is read for the page (media-protocol.ts `sent`), or as the test pace sends it (paced): never by
 * wrapping the response, which changed how the bytes reached the player (x47-1120-215255-57755).
 */
const mediaServed = new Map<string, number>();
const mediaSent = (mediaId: string, bytes: number): void => {
  mediaServed.set(mediaId, (mediaServed.get(mediaId) ?? 0) + bytes);
};

/** A response's body sent at mediaPaceBps (the test switch above), counted as it goes for a library file; as it is with none. */
async function paced(response: Response, mediaId: string | null): Promise<Response> {
  if (mediaPaceBps <= 0 || !response.body) return response;
  const bytes = new Uint8Array(await response.arrayBuffer());
  const slice = Math.max(1024, Math.floor(mediaPaceBps / 4));
  let at = 0;
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (at >= bytes.length) {
        controller.close();
        return;
      }
      const chunk = bytes.subarray(at, at + slice);
      controller.enqueue(chunk);
      if (mediaId !== null) mediaSent(mediaId, chunk.byteLength);
      at += slice;
      // A test switch's pace, never in a real show.
      await new Promise((resolve) => setTimeout(resolve, 250));
    },
  });
  return new Response(stream, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
}

// Drashti's sound is the show's, not the computer's media (Session 15): the system's media controls
// (Windows' media overlay, macOS's Now Playing) and the keyboard's or a headset's media keys never see
// it, so nobody pauses the sabha's sound by pressing one. Keeping those controls up to date also took
// the main process 60 to 180 ms each time a sound started on Windows (the performance check's trace).
app.commandLine.appendSwitch('disable-features', 'HardwareMediaKeyHandling');
// Sound-only elements select no video track, avoiding unused software picture decoding (S5). The stream's own sound
// players keep a second of sound decoded ahead (a21-s5b, renderer/src/program/sound-ahead.ts): a page's pictures
// decode on its one media thread too, and held it longer than the 0.2 s a player keeps at first.
app.commandLine.appendSwitch(
  'enable-blink-features',
  [app.commandLine.getSwitchValue('enable-blink-features'), 'AudioVideoTracks', 'MediaLatencyHint']
    .filter(Boolean)
    .join(','),
);

// The show's own process first (Session 15): on a two-core PC with no graphics chip, the windows decoding
// video at the same priority kept the main process (every slide change, and the screens' media) waiting
// for up to 2 s at a time. It uses little of the processor, so it never holds the screens up by going
// first. Windows lets a program raise itself this far; macOS lets only the administrator. It can be set
// back to normal on a computer where that suits the screens better (File > Run Ahead of Other Programs;
// Session 16): the performance check, in a throwaway folder, still reads this computer's choice.
let mainPriority = readPriority(userDataOverride ?? homeData, sw('DRASHTI_PRIORITY'));
/** File › Decks With Their Animations on This Computer (Session 54, C review): kept for this computer. */
let deckAnimations = readDeckAnimations(userDataOverride ?? homeData, process.platform);
/** The priority Drashti was started at (the performance check says it: CI's Windows runner starts programs below normal). */
const startedPriority = describePriority();
/** Set it (again), and say what it is now: Chromium's start can change it after the first time. */
const holdPriority = (when: string) => {
  const before = describePriority();
  if (applyPriority(mainPriority))
    log.info(`Main process priority ${when}: ${before} -> ${describePriority()}`);
};
holdPriority('at start');
void app.whenReady().then(() => {
  holdPriority('once ready');
});
// The look of Drashti's own windows (Sessions 39–40): kept per computer, outside the library, and read before
// any window is made, so each opens on its appearance's colour and its page draws in it from the start.
/**
 * What a window gives to make an appearance of one's own (Session 40; a second colour too, Session 42): checked
 * here, every rule too.
 */
const ownFieldsSchema = ownSchema.omit({ id: true }).extend({
  second: z
    .string()
    .regex(/^#[0-9a-f]{6}$/u)
    .optional(),
});
/** Whether Chromium draws with a graphics chip, once its GPU process has said. */
const chipSaid = () => (warmUps.hasSaid ? (warmUps.drawsWithoutChip() ? 'no' : 'yes') : 'unknown');
// alpha.31: Console with its approved colours; one saved from alpha.29's twenty arrangements opens on the nearest of
// them (appearance/earlier-colours.ts), and their catalogues are no longer read at any start.
/** So long without a key or the mouse (seconds) and nobody is at the computer: work nobody asked for may take all of it. */
const HAND_AWAY_S = 60;
/** An Intel Mac: the newest is of 2020. An Apple one that runs the Intel Drashti is none. */
const intelMac =
  packaged() && process.platform === 'darwin' && process.arch === 'x64' && !app.runningUnderARM64Translation;
/** Whether this computer is held back now, once Drashti listens for it (boot). */
let strain: Strain | null = null;
const appearance = createConsoleAppearanceService({
  userData: app.getPath('userData'),
  // Session 60: a live look waits for it.
  chip: chipSaid,
  gpu: () => renderingGpuNow()?.kind,
  brisk: () => intelMac || (strain?.held() ?? false) || sw('DRASHTI_TEST_BRISK') === '1',
  nativeAfter: NATIVE_AFTER_MS,
  startIn: sw('DRASHTI_TEST_APPEARANCE'),
  // A new install starts in Lively and keeps it (alpha.24, appearance-file.ts); never a self-test (the Performance
  // check measures what it always has), and the e2e tests start as every start did before unless a spec asks
  // (DRASHTI_TEST_MOTION_AT_START=calm, tests/e2e/helpers/helpers.ts).
  newInstall:
    sw('DRASHTI_SELFTEST') === undefined &&
    !(!packaged() && sw('DRASHTI_TEST_MOTION_AT_START') === 'calm') &&
    isNewInstall(app.getPath('userData')),
  // Tests only (never a packaged Drashti): how many logical cores this computer has, for the moving looks' pause.
  ...(!packaged() && /^[0-9]{1,3}$/u.test(sw('DRASHTI_TEST_CORES') ?? '')
    ? { cores: Number(sw('DRASHTI_TEST_CORES')) }
    : {}),
  say: (line) => {
    log.info(line);
  },
});
stops.add('appearance', () => {
  appearance.stop();
});
/** Pearl Night, on every computer: behind the access page's card it is space (renderer access/LockCard.tsx). */
const ACCESS_PAGE_COLOUR = 's83';
handleSync(IPC.appearance.now, (event) => {
  const url = event.senderFrame?.url ?? '';
  // The same page with words of what is done to the library (createOpeningWindow) is in the colour chosen, as ever.
  const access = pageOf(url) === 'lock' && !new URL(url).searchParams.has('doing');
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!access) return appearance.nowFor(win);
  // Told of what comes later too: Chromium can say how it draws after this, and its card moves only once that is known.
  if (win) appearance.track(win, ACCESS_PAGE_COLOUR);
  return appearance.nowFor(win, ACCESS_PAGE_COLOUR);
});

const health = new LiveHealth((line) => log.info(line));
const healthPages = new Map<number, { at: number; live: boolean }>();
const healthContents = new Set<number>();
const watchHealthContents = (contents: IpcMainInvokeEvent['sender']): boolean => {
  if (healthContents.has(contents.id)) return true;
  if (healthContents.size >= 128) return false;
  const id = contents.id;
  healthContents.add(id);
  contents.once('destroyed', () => {
    healthContents.delete(id);
    healthPages.delete(id);
    health.forget(`renderer:${id}`);
    health.forget(`output:${id}`);
  });
  return true;
};
handle(IPC.health.report, (event, raw) => {
  if (
    event.sender.isDestroyed() ||
    event.senderFrame !== event.sender.mainFrame ||
    !BrowserWindow.fromWebContents(event.sender)
  )
    return null;
  let local: boolean;
  try {
    const url = new URL(event.sender.getURL());
    const dev = process.env['ELECTRON_RENDERER_URL'];
    local =
      url.protocol === 'file:' || (!packaged() && dev !== undefined && url.origin === new URL(dev).origin);
  } catch {
    return null;
  }
  if (!local || pageOf(event.sender.getURL()) === null) return null;
  const at = Date.now();
  const before = healthPages.get(event.sender.id);
  if ((before && at - before.at < 1000) || (!before && healthPages.size >= 128)) return null;
  const report = parseLiveHealthReport(raw);
  if (!report) return null;
  if (!watchHealthContents(event.sender)) return null;
  healthPages.set(event.sender.id, { at, live: report.live });
  const source = `renderer:${event.sender.id}` as const;
  health.sample(source, 'audio-stalls', report.audioStalls, 0, at);
  health.sample(source, 'audio-wait-ms', report.audioWaitingMs, 20, at);
  health.sample(source, 'video-stalls', report.videoStalls, 0, at);
  health.sample(source, 'video-wait-ms', report.videoWaitingMs, 100, at);
  health.sample(source, 'video-dropped-frames', report.videoDropped, 0, at);
  health.sample(source, 'video-corrupt-frames', report.videoCorrupt, 0, at);
  health.sample(source, 'long-task-ms', report.longTaskMs, 100, at);
  return null;
});

/** File > Run Ahead of Other Programs (Windows; a choice for this computer, kept and applied at once). */
const priorityItem = (after: (text: string) => void) =>
  process.platform === 'win32'
    ? {
        ahead: mainPriority === 'above-normal',
        toggle: () => {
          const next = mainPriority === 'normal' ? 'above-normal' : 'normal';
          writePriority(app.getPath('userData'), next);
          mainPriority = next;
          applyPriority(next);
          log.info(`Main process priority set to ${describePriority()} (File > Run Ahead of Other Programs)`);
          after(
            next === 'normal'
              ? 'Drashti now runs at normal priority, level with other programs, on this computer.'
              : 'Drashti now runs ahead of other programs on this computer (as it starts).',
          );
        },
      }
    : null;

// Tests only: Chromium's fake camera and microphone (a moving test pattern and a beep) stand in for real ones.
// Only the device switch: the stream's page still captures its own real picture.
const fakeDevices = sw('DRASHTI_TEST_FAKE_DEVICES') === '1';
if (fakeDevices) app.commandLine.appendSwitch(CHROMIUM_FAKE_DEVICES);
// Tests only (alpha.23, cap-realc): the fake microphone plays a generated WAV file once instead of its beep, so caption
// AI's real recogniser hears generated speech through the stream's own sound graph (src/main/sound/fake-sound.ts).
const fakeSound = fakeSoundSwitch({
  fakeDevices,
  file: sw('DRASHTI_TEST_FAKE_SOUND_FILE'),
  platform: process.platform,
});
if (fakeSound) app.commandLine.appendSwitch(CHROMIUM_FAKE_SOUND_FILE, fakeSound);
// macOS: the audio service reads that file only out of its sandbox (tests only, as above).
const fakeSoundSandbox = fakeSoundFeatures({
  sound: fakeSound,
  platform: process.platform,
  disabled: app.commandLine.getSwitchValue('disable-features'),
});
if (fakeSoundSandbox) app.commandLine.appendSwitch('disable-features', fakeSoundSandbox);
// Tests only (alpha.23, cap-realc): the stream-clock seam. The stream's page plays this generated WAV file on its own
// audio clock in place of its sound input (src/main/sound/stream-test-sound.ts), never through Chromium's fake microphone.
const streamTestSound = streamTestSoundFile({
  fakeDevices,
  file: sw('DRASHTI_TEST_STREAM_SOUND_FILE'),
  platform: process.platform,
});
// Tests only: behave as if the system's secure storage for keys were missing.
const noSafeStorage = sw('DRASHTI_TEST_NO_SAFE_STORAGE') === '1';
// Tests only: the local network listens on this computer alone (no firewall questions), and can be
// told to treat this computer as outside the local network, to see such requests refused.
const networkLocalOnly = sw('DRASHTI_TEST_NETWORK_LOCAL') === '1';
const networkRefuseLoopback = sw('DRASHTI_TEST_NETWORK_REFUSE_LOOPBACK') === '1';
// Tests only (never a packaged Drashti): the address and name this computer is shown at in the Phones panel, and in
// its pairing links, in place of its own ("192.168.1.20 placeholder-mac": http://192.168.1.20:<port> and
// http://placeholder-mac.local:<port>), so the guides' pictures never show a real computer's (Session 55). What the
// server answers to is unchanged.
const networkShown = ((): { addresses: string[]; localName: string } | null => {
  const [address, name] = (packaged() ? '' : (sw('DRASHTI_TEST_NETWORK_SHOWN') ?? '')).trim().split(/\s+/u);
  return address && name
    ? { addresses: [address], localName: `${name.replace(/\.local$/u, '')}.local` }
    : null;
})();
// Tests only (alpha.28): this computer's addresses as this file lists them, read each time Phones looks.
const networkAddressesFile = sw('DRASHTI_TEST_NETWORK_ADDRESSES') ?? null;
// Tests only: the schedules (backups; the arti's and macros' too, until Session 44; the chat) read this computer's
// clock moved on by this much (ms), and a test can move it with globalThis.drashtiArtiClock(wallMs) and hold it with
// globalThis.drashtiArtiClockHold(true), let go with false (a22-phonemac). The engine's clock is never moved.
const artiTestClock = sw('DRASHTI_TEST_ARTI_CLOCK') === '1' && !packaged();
const artiClock = scheduleClock(artiTestClock ? Number(sw('DRASHTI_TEST_ARTI_OFFSET_MS') ?? 0) || 0 : 0);
/** The schedules' clock: this computer's, moved or held by a test only. */
const scheduleNow = () => artiClock.now();
// Tests only (never a packaged Drashti): updates come from this server instead of GitHub Releases, and
// install by writing what they would run into a file; a download goes at this rate; and a test can say
// the stream is on air (globalThis.drashtiTestOnAir), for updates and link downloads (the drop folder and
// smart playlists use it too, and Session 50's conversions, which wait while it is).
const testUpdateBase = packaged() ? undefined : sw('DRASHTI_UPDATE_URL');
const updateBase = testUpdateBase ?? UPDATE_BASE;
const testInstallLog = packaged() ? undefined : sw('DRASHTI_TEST_UPDATE_INSTALL');
const testUpdateRate = packaged() ? null : Number(sw('DRASHTI_TEST_UPDATE_RATE') ?? 0) || null;
let testOnAir = false;
let testTrimActivityChanged: (() => void) | undefined;
// Tests only (never a packaged Drashti): Import from a Link asks this local stand-in instead of Dropbox,
// saves into this folder by default, and (the guard, which every e2e run sets) refuses any request to
// anywhere but 127.0.0.1.
const testLinkOrigin = packaged() ? null : (sw('DRASHTI_TEST_LINK_ORIGIN') ?? null);
const testLinkGuard = !packaged() && sw('DRASHTI_TEST_LINK_GUARD') === '1';
const testDownloadsDir = packaged() ? null : (sw('DRASHTI_TEST_DOWNLOADS_DIR') ?? null);
if (!packaged() && sw('DRASHTI_TEST_ON_AIR_HOOK') === '1')
  (globalThis as { drashtiTestOnAir?: (on: boolean) => void }).drashtiTestOnAir = (on) => {
    testOnAir = on;
    testTrimActivityChanged?.();
  };
// Tests only: a quit's last deadline comes this soon (quit-deadline.ts), ms.
const testQuitDeadline = packaged() ? null : Number(sw('DRASHTI_TEST_QUIT_DEADLINE_MS') ?? 0) || null;
// Tests only: scheduled backups copy at this rate (bytes a second), so a test can watch one wait.
const testBackupRate = packaged() ? null : Number(sw('DRASHTI_TEST_BACKUP_RATE') ?? 0) || null;
// The performance check only: so many devices connected while it measures, and (to compare) the
// network's server in the main process instead of its own.
const perfDevices = Math.min(50, Math.max(0, Number(sw('DRASHTI_PERF_DEVICES') ?? 0) || 0));
const perfNetworkInMain = sw('DRASHTI_PERF_NETWORK_IN_MAIN') === '1';
// The performance check only: an audio playlist playing meanwhile (Session 14); or, to tell what costs
// what (Session 15), one long sound on the audio layer instead, and slide changes with no import.
const perfMusic = sw('DRASHTI_PERF_MUSIC') === '1';
const perfSoundCue = sw('DRASHTI_PERF_SOUND_CUE') === '1';
// ...and the sound first starting during the measured part, 1.5 s in, rather than before it.
const perfSoundLate = sw('DRASHTI_PERF_MUSIC_LATE') === '1';
const perfNoImport = sw('DRASHTI_PERF_NO_IMPORT') === '1';
// The performance check only: an operator's edits (words, a playlist, a theme) during the import (Session 16).
const perfEdits = sw('DRASHTI_PERF_EDITS') === '1';
// The performance check only: how many files it imports (400 unless asked), for a slower or quicker
// import than this computer's own, to try the rules (Session 17).
const perfSongs = Math.min(5000, Math.max(0, Math.round(Number(sw('DRASHTI_PERF_SONGS') ?? 0) || 0)));
// The performance check only: a heavy case for the screens (Session 15: speed on modest hardware).
const askedScenario = sw('DRASHTI_PERF_SCENARIO');
const perfScenario = perfTest && isPerfScenario(askedScenario) ? askedScenario : undefined;
// The performance check only: a CPU profile of the main process and a Chromium trace, kept in this folder.
const perfProfileDir = perfTest ? sw('DRASHTI_PERF_PROFILE') : undefined;
// The performance check only: so many output nodes following the show (and copying a file) meanwhile.
const perfNodes = Math.min(50, Math.max(0, Number(sw('DRASHTI_PERF_NODES') ?? 0) || 0));
// Tests only (never a packaged Drashti): the version this copy says it runs, to see Main and a node
// on different versions refuse each other; a node's clock as if it were this far off; and the port
// Main listens for nodes on.
const testVersion = packaged() ? undefined : sw('DRASHTI_TEST_VERSION');
const appVersion = () => testVersion ?? app.getVersion();
/** How long after a running transition's end a new picture's display copy starts (alpha.21, Q60-59 A). */
const TRANSITION_WAKE_MARGIN_MS = 250;
/** The longest an import waits for the screens' transitions to end (Q60-60 A). */
const IMPORT_QUIET_MAX_MS = 15_000;
/** The import's wait for no running transition, set once the engine and the outputs exist (Q60-60 A). */
let importQuiet: (() => Promise<void>) | null = null;
/** QA22-L8-1 (the owner: "Keep wait, say why"): the screens' transitions' end, and the copies' hold, for the import. */
let importTransitionsEnd: (() => number | null) | null = null;
let importDisplayHeld: ((waiting: boolean) => void) | null = null;
const nodeClockSkewMs = packaged() ? 0 : Number(sw('DRASHTI_TEST_CLOCK_SKEW_MS') ?? 0) || 0;
const nodePortOverride = Number(sw('DRASHTI_NODE_PORT') ?? 0) || null;
// Tests only (never a packaged Drashti): a test can make an output draw an element that throws, to see a
// render error caught, logged and the output reloaded (Session 23; globalThis.drashtiTestRenderError).
const testRenderErrors = !packaged() && sw('DRASHTI_TEST_RENDER_ERRORS') === '1';
const testClockHold = !packaged() && sw('DRASHTI_TEST_CLOCK_HOLD') === '1';
// Tests only: the computer's name as Main and its nodes show it (screenshots never show a runner's own).
const testComputerName = packaged() ? undefined : sw('DRASHTI_TEST_COMPUTER_NAME');
// Tests only: copies to nodes at this rate (bytes a second), so a copy can be watched while it goes.
const testCopyRate = packaged() ? null : Number(sw('DRASHTI_TEST_COPY_RATE') ?? 0) || null;
// Tests only: each window's memory in the log this often (Session 17: the outputs' memory measured with
// nothing attached, tests/soak/devtools.spec.ts).
const testMemoryEveryMs = packaged() ? 0 : Math.max(0, Number(sw('DRASHTI_TEST_MEMORY_EVERY_MS') ?? 0) || 0);

// Library media reaches the sandboxed windows only through drashti-media:// (see media/media-protocol.ts).
// Schemes must be registered before the app is ready.
protocol.registerSchemesAsPrivileged([{ scheme: MEDIA_SCHEME, privileges: { ...MEDIA_SCHEME_PRIVILEGES } }]);

/**
 * What the show does with an output's watchdog events (set once the outputs exist: Session 23), each with its window's
 * page: its own screen's, whatever its name (S1-1).
 */
let outputWatchdogEvent: ((e: WatchdogEvent, page: WatchTarget) => void) | null = null;
/** The watchdog's name for the sound player, the hidden window that plays every sound (audio-window.ts). */
const SOUND_PLAYER = 'audio player';
/** The watchdog's recent events, for diagnostics. */
const watchdogHistory: { at: string; window: string; kind: string; reason: string | null }[] = [];
/** The watchdog's problems into the crash journal: a hung window's restart adds Drashti's wait to its hang (Session 38). */
const journalWatchdog = watchdogJournal(crashJournal);
const watchdog = new RendererWatchdog(
  (e, page) => {
    watchdogHistory.push({
      at: new Date().toISOString(),
      window: e.window,
      kind: e.kind,
      // With how a crashed window's process ended (Session 39), as the log says it.
      reason: whyText(e).slice(2, -1) || null,
    });
    if (watchdogHistory.length > 200) watchdogHistory.splice(0, watchdogHistory.length - 200);
    // A hung window's restart says how long the main process waited for its dump (Session 38), in the log and so
    // in Save Diagnostics, as "output "Hall 1" restarted (Drashti waited 240 ms while it saved the crash file)".
    const text = watchdogLine(e);
    if (e.kind === 'crashed' || e.kind === 'hung' || e.kind === 'gave-up' || e.kind === 'render-error')
      log.warn(text);
    else log.info(text);
    if (!quitting) {
      journalWatchdog(e);
      if (e.kind === 'crashed') automaticErrorRuntime?.crash();
    }
    outputWatchdogEvent?.(e, page);
  },
  undefined,
  crashFilesKept,
  undefined,
  keyboardStays,
);
// Screens never sleep or dim while an output is showing, or the stream is on air or recording (Session 31).
const sleepGuard = new SleepGuard(powerSaveBlocker, (held) => {
  log.info(
    held ? 'Display sleep is blocked while outputs show or the stream is on' : 'Display sleep allowed again',
  );
});
// How long the main process's event loop stalls: everything the show does passes through it. Measured from the first
// time it is asked for (the performance check, the Soak, a test): its clock ticks every 10 ms, and from the start it woke
// an idle computer about 80 times a second for a figure nobody read (alpha.31, for the owner's older Macs).
let loopDelayFrom: ELDHistogram | null = null;
const loopDelay = (): ELDHistogram => {
  if (!loopDelayFrom) {
    loopDelayFrom = monitorEventLoopDelay({ resolution: 10 });
    loopDelayFrom.enable();
  }
  return loopDelayFrom;
};
// The longest garbage-collection pause in the main process.
const gc = { max: 0 };
new PerformanceObserver((list) => {
  for (const entry of list.getEntries()) gc.max = Math.max(gc.max, entry.duration);
}).observe({ entryTypes: ['gc'] });
// The performance check's watch on the main process (Session 15): every gap in its event loop over
// 100 ms, beside what went on (the audio layer, media requests, slow requests, the import).
const perfWatch = perfTest ? new MainWatch() : null;
perfWatch?.start();
if (perfWatch)
  hearHandled((channel, ms) => {
    if (ms >= 5 || channel === IPC.media.reportLength) perfWatch.note(`answered ${channel}`, ms);
  });
/** Chromium's processes that stopped (a GPU's, a utility's, a renderer's), each kept for the Soak (Sessions 31–36). */
const processesGone: { type: string; reason: string; exitCode: number; name: string | null; at: string }[] =
  [];
// On Main and on a node alike: the Soak counts both.
app.on('child-process-gone', (_event, details) => {
  processesGone.push({
    type: details.type,
    reason: details.reason,
    exitCode: details.exitCode,
    name: details.name ?? details.serviceName ?? null,
    at: new Date().toISOString(),
  });
  log.warn(
    `A ${details.type} process stopped (${details.reason}, code ${String(details.exitCode)}); Chromium restarts it by itself.`,
  );
});
// Readable from the main process in end-to-end tests.
(globalThis as { drashtiDiagnostics?: unknown }).drashtiDiagnostics = {
  watchdog,
  sleepGuard,
  get loopDelay() {
    return loopDelay();
  },
  handlerTimes,
  gc,
  processesGone,
  heapAfterCollection,
};
let quitConfirmed = false;
/** The quit goes ahead (confirmed): nothing may open a window now, or the quit stops (Session 23). */
let quitStarted = false;
/** The stream's wait at quit (S14, stream/quit-hold.ts): none until start() has made the stream service. */
let streamQuitWait: () => Promise<StreamQuitEnd> | null = () => null;

let operatorWindow: BrowserWindow | null = null;
let toolWindows: OperatorToolWindows | null = null;
/** The slide editor's window (Session 55, Part 17a), once made: the menu's Undo and Redo and the timers ask it. */
let slideEditor: SlideEditorWindow | null = null;
let audioWindow: BrowserWindow | null = null;
let db: Db | null = null;
let importer: ImportService | null = null;

function appInfo(): AppInfo {
  return {
    name: 'Drashti',
    version: app.getVersion(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    platform: process.platform,
    arch: process.arch,
  };
}

const libraryFile = () => join(app.getPath('userData'), 'drashti.sqlite');

/** This start's open upgraded the library: never the start that removes its copy (library/backup/upgrade-copies.ts). */
let libraryUpgraded = false;

/** What the opening of the library has to tell the operator, in the start notice. */
let libraryNote: string | null = null;
/** A process of its own tried to put the library in order at this start and could not (library/backup/in-order.ts). */
let mendTried = false;
const noRoomToMend = () => {
  libraryNote = `The library needs mending. ${driveFull('then start Drashti again')}`;
};

/** Open the library; `cleanRun` is the run before this start that quit on purpose, which an upgrade notes. */
function openLibrary(cleanRun: string | null): { db: Db } | { error: unknown } {
  try {
    if (libraryEmptied(libraryFile()))
      throw Object.assign(new Error('The library file is empty'), { code: 'SQLITE_NOTADB' });
    journalsWritable(libraryFile());
    const opened = openDatabase(libraryFile(), undefined, {
      warn: (line) => {
        log.warn(line);
      },
      onUpgrade: () => {
        libraryUpgraded = true;
      },
      cleanRun,
    });
    try {
      try {
        if (!mendTried && indexesAnew(opened, mendLibrary))
          log.info('The library’s indexes were built again, as the last backup or restore asked');
      } catch (error) {
        log.warn(
          'The library’s indexes could not be built again; the next backup looks at them once more',
          error,
        );
        if (isFull(error)) noRoomToMend();
      }
      // The placeholder presentations an earlier Drashti put in every new library go at this Drashti's first start,
      // each only when unchanged and in no playlist (Session 50, library/placeholders.ts), before anything is
      // seeded. Never in the way of opening the library: if the look fails, they stay, and it is tried again
      // at the next start.
      try {
        for (const line of removeUntouchedPlaceholders(opened)) log.info(line);
      } catch (error) {
        log.warn('Could not look at the placeholder presentations; they stay for now', error);
      }
      // A new library's example sabha templates and built-in themes; the placeholder presentations only for the
      // tests (Session 50: DRASHTI_TEST_SEED_PLACEHOLDERS, which a packaged Drashti ignores).
      const seeded = seedLibrary(opened, seedOptions(sw));
      if (seeded.placeholders) log.info('Added the placeholder presentations');
      if (seeded.templates) log.info('Added the example sabha templates');
      if (seeded.themes) log.info('Added the built-in themes');
      // YouTube is the third screen (Session 26): its card in Screens is there from the start.
      if (new ScreenRepo(opened).ensureStreamGroup().made) log.info('Made the stream’s screen group');
    } catch (error) {
      opened.close();
      throw error;
    }
    log.info(`Library opened (schema ${LATEST_VERSION})`);
    log.info(phaseLine('library open'));
    return { db: opened };
  } catch (error) {
    log.error('Could not open the library', error);
    return { error };
  }
}

function cannotOpenLibrary(error: unknown, before = ''): void {
  // What it means and what to do; the error itself is in the log ("Could not open the library").
  dialog.showErrorBox(
    'Drashti cannot open its library',
    `${before}${libraryProblem(error, libraryFile())}\n\nFile: ${libraryFile()}`,
  );
}

/** The small window that says what is done to the library before Drashti opens (library/backup/in-order.ts). */
let openingWindow: BrowserWindow | null = null;
/**
 * Carry out a restore asked for before the restart, if there is one (ids and counts only in the log). `beforehand`: what
 * came of it in a process of its own (library/backup/in-order.ts); without that, it is done here.
 */
function pendingRestore(beforehand?: () => RestoreOutcome): RestoreOutcome {
  try {
    const outcome =
      beforehand?.() ??
      applyPendingRestore(app.getPath('userData'), {
        schema: LATEST_VERSION,
        app: app.getVersion(),
        now: new Date(),
      });
    if (outcome.restored) {
      log.info(`Library restored from a backup (${outcome.media ? 'with' : 'without'} media)`);
      if (outcome.originalsNotKept)
        log.warn(
          `Restore: ${String(outcome.originalsNotKept)} original document(s) of the library from before were missing or damaged, so its kept copy lacks them`,
        );
    } else if (outcome.code === 'put-back') log.warn('A way back from a restore went on at this start');
    else if (outcome.code) log.warn(`A restore was asked for and not done (${outcome.code})`);
    else {
      // The start that restored never showed its window: this one is still that start (alpha.31).
      const before = restoreNotShown(app.getPath('userData'));
      if (before)
        log.info('The start after the last restore never showed its window: this one goes on as that one');
      return before ?? outcome;
    }
    return outcome;
  } catch (error) {
    // The code only: the error's message can hold a path.
    const code = error instanceof Error && 'code' in error ? String(error.code) : 'error';
    log.error(`The restore stopped unexpectedly (${code})`);
    return {
      restored: false,
      code: 'copy-failed',
      message:
        'The library was not restored: copying the backup stopped part way. The library is as it was: restore again; if it stops again, choose Help › Report a Problem… (or Save Diagnostics when it can’t be sent).',
    };
  }
}

const fromOperator = (event: IpcMainInvokeEvent) => event.sender.id === operatorWindow?.webContents.id;
/**
 * Words on the clipboard, by the main process (alpha.20): Drashti's permission rules refuse a page its own clipboard
 * (windows/security.ts), so the operator window's Copy buttons ask here (Media information's words, Events out's new
 * secret). Words only, at most 64 KB, from the operator window; never logged. False when they could not be copied.
 */
const copyWords = async (event: IpcMainInvokeEvent, text: unknown): Promise<boolean> => {
  if (!fromOperator(event) || typeof text !== 'string' || text.length > 64 * 1024) return false;
  return clipboard.writeText(text).then(
    () => true,
    () => false,
  );
};
const idListSchema = z.array(idSchema).min(1).max(10_000);
/** A slide's row the operator's pointer is on (C3, Session 58), what else it came to (PointAtRow), or null. */
const pointAtSchema = z
  .union([
    z.object({
      presentationId: idSchema,
      slideIndex: z.number().int().min(0).max(100_000),
      arrangementId: idSchema.nullable(),
    }),
    z.object({ lowerThirdId: idSchema }).strict(),
    z.object({ timerId: idSchema }).strict(),
    z.object({ presentationId: idSchema.nullable() }).strict(),
  ])
  .nullable();
/** What the import's file dialog offers: everything Drashti imports (one list, the scanner's). */
const IMPORTABLE_EXTENSIONS = importableExtensions();
/** Simple Mode's import: only what its one playlist plays, and a changed file kept beside the old, never replacing it. */
const SIMPLE_IMPORT: ImportOptions = { onConflict: 'keep-both', simple: true };
const notAllowed = { ok: false as const, message: 'Only the operator window can change the screens.' };

/**
 * The performance check, while streaming and recording when DRASHTI_PERF_STREAM names an
 * address on this computer (tests/perf/performance.spec.ts starts FFmpeg listening there).
 */
type PerfRun = Parameters<typeof runPerformanceTest>[0] & {
  stream: StreamService;
  network: NetworkService;
  nodes: NodeService;
  /** `sharpened`: every picture's sharpened copy made (Session 26f). */
  library: { db: Db; mediaDir: string; sharpened: () => Promise<void> };
  operatorContents: () => Electron.WebContents | null;
  music: MusicService;
  engine: ShowEngine;
  ffmpegPath: () => string | null;
  /** Every screen group in the live Look to move this way (a scenario; Session 27). */
  setMovement: (movement: Movement) => void;
  /** The window for Zoom (DRASHTI_PERF_ZOOM, Session 48). */
  zoom: { open(): void };
  /** The stream's page while it is open. */
  program: () => Pick<Electron.BrowserWindow, 'webContents'> | null;
};

/**
 * The performance check with a heavy case for the screens (DRASHTI_PERF_SCENARIO; Session 15). Session 57: a fault
 * while the case sets up fails the check at once, with its message (scenarioFor).
 */
async function runPerformanceTestWithScenario(ctx: PerfRun): ReturnType<typeof runPerformanceTest> {
  if (!perfScenario) return runPerformanceTestWithNodes(ctx);
  const scenario = await scenarioFor(perfScenario, {
    db: ctx.library.db,
    mediaDir: ctx.library.mediaDir,
    ffmpeg: ctx.ffmpegPath(),
    engine: ctx.engine,
    outputs: ctx.outputs,
    sharpened: ctx.library.sharpened,
    setMovement: ctx.setMovement,
    program: ctx.program,
    operator: ctx.operator,
    // The animations scenario's second hall screen and stage screen (Session 57, DK-6 and DK-2): pretend displays,
    // only under the motion probe's test switch, never in an installed Drashti.
    ...(!packaged() && sw('DRASHTI_TEST_MOTION_PROBE') === '1'
      ? { pretendDisplays: changeExtraDisplays }
      : {}),
  });
  return runPerformanceTestWithNodes({ ...ctx, scenario });
}

/** The performance check with DRASHTI_PERF_NODES output nodes following the show meanwhile. */
async function runPerformanceTestWithNodes(ctx: PerfRun): ReturnType<typeof runPerformanceTest> {
  if (perfNodes === 0) return runPerformanceTestWithDevices(ctx);
  const nodes = await startPerfNodes(
    ctx.nodes,
    ctx.library.db,
    ctx.library.mediaDir,
    perfNodes,
    appVersion(),
  );
  try {
    const result = await runPerformanceTestWithDevices(ctx);
    await nodes.stop();
    return { ...result, summary: `${result.summary}; ${nodes.summary()}` };
  } catch (error) {
    await nodes.stop();
    throw error;
  }
}

/** The performance check with DRASHTI_PERF_DEVICES paired devices following the feed meanwhile. */
async function runPerformanceTestWithDevices(ctx: PerfRun): ReturnType<typeof runPerformanceTest> {
  if (perfDevices === 0) return runPerformanceTestWithMusic(ctx);
  // DRASHTI_PERF_DEVICE_PAGES=1: each device also fetches the largest page files every second.
  const pages =
    sw('DRASHTI_PERF_DEVICE_PAGES') === '1'
      ? readdirSync(join(rendererDir(), 'assets'))
          .map((name) => ({ name, bytes: statSync(join(rendererDir(), 'assets', name)).size }))
          .sort((a, b) => b.bytes - a.bytes)
          .slice(0, 3)
          .map((f) => `/assets/${f.name}`)
      : [];
  const devices = await startPerfDevices(ctx.network, perfDevices, perfNetworkInMain, pages);
  try {
    const result = await runPerformanceTestWithMusic(ctx);
    await devices.stop();
    return { ...result, summary: `${result.summary}; ${devices.summary()}` };
  } catch (error) {
    await devices.stop();
    throw error;
  }
}

/** The performance check with an audio playlist (DRASHTI_PERF_MUSIC=1) or a sound cue playing meanwhile. */
async function runPerformanceTestWithMusic(ctx: PerfRun): ReturnType<typeof runPerformanceTest> {
  if (!perfMusic && !perfSoundCue) return runPerformanceTestWithStream(ctx);
  const music = perfSoundCue
    ? startPerfSoundCue(ctx.library.db, ctx.library.mediaDir, ctx.engine)
    : startPerfMusic(ctx.library.db, ctx.library.mediaDir, ctx.music);
  if (!perfSoundLate) music.play();
  const result = await runPerformanceTestWithStream(
    perfSoundLate
      ? { ...ctx, during: { afterMs: 1500, what: 'the sound starts', run: () => music.play() } }
      : ctx,
  );
  music.stop();
  return { ...result, summary: `${result.summary}; ${music.summary()}` };
}

async function runPerformanceTestWithStream(ctx: PerfRun): ReturnType<typeof runPerformanceTest> {
  const url = sw('DRASHTI_PERF_STREAM');
  const operator = ctx.operatorContents();
  if (!url || !operator) return runPerformanceTest(ctx);
  const folder = mkdtempSync(join(tmpdir(), 'drashti-perf-recording-'));
  const perf = await startPerfStream(
    ctx.stream,
    operator,
    url,
    folder,
    sw('DRASHTI_PERF_STREAM_ALSO') ?? null,
    sw('DRASHTI_PERF_ZOOM') === '1' ? ctx.zoom : null,
  );
  try {
    const result = await runPerformanceTest(ctx);
    return { ...result, summary: `${result.summary}; ${perf.summary()}` };
  } finally {
    await perf.stop();
  }
}

/**
 * Main or Node (Session 13): the role kept in the data folder, or asked on
 * the very first start (a computer with a library is a Main). Self-tests and
 * end-to-end tests start as Main unless DRASHTI_ROLE says otherwise.
 */
/** What the start found that the person at the computer should read (Session 23: a role file that could not be read). */
const startNotes: string[] = [];

function boot(): void {
  let healthDue = Date.now() + 1000;
  const healthTimer = setInterval(() => {
    const at = Date.now();
    health.sample('main', 'loop-lag-ms', Math.max(0, at - healthDue), 100, at);
    healthDue = at + 1000;
    health.summary(
      at,
      [...healthPages.values()].some((page) => page.live && at - page.at < 30_000),
    );
  }, 1000);
  healthTimer.unref();
  stops.add('live health', () => clearInterval(healthTimer));
  // Menus, dialogs and title bars as the appearance's base, or the computer's own (Follow the computer).
  appearance.start(nativeTheme);
  // What went wrong while Drashti last ran, said once (Sessions 31–36, ROB-6).
  const journalNote = journalNotice(crashJournal.takeUnshown(), (at) => formatClock(Date.parse(at), null));
  if (journalNote) startNotes.push(journalNote);
  const userData = app.getPath('userData');
  // Roles and PINs are gone (Session 54, E5): an older Drashti's roles.json and what went with it are removed
  // before anything else, never read.
  removeOldRoles(userData, (level, message) => {
    if (level === 'warn') log.warn(message);
    else log.info(message);
  });
  const selfTesting = sw('DRASHTI_SELFTEST') !== undefined;
  const starting = startingRole(userData, sw('DRASHTI_ROLE'), {
    log: (line) => {
      log.warn(line);
    },
  });
  if (starting.note) startNotes.push(starting.note);
  let role = nodeSelfTest ? 'node' : selfTesting ? 'main' : starting.role;
  if (role === null) {
    if (sw('DRASHTI_TEST_NO_WIZARD') === '1') role = 'main';
    else {
      const choice = dialog.showMessageBoxSync({
        type: 'question',
        buttons: ['Main: run the show here', 'Node: show screens for another computer'],
        defaultId: 0,
        cancelId: 0,
        message: 'How will this computer be used?',
        detail:
          'Main runs the show: the library, the playlists and the controls. A Node follows a Main on the local network and shows its screens on this computer’s displays. You can change this later: on Main in the File menu, on a node in its window.',
      });
      role = choice === 1 ? 'node' : 'main';
    }
  }
  if (!selfTesting)
    keepRole(userData, role, (line) => {
      log.warn(line);
    });
  log.info(`Starting as ${role === 'node' ? 'a node' : 'Main'}`);
  // Its secrets that others can read (written before X08, or a data folder copied without its modes): this user's.
  narrowPrivateFiles(userData, (line) => {
    log.info(line);
  });
  if (role === 'node') startNodeMode();
  else void startMain(selfTesting);
}

/**
 * Main, behind the lock (Session 54, access by Gmail: access/behind-the-lock.ts): nothing of Drashti opens (its library,
 * the screens, the stream, the phones, the nodes) until the list says this computer is let in; then it starts as it
 * always has. A self-test starts at once, its controls locked, and never asks the list.
 */
let behind: BehindTheLock | null = null;
/** Not let in, nor a self-test: nothing may act. */
const accessShut = (): boolean => behind?.shut() ?? false;

/** The start stopped in the middle and Drashti goes: what stops then is no quit on purpose. */
let startStopped = false;
/** The backup restored at this start, once its library has opened. */
let justRestored: { from: string; rollBack: () => ReturnType<typeof rollBackRestore> } | null = null;

/** The restored library opened, and stopped the start, as it would every start (alpha.31): the one from before again. */
function putBackFromBefore({ from, rollBack }: NonNullable<typeof justRestored>, error: unknown): void {
  // Closed first, with all that uses it: Windows moves no open file.
  stops.run();
  db?.close();
  const back = rollBack();
  if (!back.ok) {
    cannotOpenLibrary(error, `${back.message}\n\n`);
    return;
  }
  log.info('The library from before the restore is back');
  dialog.showErrorBox(
    'The backup could not be used',
    `Drashti could not start with the library from “${from}”, so it put back the library from before the restore. Start Drashti again; if you have another backup, restore that one.\n\nThe backup itself is unchanged. The copy that failed is in Drashti’s data folder, in Backups/${back.failedIn}.${back.but ? `\n\n${back.but}` : ''}`,
  );
}
/**
 * The start stopped in the middle (alpha.31): a library damaged past its first page opens, and fails at a later read.
 * Before its window is there, nobody could tell: Drashti ran on with nothing on the screen, and starting it again only
 * found that one running. So it says why, and goes. With the window there it goes on, as with any other error.
 */
function startFailed(error: unknown): void {
  log.error('The start stopped in the middle', error);
  crashJournal.add(errorWords('the start stopped in the middle', error));
  if (operatorWindow) return;
  // No quit on purpose: the show from before a crash still comes back once Drashti opens again.
  startStopped = true;
  if (justRestored && !isComputersProblem(error, libraryFile())) putBackFromBefore(justRestored, error);
  else if (isLibraryProblem(error)) cannotOpenLibrary(error);
  else
    dialog.showErrorBox(
      'Drashti could not start',
      'Something stopped it as it opened. Start Drashti again; if this shows again, restart the computer, then ask the admin.',
    );
  exitNow(1);
}

async function startMain(selfTest: boolean): Promise<void> {
  let lock: BehindTheLock;
  try {
    lock = await prepareTheLock({
      version: appVersion(),
      selfTest,
      ...(testComputerName === undefined ? {} : { computerName: testComputerName }),
      background: () => appearance.background(ACCESS_PAGE_COLOUR),
      ground: () => readSignInGround(app.getPath('userData')),
      fromOperator,
      operatorWindow: () => operatorWindow,
      still: () =>
        appearance.view().motion === 'off' ||
        systemPreferences.getAnimationSettings().prefersReducedMotion ||
        // A slow computer needs all it has for Drashti's own window: it does not wait for the light.
        profileHere(chipSaid()) !== 'capable',
      showWaits: () => toRestore(liveStateFiles(app.getPath('userData'))) !== null,
      open: () => {
        openInOrder({
          file: libraryFile(),
          schema: LATEST_VERSION,
          app: app.getVersion(),
          worker: () => spawnBackupWorker(true),
          window: (work) => (openingWindow = createOpeningWindow(appearance.background(), work)),
          start: (restored) => {
            start(restored);
            return operatorWindow;
          },
          startFailed,
          quit: () => {
            app.quit();
          },
          quitRefused: () => {
            quitting = false;
          },
          notInOrder: (error) => {
            mendTried = true;
            if (isFull(error)) noRoomToMend();
          },
          log,
        });
      },
      openFailed: startFailed,
      // The performance check (Session 54, E review): only on a computer let in, by the access in its own data folder.
      ...(perfTest
        ? {
            performance: {
              home: homeData,
              notLetIn: (why: string) => {
                log.warn(`Access: the performance check does not run: ${why}`);
                const result = {
                  passed: false,
                  checks: [{ name: 'this computer is let in', ok: false, detail: why }],
                  summary: '',
                };
                process.stdout.write(`DRASHTI_PERFTEST_RESULT ${JSON.stringify(result)}\n`);
                exitNow(1);
              },
            },
          }
        : {}),
    });
  } catch (error) {
    // Never open without the lock: said plainly, and Drashti quits.
    log.error('Access: the lock could not be made ready', error);
    crashJournal.add(errorWords('the access check could not start', error));
    dialog.showErrorBox(
      'Drashti could not start',
      'Drashti could not check this computer’s access, so it does not open. Quit, then start Drashti again.',
    );
    app.quit();
    return;
  }
  behind = lock;
  stops.add('access', () => {
    lock.service.dispose();
  });
  lock.begin();
}

/** Drashti as a node: no library, no show controls, no sound (node-mode/node-app.ts). */
function startNodeMode(): void {
  applySessionSecurity(session.defaultSession, {
    log: logPermissions
      ? (line: string) => {
          log.info(line);
        }
      : undefined,
    isOperator: () => false,
  });
  allowHangStacks(session.defaultSession);
  const nodeReportRetry = packaged() ? undefined : swMs('DRASHTI_TEST_REPORT_RETRY_MS');
  const node = startNode({
    appearance,
    userData: app.getPath('userData'),
    startNotes,
    version: appVersion(),
    updateBase,
    installer: defaultInstaller({
      platform: process.platform,
      isPackaged: packaged(),
      execPath: process.execPath,
      testLog: testInstallLog,
      updater: autoUpdater,
    }),
    updateRate: testUpdateRate,
    windowed: windowedOutputs,
    watchdog,
    sleepGuard,
    warmUps,
    clockSkewMs: nodeClockSkewMs,
    computerName: testComputerName ?? hostname(),
    diagnostics: {
      app: appInfo,
      watchdogHistory: () => watchdogHistory,
      crashJournal: () => crashJournal.entries(),
      chooseCrashFiles,
      savedText: savedDiagnosticsText,
      // The log of a period (alpha.21, logs (c)), the days kept, this install (logs (b)), and the file made off the
      // node's own thread by a report worker.
      logFilesOf: periodLogFiles,
      logDays,
      installId: install.id,
      computer: computerName,
      makeText: (job) => runDiagnosticsText(job),
      desktop: () => app.getPath('desktop'),
    },
    // Help › Report a Problem… on a node (x49): handed to its Main.
    reports: {
      crashFiles: () => crashFiles(crashFilesDir),
      makeFiles: (job) => runReportJob(job),
      guides: new GuideFiles(
        guidesDir({ packaged: packaged(), resourcesPath: process.resourcesPath, appPath: app.getAppPath() }),
      ),
      ...(nodeReportRetry ? { retryMs: [nodeReportRetry] } : {}),
    },
    restartAsMain: () => {
      writeRole(app.getPath('userData'), 'main');
      log.info('Restarting as Main');
      if (!noRelaunch) app.relaunch();
      exitNow(0);
    },
    closing: (goesAhead) => {
      if (goesAhead) watchClosing(null);
      else unwatchQuit();
    },
    atQuit: (name, stop) => {
      stops.add(name, stop);
    },
  });
  // A node's quit has its last deadline too (quit-deadline.ts), with no show of its own to mark. An update's install is
  // one of its stops, so all of them have that long.
  app.prependListener('will-quit', () => {
    lastDeadline ??= quitDeadline(null, testQuitDeadline ?? UPDATE_DEADLINE_MS);
    unwatchQuit();
  });
  // Its outputs' watchdog events (Sessions 31–36): one given up on is Stopped, and Main hears of it.
  outputWatchdogEvent = node.watchdogEvent;
  // Tests only (never a packaged Drashti): mark an output as given up on, as a crash loop would, on the node's next
  // turn as the watchdog's own word comes (a test's call can arrive in the middle of the node's own work).
  if (!packaged() && sw('DRASHTI_TEST_GIVE_UP') === '1')
    (globalThis as { drashtiTestGiveUp?: (screenId: string) => void }).drashtiTestGiveUp = (screenId) => {
      setImmediate(() => {
        node.giveUp(screenId);
      });
    };
  /** The node's watchdog self-test, its result in a box (the menu) or printed (headless). */
  const showResult = (result: SelfTestResult) => {
    const lines = result.checks.map(
      (c) => `${c.ok ? 'PASS' : 'FAIL'}  ${c.name}${c.detail ? ` (${c.detail})` : ''}`,
    );
    void dialog.showMessageBox({
      type: result.passed ? 'info' : 'error',
      message: result.passed ? 'Watchdog self-test passed' : 'Watchdog self-test FAILED',
      detail: lines.join('\n'),
    });
  };
  const nodeMenu = () => {
    installNodeMenu({
      priority: priorityItem(() => nodeMenu()),
      saveDiagnostics: node.saveDiagnostics,
      logDays,
      reportProblem: node.reportProblem,
      diagnostics: diagnostics
        ? {
            runSelfTest: () => {
              void node.runSelfTest().then(showResult);
            },
            crashWindow: node.crashWindow,
            crashOutputs: node.crashOutputs,
          }
        : null,
    });
  };
  nodeMenu();
  // Help › Save Diagnostics › One Day, built again when the days kept change (alpha.21, logs (c)), a turn later.
  onLogDaysChanged(() => {
    setImmediate(nodeMenu);
  });
  if (nodeSelfTest)
    void node.runSelfTest().then((result) => {
      process.stdout.write(`DRASHTI_SELFTEST_RESULT ${JSON.stringify(result)}\n`);
      node.holdUpdate();
      exitNow(result.passed ? 0 : 1);
    });
}

function start(restoredBefore?: () => RestoreOutcome): void {
  if (ffmpegCheck) {
    const path = findFfmpeg({
      packaged: packaged(),
      resourcesPath: process.resourcesPath,
      appPath: app.getAppPath(),
      platform: process.platform,
      arch: process.arch,
      override: sw('DRASHTI_FFMPEG'),
    });
    // And YouTube's two programs (Session 25c): yt-dlp and Deno run, and Deno is sandboxed.
    const tools = findYoutubeTools({
      packaged: packaged(),
      resourcesPath: process.resourcesPath,
      appPath: app.getAppPath(),
      platform: process.platform,
      arch: process.arch,
    });
    void (async () => {
      const ffmpeg = await ffmpegSelfTest(path, process.platform);
      const youtube = await youtubeSelfTest(tools, process.platform);
      // The tests' seams (alpha.23, cap-realc): a packaged Drashti turns on none of Chromium's fake media switches,
      // whatever its environment asks (scripts/check-ffmpeg.mjs --packaged starts it asking for the fake microphone).
      const fakeMedia = packaged()
        ? fakeMediaSelfTest(
            (name) => app.commandLine.hasSwitch(name),
            app.commandLine.getSwitchValue('disable-features'),
            streamTestSound !== null,
          )
        : null;
      const result = {
        ...ffmpeg,
        ffmpegPassed: ffmpeg.passed,
        youtube,
        fakeMedia,
        passed: ffmpeg.passed && youtube.passed && (fakeMedia?.passed ?? true),
      };
      process.stdout.write(`DRASHTI_SELFTEST_RESULT ${JSON.stringify(result)}\n`);
      exitNow(result.passed ? 0 : 1);
    })();
    return;
  }
  const permissionLog = logPermissions
    ? (line: string) => {
        log.info(line);
      }
    : undefined;
  applySessionSecurity(session.defaultSession, {
    log: permissionLog,
    // MIDI controllers: the operator window's page only (never SysEx).
    isOperator: (contents) => contents !== null && contents.id === operatorWindow?.webContents.id,
    // A screen's picture (Session 48): the window for Zoom (the stream's picture), nothing else.
    mayCapture: (contents) => contents !== null && (zoomWindow?.isZoomPage(contents) ?? false),
    // A camera for a video input (Session 50), video alone: the operator window's page (its LIVE picture, Media's
    // small live pictures) and every output of this computer (audience, stage, key and fill), each known by its
    // window and its address (windows/security.ts cameraAllowed). Nothing else in this session ever gets one (the
    // Stage preview neither: alpha.23, outputs/setup/stage-preview.ts); the stream's page has its own session, which
    // already may.
    cameraPage: (contents) => {
      if (contents === null) return null;
      if (contents.id === operatorWindow?.webContents.id) return 'operator';
      if (manager.screenIdFor(contents.id) !== undefined) return 'output';
      // The Stage preview: none (alpha.23, QA23-STAGE8-1's C; outputs/setup/stage-preview.ts liveAnswer).
      return liveAnswer('camera', { preview: isStagePreview(contents.id), screen: false }) === 'yes'
        ? 'output'
        : null;
    },
    // On a Mac, no camera until System Settings' Camera says granted: macOS never asks before the page has said
    // why (Media's askAccess asks). Chromium's fake camera (tests) counts as granted.
    cameraGranted: () => process.platform !== 'darwin' || inputs.access() === 'granted',
  });
  // A screen's picture (getDisplayMedia, Session 48): only what the main process decides for that page.
  applyCaptureRules(session.defaultSession, {
    grant: (frame) => zoomWindow?.grantFor(frame) ?? null,
    log: permissionLog,
  });
  const audioSession = session.fromPartition(AUDIO_PARTITION);
  applySessionSecurity(audioSession, {
    isAudioPlayer: (contents) => contents !== null && contents.id === audioWindow?.webContents.id,
    log: permissionLog,
  });
  // The stream's page has a session of its own: the only one allowed a sound input, and a camera as the stream's own
  // (Session 50: Drashti's screen pages and the operator window may open a video input too, video only).
  const streamSession = session.fromPartition(STREAM_PARTITION);
  applyStreamSessionSecurity(streamSession, {
    isProgram: (contents) => stream?.isProgram(contents) ?? false,
    isSound: (contents) => stream?.isStreamSound(contents) ?? false,
    log: permissionLog,
    logCapture: (line) => {
      log.info(line);
    },
  });
  // A hung window's JavaScript stack, for the log (Sessions 31–36, ROB-1): every session's own pages.
  for (const pages of [session.defaultSession, audioSession, streamSession]) allowHangStacks(pages);

  // Tests only (never a packaged Drashti): write a library as an older Drashti kept it, then stop.
  const oldLibrary = sw('DRASHTI_SELFTEST_LIBRARY');
  if (sw('DRASHTI_SELFTEST') === 'old-library' && oldLibrary && !packaged()) {
    try {
      writeOldLibrary(libraryFile(), oldLibrary, listDisplays());
      exitNow(0);
    } catch (error) {
      log.error('Could not write the old library', error);
      exitNow(1);
    }
    return;
  }
  // What the operator window does not need waits until it has drawn (alpha.31), 10 s at most.
  const afterFirstWindow = new AfterFirstWindow(10_000);
  stops.add('work after the first window', () => {
    afterFirstWindow.drop();
  });
  // A restore asked for before a restart is done first, before the library opens.
  const restored = pendingRestore(restoredBefore);
  /** The operator window has read the start notice: later news goes as an ordinary notice. */
  let startNoticeTaken = false;
  /**
   * The operator window's page has read its start notice since it last began to load (x53): news reaches it at once.
   * While it is down or loading again (a video that brought it down just taken off), news waits in the start notice.
   */
  let operatorAsked = false;
  let startNotice = restored.restored
    ? `Library restored from “${restored.from}”. The library from before is kept in Drashti’s data folder, in Backups/${restored.keptIn}.${
        restored.damaged
          ? '\n\nPart of it is damaged: some things may be missing, and Drashti makes no new backup of it until it is repaired. Ask the admin.'
          : ''
      }`
    : restored.message;
  for (const note of startNotes) startNotice = startNotice ? `${startNotice}\n\n${note}` : note;
  // The run before this one, if it quit on purpose: read before the library opens and before this run saves
  // anything. An upgrade notes it in the library as it goes through, so it is never counted as the upgraded
  // library's clean quit, even when this start stops before the copies' rule below (review3 S1r).
  const recoveryFiles = liveStateFiles(app.getPath('userData'));
  const lastRun = quitOnPurpose(recoveryFiles);
  // Warmed up again after a crash or a power cut: what the graphics chip's pipelines were kept in may be damaged.
  if (lastRun === null) warmedBefore.forget();
  if (warmedBefore.mayHave('hall')) {
    outputsWarmed.asks();
    void warmedBefore.answer('hall').then((counts) => {
      outputsWarmed.before(counts);
    });
  }
  let opened = openLibrary(lastRun);
  // The library from before a restore, kept aside: who may connect is taken from it (once the restored
  // library has opened as it should).
  let keptAccess = restored.restored
    ? join(app.getPath('userData'), 'Backups', restored.keptIn, LIBRARY_FILE)
    : null;
  // The library restored at this start is the one in use (not put back for the one before it, below).
  let restoredInUse = restored.restored;
  const rollBack = (keptIn: string) => rollBackRestore(app.getPath('userData'), keptIn, { now: new Date() });
  // What is the computer's doing (no room, another program) is only said: the restored library stays (alpha.31).
  if ('error' in opened && restored.restored && !isComputersProblem(opened.error, libraryFile())) {
    keptAccess = null;
    restoredInUse = false;
    // The restored library will not open: put back the one from before the restore, and say so.
    log.error('The restored library cannot be opened; putting back the library from before the restore');
    const back = rollBack(restored.keptIn);
    if (!back.ok) {
      cannotOpenLibrary(opened.error, `${back.message}\n\n`);
      app.quit();
      return;
    }
    log.info('The library from before the restore is back');
    opened = openLibrary(lastRun);
    startNotice = `The backup “${restored.from}” could not be opened after the restore, so Drashti put back the library from before it. The backup itself is unchanged; the copy that failed is in Drashti’s data folder, in Backups/${back.failedIn}.${back.but ? ` ${back.but}` : ''}`;
  }
  if ('error' in opened) {
    cannotOpenLibrary(opened.error, !restored.restored && restored.message ? `${restored.message}\n\n` : '');
    app.quit();
    return;
  }
  db = opened.db;
  if (libraryNote) startNotice = startNotice ? `${startNotice}\n\n${libraryNote}` : libraryNote;
  if (restoredInUse && restored.restored)
    justRestored = { from: restored.from, rollBack: () => rollBack(restored.keptIn) };
  if (keptAccess) {
    // Today's phones and node tokens, not the backup's (Sessions 31–36, SEC-6).
    const access = keepAccessAfterRestore(opened.db, keptAccess);
    if (access.ok)
      log.info(
        `Restore: kept today’s phones (${String(access.phones)}) and nodes (${String(access.nodes)}); ${String(access.refused)} removed since the backup stay refused`,
      );
    else {
      log.warn(
        `Restore: who was paired could not be read; ${String(access.refused)} phones and nodes refused`,
      );
      startNotice = `${startNotice ?? ''}\n\nWho was paired before the restore could not be read, so every phone and the node must be paired again (Phones in the header; Screens, then Pair a node).`;
    }
  }
  const libraryDb: Db = db;
  // Session Undo aliases never survive a restart or precede their owners/cleanup sweeps.
  beginMediaRepointSession(libraryDb);
  // The performance check's own throwaway library (never one DRASHTI_USER_DATA_DIR names) gets the placeholder
  // presentations it measures with, before the operator window opens (Session 50: a new library has none, and a
  // packaged Drashti ignores the tests' switch).
  if (perfTest && !userDataOverride && seedPerfLibrary(libraryDb))
    log.info('The performance check added its placeholder presentations');
  const presentations = new PresentationRepo(db);
  // A deck's slides still marked as preparing when Drashti stopped in the middle of its import (Session 56): they
  // show their pictures, without their animations, and Next no longer waits for them.
  const unprepared = presentations.clearPreparing();
  if (unprepared > 0)
    log.warn(
      `Start: ${String(unprepared)} slide(s) of a deck’s import cut short are its pictures, without animations`,
    );
  const screenRepo = new ScreenRepo(db);
  const importRepo = new ImportRepo(db);
  // A playlist item naming a video input (Session 51) finds this computer's input of that name: the inputs are read
  // further down, before anything is played.
  const playlists = new PlaylistRepo(db, (name) => videoInputs?.named(name) ?? null);
  // A playlist item's own order of slides (Session 55, Part 4b) is read from its playlist as it plays ("item:<id>").
  const slides = new DbSlideSource(presentations, (itemId) => playlists.ownOrder(itemId));
  const themes = new ThemeRepo(db);
  themes.defaultId();
  // Shastra passages play like presentations, made from their texts (Session 12).
  const shastraRepo = new ShastraRepo(db);
  /** Where passages must fit: the live Look, the screen groups and the stream (set once they are made). */
  let passageTargets: () => FitTargets = () => FIT_EVERYWHERE;
  let streamLowerThird: () => Parameters<typeof fitTargets>[2] = () => null;
  let mediaInfo: (id: string) => { name: string; missing: boolean; unplayable: string | null } | null = () =>
    null;
  const shastra = new ShastraService({
    repo: shastraRepo,
    theme: (id) => (id ? themes.get(id) : null) ?? themes.get(themes.defaultId()) ?? DEFAULT_THEME,
    targets: () => passageTargets(),
    media: (id) => mediaInfo(id),
  });
  /** The library's presentations, and passages. */
  const presentationsAndPassages: SlideSource = {
    order: (id, arrangementId) => (isPassageId(id) ? shastra.order(id) : slides.order(id, arrangementId)),
  };
  // Repeat Slides (Session 26d): a Repeat Slides playlist plays as one presentation of its steps.
  const repeatSlides = new RepeatSlides({
    playlist: (id) => playlists.repeatPlaylist(id),
    items: (id) => playlists.playItems(id),
    slides: presentationsAndPassages,
  });
  /** What the engine plays: the library's presentations, passages, and Repeat Slides playlists. */
  const playable: SlideSource = {
    order: (id, arrangementId) =>
      isRepeatId(id) ? repeatSlides.order(id) : presentationsAndPassages.order(id, arrangementId),
  };
  /** A presentation, passage or Repeat Slides playlist as a document of slides, or null. */
  const playableDoc = (id: string) =>
    isRepeatId(id) ? repeatSlides.doc(id) : isPassageId(id) ? shastra.doc(id) : presentations.get(id);
  const phonesPresentation = lastRead(db, (id) => presentations.get(id));
  // The search index is kept as presentations are written; a library indexed by an older version is redone once,
  // without holding up the start (R02): search keeps the old index until the new one is whole.
  const search = new SearchIndex(db);
  const searchRebuild = search.rebuildSoonIfStale({
    done: (r) => {
      log.info(
        `Search index built again: ${String(r.read)} presentation(s), ${Math.round(r.workMs)} ms of work in ${String(r.steps)} step(s) (longest ${Math.round(r.longestStepMs)} ms, swap ${Math.round(r.swapMs)} ms) over ${Math.round(r.elapsedMs)} ms`,
      );
    },
    failed: (error) => {
      log.warn(
        'The search index could not be built again: the old one stays, and the next start tries again',
        error,
      );
    },
  });
  if (searchRebuild)
    stops.add('search index rebuild', () => {
      searchRebuild.stop();
    });
  // The Shastra texts' index too, when it was folded another way (Session 13's spellings), without holding up the
  // start either (R02's follow-up): books' search keeps the old index until the new one is whole.
  const shastraRebuild = shastraRepo.reindexSoonIfStale({
    done: (r) => {
      log.info(
        `Books' search index folded again: ${String(r.read)} item(s), ${Math.round(r.workMs)} ms of work in ${String(r.steps)} step(s) (longest ${Math.round(r.longestStepMs)} ms, swap ${Math.round(r.swapMs)} ms) over ${Math.round(r.elapsedMs)} ms`,
      );
    },
    failed: (error) => {
      log.warn(
        "The books' search index could not be folded again: the old one stays, and the next start tries again",
        error,
      );
    },
  });
  if (shastraRebuild)
    stops.add("books' search index rebuild", () => {
      shastraRebuild.stop();
    });
  // Removed presentations can be restored for 30 days.
  const purged = presentations.purgeRemoved(new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString());
  if (purged > 0) log.info(`Purged ${purged} presentation(s) removed more than 30 days ago`);
  const purgedLists = playlists.purgeRemoved(new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString());
  if (purgedLists > 0) log.info(`Purged ${purgedLists} playlist(s) or item(s) removed more than 30 days ago`);

  const transport = new IpcTransport((error, target) => {
    log.warn(`Could not send an engine message to window ${target.id}`, error);
  });
  // Settings kept in the library (the sound output, the mode, the logo, the default transition).
  const settings = new SettingsRepo(db);
  // Bookkeeping the show writes by itself (a file's length, the music played last, a playlist opened,
  // devices and nodes last seen, the mode) never waits for an import's write lock (Session 15).
  const later = new LaterWrites(db, {
    warn: (message) => {
      log.warn(message);
    },
  });
  // One line for both: a backup read meanwhile never takes away that a change waits to be saved.
  const tasks: Record<'saving' | 'backup', TaskProgress | null> = { saving: null, backup: null };
  const sayTask = (task: keyof typeof tasks, progress: TaskProgress | null) => {
    tasks[task] = progress;
    sendToOperator(IPC.app.progress, { progress: tasks.saving ?? tasks.backup });
  };
  const libraryTurns = new LibraryTurns(db, (on) => {
    const why = importer?.activeRunId ? '' : ' (another program is using the library file)';
    sayTask('saving', on ? { label: `Saving…${why}` } : null);
  });
  // Last as Drashti quits, in this order (lifecycle.ts): every service has stopped using the library.
  stops.addLast('later writes', () => {
    later.flush();
  });
  stops.addLast('library', () => {
    db?.close();
    db = null;
  });
  const laterSetting = (key: string, value: unknown) => {
    later.write(`setting:${key}`, () => {
      settings.set(key, value);
    });
  };
  // Once for each place: on Windows a second drive inside the computer is ordinary. Never of a self-test's throwaway
  // folder, nor of a window test's (never packaged; CI's Windows keeps those on D:) unless it asks.
  const driveSaid = selfTestRun || (!packaged() && sw('DRASHTI_TEST_LIBRARY_DRIVE') === 'said');
  if (libraryDrive && !driveSaid && settings.get('libraryDriveSaid') !== app.getPath('userData')) {
    const text = `Drashti’s library is on another drive (“${libraryDrive.name}”). Keep that drive connected: without it Drashti closes, and the screens with it.`;
    startNotice = startNotice ? `${startNotice}\n\n${text}` : text;
    laterSetting('libraryDriveSaid', app.getPath('userData'));
  }
  // The local network gets every engine message too (once it is on); it is made further down.
  let network: NetworkService | null = null;
  /** The cameras the operator window last saw, by name (Session 54: a phone naming a video input); null until said. */
  let seenCameras: string[] | null = null;
  // Live captions never reach a phone, a tablet or the API (Session 55, Part 10): every message goes without them.
  const networkTransport: EngineTransport = {
    broadcast: (message) => {
      network?.broadcast(withoutCaptions(message));
    },
  };
  // Output nodes get every engine message too (while any is paired); made further down.
  let nodeService: NodeService | null = null;
  /** What each node should copy (made with the media, further down). */
  let wantedMedia: WantedMedia | null = null;
  // Nor an output node (Session 55, Part 10): captions show only on this computer's own screens and stream.
  const nodesTransport: EngineTransport = {
    broadcast: (message) => {
      nodeService?.broadcast(withoutCaptions(message));
    },
  };
  // Each screen group's settings (Session 55, Part 12: Looks gone from the window): the engine reads them through the
  // service, made just below (it needs the engine).
  const lookRepo = new LookRepo(db);
  let lookService: LookService | null = null;
  /** Simple Mode is on (set once the mode is read, further down). */
  let simpleNow = () => false;
  // Which of Pro Mode's tools Simple Mode has (alpha.22, Edit › Simple Mode Features…): made with the mode, below.
  let simpleChosen = (): readonly SimpleFeature[] => [];
  /** A media file's length, once learned from playing it (the media repo, made further down). */
  let mediaLength: (mediaId: string) => number | null = () => null;
  /** A picture's look (Session 26e; the media repo, made further down). */
  let pictureLook: (mediaId: string) => PictureLook | null = () => null;
  /** Whether a picture's file is known to draw no see-through pixel (X11; the media repo, made further down). */
  let pictureOpaque: (mediaId: string) => boolean = () => false;
  /** A video's or sound's start and end points and markers (the media repo, made further down). */
  let mediaMarkers: (mediaId: string, itemId?: string) => MediaMarkers | null = () => null;
  /** A media item's kind while it is there to play (Session 50, the box's; the media repo, made further down). */
  let mediaKind: (mediaId: string) => 'image' | 'video' | 'audio' | null = () => null;
  // How each file sounds (Session 55, Part 7: even loudness, main/sound/): from the library, each kept here until it is
  // measured again or switched, as the engine asks at every change about the files sounding.
  const soundRepo = new SoundRepo(db);
  const soundKnown = new Map<string, { gain: number; silent: boolean } | null>();
  const soundOf = (mediaId: string): { gain: number; silent: boolean } | null => {
    const recipe = editedPlaying.renditionOf(mediaId)?.recipe ?? null;
    mediaId = editedPlaying.sourceId(mediaId);
    if (!soundKnown.has(mediaId)) {
      const s = soundRepo.soundOf(mediaId);
      soundKnown.set(mediaId, s ? { gain: s.gain, silent: s.silent } : null);
    }
    return soundForEditedVideo(soundKnown.get(mediaId) ?? null, recipe);
  };
  /** Music steps aside under a video with sound (Session 55, Part 7, K): Audio's switch, kept with the library; on by default. */
  let stepsAside = settings.get('music.stepsAside') !== false;
  /** The operator's Audio and Video levels (X33), kept with the library, and their mutes, off at every start. */
  const soundLevels = new SoundLevelsKeeper({ settings, write: laterSetting });
  /** Picture in picture's remembered place (Session 50): where a new box goes, kept in the library. */
  const pipPlaces = new PipPlaces({ settings, write: laterSetting });
  // Picture in Picture's layouts (alpha.28, P10): the operator's own and the one chosen for the next box. Every page
  // that shows them is told as they change (set once the operator window can be told, further down).
  let pipLayoutsChanged: (state: PipLayoutsState) => void = () => undefined;
  const pipLayouts = new PipLayoutsLibrary({
    settings,
    newId: () => randomUUID(),
    onChanged: (state) => {
      pipLayoutsChanged(state);
    },
  });
  /** Audio playlists (made further down): the media library changing may change them. */
  let musicService: MusicService | null = null;
  /** The wallpapers (Session 55, Part 6; made further down): the media library changing may change them. */
  let wallpaperService: WallpaperService | null = null;
  /** Brings folder playlists' sounds into Audio (Session 44); set once the music is ready. */
  let syncAudios = (): void => undefined;
  /** Today's calendar entry (made further down): told when an import loads a calendar. */
  let calendarService: CalendarService | null = null;
  /** The quote of the day (made further down, beside it). */
  let quoteService: QuoteOfTheDay | null = null;
  /** This computer's video inputs (Session 50; made just below, with the engine). */
  let videoInputs: VideoInputsService | null = null;
  let wirelessCameras: WirelessCamerasService | null = null;
  /** Their list changed (Session 51): playlist items and what comes next may name one that is or is not here now. */
  let inputsChanged = (): void => undefined;
  /**
   * One renamed (Session 52): the library's items and slides that named it take its new name, then what it returns
   * tells the rest of Drashti (set further down).
   */
  let inputRenamed: (from: string, to: string, kept: () => void) => () => void = () => () => undefined;
  const videoCaptionsRepo = new VideoCaptionsRepo(db);
  // Words left out of captions (alpha.24, the owner: "Yes, clean them too"): a video's caption track as the screens
  // show it, by the words-left-out service made further down; no video captions show before it is there.
  let cleanVideoCaptions: (track: VideoCaptionTrack | null) => VideoCaptionTrack | null = () => null;
  const videoCaptionBand = new CaptionSettingsRepo(db).get();
  // Sound and picture… (alpha.20): each file's own playback settings, read once from the library and kept until changed.
  let proxySourceOf: (id: string) => string = (id) => id;
  let proxyReadyFor: (id: string) => { mediaId: string | null; message: string | null } = (id) => ({
    mediaId: id,
    message: null,
  });
  // A video landed (an import finished, a conversion's copy was published): its lighter copy is checked now, not at the
  // idle scan's next minute (the lead's scannow, alpha.27; plays-anything:138). Set once the video copies exist.
  let proxiesNoticed = (): void => undefined;
  const videoEdits = new VideoEditsRepo(db, (id) => proxySourceOf(id));
  // Every playback metadata consumer follows the repo's shared identity callback (S4 supplies proxy parents).
  const editedPlaying = {
    sourceId: (id: string) => videoEdits.sourceId(id),
    renditionOf: (id: string) => videoEdits.renditionOf(id),
  };
  const playbackRepo = new MediaRepo(db);
  const ownPlayback = new Map<string, PlaybackSettings>();
  const playbackOfFile = (mediaId: string): PlaybackSettings => {
    mediaId = editedPlaying.sourceId(mediaId);
    let kept = ownPlayback.get(mediaId);
    if (!kept) {
      kept = playbackRepo.playbackOf(mediaId);
      ownPlayback.set(mediaId, kept);
    }
    return kept;
  };
  // The stream page's frame grid, told while a cue waits (S5, a21-s5): a manual Go is placed on its frames.
  let streamFrames: (FrameGrid & { told: number }) | null = null;
  /** Each page's last word on a cue's first frame: said again for a page listed again without loading again (F1). */
  const cueAcks = new CueAcks();
  /** Paired screens whose computer is still copying the cue's file: not waited for (bh-cuemain N2, Q60-44 A). */
  const nodeCopies = new NodeCopies();
  /** The cue now, as the engine has it (set once it is made): a paired screen's copying is said for one cue. */
  let cueNowId: () => string | undefined = () => undefined;
  /** A page as a cue's list sees it (engine/videos/cue-participants.ts): none once its window is destroyed. */
  const cuePage = (contents: Electron.WebContents | null | undefined): CuePage | null =>
    contents && !contents.isDestroyed() ? { contentsId: contents.id, crashed: contents.isCrashed() } : null;
  // The computer's clock set to another time while the show runs (alpha.31, engine/timers/clock-step.ts).
  const clockSteps = new ClockSteps();
  const engine = new ShowEngine(
    playable,
    new FanoutTransport([transport, networkTransport, nodesTransport]),
    Date.now,
    {
      items: (id) => playlists.playItems(id),
      repeatAll: (id) => playlists.playOptions(id).repeatAll,
      crossfadeMs: (id) => playlists.playOptions(id).crossfadeMs ?? 0,
    },
    {
      clockStep: () => clockSteps.take(),
      onFault: (step, error) => {
        uncaught(`${SHOW_FAULT} (${step})`, `the show went on past a fault (${step})`).came(error);
      },
      defaultTransition: () => defaultTransition(settings),
      looks: { start: () => lookService?.start() ?? NO_LOOK },
      // Simple Mode refuses Pro Mode's commands, from the window, a phone or the API alike.
      refuse: (command, state) =>
        accessShut()
          ? STOPPED_REFUSAL
          : simpleNow() && simpleModeRefuses(command, state, simpleChosen())
            ? simpleRefusalText(simpleAccess())
            : null,
      // The pages a cue waits for (engine/videos/cue-participants.ts): a page that can say nothing is not waited for, its
      // renderer gone, a hall screen Stopped, the sound player given up on (bh-cuemain F1, alpha.29).
      videoCueParticipants: () => {
        const groups = screenRepo.groups();
        const audience = new Set(
          screenRepo
            .screens()
            .filter((s) => groups.find((g) => g.id === s.groupId)?.role !== 'stage')
            .map((s) => s.id),
        );
        const stopped = new Set(
          manager
            .status()
            .filter((s) => s.state === 'stopped')
            .map((s) => s.screenId),
        );
        const remote = new Set(
          nodeService
            ?.screenStatus()
            .filter((s) => s.state === 'showing')
            .map((s) => s.screenId) ?? [],
        );
        const sound = audioWindow && !audioWindow.isDestroyed() ? cuePage(audioWindow.webContents) : null;
        return cueParticipants({
          operator:
            operatorWindow && !operatorWindow.isDestroyed() ? cuePage(operatorWindow.webContents) : null,
          sound: sound && { ...sound, givenUp: audioOutput.status.playerStopped === true },
          outputs: manager
            .windows()
            // A page waiting for another's warm-up (O47) has no context and says no cue: not waited for.
            .filter(
              (entry) => !entry.window.isDestroyed() && !outputsWarmed.waits(entry.window.webContentsId),
            )
            .map((entry) => ({
              screenId: entry.screenId,
              contentsId: entry.window.webContentsId,
              crashed: allContents.fromId(entry.window.webContentsId)?.isCrashed() ?? false,
              stopped: stopped.has(entry.screenId),
            })),
          audience,
          nodeScreens: screenRepo.screens().flatMap((screen) =>
            screen.nodeId
              ? [
                  {
                    nodeId: screen.nodeId,
                    screenId: screen.id,
                    enabled: screen.enabled,
                    showing: remote.has(screen.id),
                    copying: nodeCopies.copyingFor(`node:${screen.nodeId}:${screen.id}`, cueNowId()),
                  },
                ]
              : [],
          ),
          program: cuePage(streaming.programContents()),
          streamSound: cuePage(streaming.soundContents()),
        });
      },
      videoGoFrames: () => {
        const program = streaming.programContents();
        // Only a grid the stream's page told in the last 3 s (it tells four times a second while a cue waits).
        if (!streamFrames || !program || program.isDestroyed() || Date.now() - streamFrames.told > 3000)
          return null;
        return { at: streamFrames.at, periodMs: streamFrames.periodMs };
      },
      // A Go held for the stream re-priming its cue that went late, or was refused when it went (alpha.30).
      tellOperator: (text) => {
        tellOperator(text);
      },
      // A playlist's next row cut in, its crossfade's cue not ready 2 s after the end (K24c, alpha.30): told on LIVE,
      // and the pages it still waited for logged.
      crossfadeCut: ({ text, waiting, error }) => {
        log.warn(
          `K24c: the automatic crossfade cue was not ready ${String(CROSSFADE_HOLD_MS)} ms after the video ended, so the next row cut in; still waiting for ${waiting.join(', ') || 'none'}${error ? `; a page said: ${error}` : ''}`,
        );
        tellOperator(text);
      },

      sourceMediaId: (id) => editedPlaying.sourceId(id),
      prepareVideoEdits: (previous, next, historic) => {
        const edited = prepareVideoEdits(previous, next, (id) => videoEdits.read(id), historic, {
          sourceId: (id) => editedPlaying.sourceId(id),
          renditionOf: (id) => editedPlaying.renditionOf(id),
          lengthOf: (id) => mediaLength(id),
          available: (id) => {
            const row = playbackRepo.kindAndFile(id);
            return !!row && !row.missing && existsSync(join(mediaDir, row.path));
          },
        });
        return edited.state ? prepareVideoProxies(previous, edited.state, proxyReadyFor, historic) : edited;
      },
      mediaLength: (mediaId) => mediaLength(mediaId),
      mediaMarkers: (mediaId, itemId) => mediaMarkers(mediaId, itemId),
      videoCaptionsOf: (mediaId) => {
        const sourceId = editedPlaying.sourceId(mediaId);
        const original = cleanVideoCaptions(videoCaptionsRepo.chosen(sourceId));
        const rendition = editedPlaying.renditionOf(mediaId);
        const length = mediaLength(sourceId);
        const track =
          original && rendition
            ? length === null
              ? null
              : videoEditTimes(rendition.recipe, length).captions(original)
            : original;
        // Sound and picture… (alpha.20): the captions' own delay against the picture.
        const delayMs = playbackOfFile(mediaId).captionDelayMs;
        return track
          ? {
              track,
              size: videoCaptionBand.size,
              place: videoCaptionBand.place,
              ...(delayMs === 0 ? {} : { delayMs }),
            }
          : null;
      },
      repeatName: (playlistId) => playlists.repeatPlaylist(playlistId)?.name ?? null,
      pictureLook: (mediaId) => pictureLook(mediaId),
      pictureOpaque: (mediaId) => pictureOpaque(mediaId),
      // The picture-in-picture box (Session 50): what it holds, from the main process's own lists.
      mediaKind: (mediaId) => mediaKind(mediaId),
      pipPlace: () => pipPlaces.place(),
      // Its layout by its id, a built-in or the operator's own, and the one chosen for the next box (alpha.28, P10).
      pipLayout: (layoutId) => pipLayouts.find(layoutId),
      pipLayoutChosen: () => pipLayouts.chosen(),
      // A video input by its id, from this computer's list (Session 50): showInput and the picture-in-picture box
      // find it only there.
      videoInput: (inputId) => videoInputs?.get(inputId) ?? null,
      // The input a slide's background cue names (Session 51), by its name, from the same list.
      inputNamed: (name) => videoInputs?.named(name) ?? null,
      // A timer shown alone (Session 50) in the words of the library's default theme.
      timerLook: () => themeLook(themes.themeOrDefault(null), 1920, 1080).style,
      // How the files sounding play (Session 55, Part 7): each one's even loudness, and the music stepping aside.
      soundOf: (mediaId) => soundOf(mediaId),
      stepsAside: () => stepsAside,
      // The operator's Audio and Video levels and mutes (X33).
      levels: () => soundLevels.levels(),
      // Sound and picture… (alpha.20): each file's own tone and its sound's delay.
      playbackOf: (mediaId) => {
        const own = playbackOfFile(mediaId);
        return { tone: toneOf(own), soundDelayMs: own.soundDelayMs };
      },
      // Sound and picture…'s Shape (alpha.20, x55): each video's own shape on the screens.
      videoShape: (mediaId) => shapeOverride(playbackOfFile(mediaId).shape),
    },
  );
  const clockLook = setInterval(() => {
    engine.lookAtClock();
    // The date with it: a clock put right, or a computer that slept past midnight.
    calendarService?.look();
    quoteService?.look();
  }, CLOCK_LOOK_MS);
  clockLook.unref();
  const clockWord = setInterval(() => {
    if (process.platform === 'win32' || nodeService?.linked) engine.sayClock();
  }, CLOCK_WORD_MS);
  clockWord.unref();
  stops.add('clock steps', () => {
    clearInterval(clockLook);
    clearInterval(clockWord);
  });
  cueNowId = () => engine.current.videoCue?.id;
  // Quitting: a slide moving on by itself, or an audio playlist's next track, never fires once the library
  // has closed (seen on CI Windows: "The database connection is not open" from an auto-advance at quit).
  stops.add('engine timers', () => {
    engine.dispose();
    commandLog.flush();
  });
  // When the last show command came (alpha.24): a reading's hidden window is never made in the middle of a run of them.
  const showStill = new ShowStill();
  // Every show command in the log, whoever sent it (the window, a phone, Companion, OSC, a script, or the show itself:
  // a slide moving on by itself), and what came of it (alpha.21, logs for 100+ installs (a)): written a turn later.
  const dispatchNow = engine.dispatch.bind(engine);
  let dispatching = 0;
  engine.dispatch = (command) => {
    // A reading of a deck's own words and shapes waits for a pause in these (alpha.24: show-still.ts).
    showStill.noted();
    dispatching++;
    let result: ReturnType<typeof dispatchNow>;
    try {
      result = dispatchNow(command);
    } finally {
      dispatching--;
    }
    try {
      commandLog.show(command, result);
    } catch {
      // The log is never in a show command's way.
    }
    return result;
  };
  // And what the show did by itself (a slide moving on, a message's time up, what a restart put back): the parts that
  // changed, never what they hold.
  let showBefore = engine.current;
  engine.onChange((state) => {
    const was = showBefore;
    showBefore = state;
    if (dispatching > 0) return;
    const parts = (Object.keys(state.layers) as (keyof typeof state.layers)[]).filter(
      (k) => state.layers[k] !== was.layers[k],
    ) as string[];
    if (state.live !== was.live) parts.unshift('live');
    if (state.blackout !== was.blackout) parts.push('black-out');
    if (state.wallpaper !== was.wallpaper) parts.push('wallpaper');
    try {
      if (parts.length > 0) commandLog.changedByItself(engine.rev, parts);
    } catch {
      // Nor in the show's own changes'.
    }
  });

  // ---- video inputs (Session 50) ----------------------------------------------------
  // This computer's cameras and capture inputs, named in Media; read before restart recovery puts one back.
  const inputs = new VideoInputsService({
    userData: app.getPath('userData'),
    camera: electronCamera(process.platform, {
      fake: fakeDevices,
      // Tests only (never a packaged Drashti): how the camera's system setting stands.
      access: sw('DRASHTI_TEST_CAMERA_ACCESS'),
      log: (line) => {
        log.info(line);
      },
    }),
    background: () => engine.current.layers.background,
    // The camera in the picture-in-picture box (Session 50): followed and kept listed as the background's is, and
    // checked after a restart as the background's is (Session 51).
    box: () => engine.current.layers.pip,
    clearBackground: () => {
      engine.dispatch({ type: 'clearLayer', layer: 'background' });
    },
    takeOffBox: () => {
      engine.dispatch({ type: 'clearLayer', layer: 'pip' });
    },
    refresh: (input) => {
      engine.refreshInput(input);
    },
    renamed: (from, to, kept) => inputRenamed(from, to, kept),
    changed: (view) => {
      sendToPage(operatorWindow, IPC.videoInputs.changed, view);
      // The slide editor's own window names them for a slide's background (Session 55, Part 17a).
      slideEditor?.send(IPC.videoInputs.changed, view);
      // Picture in Picture's own window chooses the camera for the box among them (alpha.28 P8).
      toolWindows?.sendTo('pip', IPC.videoInputs.changed, view);
      wirelessCameras?.syncInputs();
      inputsChanged();
      // A phone naming or putting up an input reads them again (Session 54).
      net.hint('setup');
      // The chosen one (Session 55), for a stage layout's video input box on every stage screen.
      showStageInput();
    },
    statusChanged: (status) => {
      sendToPage(operatorWindow, IPC.videoInputs.statusChanged, status);
    },
    log: (level, message) => {
      if (level === 'warn') log.warn(message);
      else log.info(message);
    },
  });
  videoInputs = inputs;
  const cameras = new WirelessCamerasService({
    store: new CameraTlsStore(join(app.getPath('userData'), 'camera-tls.json'), safeStorage, noSafeStorage),
    inputs: { view: () => inputs.view(), add: (fields) => inputs.addWireless(fields) },
    webDir: join(__dirname, '../renderer'),
    pick: (origin, allowed) =>
      pickCameraTls(
        origin,
        async (kind) => {
          if (!allowed() || !operatorWindow || operatorWindow.isDestroyed()) return null;
          const chosen = await dialog.showOpenDialog(operatorWindow, {
            title:
              kind === 'certificate'
                ? 'Choose the camera server certificate chain'
                : 'Choose its matching private key',
            buttonLabel: 'Choose',
            properties: ['openFile'],
            filters: [
              {
                name: kind === 'certificate' ? 'PEM certificates' : 'PEM private key',
                extensions: ['pem', 'crt', 'key'],
              },
            ],
          });
          return allowed() && !chosen.canceled ? (chosen.filePaths[0] ?? null) : null;
        },
        allowed,
      ),
    log: (line) => log.warn(line),
  });
  wirelessCameras = cameras;
  let revokeCameraSetup = (): void => undefined;
  const offCameraAccess = onAccessChange(() => {
    if (!isLetIn()) void cameras.stop();
  });
  stops.add('wireless cameras', () => {
    offCameraAccess();
    cameras.close();
  });
  /** The chosen video input (Session 55) to every stage screen, through the engine's state. */
  function showStageInput(): void {
    const chosen = videoInputs?.chosen() ?? null;
    engine.setStage({
      input: chosen
        ? { inputId: chosen.id, name: chosen.name, device: chosen.device, fit: chosen.fit }
        : null,
    });
  }
  showStageInput();
  engine.onChange(() => {
    inputs.follow();
  });
  stops.add('video inputs', () => {
    inputs.close();
  });
  const stageLayoutRepo = new StageLayoutRepo(db);
  const looks = new LookService({
    repo: lookRepo,
    engine,
    log: (message) => {
      log.info(message);
    },
  });
  lookService = looks;
  // Each group's settings, read the first time.
  engine.refreshLook();
  // Stage layouts, and the one chosen for every stage screen (Session 55), given to the engine once recovery has
  // put back the Look in use (below): at the first start after the update, that Look's layout becomes the chosen one.
  /** Tell the operator window the stage layouts changed (set once its window can be told, further down). */
  let stageLayoutsChanged: (layouts: StageLayout[]) => void = () => undefined;
  const stageLayouts = new StageLayoutService({
    repo: stageLayoutRepo,
    settings,
    lookLayoutId: () => looks.liveStageLayoutId(),
    show: (layout) => {
      engine.setStage({ layout });
    },
    forgetInLooks: (id) => {
      lookRepo.forgetStageLayout(id);
    },
    changed: (layouts) => {
      stageLayoutsChanged(layouts);
    },
    log: (message) => {
      log.info(message);
    },
  });
  const timers = new TimerRepo(db);
  engine.setTimers(timers.list());

  // ---- media ----------------------------------------------------------------
  const userDataDir = app.getPath('userData');
  const mediaDir = join(userDataDir, 'Media');
  mkdirSync(mediaDir, { recursive: true });
  removeStoppedImports(mediaDir, (line) => {
    log.info(line);
  });
  const media = new MediaRepo(db);
  registerEditVideoIpc({
    appendScenes: (id, times, save) => withSceneMarkers(libraryDb, media, id, times, save),
    markersChanged: () => libraryChanged(true),
    repo: videoEdits,
    fromOperator: (event) => fromOperator(event) && !simpleNow(),
    available: (id) => {
      const file = media.file(id);
      return !!file && !file.missing && !file.deleted && existsSync(join(mediaDir, file.path));
    },
    changed: (edit) => {
      const cue = engine.current.videoCue;
      if (cue && videoEdits.sourceId(cue.background.mediaId) === edit.mediaId)
        engine.dispatch({ type: 'cancelVideoCue' });
      sendToOperator(IPC.media.videoEditChanged, edit);
    },
    write: sourceWrite(
      libraryDb,
      () => importer?.giveWay() ?? { ready: Promise.resolve(), done: () => undefined },
    ),
  });
  const trimmedVideos = new TrimmedVideos(libraryDb, media, playlists);
  mediaLength = (mediaId) => media.lengthOf(mediaId);
  mediaKind = (mediaId) => media.kindAndName(mediaId)?.kind ?? null;
  /** The largest audience screen's picture as drawn, in pixels (set once the outputs are). */
  let audienceScreenSize: (() => PixelSize | null) | null = null;
  let audienceDisplaySizes: () => PixelSize[] = () => [];
  let streamDisplaySize: () => PixelSize = () => DEFAULT_DISPLAY_SIZE;
  let displayOnAir: () => boolean = () => true;
  const displayTargets = () => [...audienceDisplaySizes(), streamDisplaySize()];
  let displayWorkerBusy: () => boolean = () => false;
  // ---- pictures' sharpened copies (Session 26f): made once each, drawn by every screen ----------
  const sharpened = new SharpenedCopies({
    mediaDir,
    wanted: () => media.sharpenWants(),
    canWork: () => !displayWorkerBusy(),
    // The largest audience screen's picture as drawn (Session 26g): copies are made at that size.
    screen: () => audienceScreenSize?.() ?? streamDisplaySize(),
    open: (gone) => {
      const win = createSharpenWindow(gone);
      return {
        id: win.webContents.id,
        destroy: () => {
          if (!win.isDestroyed()) win.destroy();
        },
      };
    },
    // A copy is ready (or went): the screens, the thumbnails and the nodes' lists follow.
    changed: () => {
      looksChanged();
      wantedMedia?.invalidate();
      nodeService?.libraryChanged();
    },
    log: (message) => {
      log.info(message);
    },
  });
  stops.add('sharpened copies', () => {
    sharpened.close();
  });
  handle(IPC.sharpen.next, (e) => sharpened.next(e.sender.id));
  handle(IPC.sharpen.made, (e, key, bytes) => sharpened.made(e.sender.id, key, bytes));
  // No shared media permissions or cache: this Session can read only its one currently granted source.
  const displaySession = session.fromPartition('drashti-display-copies');
  applySessionSecurity(displaySession);
  const displayBlobFiles = new DisplayBlobFiles(displaySession);
  stops.add('display blob files', () => displayBlobFiles.close());
  let displayWorkerId = 0;
  // A new picture's copy is never made during a transition on the screens (alpha.21, Q60-59 A: made during a hall dissolve, its work held up the hall's frames): it waits
  // for the running dissolve or fade to end, then starts at once (one wake-up at that end).
  let transitionWake: ReturnType<typeof setTimeout> | null = null;
  // An import waits the same way (Q60-60 A, the owner's own "A."): until no transition runs, re-checked at each end, at
  // most IMPORT_QUIET_MAX_MS so a run of dissolves never holds it long.
  const untilNoTransition = (): Promise<void> =>
    new Promise((resolve) => {
      const giveUp = Date.now() + IMPORT_QUIET_MAX_MS;
      const check = () => {
        const ends = transitionsEndAt(engine.current, Date.now());
        if (ends === null || Date.now() >= giveUp) {
          resolve();
          return;
        }
        setTimeout(check, Math.min(ends, giveUp) - Date.now() + TRANSITION_WAKE_MARGIN_MS);
      };
      check();
    });
  importQuiet = untilNoTransition;
  importTransitionsEnd = () => transitionsEndAt(engine.current, Date.now());
  const noTransitionRunning = (): boolean => {
    const ends = transitionsEndAt(engine.current, Date.now());
    if (ends === null) return true;
    transitionWake ??= setTimeout(
      () => {
        transitionWake = null;
        displayCopies.activityChanged();
      },
      ends - Date.now() + TRANSITION_WAKE_MARGIN_MS,
    );
    return false;
  };
  stops.add('display copies’ transition wake', () => {
    if (transitionWake) clearTimeout(transitionWake);
  });
  const displayCopies = new DisplayCopies({
    mediaDir,
    targets: displayTargets,
    // Never as Drashti quits: a worker window opened then (its first sweep, or the next picture once the quit had closed
    // it) stops the quit, and Drashti ran on (alpha.31).
    canStart: () => !quitStarted && !sharpened.working && noTransitionRunning(),
    // Held while a transition runs: a new picture's import says it waits for the screens' transitions (QA22-L8-1).
    held: (waiting) => {
      importDisplayHeld?.(waiting && transitionsEndAt(engine.current, Date.now()) !== null);
    },
    canWork: () => !quitStarted && nothingUp(engine.current.layers) && !displayOnAir(),
    open: (gone) => {
      const win = createSharpenWindow(gone, true, displaySession);
      const id = win.webContents.id;
      displayWorkerId = id;
      return {
        id,
        saveBlob: (blob, destination, signal) =>
          displayBlobFiles.save(win.webContents, blob, destination, signal),
        beforeBytes: () => {
          const priority = pictureWorkerPriority(win.webContents.getOSProcessId());
          log.info(`Display copy worker priority: ${String(priority)} (${process.platform})`);
        },
        destroy: () => {
          if (displayWorkerId === id) displayWorkerId = 0;
          if (!win.isDestroyed()) win.destroy();
        },
      };
    },
    changed: () => {
      looksChanged();
      wantedMedia?.invalidate();
      nodeService?.libraryChanged();
    },
    log: (message) => log.info(message),
  });
  displaySession.protocol.handle(MEDIA_SCHEME, (request) =>
    handleDisplaySourceRequest(request, {
      mediaDir,
      lookup: (key) => displayCopies.workerSource(displayWorkerId, key),
      fetchFile: (url, init) => displaySession.fetch(url, init),
    }),
  );
  const sweepDisplayCopies = () =>
    db === null ? Promise.resolve() : displayCopies.refresh(media.displayCandidates());
  // The start asks several times over: one sweep for them all, once the operator window has drawn (alpha.31): it loads
  // the worker's hidden window and reads every display copy through. A new picture's import opens the worker by itself.
  let firstDisplaySweep: Promise<void> | null = afterFirstWindow.wait().then(() => {
    firstDisplaySweep = null;
    return sweepDisplayCopies();
  });
  const refreshDisplayCopies = () => firstDisplaySweep ?? sweepDisplayCopies();
  displayWorkerBusy = () => displayCopies.working;
  stops.add('display copies', () => displayCopies.close());
  handle(IPC.displayCopies.next, (e) => displayCopies.next(e.sender.id));
  handle(IPC.displayCopies.made, (e, key, bytes) => displayCopies.made(e.sender.id, key, bytes));

  // ---- pictures' blurred copies (Session 55, Part 5, D): made once each, drawn behind a photo that does not fill ----
  /** On air or recording (set once the stream is): no blurred copy is made meanwhile. */
  let blurOnAir: () => boolean = () => false;
  /** The bundled FFmpeg, for pictures' blurred copies and Save picture… (Session 55, Part 5). */
  const pictureFfmpeg = () =>
    findFfmpeg({
      packaged: packaged(),
      resourcesPath: process.resourcesPath,
      appPath: app.getAppPath(),
      platform: process.platform,
      arch: process.arch,
      override: sw('DRASHTI_FFMPEG'),
    });
  const blurred = new BlurredCopies({
    mediaDir,
    fileOf: (mediaId) => {
      const found = media.kindAndFile(mediaId);
      const file = media.file(mediaId);
      return found?.kind === 'image' && !found.missing && file?.sha256
        ? { sha256: file.sha256, path: found.path }
        : null;
    },
    run: ffmpegBlurRun(pictureFfmpeg),
    onAir: () => blurOnAir(),
    // A copy is ready: the screens and the nodes' lists follow.
    changed: () => {
      engine.refreshPictures();
      wantedMedia?.invalidate();
      nodeService?.libraryChanged();
    },
    log: (message) => {
      log.info(message);
    },
  });
  // The copies already made, found (the screens follow once they are).
  void blurred.scan().then(() => {
    engine.refreshPictures();
    wantedMedia?.invalidate();
  });
  stops.add('blurred copies', () => {
    blurred.close();
  });
  /** Whether a picture is drawn with its blurred copy behind it: its look says, else on for a photo, off for a deck's page. */
  const fillsWithBlur = (mediaId: string, look: PictureLook | null): boolean =>
    look?.fill ?? media.photoByDefault(mediaId);
  /** A look as the screens and thumbnails get it: with its sharpened copy, once that is ready. */
  const shownLook = (
    mediaId: string,
    look: PictureLook | null,
    targets?: readonly PixelSize[],
    sha = media.file(mediaId)?.sha256 ?? null,
  ): PictureLook | null => {
    const file = sha ? displayCopies.ready(sha, look, targets) : null;
    const shown = file
      ? { ...(look ?? PLAIN), display: { key: file.key, width: file.width, height: file.height } }
      : look;
    const step = look ? sharpenStep(look.sharpness) : 0;
    const ready = sharpened.readyStep(sha);
    return step > 0 && ready === step ? { ...(shown ?? PLAIN), copy: step } : shown;
  };
  /**
   * A look as the screens get it (Session 55, D): with its blurred copy behind it, once that is ready, on for a photo
   * unless its look says not; a picture coming up or on the screens with none yet has it made now.
   */
  const screenLook = (mediaId: string): PictureLook | null => {
    const look = shownLook(mediaId, media.look(mediaId));
    if (!fillsWithBlur(mediaId, look)) return look;
    if (blurred.has(media.file(mediaId)?.sha256 ?? null)) return { ...(look ?? PLAIN), blurred: true };
    blurred.want([mediaId]);
    return look;
  };
  const shownLooks = (): Record<string, PictureLook> => {
    // One fresh physical target snapshot for this synchronous publication.
    const targets = displayTargets();
    const looks = media.looks();
    /** Asked of the library together: one by one they held every change of a library of some thousand pictures. */
    const files = new Map<string, string>();
    for (const candidate of media.displayCandidates()) {
      files.set(candidate.mediaId, candidate.sha256);
      if (!(candidate.mediaId in looks) && displayCopies.ready(candidate.sha256, candidate.look, targets))
        looks[candidate.mediaId] = candidate.look ?? PLAIN;
    }
    return Object.fromEntries(
      Object.entries(looks).flatMap(([id, look]) => {
        const shown = shownLook(id, look, targets, files.get(id));
        return shown ? [[id, shown]] : [];
      }),
    );
  };
  pictureLook = (mediaId) => screenLook(mediaId);
  // Which pictures can draw no see-through pixel (X11, media/pictures/see-through.ts), only where Chromium draws without a
  // graphics chip (only there do the screens back a moving slide; with one the state stays as it was): each file's first
  // bytes read once, by its contents, off the main thread's way; the screens hear of one as soon as it is read.
  const seeThrough = new Map<string, boolean | 'reading'>();
  pictureOpaque = (mediaId) => {
    if (warmsUp(gpuStatus())) return false;
    const found = media.kindAndFile(mediaId);
    const sha256 = media.file(mediaId)?.sha256 ?? null;
    if (found?.kind !== 'image' || found.missing || found.path === '' || sha256 === null) return false;
    const known = seeThrough.get(sha256);
    if (known === undefined) {
      seeThrough.set(sha256, 'reading');
      const file = isAbsolute(found.path) ? found.path : join(mediaDir, found.path);
      void pictureCannotSeeThrough(file).then((opaque) => {
        seeThrough.set(sha256, opaque);
        if (opaque) engine.refreshPictures();
      });
    }
    return known === true;
  };
  mediaMarkers = (mediaId, itemId) => {
    const sourceId = editedPlaying.sourceId(mediaId);
    const original = media.markersOf(sourceId);
    const marks =
      original && itemId && trimmedVideos.playsFull(itemId, sourceId, original)
        ? { ...original, startMs: null, endMs: null }
        : original;
    const rendition = editedPlaying.renditionOf(mediaId);
    const length = media.lengthOf(sourceId);
    return marks && rendition && length !== null
      ? videoEditTimes(rendition.recipe, length).markers(marks)
      : marks;
  };
  const captionFileReader = new CaptionFileReader(spawnImportWorker);
  stops.add('video-captions', () => {
    captionFileReader.close();
  });
  registerVideoCaptionIpc({
    fromOperator,
    repo: {
      view: (id) => videoCaptionsRepo.view(editedPlaying.sourceId(id)),
      select: (id, track) => videoCaptionsRepo.select(editedPlaying.sourceId(id), track),
      put: (id, tracks) => videoCaptionsRepo.put(editedPlaying.sourceId(id), tracks),
    },
    reader: captionFileReader,
    write: sourceWrite(
      libraryDb,
      () => importer?.giveWay() ?? { ready: Promise.resolve(), done: () => undefined },
    ),
    pick: async (event) => {
      const parent = BrowserWindow.fromWebContents(event.sender);
      const options = {
        title: 'Add a Caption File',
        buttonLabel: 'Add Caption File',
        properties: ['openFile'] as 'openFile'[],
        filters: [{ name: 'Captions (SRT or WebVTT)', extensions: ['srt', 'vtt'] }],
      };
      const picked = parent
        ? await dialog.showOpenDialog(parent, options)
        : await dialog.showOpenDialog(options);
      return picked.canceled ? null : (picked.filePaths[0] ?? null);
    },
    changed: (mediaId) => {
      engine.refreshVideoCaptions();
      sendToOperator(IPC.videoCaptions.changed, {
        mediaId,
        view: videoCaptionsRepo.view(editedPlaying.sourceId(mediaId)),
      });
    },
  });
  // Playback markers (Session 14): kept with the file; what plays it follows at once.
  handle(IPC.media.markers, (_e, mediaId) =>
    typeof mediaId === 'string' && MEDIA_ID_PATTERN.test(mediaId)
      ? (media.markersOf(mediaId) ?? NO_MARKERS)
      : NO_MARKERS,
  );
  handle(IPC.media.setMarkers, (e, mediaId, raw) => {
    if (!fromOperator(e) || typeof mediaId !== 'string' || !MEDIA_ID_PATTERN.test(mediaId))
      return { ok: false as const, message: 'Only the operator window can set markers.' };
    const parsed = parsePlain(
      mediaMarkersInputSchema,
      raw,
      'Those markers cannot be kept: check each one’s name and time, then save again.',
    );
    if (!parsed.success) return { ok: false as const, message: parsed.message };
    if (!media.setMarkers(mediaId, parsed.data))
      return { ok: false as const, message: 'Markers are for a video or a sound in the library.' };
    engine.refreshMarkers(mediaId);
    log.info(`Markers: set on a media item (${String(parsed.data.markers.length)} marker(s))`);
    return { ok: true as const, markers: media.markersOf(mediaId) ?? NO_MARKERS };
  });
  // ---- A picture's look (Session 26e): kept with the picture, the same wherever it shows ----
  /**
   * The windows hold every picture's look, and each telling draws all their thumbnails again: only a look that did change
   * is told, not each rename and each file an import brings (alpha.33). A window that opens asks for them itself.
   */
  let looksTold = '';
  const looksChanged = () => {
    engine.refreshPictures();
    const looks = shownLooks();
    const now = JSON.stringify(looks);
    if (now === looksTold) return;
    looksTold = now;
    wantedMedia?.invalidate();
    sendToOperator(IPC.media.looksChanged, looks);
    slideEditor?.send(IPC.media.looksChanged, looks);
  };
  handle(IPC.media.look, (_e, mediaId) =>
    typeof mediaId === 'string' && MEDIA_ID_PATTERN.test(mediaId) ? media.look(mediaId) : null,
  );
  handle(IPC.media.looks, () => shownLooks());
  /** A picture's look kept (framed already), from the window's Picture editor or a phone's (Session 55, Part 9). */
  const keepLook = (mediaId: string, look: PictureLook | null) => {
    if (!MEDIA_ID_PATTERN.test(mediaId) || !media.setLook(mediaId, look))
      return { ok: false as const, message: 'Only a picture in the library has a look.' };
    looksChanged();
    // Its sharpened copy made (again), or gone with its sharpness (Session 26f).
    void sharpened.refresh();
    void refreshDisplayCopies();
    // Its blurred copy, once its fill is on (Session 55, D).
    if (fillsWithBlur(mediaId, media.look(mediaId))) blurred.want([mediaId]);
    log.info('Pictures: a picture’s look was kept');
    return { ok: true as const };
  };
  handle(IPC.media.setLook, (e, mediaId, raw) => {
    if (!fromOperator(e) || typeof mediaId !== 'string' || !MEDIA_ID_PATTERN.test(mediaId))
      return { ok: false as const, message: 'Only the operator window can change a picture.' };
    const look = raw === null ? null : pictureLookSchema.safeParse(raw);
    if (look && !look.success) return { ok: false as const, message: 'That look cannot be kept.' };
    return keepLook(mediaId, look ? framed(look.data) : null);
  });
  // Keep this zoom: the live zoom kept as the picture's own (its enhancements stay as they were).
  // ---- Session 55 (Part 5): a photo's blurred fill, and Save picture… ----
  handle(IPC.media.photo, (_e, mediaId) =>
    typeof mediaId === 'string' && MEDIA_ID_PATTERN.test(mediaId) ? media.photoByDefault(mediaId) : false,
  );
  handle(IPC.media.savePicture, async (e, mediaId, name, onSlide) => {
    if (!fromOperator(e) || !operatorWindow || typeof mediaId !== 'string' || !MEDIA_ID_PATTERN.test(mediaId))
      return { ok: false as const, message: 'Only the operator window can save a picture.' };
    // A slide's picture as its slide shows it (a page cropped or turned: a22-x95nits); nothing else is taken.
    const shown = onSlide === undefined ? null : onSlideSchema.safeParse(onSlide);
    if (shown && !shown.success)
      return {
        ok: false as const,
        message: 'Drashti could not tell how that slide shows its picture: choose Save picture… on it again.',
      };
    const found = media.kindAndFile(mediaId);
    if (found?.kind !== 'image' || found.missing || found.path === '' || isAbsolute(found.path))
      return {
        ok: false as const,
        message: 'That picture is not in the library now, so it cannot be saved.',
      };
    const ext = extOf(found.path);
    const jpeg = savesAsJpeg(ext);
    const last = settings.get('pictures.saveFolder');
    const folder =
      typeof last === 'string' && isAbsolute(last) ? last : (testDownloadsDir ?? app.getPath('pictures'));
    const picked = await dialog.showSaveDialog(operatorWindow, {
      title: 'Save picture',
      defaultPath: join(folder, savedName(typeof name === 'string' ? name : 'Picture', jpeg)),
      buttonLabel: 'Save',
      filters: [
        jpeg
          ? { name: 'JPEG picture', extensions: ['jpg', 'jpeg'] }
          : { name: 'PNG picture', extensions: ['png'] },
      ],
    });
    if (picked.canceled || !picked.filePath) return { ok: false as const, cancelled: true as const };
    const wanted = jpeg ? /\.jpe?g$/iu : /\.png$/iu;
    const target = wanted.test(picked.filePath)
      ? picked.filePath
      : `${picked.filePath}.${jpeg ? 'jpg' : 'png'}`;
    const saved = await savePicture(
      join(mediaDir, found.path),
      ext,
      target,
      lookOnSlide(media.look(mediaId), shown?.data ?? null),
      ffmpegBlurRun(pictureFfmpeg),
    );
    if (!saved.ok) return saved;
    laterSetting('pictures.saveFolder', dirname(target));
    log.info('Pictures: a picture was saved where the operator chose');
    return { ok: true as const, path: target };
  });
  handle(IPC.media.keepLiveZoom, (e) => {
    const z = engine.current.liveZoom;
    if (!fromOperator(e) || !z)
      return { ok: false as const, message: 'No picture is zoomed on the screens.' };
    const kept = media.look(z.mediaId) ?? PLAIN;
    if (!media.setLook(z.mediaId, framed({ ...kept, zoom: z.zoom, x: z.x, y: z.y })))
      return { ok: false as const, message: 'Only a picture in the library keeps a zoom.' };
    looksChanged();
    engine.clearLiveZoom();
    log.info('Pictures: a live zoom was kept as the picture’s');
    return { ok: true as const };
  });
  // A passage's theme background as a slide's cue reads its file (Session 52): by its name, and missing when it was
  // not found or was deleted (before, a missing file read as there, and went up black).
  mediaInfo = (mediaId) => media.asCue(mediaId);
  // The guides inside Drashti (Sessions 31–36): beside an installed Drashti, docs/ in the repository.
  const guideFiles = new GuideFiles(
    guidesDir({ packaged: packaged(), resourcesPath: process.resourcesPath, appPath: app.getAppPath() }),
  );
  // Drashti's default opening photo (the owner's decision of 5 Nov 2026): beside an installed Drashti, in
  // resources/opening in the repository, and a test's own picture in a test (opening/opening-photo.ts).
  const openingFrom = {
    packaged: packaged(),
    resourcesPath: process.resourcesPath,
    appPath: app.getAppPath(),
  };
  const openingPhoto = openingPhotoPlace({
    ...openingFrom,
    test: sw('DRASHTI_TEST_OPENING_PHOTO'),
    testing: anyTestSwitch(),
  });
  /** The default photo's push-in clip, beside it (alpha.28). */
  const openingMotion = openingMotionPlace(openingPhoto);
  /** The opening pack's sound the opening keeps (alpha.16), by its sha256: set once the opening's service is made. */
  let openingSoundFile: (sha256: string) => string | null = () => null;
  const serveMedia = async (request: Request) => {
    const started = performance.now();
    if (mediaDelayMs > 0) await new Promise((resolve) => setTimeout(resolve, mediaDelayMs));
    const response = await handleMediaRequest(request, {
      mediaDir,
      // Deleted from the library (Session 26a): a missing file, except while it is up (it stays until changed).
      lookup: (id) => {
        const found = media.file(id);
        return found?.deleted && !mediaUpNow(engine.current).has(id) ? { ...found, missing: true } : found;
      },
      selectedThumbnail: (id) => videoEdits.thumbnailOf(id),
      sharpened: (sha256, step) => sharpened.relativePath(sha256, step),
      display: (sha256, key) => displayCopies.relativePath(sha256, key),
      blurred: (sha256) => blurred.relativePath(sha256),
      // A picture one of the guides shows (only those, from the guides' own folder).
      guidePicture: (name) => {
        const file = guideFiles.picture(name);
        return file ? { dir: guideFiles.dir, file } : null;
      },
      // Drashti's default opening photo (only it, from its own folder).
      openingPhoto: () => openingPhoto,
      openingMotion: () => openingMotion,
      openingFilm: (film, part) => openingFilmPlace(openingFrom, film, part),
      // The opening pack's sound, as Drashti keeps its copy in the media folder (only the one the opening keeps).
      openingSound: (sha256) => openingSoundFile(sha256),
      warn: (message) => {
        log.warn(message);
      },
      // What of a library file goes out (Q60-51, mediaServed): as it is read, or, at the test pace, as that sends it.
      ...(mediaPaceBps > 0 ? {} : { sent: mediaSent }),
    });
    const asked = mediaRequestOf(request.url);
    const sent = await paced(response, asked?.what === 'media' ? asked.mediaId : null);
    return perfWatch ? watchedMedia(perfWatch, request, started, sent) : sent;
  };
  // Tests only, never a packaged Drashti (P_EVIDENCE_V1, macp9): the opening sound's requests in the operator window's
  // session, counted with their times and answers (opening/opening-sound-seen.ts) for P10's evidence line, read through
  // globalThis.drashtiTestOpeningSound. Every request is answered as it would be without it.
  const openingSoundSeen = anyTestSwitch() ? new OpeningSoundSeen(() => performance.now()) : null;
  if (openingSoundSeen)
    (globalThis as { drashtiTestOpeningSound?: () => SoundAsksRead }).drashtiTestOpeningSound = () =>
      openingSoundSeen.read();
  // Every window's session: the default one, and the audio player's own.
  protocol.handle(MEDIA_SCHEME, openingSoundSeen ? openingSoundSeen.watch(serveMedia) : serveMedia);
  audioSession.protocol.handle(MEDIA_SCHEME, serveMedia);
  streamSession.protocol.handle(MEDIA_SCHEME, serveMedia);

  // ---- outputs ----------------------------------------------------------
  const outputWindows = new Map<string, BrowserWindow>();
  /**
   * Each open output's name, as the watchdog and the log call it: words only, two of one name told apart, "… (2)"
   * (S1-1). Its window is found by its page (screenOfPage), never by this name.
   */
  const outputNames = new Map<string, string>();
  // ---- each display's own identity (Session 55, outputs/setup/display-ids.ts) --------------------------------------
  // Read off the main thread (system_profiler on a Mac, PowerShell on Windows), at the start and after every change
  // of the displays, never waited for by the start: until it is read, displays are found as before.
  const noReading = () => Promise.resolve({ ids: new Map<number, string>(), mirroredOnto: [] });
  // Windows' own reading (PowerShell; a-displayfast, after lower-thirds-studio-backdrop:145): it can hang to its 30 s
  // limit, so each reading is timed in the log, one gone stale is cut by a later change, and a display plugged in that
  // the reading cannot change is given its job at once (displaysRead). A Mac, and the tests' stand-in: as before.
  const windowsReading =
    process.platform === 'win32' && testSerials === null && testMirroredOnto === '' && autoScreensOn;
  const displayIds = new DisplayIds({
    read:
      testSerials !== null || testMirroredOnto !== ''
        ? standInReader(
            () => testSerials ?? [],
            EXTRA_DISPLAY_ID,
            () => (testMirroredOnto === '' ? [] : [testMirroredOnto]),
          )
        : autoScreensOn
          ? (systemReader() ?? noReading)
          : noReading,
    displays: electronDisplays,
    log: (message) => {
      log.info(message);
    },
    ...(windowsReading ? { timing: { now: () => performance.now() } } : {}),
  });
  setDisplayIdentities((d) => displayIds.identityOf(d));
  /**
   * The hall's picture as this computer's stage screens draw it in a layout's audience picture box (Session 50): the
   * first audience group shown here, said off while Audience is off (Session 51). Its nodes' stage screens and a
   * tablet's stage display are told the same.
   */
  const hallHere = () => hallPicture(screenRepo.groups(), manager.switches().audience);
  /** The hall as a tablet's stage display was last told it, to tell it again when it changes (Session 51). */
  let hallTold = '';
  /** Whether a screen's picture is being adjusted in Screens (x27): its grid. The screens service's, once it is made. */
  let adjustingScreen: (screenId: string) => boolean = () => false;
  /**
   * An output's warm-up facts: no warm-up where Chromium draws without a graphics chip (Session 57); else none of its
   * own once a hall screen here has drawn its warm-up whole since the GPU process last started (outputs/warm-up/outputs-warm.ts),
   * decided once a page.
   */
  const outputWarmUpFact = (
    screenId: string,
    role: ScreenRole,
  ): { noGpu?: true; warmedHere?: true } | 'waits' => {
    const win = outputWindows.get(screenId);
    const name = outputNames.get(screenId) ?? 'an output';
    const fact = warmUpFact(warmUps, win, name, role);
    if (fact.noGpu === true || !win || win.isDestroyed() || win.webContents.isDestroyed()) return fact;
    // One warm-up at a time across this app's pages (O47): one decided while another warms waits, with no context,
    // and leaves a waiting cue's pages (as a Stopped one does, cuePagesChanged) on Main's next turn.
    const waitedBefore = outputsWarmed.waits(win.webContents.id);
    // Its group: a key and fill group's pages share one turn (F3).
    const decision = outputsWarmed.decide(
      win.webContents.id,
      name,
      role,
      screenRepo.screen(screenId)?.groupId,
    );
    if (decision === 'waits' && !waitedBefore)
      setImmediate(() => {
        cuePagesChanged(engine, cueAcks);
      });
    if (decision === 'warms' && role !== 'stage') warmedBefore.begins('hall');
    return decision === 'waits' ? 'waits' : decision === 'skips' ? { warmedHere: true } : fact;
  };
  const contextFor = (screenId: string): OutputContext | null => {
    const s = screenRepo.screen(screenId);
    if (!s) return null;
    const displayId = manager.status().find((st) => st.screenId === screenId)?.displayId;
    const d = listDisplays().find((x) => x.id === displayId);
    const role = screenRepo.groupRole(s.groupId) ?? 'audience';
    // Waiting for another page's warm-up to end (O47): no context, so it cannot begin its own; sent as it is let go.
    const warmUp = outputWarmUpFact(screenId, role);
    if (warmUp === 'waits') return null;
    return {
      screenId: s.id,
      screenName: s.name,
      groupId: s.groupId,
      groupName: screenRepo.groupName(s.groupId) ?? '',
      role,
      feed: s.feed,
      canvasWidth: s.canvasWidth,
      canvasHeight: s.canvasHeight,
      scaling: s.scaling,
      display: d
        ? {
            pixelWidth: d.pixelWidth,
            pixelHeight: d.pixelHeight,
            refreshHz: d.refreshHz,
            scaleFactor: d.scaleFactor,
          }
        : null,
      clockStyle: mainClockStyle(),
      // A stage layout's audience picture box (Session 50): the first audience group's picture, said off with
      // Audience off (Session 51; the switch's reconcile sends every output its context again).
      hall: hallHere(),
      // No warm-up where Chromium draws without a graphics chip (Session 57); none of its own once a hall screen here
      // has drawn its warm-up whole at this start (outputs/warm-up/outputs-warm.ts).
      ...warmUp,
      // Its picture's geometry (x27): a key and fill pair's key draws its fill's. The grid while it is adjusted.
      geometry: drawnGeometry(
        s,
        screenRepo.allScreens().filter((x) => x.groupId === s.groupId),
      ),
      ...(adjustingScreen(s.id) ? { grid: true as const } : {}),
    };
  };
  // ---- the Stage preview (alpha.22) -------------------------------------------------------------------------
  // A stage screen's page in a normal window on this computer, opened from the Stage screen panel (the owner, 24 Nov
  // 2026: "right now i am unable to setup stage screen even its on"): with one projector, no display has the Stage
  // job, and this shows what a stage screen would, its layout with Stage on and the audience picture with it off,
  // as the first stage group draws it. It is no screen: never counted, never opened by itself, never covering.
  let stagePreview: BrowserWindow | null = null;
  /** The Stage preview's page, by its web contents' id. */
  const isStagePreview = (id: number): boolean =>
    stagePreview !== null && !stagePreview.isDestroyed() && stagePreview.webContents.id === id;
  const stagePreviewContext = (): OutputContext => {
    const group = screenRepo.groups().find((g) => g.role === 'stage');
    const first = group?.screens[0];
    return {
      screenId: 'stage-preview',
      screenName: 'Stage preview',
      groupId: group?.id ?? '',
      groupName: group?.name ?? 'Stage',
      role: 'stage',
      feed: null,
      canvasWidth: first?.canvasWidth ?? 1920,
      canvasHeight: first?.canvasHeight ?? 1080,
      scaling: first?.scaling ?? 'fit',
      display: null,
      clockStyle: mainClockStyle(),
      hall: hallHere(),
      ...warmUpFact(warmUps, stagePreview ?? undefined, 'the Stage preview', 'stage'),
      // It draws none of this computer's live pictures and names them, as a tablet does, and never says how an input
      // stands (alpha.23, QA23-STAGE8-1).
      preview: true,
    };
  };
  const openStagePreview = (): void => {
    // Never a window opened as Drashti quits (Session 23: it would stop the quit; a22-review-stage S3).
    if (quitStarted) return;
    const open = stagePreview;
    if (open && !open.isDestroyed()) {
      // In sight again, the keyboard left with the operator (a22-review-stage S1).
      revealPreview(open);
      return;
    }
    const near =
      operatorWindow && !operatorWindow.isDestroyed()
        ? electronScreen.getDisplayMatching(operatorWindow.getBounds()).workArea
        : null;
    const win = createStagePreviewWindow(near);
    stagePreview = win;
    log.info('Stage preview opened: what a stage screen shows, in a window on this computer');
    win.on('closed', () => {
      if (stagePreview === win) stagePreview = null;
      log.info('Stage preview closed');
    });
  };
  /** Closed as Simple Mode starts, as the Lower Thirds studio is (a22-review-stage S8). */
  const closeStagePreview = (): void => {
    if (stagePreview && !stagePreview.isDestroyed()) stagePreview.close();
  };
  // Live's copy (alpha.23, lower-thirds/live-copy.ts): with no audience screen showing on this computer, the screens'
  // page drawn off screen (960 x 540, once a second, muted) for Live's still, open only while Live asks for one. It is
  // no screen: never in the screens' lists (so never counted, never a node's, never waited for by a video cue), every
  // output report refused from it, no camera (cameraPage), and no warm-up.
  let liveCopyWindow: BrowserWindow | null = null;
  const liveCopy = new LiveCopy({
    open: (gone) => {
      // Never a window opened as Drashti quits (Session 23: it would stop the quit).
      if (quitStarted) return null;
      const { window: win, copy } = createLiveCopyWindow(gone);
      liveCopyWindow = win;
      win.on('closed', () => {
        if (liveCopyWindow === win) liveCopyWindow = null;
      });
      return copy;
    },
    log: (line) => {
      log.info(line);
    },
    // Short of memory (as Point Ahead asks): no copy, a whole renderer and one more video decode (a22-review-ltlive S4).
    room: () => roomToLoadAhead(process.getSystemMemoryInfo(), process.platform),
  });
  /** The copy's last still sent, and what it said it could not draw: the same again is not sent (resized, JPEG'd). */
  let copyStillSent: { image: unknown; unseen: string } | null = null;
  /** "Getting the live picture…" said for this copy. */
  let copyWaitingSaid = false;
  /** The copy closed (Live stopped, a hall screen showing, the GPU process gone, quitting): what was kept for it goes. */
  const closeLiveCopy = (): void => {
    liveCopy.close();
    copyStillSent = null;
    copyWaitingSaid = false;
  };
  // The GPU process gone: the copy may stop painting with no word (a22-review-ltlive N4). Closed, it opens afresh at
  // Live's next still.
  app.on('child-process-gone', (_event, details) => {
    if (details.type === 'GPU') closeLiveCopy();
  });
  const liveCopyContextNow = () => liveCopyContext(screenRepo.groups(), mainClockStyle());
  /** Whether a page is Live's copy's (its context is asked for by it). */
  const isLiveCopy = (contents: Electron.WebContents): boolean =>
    liveCopyWindow !== null && !liveCopyWindow.isDestroyed() && liveCopyWindow.webContents.id === contents.id;
  /** The screens changed: the copy follows the first audience group, as the hall's screens do. */
  const liveCopyChanged = (): void => {
    if (liveCopyWindow && !liveCopyWindow.isDestroyed())
      sendToPage(liveCopyWindow, IPC.output.context, liveCopyContextNow());
  };
  // Pages let go as the warm-up they waited for ended (O47): each still open is sent its context, so it is decided.
  outputsWarmed.onRelease((pageIds) => {
    for (const [screenId, win] of outputWindows) {
      if (win.isDestroyed() || win.webContents.isDestroyed() || !pageIds.includes(win.webContents.id))
        continue;
      const context = contextFor(screenId);
      if (context) sendToPage(win, IPC.output.context, context);
    }
    // Back among a waiting cue's pages, on Main's next turn (cuePagesChanged).
    setImmediate(() => {
      cuePagesChanged(engine, cueAcks);
    });
  });
  // An output open before Chromium said how it draws is sent its context again once it skips its warm-up (Session 57).
  followOutputs(warmUps, outputWindows, outputNames, (screenId, win) => {
    const context = contextFor(screenId);
    if (context) sendToPage(win, IPC.output.context, context);
  });
  // ---- hung, stale and given-up outputs (Session 23; outputs/watch/heartbeat.ts, watchdog.ts) ----------
  // Each output's 2-second report is its heartbeat: one that stops, or stops painting the show, is
  // crashed into the watchdog's reload. One the watchdog gave up on is shown as Stopped.
  /** The outputs the log said keep restarting (a23-heartbeat): said once each time it starts. */
  const keepsRestarting = new Set<string>();
  // Tests only (never a packaged Drashti; review SA4): shorter graces, and a hook that drops an output's reports, as a
  // page that does not answer sends none.
  const heartbeatFast = !packaged() && sw('DRASHTI_TEST_HEARTBEAT_FAST') === '1';
  const heartbeatDeaf = new Set<string>();
  if (heartbeatFast)
    (
      globalThis as { drashtiTestHeartbeatDeaf?: (screenId: string, on: boolean) => void }
    ).drashtiTestHeartbeatDeaf = (screenId, on) => {
      if (on) heartbeatDeaf.add(screenId);
      else heartbeatDeaf.delete(screenId);
    };
  const heartbeat = new OutputHeartbeat({
    now: Date.now,
    engineRev: () => engine.rev,
    // An output warms its GPU up as it opens with a graphics chip (sc-warm): judged as warming until it first reports.
    warmsUp: () => !warmUps.drawsWithoutChip(),
    // Showing, or stopped and tried again since (a retry that hangs is noticed too); never a page
    // that has crashed and waits for the watchdog (outputs/watch/judged-outputs.ts, a node's too).
    judged: () => judgedOutputs(manager.status(), (id) => outputWindows.get(id)),
    ...(heartbeatFast ? { graces: TEST_GRACES } : {}),
    stuck: (screenId, reason, inARow) => {
      const w = outputWindows.get(screenId);
      if (!w || w.isDestroyed()) return;
      const name = outputNames.get(screenId) ?? 'an output';
      log.warn(`Output ${name} is stuck (${reason}): restarting it${restartsWords(inARow)}`);
      watchdog.stuck(w.webContents, name, reason);
    },
    // Restarted again and again (a23-heartbeat): Screens and the status line say so, and the log once, in plain words.
    told: (screenId, restarts) => {
      manager.setRestarting(screenId, restarts);
      const name = outputNames.get(screenId) ?? 'an output';
      if (restarts === null) {
        if (keepsRestarting.delete(screenId)) log.info(`Output ${name} no longer keeps restarting`);
      } else if (!keepsRestarting.has(screenId)) {
        keepsRestarting.add(screenId);
        log.warn(keepsRestartingLine(`Output ${name}`, restarts, HEARTBEAT_KEEPS_A_PAGE));
      }
    },
    // HELD FOR THE OWNER (QA23-HEARTBEAT-1, A): stuck once more after RESTARTS_TOLD restarts in a row, it is kept as it is
    // (a slow page may still catch up), Stopped with its own words, and tried again by the watchdog's own tries.
    keep: (screenId, reason, restarts) => {
      const w = outputWindows.get(screenId);
      if (!w || w.isDestroyed()) return;
      const name = outputNames.get(screenId) ?? 'an output';
      log.warn(keptLine(`Output ${name}`, reason, restarts));
      manager.setNotAnswering(screenId, true);
      watchdog.stopTrying(
        w.webContents,
        name,
        `stuck again (${reason}) after ${String(restarts)} restarts in a row`,
      );
    },
    // Kept, and it reported having painted the show: back by itself, no reload, and no try waits.
    back: (screenId) => {
      const w = outputWindows.get(screenId);
      log.info(`Output ${outputNames.get(screenId) ?? 'an output'} draws the show again by itself`);
      manager.setStopped(screenId, false);
      if (w && !w.isDestroyed()) watchdog.backByItself(w.webContents);
    },
    // Translated, a page's reports may come 30 s apart (a23-heartbeat: alpha.22's Intel build under Rosetta on CI).
    translated: app.runningUnderARM64Translation,
    // Measuring only (a-heartlog; macp9: CI's late Mac): a page found behind its show, said once as that ends.
    behind: (screenId, words) => {
      log.info(`Output ${outputNames.get(screenId) ?? 'an output'} ${words}`);
    },
  });
  const heartbeatTimer = setInterval(() => {
    heartbeat.check();
  }, CHECK_EVERY_MS);
  stops.add('output heartbeat', () => {
    clearInterval(heartbeatTimer);
  });
  engine.onChange(() => {
    heartbeat.changed(engine.rev);
  });
  /** The screen whose open output shows this page (S1-1): never found by a name, which two screens may share. */
  const screenOfOutput = (page: WatchTarget | null) =>
    page === null ? undefined : screenOfPage(outputWindows, page);
  /** Stopped outputs whose page has loaded again since: their next report ends Stopped. */
  const loadedSinceStopped = new Set<string>();
  const stopOutput = (screenId: string) => {
    loadedSinceStopped.delete(screenId);
    manager.setStopped(screenId, true);
  };
  // The GPU process stopped twice within 10 minutes (Sessions 31–36, ROB-5): the operator is told, once.
  gpuStoppedTwice = (text) => {
    sendToOperator(IPC.app.notice, { text });
  };
  const ownWindowWords = new OwnWindowWords();
  outputWatchdogEvent = (e, page) => {
    // A window that went down, on Main's next turn once the watchdog has done its part: the video it keeps going down
    // on comes off, and it loads again at once without it (x53, below).
    if (e.kind === 'crashed')
      setImmediate(() => {
        wentDown(e.window, page);
      });
    // The sound player given up on, or tried again (x53, the owner's Q60-50 (2) A): the red notice says so, or goes.
    if (e.window === SOUND_PLAYER && (e.kind === 'gave-up' || e.kind === 'retried'))
      audioOutput.setPlayerStopped(e.kind === 'gave-up');
    // A page gone down, given up on or tried again (bh-cuemain F1, alpha.29): a waiting cue no longer waits for one that
    // can say nothing, or waits again for one tried again, on Main's next turn once Chromium says it crashed (as
    // a22-review-x86 S1 does for the stream's pages). A page gone down said its frame with it.
    if (e.kind === 'crashed' && 'id' in page && typeof page.id === 'number') cueAcks.forgetPage(page.id);
    if (e.kind === 'crashed' || e.kind === 'gave-up' || e.kind === 'retried')
      setImmediate(() => {
        cuePagesChanged(engine, cueAcks);
      });
    // That window's own screen (S1-1): a window replaced or closed meanwhile is no screen's.
    const screenId = screenOfOutput(page);
    if (screenId === undefined) {
      const text = ownWindowWords.of(e, page);
      if (text) sendToOperator(IPC.app.notice, { text });
      return;
    }
    // A page loaded again gets its grace before it is judged; tried again (Try again, or by itself after giving up), its
    // heartbeat restarts are forgotten too (a23-heartbeat).
    if (e.kind === 'reloaded' || e.kind === 'retried') heartbeat.opened(screenId);
    if (e.kind === 'retried') {
      heartbeat.afresh(screenId);
      // Tried again: no longer kept as it is (QA23-HEARTBEAT-1, A; review SA2), whatever its page does next.
      manager.setNotAnswering(screenId, false);
    }
    // Given up on: Stopped (the status line and Screens say so) until it draws again.
    if (e.kind === 'gave-up') stopOutput(screenId);
  };
  /*
   * A page that keeps failing on a video up (x53; the owner's Q60-31 bug hunt, x52's show-stoppers; his Q60-50 A): a
   * hall screen whose picture fails each time it draws or whose renderer goes down each time it loads it, LIVE (the
   * operator window) going down each time it loads it, the sound player going down each time it loads its sound. Failing
   * again within a minute with a video up that was up the time before, the newest such comes off as a video that fails
   * does (x46's take-off: its sound with it, on the slide paused, the box off), said by its name and where, and the page
   * loads again at once without it (main/app/keeps-failing.ts). With nothing to blame, the watchdog gives up on it as before.
   */
  const keepsFailing = new KeepsFailing();
  /** The engine's revision when each screen's picture last failed as it drew (x53): drawn past it, it draws again. */
  const pictureFailedAt = new Map<string, number>();
  /** The screens' names in words, two of one name told apart (S1-1), as Screens says them. */
  const screenWords = () => screenLabels(screenRepo.groups().flatMap((g) => g.screens));
  /** An output's own key for keepsFailing (S1-1): its page, never its name; a window made again starts afresh. */
  const outputKey = (webContentsId: number) => `output page ${String(webContentsId)}`;
  /**
   * Where a window the watchdog names is, in the notice's words, its page, and its key for keepsFailing: a hall
   * screen (by its own page, S1-1), LIVE, the sound player.
   */
  const failingPage = (
    window: string,
    page: WatchTarget | null,
  ): { where: string; page: WatchTarget; key: string } | null => {
    if (window === 'operator')
      return pageAlive(operatorWindow)
        ? { where: 'LIVE', page: operatorWindow.webContents, key: window }
        : null;
    if (window === SOUND_PLAYER)
      return pageAlive(audioWindow)
        ? { where: 'Drashti’s sound player', page: audioWindow.webContents, key: window }
        : null;
    const screenId = screenOfOutput(page);
    const win = screenId === undefined ? undefined : outputWindows.get(screenId);
    if (screenId === undefined || !win || win.isDestroyed()) return null;
    const name = screenWords().get(screenId) ?? screenId;
    return {
      where: whereWords([{ screen: name }]),
      page: win.webContents,
      key: outputKey(win.webContents.id),
    };
  };
  /** A page failed (`how`): the file it keeps failing on taken off, said and logged. Whether one was. */
  const takeOffWhatFails = (window: string, key: string, where: string, how: string): boolean => {
    const mediaId = keepsFailing.failed(key, Date.now(), filesUp(engine.current, window === SOUND_PLAYER));
    if (mediaId === null) return false;
    const name = media.kindAndName(mediaId)?.name ?? 'A file';
    const took = engine.cannotPlay(mediaId);
    if (took) {
      const off = [
        took.background ? 'the background' : '',
        took.slide ? 'paused on the slide' : '',
        took.box ? 'the box' : '',
      ]
        .filter((w) => w !== '')
        .join(', ');
      log.warn(
        `${window} kept failing (${how}) with a video up, twice within a minute: ${mediaId}; taken off (${off})`,
      );
      tellOperator(cannotPlayNotice(name, where, took));
      return true;
    }
    // Still up though x46's take-off left it so (paused on the slide), or the music (Q60-52 A): off as Clear slide or
    // Clear audio takes it, so Back or Oops can bring it back.
    const layer = stillUpOn(engine.current, mediaId);
    if (layer === null || !engine.dispatch({ type: 'clearLayer', layer }).ok) return false;
    log.warn(
      `${window} kept failing (${how}) with a file up, again within a minute: ${mediaId}; its ${layer} cleared`,
    );
    tellOperator(keptFailingNotice(name, where, layer));
    return true;
  };
  /** A window went down (any of them): if it keeps going down on a video, that comes off and it loads again at once. */
  const wentDown = (window: string, page: WatchTarget) => {
    const failing = failingPage(window, page);
    if (failing && takeOffWhatFails(window, failing.key, failing.where, 'it went down'))
      watchdog.tookOff(failing.page, 'without the video it kept going down on');
  };
  // Tests only (never a packaged Drashti): mark an output as given up on, as a crash loop would,
  // to see Stopped and Try again (Session 23; Playwright cannot follow a renderer that crashes). On Main's next turn,
  // as the watchdog's own word comes: a test's call can arrive in the middle of Main's own query, its library busy
  // (alpha.14's gate on Windows, 4 Nov 2026).
  if (!packaged() && sw('DRASHTI_TEST_GIVE_UP') === '1')
    (globalThis as { drashtiTestGiveUp?: (screenId: string) => void }).drashtiTestGiveUp = (screenId) => {
      setImmediate(() => {
        stopOutput(screenId);
      });
    };
  let eventsScreensWas: ScreenState[] | null = [];
  const manager: OutputManager = new OutputManager({
    listDisplays,
    screens: () => screenRepo.screens(),
    saveDisplayKey: (id, key) => {
      screenRepo.setDisplayKey(id, key);
    },
    displayKeyNotSaved: (error) => {
      log.warn('A screen’s display could not be saved; its output opens all the same', error);
    },
    others: (key) => screens.others(key),
    openWindow: (config, display) => {
      log.info(
        `Opening output "${config.name}" on ${display.label || display.id} (${display.pixelWidth}x${display.pixelHeight} @ ${display.refreshHz} Hz)`,
      );
      const { window, handle: h } = createOutputWindow(config, display, { windowed: windowedOutputs });
      outputWindows.set(config.id, window);
      // Its name in words, two of one name told apart (S1-1); the watchdog knows the window by its page.
      const outputName = `output "${screenWords().get(config.id) ?? config.name}"`;
      outputNames.set(config.id, outputName);
      watchdog.watch(window.webContents, outputName);
      watchLoadFailures(window, {
        name: outputName,
        screen: config.id,
        watchdog,
        log: (message) => {
          log.warn(message);
        },
        // Loaded afresh, it warms up as a new page: never let go as one loaded again (O47 F1).
        afresh: () => {
          outputsWarmed.afresh(h.webContentsId);
        },
      });
      // A new window (made again on another display, say: its old one's 'closed' comes after this one is in
      // outputWindows) starts afresh: nothing of the old one carries over (a23-heartbeat, review S2).
      heartbeat.closed(config.id);
      heartbeat.opened(config.id);
      // However it loads again (the watchdog, the dashboard's Reload, a test), it gets its grace.
      window.webContents.on('did-start-loading', () => {
        // Its page loaded again draws no warm-up and says no end: one warming lets the others go (O47).
        outputsWarmed.loading(h.webContentsId);
        heartbeat.opened(config.id);
        loadedSinceStopped.add(config.id);
        // A screen whose page loads again draws its videos afresh: LIVE no longer names it (a22-halldrop).
        liveLines.pageLoading(config.id);
      });
      // Its renderer gone: one warming says no end, so the others are let go (O47).
      window.webContents.on('render-process-gone', () => {
        outputsWarmed.crashed(h.webContentsId);
      });
      window.on('closed', () => {
        liveLines.windowClosed(config.id);
        warmUps.forget(h.webContentsId);
        outputsWarmed.forget(h.webContentsId);
        keepsFailing.forget(outputKey(h.webContentsId));
        if (outputWindows.get(config.id) === window) {
          outputWindows.delete(config.id);
          // Its name goes with it (S1-1): a screen removed and made again, or another of its name, never inherits it.
          outputNames.delete(config.id);
          heartbeat.closed(config.id);
        }
      });
      // A window that changes size (a windowed output; a display's resolution): copies follow (Session 26g),
      // once it has stopped changing (a window dragged larger sends a resize for every step).
      let resized: NodeJS.Timeout | null = null;
      window.on('resize', () => {
        if (resized) clearTimeout(resized);
        resized = setTimeout(() => {
          resized = null;
          void sharpened.screensChanged();
          void refreshDisplayCopies();
        }, 500);
      });
      return h;
    },
    onHeld: (screenId) => {
      log.info(
        `The display of ${outputNames.get(screenId) ?? 'an output'} went away: its output is kept hidden for up to ${String(DISPLAY_DROP_MS / 1000)} s`,
      );
    },
    onPutBack: (screenId) => {
      log.info(
        `The display of ${outputNames.get(screenId) ?? 'an output'} is back: the same page shown on it again, not loaded again`,
      );
      // Out of sight, it drew nothing: it is judged again only after the grace.
      heartbeat.opened(screenId);
    },
    // Audience or Stage (Session 50), by the screen's group.
    switchOf: (s) => switchFor(screenRepo.groupRole(s.groupId) ?? 'audience'),
    // Stage starts as it was left (alpha.22): off on a new library, and once after the update; the e2e tests start
    // it on (DRASHTI_TEST_STAGE_AT_START), as every start was before. Audience is on at every start.
    startsOff: stageStartsOn(settings, !packaged() && sw('DRASHTI_TEST_STAGE_AT_START') === 'on')
      ? []
      : ['stage'],
    onChange: () => {
      // A screen Stopped or back among them (F1): what a page listed again said is said again.
      cuePagesChanged(engine, cueAcks);
      // LIVE's "Not on the screen" lines name the screens as they are now (a22-halldrop).
      liveLines.screensChanged();
      // A hall screen stopped, or back (events out: Session 28).
      const screensNow = manager.status().map((st): ScreenState => ({
        screenId: st.screenId,
        state: st.state,
        name: screenRepo.screen(st.screenId)?.name ?? '',
      }));
      eventsOut.emit(screenEvents(eventsScreensWas, screensNow));
      eventsScreensWas = screensNow;
      if (pageAlive(operatorWindow)) sendToPage(operatorWindow, IPC.screens.changed, screens.snapshot());
      // The slide editor's safe areas and crop lines (Session 55, Part 17a: its own window).
      slideEditor?.send(IPC.screens.changed, screens.snapshot());
      // And a phone setting them up (Session 54).
      net.hint('setup');
      for (const [screenId, win] of outputWindows) {
        const context = contextFor(screenId);
        if (context) sendToPage(win, IPC.output.context, context);
      }
      // The Stage preview (alpha.22) follows the stage's group and the hall's picture as the stage screens do.
      if (stagePreview && !stagePreview.isDestroyed())
        sendToPage(stagePreview, IPC.output.context, stagePreviewContext());
      // And Live's copy (alpha.23) the first audience group, as the hall's screens do.
      liveCopyChanged();
      guardOperator();
      // Keep these screens? (Session 50): whether an output covers the controls, said again when that changed.
      keepScreens.refresh();
      // And Audience and Stage's question (Session 51): on the output over the controls, wherever that is now.
      switchQuestion.refresh();
      // A stopped output (Session 23) is still on its display and tried again: the display stays awake.
      sleepGuard.update(
        manager.status().filter((st) => st.state === 'showing' || st.state === 'stopped').length,
      );
      // Nodes follow their screens' settings (groups, canvases, names) as they change.
      nodeService?.screensChanged();
      // A tablet's stage display draws the hall in a layout's audience picture box (Session 51): it reads it again
      // when it changed (a screen given to the hall, its canvas, Audience off or on).
      const hall = JSON.stringify(hallHere());
      if (hall !== hallTold) {
        hallTold = hall;
        net.hint('screens');
      }
      // Sharpened copies follow the screens' size (Session 26g).
      void sharpened.screensChanged();
      void refreshDisplayCopies();
    },
  });
  // The audience screens on this computer, each its canvas as drawn in its window, in pixels: the largest.
  // A node's screens count too (Session 26h), at the size of the node's display each is given to.
  audienceDisplaySizes = () => {
    const local: LocalOutput[] = [];
    for (const [screenId, win] of outputWindows) {
      const s = screenRepo.screen(screenId);
      if (!s || win.isDestroyed()) continue;
      const bounds = win.getContentBounds();
      const factor = electronScreen.getDisplayMatching(win.getBounds()).scaleFactor;
      local.push({ screen: s, window: { width: bounds.width * factor, height: bounds.height * factor } });
    }
    // One switched off (Session 50) keeps its display's size: pictures' copies are not made again as it goes off
    // and again as it comes back.
    for (const st of manager.status()) {
      if (st.state !== 'switched-off' || st.displayId === null) continue;
      const s = screenRepo.screen(st.screenId);
      const d = listDisplays().find((x) => x.id === st.displayId);
      if (s && d) local.push({ screen: s, window: { width: d.pixelWidth, height: d.pixelHeight } });
    }
    return audienceScreenSizes({
      local,
      screens: screenRepo.allScreens(),
      roleOf: (groupId) => screenRepo.groupRole(groupId),
      nodes: nodeService?.displays() ?? [],
    });
  };
  audienceScreenSize = () => {
    const all = audienceDisplaySizes();
    return all.reduce<PixelSize | null>(
      (largest, size) =>
        !largest || size.width * size.height > largest.width * largest.height ? size : largest,
      null,
    );
  };
  stops.add('outputs', () => {
    manager.closeAll();
  });
  /**
   * The display the operator window is on, where an output covers it. Windowed (development) outputs never cover it,
   * but for a test's pretend display that counts as the controls' (DRASHTI_TEST_CONTROLS_DISPLAY).
   */
  const operatorDisplayId = (): number | null =>
    testControlsDisplay ??
    (windowedOutputs || !operatorWindow || operatorWindow.isDestroyed()
      ? null
      : electronScreen.getDisplayMatching(operatorWindow.getBounds()).id);
  /**
   * The display the controls are on, windowed outputs or not (Session 55: never taken by itself; Screens and Set Up
   * Screens… mark it): the operator window's, or the main display before it opens.
   */
  const controlsDisplay = (): number =>
    testControlsDisplay ??
    (operatorWindow && !operatorWindow.isDestroyed()
      ? electronScreen.getDisplayMatching(operatorWindow.getBounds()).id
      : electronScreen.getPrimaryDisplay().id);
  /** The displays set Not used by hand (Session 55): kept with the library, never taken by themselves again. */
  const notUsed = new NotUsedDisplays({
    get: () => settings.get('displaysNotUsed'),
    set: (value) => {
      settings.set('displaysNotUsed', value);
    },
  });
  let stream: StreamService | null = null;
  // The window for Zoom (Session 48): made with the stream, below.
  let zoomWindow: ZoomWindow | null = null;
  // Video out (x30): the stream's picture to other software, made with the stream, below.
  let videoOutService: VideoOutService | null = null;
  const screens = new ScreensService(
    screenRepo,
    manager,
    listDisplays,
    operatorDisplayId,
    looks,
    {
      displays: () => nodeService?.displays() ?? [],
      screenStatus: () => nodeService?.screenStatus() ?? [],
    },
    notUsed,
  );
  adjustingScreen = (screenId) => screens.adjusting(screenId);
  // ---- Audience and Stage (Session 50; outputs/setup/screen-switches.ts): this computer's screens off and on --------
  // Audience is on at every start; Stage (alpha.22) as it was left, kept in the library's settings as it changes.
  // The devices paired as Stage, read from the library as Stage goes on (alpha.23).
  const stageTablets = new DeviceRepo(libraryDb);
  const screenSwitches = new ScreenSwitchService({
    // Turned through the screens, which remember what each screen showed as its switch went off (Session 51).
    outputs: screens,
    simple: () => simpleNow(),
    // A node's stage screens count as set to Stage (alpha.22); only this computer's ever ask before one goes off.
    screens: () => ({
      groups: screenRepo.groups(),
      status: [...manager.status(), ...(nodeService?.screenStatus() ?? [])],
    }),
    state: () => engine.current,
    log: (message) => {
      log.info(message);
    },
    // Stage on with no screen set to Stage (alpha.22): said in the status bar (alpha.24), with Set up Stage
    // screen…, which opens Screens at the displays that could take the job (the controls' last).
    noStageScreen: () => {
      const controls = controlsDisplay();
      const ids = listDisplays().map((d) => d.id);
      sayScreens({
        kind: 'no-stage',
        text: NO_STAGE_SCREEN,
        displayIds: [...ids.filter((id) => id !== controls), ...ids.filter((id) => id === controls)],
      });
    },
    // A tablet paired as Stage is a stage display (alpha.23, a22-review-stage S8): Stage On with one says nothing of
    // no screen set to Stage, as with a stage screen whose display is unplugged or whose node is offline.
    // Only while the Network is on (a22-review-stage8 S5): with it off a tablet shows nothing.
    // (`net` is made further down and read only as Stage goes on: the return type is written, never inferred from it.)
    stageDevices: (): number => stageDevicesPaired({ on: net.on, devices: stageTablets.list() }),
  });
  // The engine's Stage off as the switch starts (alpha.22: off on a new library), and the log says how it started.
  engine.setStage({ off: !manager.switches().stage });
  log.info(
    `Screens: Stage starts ${manager.switches().stage ? 'on' : 'off'}${settings.get(STAGE_SETTING) === undefined ? ' (never chosen in this library)' : ', as it was left'}`,
  );

  // ---- Keep these screens? (Session 50) ----------------------------------------------------------------
  // After a change that puts an output on a display, 15 s to keep it, or it goes back by itself; the output over
  // the controls asks too. Tests that are not about it never ask (DRASHTI_TEST_KEEP_SCREENS=0, the tests' own
  // default); a test may give a shorter wait.
  // Where the controls were when the change began (section 3's review): the guard may move them off an output put on
  // their display to a free one, but the question belongs on that output, and going back puts them where they were.
  // Taken with the screens at a change's start (a change while one waits keeps the first); forgotten as it ends.
  let controlsBefore: ControlsPlace<Rectangle> | null = null;
  const controlsDisplayId = () => (controlsBefore ? controlsBefore.displayId : operatorDisplayId());
  const coveringNow = () => coveringScreens(manager.status(), controlsDisplayId());
  // The changes waiting for an answer, on disk until it comes (Session 51, S3-2): see below for the next start.
  const waitingFile = new WaitingFile(join(userDataDir, 'keep-screens.json'));
  const keepScreens = new KeepScreens<ScreensSetup>({
    starting: () => {
      const here =
        operatorWindow && !operatorWindow.isDestroyed() && !windowedOutputs ? operatorWindow : null;
      controlsBefore = { displayId: operatorDisplayId(), bounds: here ? here.getBounds() : null };
    },
    capture: () => screens.setup(),
    restore: (changes, quitting) => {
      // Only what the changes changed goes back (Session 51): whatever else changed meanwhile stays.
      const result = screens.undo(changes, quitting);
      if (!quitting) {
        // As Screens' own changes do: the stream's languages, and a stage display in a browser.
        streaming.contextChanged();
        net.hint('screens');
        // The controls back where they were, if the change moved them (and that display is still there).
        const back = controlsToPutBack(
          controlsBefore,
          electronScreen.getAllDisplays().map((d) => d.id),
          operatorDisplayId(),
        );
        if (back && operatorWindow && !operatorWindow.isDestroyed()) {
          log.info('Keep these screens?: the controls are put back on the display they were on.');
          placeWindow(operatorWindow, back);
          guardOperator();
        }
      }
      return result;
    },
    placed: () => screens.placed(),
    // Only a change that puts an output on the controls' display asks (Session 55); none can with windowed outputs.
    controls: () => {
      const id = controlsDisplayId();
      return id === null ? null : `here ${String(id)}`;
    },
    coversControls: () => coveringNow().length > 0,
    snapshot: () => screens.snapshot(),
    changed: (pending) => {
      sendToPage(operatorWindow, IPC.screens.pendingChanged, pending);
      // A phone that set up the screens answers it too (Session 54).
      net.hint('setup');
      const covering = new Set(pending?.coversControls ? coveringNow() : []);
      for (const [screenId, win] of outputWindows)
        sendToPage(win, IPC.output.keepQuestion, covering.has(screenId) ? pending : null);
    },
    ended: (how) => {
      controlsBefore = null;
      if (how === 'kept') return;
      const text =
        how === 'went-back'
          ? 'The screens went back to how they were before the change.'
          : how === 'went-back-by-itself'
            ? 'Nothing was pressed, so the screens went back to how they were before the change.'
            : COULD_NOT_GO_BACK;
      commandLog.notice(text);
      sendToPage(operatorWindow, IPC.app.notice, { text });
    },
    remember: (changes) => {
      if (changes) waitingFile.keep(changes);
      else waitingFile.forget();
    },
    asks: sw('DRASHTI_TEST_KEEP_SCREENS') !== '0',
    waitMs: swMs('DRASHTI_TEST_KEEP_SCREENS_MS') ?? undefined,
    now: Date.now,
    log: (message) => {
      log.info(message);
    },
  });
  // Quitting before an answer goes back (saved only): the next start never opens a change nobody kept.
  stops.add('keep these screens', () => {
    keepScreens.quitting();
  });
  // A change the last run left waiting (it stopped: a crash, a power cut) goes back now, as nothing pressed would
  // have, saved only: the outputs then open on the screens as they were before it, and the operator is told. A
  // backup restored and in use at this start is another library: the change was made to the one before it, so it
  // is dropped (screens-setup.ts, afterStop).
  const afterStopSaid = afterStop(waitingFile, {
    goBack: (changes) => {
      screens.undo(changes, true);
    },
    otherLibrary: restoredInUse,
    log: (level, message) => {
      if (level === 'warn') log.warn(message);
      else log.info(message);
    },
  });
  if (afterStopSaid) startNotice = startNotice ? `${startNotice}\n\n${afterStopSaid}` : afterStopSaid;

  // ---- screens that set themselves (Session 55, outputs/setup/auto-screens.ts) -------------------------------------
  // A display plugged in is used at once, asking nothing: the first not the controls' shows the audience picture,
  // the next the stage; what it did is said in one line, with Change… (and once, how to extend when the computer
  // mirrors). Kept for a window that opens after it was said.
  let saidNow: readonly ScreensSaid[] = [];
  /** The lines said so far: each its own number, whoever said it (the displays plugged in, Stage: alpha.22). */
  let saidCount = 0;
  const hearSaid = (next: ScreensSaid | null): void => {
    saidNow = saidWith(saidNow, next);
    sendToPage(operatorWindow, IPC.screens.said, next);
  };
  const sayScreens = (said: Omit<ScreensSaid, 'id'>): void => {
    saidCount += 1;
    hearSaid({ ...said, id: saidCount });
  };
  const autoScreens = new AutoScreens({
    on: autoScreensOn,
    displays: () =>
      autoPretendOnly
        ? listDisplays().filter((d) => d.id >= EXTRA_DISPLAY_ID && d.id < EXTRA_DISPLAY_ID + 4)
        : listDisplays(),
    uses: () => screens.uses(),
    controlsDisplayId: controlsDisplay,
    notUsed,
    give: (jobs) => {
      const given = screens.giveJobs(jobs);
      // As Screens' own changes do: the stream's languages, and a stage display in a browser.
      streaming.contextChanged();
      net.hint('screens');
      return given;
    },
    said: (said) => {
      sayScreens(said);
    },
    mirroringEnded: () => {
      hearSaid(null);
    },
    mirroredOnto: () => displayIds.mirroredOnto(),
    platform: process.platform,
    log: (message) => {
      log.info(message);
    },
  });
  /**
   * The displays read again (their own identities), the outputs following, then each one plugged in given its job.
   * `after`: what the reading waits for first (the start's).
   */
  const displaysRead = (after?: Promise<void>) => {
    const read = after ? after.then(() => displayIds.refresh()) : displayIds.refresh();
    // Windows (a-displayfast): those the reading cannot change given their jobs now, not after it (up to 30 s there).
    if (windowsReading && db !== null && !quitStarted)
      autoScreens.checkAtOnce(screenRepo.screens().flatMap((s) => (s.displayKey ? [s.displayKey] : [])));
    void read.then(() => {
      // Read as Drashti quits (QA24-QUITRACE-1: the start's reading can end after the quit has begun), or after the
      // library has closed: nothing to do.
      if (db === null || quitStarted) return;
      manager.reconcile();
      autoScreens.check();
    });
  };
  /** Keep these screens? as an output shows it: only one over the controls, while a change waits. */
  const keepQuestionFor = (screenId: string) => {
    const pending = keepScreens.current();
    return pending?.coversControls && coveringNow().includes(screenId) ? pending : null;
  };

  // ---- Audience and Stage's question on an output over the controls (Session 51, S2-2) ----------------------
  // The window asks "Turn Audience off?" itself (Mod+1, Mod+2, the top bar's switch) and says so here; with an
  // output over the controls (one display), that output asks the same, large, as Keep these screens? does.
  const switchQuestion = new SwitchQuestion({
    covering: () => coveringScreens(manager.status(), operatorDisplayId()),
    outputs: () => [...outputWindows.keys()],
    show: (screenId, which) => {
      sendToPage(outputWindows.get(screenId), IPC.output.switchQuestion, { which });
    },
    covered: (covered) => {
      sendToPage(operatorWindow, IPC.screenSwitches.covered, { covered });
    },
    answered: (yes) => {
      sendToPage(operatorWindow, IPC.screenSwitches.answered, { yes });
    },
    simple: () => simpleNow(),
    log: (message) => {
      log.info(message);
    },
  });

  // ---- keeping the operator's controls reachable ----------------------------
  const uncoverAccelerator = acceleratorFor('uncoverControls');
  let uncoverRegistered = false;
  const uncover = () => {
    const result = screens.uncoverOperator();
    const names = result.turnedOff ?? [];
    log.info(`Uncover the controls: turned off ${names.length > 0 ? names.join(', ') : 'nothing'}`);
    if (operatorWindow && !operatorWindow.isDestroyed()) {
      operatorWindow.show();
      operatorWindow.focus();
    }
  };
  /** Register the uncover shortcut system-wide only while an output covers the operator window. */
  const setUncoverShortcut = (covered: boolean) => {
    if (!uncoverAccelerator || covered === uncoverRegistered) return;
    if (covered) {
      uncoverRegistered = globalShortcut.register(uncoverAccelerator, uncover);
      if (!uncoverRegistered) log.warn(`Could not register ${uncoverAccelerator}; another app is using it.`);
    } else {
      globalShortcut.unregister(uncoverAccelerator);
      uncoverRegistered = false;
    }
  };
  /** Move the operator window off an output onto a free display, if there is one. */
  const guardOperator = () => {
    if (windowedOutputs || !operatorWindow || operatorWindow.isDestroyed()) return;
    const showing = new Set(
      manager
        .status()
        // A stopped output (Session 23) is still a window over its display.
        .flatMap((st) =>
          (st.state === 'showing' || st.state === 'stopped') && st.displayId !== null ? [st.displayId] : [],
        ),
    );
    const target = placeOperator(operatorWindow.getBounds(), listDisplays(), showing);
    if (target) {
      log.info('The operator window was under an output; moving it to a free display.');
      moveControls(operatorWindow, target, guardOperator);
    }
    const here = operatorDisplayId();
    setUncoverShortcut(here !== null && showing.has(here));
  };

  // ---- restart recovery --------------------------------------------------------
  // What is live is saved as it changes; after an unexpected stop it goes back on the screens.
  const liveWriter = new LiveStateWriter(recoveryFiles, {
    clockSet: () => engine.clockSetNow(),
    slideAt: () => engine.slideAt(),
    log: (message) => {
      log.warn(message);
    },
  });
  engine.onChange((state) => {
    liveWriter.update(state);
  });
  // Translated (an Intel build on an Apple-silicon Mac, x64 on Windows on ARM): said once, as the screens
  // then draw without warming their GPU up (windows/renderer.ts) and the native build is the one to run.
  if (app.runningUnderARM64Translation)
    log.info(
      'Running translated (Rosetta or x64 emulation): the screens draw without a GPU warm-up; the native build is the one to run here',
    );
  // ---- events out (Session 28) ----------------------------------------------------
  // Nothing goes until an address is added and a kind ticked; no process runs till then.
  const eventsOut = new EventsOut({
    store: new StreamKeyStore(
      join(app.getPath('userData'), 'events-out.json'),
      safeStorage,
      noSafeStorage,
      NO_SECURE_STORAGE_EVENTS,
    ),
    spawn: spawnEventsWorker,
    // Tests: events go only to this computer (the guard every e2e run sets).
    onlyThisComputer: testLinkGuard,
    resolve: (host) => dnsLookup(host, { all: true, verbatim: true }),
    now: Date.now,
    changed: (view) => {
      sendToOperator(IPC.events.changed, view);
    },
    notice: (text) => {
      sendToOperator(IPC.app.notice, { text });
    },
    log: (level, message) => {
      if (level === 'warn') log.warn(message);
      else log.info(message);
    },
  });
  eventsOut.load();
  stops.add('events out', () => {
    eventsOut.close();
  });
  // Engine listeners get the state after a change only: the one before is kept here.
  // As drawn: the computer's clock set moves when a slide went up, and is no slide going up (alpha.31).
  let eventsEngineWas: EngineState | null = engine.drawn;
  engine.onChange(() => {
    const state = engine.drawn;
    eventsOut.emit(engineEvents(eventsEngineWas, state));
    eventsEngineWas = state;
  });
  if (testMemoryEveryMs > 0)
    setInterval(
      () => {
        if (db === null) return;
        const names = new Map<string, string>();
        for (const g of screens.snapshot().groups) for (const sc of g.screens) names.set(sc.id, sc.name);
        const labels = new Map<number, string>();
        for (const [screenId, w] of outputWindows)
          if (!w.isDestroyed())
            labels.set(w.webContents.getOSProcessId(), `Output "${names.get(screenId) ?? screenId}"`);
        if (operatorWindow && !operatorWindow.isDestroyed())
          labels.set(operatorWindow.webContents.getOSProcessId(), 'Operator window');
        if (audioWindow && !audioWindow.isDestroyed())
          labels.set(audioWindow.webContents.getOSProcessId(), 'Audio player');
        const memory: Record<string, { ws: number; priv?: number }> = {};
        for (const m of app.getAppMetrics()) {
          const name =
            labels.get(m.pid) ??
            (m.type === 'Browser' ? 'Main process' : m.type === 'GPU' ? 'GPU' : `Other ${m.type}`);
          const was = memory[name] ?? { ws: 0 };
          const priv = m.memory.privateBytes;
          memory[name] = {
            ws: Math.round(((was.ws * 1024 + m.memory.workingSetSize) / 1024) * 10) / 10,
            ...(priv === undefined
              ? {}
              : { priv: Math.round((((was.priv ?? 0) * 1024 + priv) / 1024) * 10) / 10 }),
          };
        }
        log.info(`Memory (test): ${JSON.stringify(memory)}`);
      },
      Math.max(5000, testMemoryEveryMs),
    );
  if (perfWatch) {
    // The performance check's timeline: what the audio layer plays (the music's tracks, a sound cue).
    let heardAudio = '';
    engine.onChange((state) => {
      const a = state.layers.audio;
      const now = a
        ? `${(a.mediaId ?? '-').slice(0, 8)} from ${String(a.startedAt)}${a.music ? ` (track ${String(a.music.index + 1)})` : ''}${a.pausedAtMs === undefined ? '' : ' paused'}`
        : 'clear';
      if (now !== heardAudio) perfWatch.note(`audio layer ${now}`);
      heardAudio = now;
    });
  }
  let recovery: RecoveryNotice | null = null;
  // What the last run left, read once before this run saves anything (Session 20): whether it quit
  // cleanly (which also decides the starting mode) and, if not, its show. A restored library starts
  // with nothing live (the saved state belongs to the library before it).
  const startup: StartupRecovery =
    restored.restored || selfTestRun
      ? { cleanQuit: true, recentStop: false, putBack: null, tooOld: null }
      : startupRecovery(recoveryFiles);
  // The library's copy from before an upgrade goes once the upgraded library is known good (the owner's item 17,
  // OLDBAK (B), D = 14 days; library/backup/upgrade-copies.ts): never at the upgrading start, a restore's or a self-test's,
  // and only after a clean quit its files show, read before the library opened (lastRun, above; not
  // startup.cleanQuit, which a first start or an unreadable saved show also gives).
  removeUpgradeCopies({
    db: libraryDb,
    dir: app.getPath('userData'),
    version: LATEST_VERSION,
    upgraded: libraryUpgraded,
    restored: restored.restored,
    selfTest: selfTestRun,
    cleanRun: lastRun,
    now: Date.now(),
    log: {
      info: (line) => {
        log.info(line);
      },
      warn: (line) => {
        log.warn(line);
      },
    },
  });
  const saved = startup.putBack;
  // A passage fits where the live Look shows it: audience and key and fill groups, and the stream's lower third. Before
  // the show is put back: a verse up in pieces is cut in the same pieces again, and comes back (alpha.31).
  passageTargets = () => fitTargets(engine.snapshot().state.look, screenRepo.groupIds(), streamLowerThird());
  if (saved) {
    const put = engine.restore(saved);
    // A video input put back (Session 50; in the picture-in-picture box too, Session 51): the first screen to draw it
    // says whether it is on this computer.
    inputs.restored();
    const name = put.slide && saved.slide ? presentations.get(saved.slide.presentationId)?.name : undefined;
    recovery = {
      savedAt: saved.savedAt,
      slide:
        saved.slide && put.slide
          ? { presentationName: name ?? '', slideNumber: saved.slide.slideIndex + 1 }
          : null,
      // Under a timer shown alone it was not on the screens: nothing of it is said.
      slideGone: saved.slide !== null && !put.slide && !saved.timer,
      timerGone: Boolean(saved.timer) && !put.timer,
      background: put.background,
      blackout: put.blackout,
      wallpaper: put.wallpaper,
      audio: put.audio,
      messages: put.messages,
      lowerThird: put.lowerThird,
      pip: put.pip,
      stageMessage: put.stageMessage,
      timers: put.timers,
      input: put.input,
      inputGone: put.inputGone,
      pipInputGone: put.pipInputGone ?? null,
    };
    // Ids and counts only in the log (the notice itself names the presentation, and a video input, Session 50:
    // its name can be anything).
    const {
      slide: slideBack,
      input: inputName,
      inputGone: inputNotListed,
      pipInputGone: boxInputNotListed,
      ...alsoBack
    } = put;
    log.warn(
      `Recovery after an unexpected stop: ${JSON.stringify({
        slide:
          saved.slide && slideBack
            ? { presentationId: saved.slide.presentationId, slideIndex: saved.slide.slideIndex }
            : null,
        slideGone: recovery.slideGone,
        playlistItem: saved.playlist?.itemId ?? null,
        ...alsoBack,
        inputPutBack: inputName !== null,
        inputNotListed: inputNotListed !== null,
        boxInputNotListed: boxInputNotListed !== undefined,
      })}`,
    );
  }
  // The stage screens' layout (Session 55), once the Look in use is the one recovery put back, if any.
  stageLayouts.start();
  const old = startup.tooOld;
  if (old) {
    // Stopped unexpectedly too long ago (RECOVERY_MAX_AGE_MS): the notice names what was live, and
    // nothing goes on the screens.
    const slideGone = old.slide !== null && !presentations.get(old.slide.presentationId);
    recovery = {
      savedAt: old.savedAt,
      putBack: false,
      slide:
        old.slide && !slideGone
          ? {
              presentationName: presentations.get(old.slide.presentationId)?.name ?? '',
              slideNumber: old.slide.slideIndex + 1,
            }
          : null,
      slideGone,
      background: old.background !== null && old.background.kind !== 'input',
      // The picture-in-picture box (Session 50).
      pip: old.pip !== null,
      input: old.background?.kind === 'input' ? old.background.name : null,
      blackout: old.blackout,
      wallpaper: old.wallpaper,
      audio: old.audio !== null,
      messages: old.messages.length,
      stageMessage: old.stageMessage !== null,
      timers: old.timers.length,
    };
    log.warn(
      `Not putting back the show of a run that stopped unexpectedly: saved ${old.savedAt}, too long before this start (${JSON.stringify(
        {
          slide: old.slide
            ? { presentationId: old.slide.presentationId, slideIndex: old.slide.slideIndex }
            : null,
          slideGone,
          blackout: old.blackout,
        },
      )})`,
    );
  }
  // This run takes the saved file over from now on, so a later start knows how this run ended.
  liveWriter.start(engine.current);
  log.info(phaseLine(`engine ready, revision ${String(engine.rev)}${saved ? ', the show put back' : ''}`));

  // ---- deleting media (Session 26a) -------------------------------------------------
  const mediaRemoval = new MediaRemoval(db, {
    onScreens: () => mediaUpNow(engine.current),
    // What a crash now would put back (Session 57): the show saved last. The unused Trim cuts sweep keeps it.
    putBack: () => {
      const saved = liveWriter.savedState;
      return saved ? mediaUpNow(saved) : new Set<string>();
    },
  });
  // Deleted before this start, so it can no longer be undone: its files go now, but never one that
  // recovery has just put back on the screens (that one goes at the next start).
  void mediaRemoval
    .purge(mediaDir, mediaUpNow(engine.current))
    .then((gone) => {
      if (gone > 0) log.info(`Media: removed the files of ${String(gone)} media item(s) deleted before`);
    })
    .catch((error: unknown) => {
      log.warn('Media: could not remove the files of deleted media', error);
    })
    // The pictures' sharpened copies (Session 26f): any missing made, any no picture wants removed.
    .finally(() => {
      void sharpened.refresh();
      void refreshDisplayCopies();
    });
  /** After media is deleted or brought back: everything that shows media reads again. */
  const mediaRemovalChanged = () => {
    slides.invalidate();
    // A deletion undone: the slide up names its background file as missing no more (Session 52).
    engine.refreshFiles();
    engine.refreshNext();
    libraryChanged(true);
    sendToOperator(IPC.playlists.changed, { at: Date.now() });
    network?.hint('playlists');
  };
  const mediaIdsSchema = idListSchema.refine((ids) => ids.every((id) => MEDIA_ID_PATTERN.test(id)));
  handle(IPC.media.usage, (_e, ids) => {
    const parsed = mediaIdsSchema.safeParse(ids);
    return parsed.success ? mediaRemoval.usage(parsed.data) : NOT_USED;
  });
  handle(IPC.media.remove, (e, ids) => {
    const parsed = mediaIdsSchema.safeParse(ids);
    if (!fromOperator(e) || !parsed.success) return { ok: false as const, message: 'Nothing was deleted.' };
    const removed = mediaRemoval.remove(parsed.data);
    if (removed.length === 0) return { ok: false as const, message: 'That media is not in the library.' };
    log.info(`Media: deleted ${String(removed.length)} media item(s)`);
    mediaRemovalChanged();
    return { ok: true as const, ids: removed };
  });
  handle(IPC.media.restore, (e, ids) => {
    const parsed = mediaIdsSchema.safeParse(ids);
    if (!fromOperator(e) || !parsed.success)
      return { ok: false as const, message: 'Nothing was brought back.' };
    const back = mediaRemoval.restore(parsed.data);
    log.info(`Media: brought back ${String(back.length)} deleted media item(s)`);
    mediaRemovalChanged();
    return back.length > 0
      ? { ok: true as const, ids: back }
      : { ok: false as const, message: 'It can no longer be brought back: its file has gone.' };
  });
  // ---- the one right-click menu (Session 55, Part 14): usage, Rename, Show in Finder or Explorer ----------------
  const fileActions = new FileActions(db, {
    mediaDir,
    livePresentation: () => engine.current.live.presentationId,
  });
  const revealed = (path: string | null, what: string) => {
    if (path === null) return { ok: false as const, message: `Drashti has no file to show for ${what}.` };
    shell.showItemInFolder(path);
    return { ok: true as const };
  };
  /**
   * Rename… of a picture, video or sound, from the window or a phone (Session 55, Part 9): refused in words, the name
   * rule or the file no longer in the library (Session 58, X3).
   */
  const renameMediaFile = (mediaId: string, name: string) => {
    const kept = fileActions.renameMedia(mediaId, name);
    if (!kept.ok) return kept;
    mediaRemovalChanged();
    return { ok: true as const, ids: [mediaId] };
  };
  handle(IPC.media.rename, (e, mediaId, name) => {
    const id = idSchema.safeParse(mediaId);
    if (!fromOperator(e) || !id.success || !MEDIA_ID_PATTERN.test(id.data))
      return { ok: false as const, message: 'Only the operator window can rename media.' };
    return renameMediaFile(id.data, typeof name === 'string' ? name : '');
  });
  handle(IPC.media.reveal, (e, mediaId) => {
    const id = idSchema.safeParse(mediaId);
    if (!fromOperator(e) || !id.success || !MEDIA_ID_PATTERN.test(id.data))
      return { ok: false as const, message: 'Only the operator window can show a file.' };
    return revealed(fileActions.mediaFile(id.data), 'that media');
  });
  handle(IPC.library.presentationUsage, (_e, ids) => {
    const parsed = idListSchema.safeParse(ids);
    return parsed.success
      ? fileActions.presentationUsage(parsed.data)
      : { playlists: { names: [], count: 0 }, live: false };
  });
  /** Rename… of a presentation, from the window or a phone (Session 55, Part 9); refused in words as a file's. */
  const renamePresentationNamed = (presentationId: string, name: string) => {
    const kept = fileActions.renamePresentation(presentationId, name);
    if (!kept.ok) return kept;
    slides.invalidate(presentationId);
    engine.refreshNext();
    libraryChanged(true, [presentationId]);
    sendToOperator(IPC.playlists.changed, { at: Date.now() });
    network?.hint('playlists');
    return { ok: true as const, ids: [presentationId] };
  };
  handle(IPC.library.renamePresentation, (e, presentationId, name) => {
    const id = idSchema.safeParse(presentationId);
    if (!fromOperator(e) || !id.success)
      return { ok: false as const, message: 'Only the operator window can rename a presentation.' };
    return renamePresentationNamed(id.data, typeof name === 'string' ? name : '');
  });
  handle(IPC.library.revealPresentation, (e, presentationId) => {
    const id = idSchema.safeParse(presentationId);
    if (!fromOperator(e) || !id.success)
      return { ok: false as const, message: 'Only the operator window can show a file.' };
    return revealed(fileActions.presentationFile(id.data), 'that presentation: it was made in Drashti');
  });
  /** What says at the next start that this was a quit on purpose, when a deadline ends it. */
  const quitMark = () => (startStopped ? null : liveWriter.forcedMark);
  // Before every other step of will-quit: no question can refuse the quit any more, and none of them may hold it for ever.
  // It comes twice when the first waits for the stream (quit-hold.ts): one deadline for both.
  app.prependListener('will-quit', () => {
    // First, as the watch's end looks at the disk.
    lastDeadline ??= quitDeadline(quitMark(), testQuitDeadline ?? QUIT_DEADLINE_MS);
    unwatchQuit();
    const restart = restarting;
    restarting = null;
    // Never thrown on: the library still closes after it.
    try {
      restart?.sure();
    } catch (error) {
      log.error('Drashti could not write what its restart is for', error);
    }
  });
  // Only a quit on purpose is clean (not a crash): the very last step, after the library has closed.
  stops.addLast('clean-quit mark', () => {
    if (!startStopped) liveWriter.markClean();
  });

  // Automatic error reports (alpha.21): their own consent and outbox, off until the owner turns them on; only the typed
  // ids of the diagnostics files (log-who.ts) cross into them.
  const automaticReports = new ErrorReports({
    dir: join(userDataDir, 'automatic-error-reports'),
    now: Date.now,
    owner: () => isLetIn() && accessState().owner,
    letIn: isLetIn,
    onAir: () => stream?.inUse() === true || testOnAir,
    // Development and CI never contact a real receiver. Unit tests inject local services instead.
    send: (config, body, stop) =>
      packaged() ? sendErrorReport(errorReportTransport, config, body, stop) : Promise.resolve(false),
  });
  const errorAccessStore = new ErrorReportAccessStore(userDataDir);
  automaticErrorRuntime = new ErrorReportRuntime({
    now: Date.now,
    capture: (make) => {
      const kept = automaticReports.captureWith(make);
      if (kept) void automaticReports.wake();
      return kept;
    },
    identity: () => {
      if (!automaticReports.status().enabled) return null;
      const computer = behind?.client?.computer();
      const grant = behind?.service.grant();
      if (!computer || !grant) return null;
      const kept = errorAccessStore.read(0);
      if (
        kept.status !== 'ok' ||
        kept.value.computerId !== computer.id ||
        kept.value.grantId !== grant.grantId
      )
        return null;
      // The same ids a diagnostics file names (diagnosticsWho, alpha.21 logs (b)), whole, and never its names or words.
      return automaticIdentity(
        {
          computerId: computer.id,
          installId: install.id,
          grantId: grant.grantId,
          role: isLetIn() ? { mode: accessState().mode, owner: accessState().owner } : null,
          made: simpleNow() ? 'simple' : 'pro',
        },
        { version: app.getVersion(), platform: process.platform, arch: process.arch, release: osRelease() },
        kept.value.activity,
      );
    },
  });
  // Bounded production wake cadence; no tight failure loop and never while on air.
  const automaticReportTimer = setInterval(
    () => {
      void automaticReports.wake();
    },
    5 * 60 * 1000,
  );
  automaticReportTimer.unref();
  const offAutomaticAccess = onAccessChange(() => {
    if (isLetIn()) void automaticReports.wake();
    else automaticReports.cancel();
  });
  stops.add('automatic reports', () => {
    clearInterval(automaticReportTimer);
    offAutomaticAccess();
    automaticReports.dispose();
    automaticErrorRuntime = null;
  });
  if (!startup.cleanQuit) automaticErrorRuntime.crash();
  void automaticReports.wake();

  // ---- imports ----------------------------------------------------------------
  // The window's page, not just the window: at quit the page goes first (Session 20).
  const sendToOperator = <C extends EventChannel>(channel: C, payload: EventContract[C]) => {
    // Every notice in the log (alpha.21, logs (a)), its names in quotes blanked.
    if (channel === IPC.app.notice) commandLog.notice((payload as EventContract[typeof IPC.app.notice]).text);
    if (
      channel === IPC.library.changed ||
      channel === IPC.app.modeChanged ||
      channel === IPC.quickBar.changed
    )
      toolWindows?.send(channel, payload);
    const delivered = sendToPage(operatorWindow, channel, payload);
    // A failure notice the operator was given may leave an automatic report: its text is classified here, never kept.
    if (
      delivered &&
      channel === IPC.app.notice &&
      typeof payload === 'object' &&
      payload !== null &&
      'text' in payload &&
      typeof payload.text === 'string'
    )
      automaticErrorRuntime?.operatorNotice(payload.text);
  };
  /** Edit › Undo and Redo: asked in the slide editor's or the studio's window while it has the keyboard, else here. */
  const askEditing = (channel: typeof IPC.app.undo | typeof IPC.app.redo) => () => {
    sendToPage(slideEditor?.focused() ?? studio.focused() ?? operatorWindow, channel, { at: Date.now() });
  };
  /** A window went down with changes not saved: the watchdog loads it again, or it closes. */
  const lostIn = (name: string, closes = false) => {
    sendToOperator(IPC.app.notice, {
      text: `${name} stopped by itself and ${closes ? 'closed' : 'opens again'}. What was not saved in it is gone.`,
    });
  };
  // A change the library file or its drive refused: said once, not for every step of a slider.
  let unsavedSaid = { words: '', at: -Infinity };
  /** How many were refused since the start, said again or not. */
  let unsavedCount = 0;
  sayUnsaved({
    words: (error) =>
      importer?.activeRunId && isBusy(error)
        ? 'Not saved: Drashti is still adding files. Try again in a moment.'
        : unsavedWords(error, libraryFile()),
    tell: (words) => {
      unsavedCount++;
      const at = performance.now();
      if (words === unsavedSaid.words && at - unsavedSaid.at < 10_000) return;
      unsavedSaid = { words, at };
      sendToOperator(IPC.app.notice, { text: words });
    },
  });
  // A watched folder can finish its first look before the operator window subscribes.
  const importNotices = automaticImportNotices((notice) =>
    sendToPage(operatorWindow, IPC.library.automaticImportNotice, notice),
  );
  const importNotice = importNotices.publish;

  // ---- streaming -------------------------------------------------------------
  let eventsStreamWas: StreamStatus | null = null;
  // Scheduling on YouTube (x31): told how the stream stands (YouTube's state of the broadcast while on air).
  // Given once the YouTube service is made, below the stream service.
  let youtubeService: YouTubeService | undefined = undefined;
  // File › Speaker's Language is built again when the language changes (alpha.22): set once the menu is made.
  let conversionActivityChanged: (() => void) | undefined;
  let airChanged: (() => void) | undefined = undefined;
  /** A presentation, or Drashti's default, may come with another slide change now. */
  let changesMayDiffer: (() => void) | undefined = undefined;
  // Trim's background work (Session 57: finished cuts checked, accepted cuts carried on, unused cuts swept), told
  // when the stream changes.
  let trimActivityChanged: (() => void) | undefined;
  // Edit slides' PDF reading waiting for the show (Session 57): each wait's check, told when the stream changes.
  const pdfReadWaits = new Set<() => void>();
  const countStreams = streamCounter((kind) => behind?.service.count(kind));
  // A key saved with its profile in one library transaction counts once the library kept it (ytsafe27).
  const streamKeys = new StreamKeyStore(
    join(app.getPath('userData'), 'stream-keys.json'),
    safeStorage,
    noSafeStorage,
    NO_SECURE_STORAGE,
    keptBy(settings),
  );
  // The stream's page's own warm-up as it opens (Session 60, X21; the owner's answer A to Q60-1): none once a hall screen
  // here has drawn its warm-up whole at this start and the opening is over (stream/stream-warm.ts).
  const streamPageWarmUp = new StreamPageWarmUp((line) => {
    log.info(line);
  });
  // What the warm-ups made went with a GPU process that stopped (Sessions 31–36, ROB-5: Chromium starts another).
  app.on('child-process-gone', (_event, details) => {
    if (details.type === 'GPU') streamPageWarmUp.gpuGone();
  });
  // A hall screen that needed no warm-up at this start (warmed-before.ts) drew an earlier start's: as one drawn now.
  void warmedBefore.answer('hall').then((counts) => {
    if (counts) streamPageWarmUp.hallEnded({ how: 'drawn' });
  });
  stream = new StreamService({
    clockStyle: mainClockStyle,
    // No warm-up for the stream's page where Chromium draws without a graphics chip, as for the outputs (Session 58);
    // none of its own either once a hall screen here has drawn its warm-up whole at this start, the opening over
    // (Session 60, X21): what it draws with is made, and its warm-up, drawn mid-show, held the hall's frames.
    warmUpFact: (page, picture) => {
      const fact = warmUpFact(warmUps, page, 'the stream’s page');
      const none = fact.noGpu !== true && streamPageWarmUp.skips(page.webContents.id, picture);
      return none ? { warmedHere: true } : fact;
    },
    profiles: new StreamProfileRepo(db, (id) => streamKeys.has(id)),
    keys: streamKeys,
    settings,
    write: laterSetting,
    screens: screenRepo,
    // At Drashti's own priority (File > Run Ahead of Other Programs), so decoding never holds the stream's sound (P1).
    createStreamSound: () =>
      createStreamSoundWindow(
        (line) => {
          log.info(`Stream sound: ${line}`);
        },
        { priority: () => mainPriority },
      ),
    createProgram: (size) =>
      createProgramWindow(size, (line) => {
        log.info(`Stream page: ${line}`);
      }),
    sendToOperator,
    platform: process.platform,
    mediaAccess: (kind) =>
      process.platform === 'darwin' || process.platform === 'win32'
        ? systemPreferences.getMediaAccessStatus(kind)
        : 'granted',
    askMediaAccess: (kind) =>
      process.platform === 'darwin' ? systemPreferences.askForMediaAccess(kind) : Promise.resolve(true),
    fakeDevices,
    // Tests: a stream goes only to this computer (the guard every e2e run sets; Session 28).
    onlyThisComputer: testLinkGuard,
    // Tests: No sound after this many ms of quiet, not 20 s (Session 31).
    noSoundMs: swMs('DRASHTI_TEST_NO_SOUND_MS') ?? undefined,
    // Tests: a recording's part holds this many bytes, not 3.5 GB (Session 31).
    recordPartBytes: Number(sw('DRASHTI_TEST_RECORD_PART_BYTES') ?? 0) || undefined,
    // Tests: the stream worker's search for its encoder takes at least this long, as on CI's Mac (Session 55).
    encoderSearchMs: swMs('DRASHTI_TEST_ENCODER_SEARCH_MS') ?? undefined,
    recordingDrive: (folder) => onFat(folder),
    titleMarks: (marks) => {
      if (operatorWindow && !operatorWindow.isDestroyed())
        operatorWindow.setTitle(markedTitle(marks ? `Drashti — ${marks}` : 'Drashti', diagnosticsMarked()));
    },
    statusChanged: (status) => {
      health.sample('stream', 'encoder-dropped-frames', status.live.droppedFrames, 0, Date.now());
      health.sample('stream', 'reconnects', status.live.reconnects, 0, Date.now());
      slideEditor?.send(IPC.stream.changed, status);
      automaticErrorRuntime?.stream(status.live.state, status.live.message, status.live.planned === true);
      if (stream?.inUse()) automaticReports.cancel();
      else void automaticReports.wake();
      youtubeService?.streamChanged(status);
      conversionActivityChanged?.();
      airChanged?.();
      if (nothingUp(engine.current.layers) && !displayOnAir()) void refreshDisplayCopies();
      trimActivityChanged?.();
      for (const check of [...pdfReadWaits]) check();
      eventsOut.emit(streamEvents(eventsStreamWas, status));
      eventsStreamWas = status;
      // Each stream and recording started, counted for the Access List (Session 54): never what.
      countStreams(status);
      // On air or recording (or getting there): the computer stays awake for the stream too (Session 31).
      sleepGuard.setStreaming(status.live.state !== 'off' || status.recording.state !== 'off');
    },
    ffmpegPath: () =>
      findFfmpeg({
        packaged: packaged(),
        resourcesPath: process.resourcesPath,
        appPath: app.getAppPath(),
        platform: process.platform,
        arch: process.arch,
        override: sw('DRASHTI_FFMPEG'),
      }),
    spawnWorker: () =>
      spawnStreamWorker((line) => {
        log.info(`[stream worker] ${line}`);
      }),
    stateFile: join(app.getPath('userData'), 'stream-state.json'),
    notice: (text) => {
      sendToOperator(IPC.app.notice, { text });
    },
    completionWatchUrl: (profileId): string | null => {
      const link = youtube.status().links[profileId];
      return link && /^[a-zA-Z0-9_-]{1,100}$/u.test(link.broadcastId)
        ? `https://www.youtube.com/watch?v=${link.broadcastId}`
        : null;
    },
    now: Date.now,
    screensChanged: () => {
      // The stream's group was made: the live Look covers it.
      looks.groupsChanged();
      sendToOperator(IPC.screens.changed, screens.snapshot());
      slideEditor?.send(IPC.screens.changed, screens.snapshot());
    },
    programChanged: () => {
      zoomWindow?.programChanged();
      videoOutService?.programChanged();
      // A cue's pages worked out again: one gone (a crash, its cap) is no longer waited for (a22-review-x86 S1).
      engine.videoCuePageJoined('');
    },
    // The stream's sound page went (a crash, its cap, closed): the same, so a waiting cue, an automatic crossfade's
    // among them, goes at its moment and the hall with it (S1). A new page joins by its own subscription.
    soundChanged: () => {
      engine.videoCuePageJoined('');
    },
    // The stream's sound page stopped unasked (robust27 R27-4): into the crash journal and an automatic crash report,
    // as a utility process's stop is (child-process-gone above): never as Drashti quits, and killed only journalled.
    unexpectedPageExit: (role, reason, exitCode) => {
      const words = quitting ? null : childGoneWords({ type: `stream’s ${role}`, reason, exitCode });
      if (words) {
        crashJournal.add(words);
        if (reason !== 'killed') automaticErrorRuntime?.crash();
      }
    },
    log: (level, message) => {
      if (level === 'warn') log.warn(message);
      else log.info(message);
    },
  });
  const streaming: StreamService = stream;

  stops.add('stream', () => {
    streaming.close();
  });
  streamQuitWait = () => streaming.endForQuit();
  // ---- scheduling on YouTube (x31) ---------------------------------------------------------------
  // The admin's own Google project signs in, in this computer's own browser; a broadcast's key goes from Google straight
  // into the stream key store, and its sign-in into a secure file of its own (youtube-sign-in.json). Going live never
  // calls Google. Tests reach only the stand-in for Google on 127.0.0.1 (DRASHTI_TEST_GOOGLE_STANDIN, which a packaged
  // Drashti never reads), and under the tests' guard (DRASHTI_TEST_LINK_GUARD) nothing else, loudly.
  const googleStandIn = sw('DRASHTI_TEST_GOOGLE_STANDIN');
  const youtube: YouTubeService = new YouTubeService({
    secrets: new StreamKeyStore(
      join(app.getPath('userData'), 'youtube-sign-in.json'),
      safeStorage,
      noSafeStorage,
      YOUTUBE_WORDS.noStorage,
    ),
    settings,
    stream: streaming,
    call: {
      transport: electronGoogleTransport,
      onlyThisComputer: testLinkGuard,
      warn: (message) => {
        log.warn(message);
      },
    },
    endpoints: googleStandIn ? standInEndpoints(googleStandIn) : GOOGLE_ENDPOINTS,
    // The person signs in there, in the computer's own browser: Drashti never drives it.
    openBrowser: (url) => openSafeExternal(url, { loopbackOrigin: googleStandIn }),
    changed: (status) => {
      sendToOperator(IPC.youtube.changed, status);
    },
    log: (level, message) => {
      if (level === 'warn') log.warn(message);
      else log.info(message);
    },
    now: Date.now,
    clockStyle: mainClockStyle,
    // Tests: YouTube's state asked this often while on air (DRASHTI_TEST_YOUTUBE_STATE_MS), not 15, 20 and 60 s.
    stateMs: swMs('DRASHTI_TEST_YOUTUBE_STATE_MS') ?? undefined,
  });
  youtubeService = youtube;
  stops.add('youtube', () => {
    youtube.cancelSignIn();
  });
  // The stream's page, open before Chromium said how it draws, is sent its context again once it skips its warm-up
  // (Session 58, WU-1), as an output is.
  warmUps.follow(() => {
    const page = streaming.programContents();
    return page && !page.isDestroyed()
      ? [
          {
            id: page.id,
            name: 'the stream’s page',
            tell: () => {
              streaming.contextChanged();
            },
          },
        ]
      : [];
  });
  // No blurred copy is made while on air or recording (Session 55, D; Session 50's rule).
  blurOnAir = () => streaming.inUse() || testOnAir;
  displayOnAir = () => streaming.inUse() || testOnAir;
  streamDisplaySize = () => {
    const { width, height } = streaming.context();
    return { width, height };
  };
  void refreshDisplayCopies();

  // Words left out of captions (alpha.24, QA24-CAPCLEAN-1; the owner: "do not show them"): Drashti's own list (hashes
  // only), the admin's own words in the library (File › Live Captions… › Words Left Out…, Pro Mode) and, in tests
  // only, DRASHTI_TEST_CAPTION_CLEAN's placeholder words (never packaged). Every phrase heard and every caption shown.
  const cleanTestWords = packaged() ? undefined : sw('DRASHTI_TEST_CAPTION_CLEAN');
  const captionClean = new CaptionCleanService({
    repo: new CaptionCleanWordsRepo(opened.db),
    ...(cleanTestWords ? { testWords: cleanTestWords.split('|') } : {}),
    pickImport: async () => {
      if (!operatorWindow || operatorWindow.isDestroyed()) return null;
      const picked = await dialog.showOpenDialog(operatorWindow, {
        title: 'Import Words to Leave Out',
        buttonLabel: 'Import',
        properties: ['openFile'],
        filters: [{ name: 'Words (CSV)', extensions: ['csv', 'txt'] }],
      });
      return picked.canceled ? null : (picked.filePaths[0] ?? null);
    },
    pickExport: async (defaultName) => {
      if (!operatorWindow || operatorWindow.isDestroyed()) return null;
      const picked = await dialog.showSaveDialog(operatorWindow, {
        title: 'Export Words to Leave Out',
        defaultPath: defaultName,
        buttonLabel: 'Export',
        filters: [{ name: 'Words (CSV)', extensions: ['csv'] }],
      });
      return picked.canceled || !picked.filePath ? null : picked.filePath;
    },
    // The admin's list changed: a video's captions on the screens are drawn again with it.
    listChanged: () => engine.refreshVideoCaptions(),
    log,
  });
  // And a video's caption files (the owner: "Yes, clean them too"), cue by cue, where a track is read for the screens.
  registerCaptionCleanIpc({
    fromOperator: (event) => fromOperator(event) && !simpleNow(),
    service: captionClean,
  });
  cleanVideoCaptions = (track) => captionClean.track(track);
  engine.refreshVideoCaptions();
  // Show a Stream Link… (alpha.20 to alpha.25) is gone (the owner's item 5). Its local streams' folders, which alpha.25
  // emptied at each start, go here at each start so an updated computer keeps nothing of them (with none, nothing
  // happens). Its FFmpeg, if a crash left one running, is stopped with the other leftovers further on
  // (leftovers.stopLeft; system/leftovers.ts still reads 'stream-link'): a folder it still held goes at the next start.
  for (const gone of ['Stream links', 'Stream link look'])
    void fsPromises
      .rm(join(userDataDir, gone), { recursive: true, force: true, maxRetries: 3 })
      .catch(() => undefined);

  // ---- the window for Zoom (Session 48) -------------------------------------------
  const zoom = new ZoomWindow({
    watchdog,
    program: () => streaming.programFrame(),
    holdProgram: (on) => {
      streaming.hold('window for Zoom', on);
    },
    workAreas: () => {
      const controls =
        operatorWindow && !operatorWindow.isDestroyed()
          ? electronScreen.getDisplayMatching(operatorWindow.getBounds())
          : electronScreen.getPrimaryDisplay();
      return { all: electronScreen.getAllDisplays().map((d) => d.workArea), controls: controls.workArea };
    },
    placeFile: join(app.getPath('userData'), 'zoom-window.json'),
    log: (line) => {
      log.info(line);
    },
  });
  zoomWindow = zoom;
  stops.add('window for Zoom', () => {
    zoom.close();
  });

  // ---- video out (x30): the stream's picture to other software ---------------------
  // Off until someone turns it on (then kept over a restart). On, the stream's page is kept open and its own capture
  // gives each frame to the video-out process as well; frames never pass through here (src/main/video-out/).
  const videoOut = new VideoOutService({
    readSetting: () => settings.get('videoOut'),
    writeSetting: (value) => {
      settings.set('videoOut', value);
    },
    sender: () =>
      videoOutSender({
        standIn: sw('DRASHTI_TEST_VIDEO_OUT_STAND_IN') ?? null,
        platform: process.platform,
        arch: process.arch,
        packaged: packaged(),
        resourcesPath: process.resourcesPath,
        appPath: app.getAppPath(),
      }),
    holdProgram: (on) => {
      streaming.setVideoOut(on);
    },
    pairProgram: (port) => streaming.pairVideoOut(port),
    channel: videoOutChannel,
    spawnWorker: () =>
      spawnVideoOutWorker((line) => {
        log.info(`[video out] ${line}`);
      }),
    log: (level, line) => {
      if (level === 'warn') log.warn(line);
      else log.info(line);
    },
    changed: (status) => {
      sendToOperator(IPC.stream.videoOutChanged, status);
    },
    now: Date.now,
    later: (run, ms) => {
      setTimeout(run, ms).unref();
    },
  });
  videoOutService = videoOut;
  videoOut.start();
  stops.add('video out', () => {
    videoOut.close();
  });
  // The stream's lower third, while it is on air or recording in its Camera layout: a passage fits there too.
  streamLowerThird = () => {
    const { layout, capturing, groupId } = streaming.context();
    return layout === 'camera' && capturing
      ? { languages: groupLookIn(engine.snapshot().state.look, groupId).languages }
      : null;
  };
  // After an unexpected stop while on air or recording: go again (within 5 minutes) or offer to,
  // once the operator window is up (so the operator sees it happen).
  const resumeStream = () => {
    const resumed = streaming.resumeAfterStop({ cleanQuit: startup.cleanQuit });
    if (!resumed) return;
    if (startNoticeTaken) sendToOperator(IPC.app.notice, { text: resumed });
    else startNotice = startNotice ? `${startNotice}\n\n${resumed}` : resumed;
  };
  // ---- sound ----------------------------------------------------------------
  const audioOutput = new AudioOutput({
    load: () => settings.get('audioOutput'),
    save: (device) => {
      settings.set('audioOutput', device);
    },
    chosen: (device) => {
      sendToPage(audioWindow, IPC.audio.chosen, { device });
    },
    status: (status) => {
      sendToOperator(IPC.audio.status, status);
    },
    log: (message) => {
      log.info(message);
    },
  });
  const fromAudioPlayer = (event: IpcMainInvokeEvent) => event.sender.id === audioWindow?.webContents.id;

  // ---- Simple Mode ----------------------------------------------------------------
  // The mode is kept in the library's settings as it changes. Since Session 20 a start after a clean
  // quit begins in Pro Mode; after an unexpected stop Drashti comes back in the mode it was in, so the
  // operator carries on. The same answer as restart recovery's: did the last run stop unexpectedly, less
  // than RECOVERY_MAX_AGE_MS ago? A stop longer ago starts like a clean quit (Session 21). Simple Mode
  // is a way of working, never a lock (Session 54, E5: roles and PINs are gone), but with Simple access
  // (Session 55, the list's answer) it is all this computer may use: mode-keeper.ts holds it there, and
  // brings Pro Mode back by itself when Pro access comes again, if the access put it in Simple Mode.
  let mode: OperatorMode = 'pro';
  let rebuildMenu: () => void = () => undefined;
  // The Lower Thirds studio closes in Simple Mode (Session 55, Part 16): set once it is made, below. (The slide
  // editor's window stays: Simple Mode edits the slides of what its playlists hold since Session 56.) Switched by the
  // operator window or the menu, its page asks first with changes not saved (letSimpleMode, review 10); put in
  // Simple Mode by the access, it closes at once (closeStudio: whether one was open).
  let closeStudio: () => boolean = () => false;
  let letSimpleMode: () => Promise<boolean> = () => Promise.resolve(true);
  let cancelSourceEdits: () => void = () => undefined;
  let drainSourceEdits: () => Promise<void> = () => Promise.resolve();
  let cancelPdfCopies: () => void = () => undefined;
  let drainPdfCopies: () => Promise<void> = () => Promise.resolve();
  let drainKirtanExports: () => Promise<void> = () => Promise.resolve();
  // Simple Mode's playlist (Session 55, Part 18): the playlist open in Pro Mode when Drashti switched to Simple Mode, or
  // a new one when there was none; since Session 56 whichever its window opens after that (simple-playlist.ts).
  const simplePlaylist = new SimplePlaylist({
    saved: settings.get('simplePlaylist'),
    save: (id) => {
      laterSetting('simplePlaylist', id);
    },
    usable: (id) => playlists.tree().some((n) => n.id === id && !n.isFolder),
    empty: (id) => playlists.tree().find((n) => n.id === id)?.itemCount === 0,
    create: () => {
      // Never named as a playlist the operator deleted (alpha.15): "Sabha, 30 Oct 2026 (2)" after the day's own was
      // deleted, so the new, empty one is never taken for the deleted one come back after a restart.
      const id = playlists.createAtTop(freeName(playlists, simplePlaylistName(new Date()), true));
      sendToOperator(IPC.playlists.changed, { at: Date.now() });
      network?.hint('playlists');
      return id;
    },
    log: (line) => {
      log.info(line);
    },
  });
  // Simple Mode Features (alpha.22; the owner's "the features can be brought to simple mode, only 1-2 and max 3"): which
  // of Pro Mode's tools Simple Mode has, kept with the library as the mode is (Picture in Picture to begin with). Simple Mode's lock
  // and the engine read it as each request comes, so a tool turned off ends at once.
  const simpleFeatures = new SimpleFeaturesKeeper({
    saved: settings.get('simpleFeatures'),
    save: (chosen) => {
      laterSetting('simpleFeatures', chosen);
    },
    changed: (chosen) => {
      sendToOperator(IPC.app.simpleFeaturesChanged, { chosen: [...chosen] });
    },
    log: (line) => {
      log.info(line);
    },
  });
  simpleChosen = () => simpleFeatures.chosen();
  const modes = new ModeKeeper({
    saved: { mode: settings.get('operatorMode'), byAccess: settings.get('simpleByAccess') },
    recentStop: startup.recentStop,
    cleanQuit: startup.cleanQuit,
    access: () => accessState().mode,
    save: (next, byAccess) => {
      laterSetting('operatorMode', next);
      laterSetting('simpleByAccess', byAccess);
    },
    changed: (next) => {
      mode = next;
      // Its playlist first, so the window opens it as it shows Simple Mode.
      if (next === 'simple') simplePlaylist.adopt();
      rebuildMenu();
      if (next === 'simple') {
        revokeCameraSetup();
        cameras.cancelPairings();
        if (closeStudio()) sendToOperator(IPC.app.notice, { text: STUDIO_CLOSED_SIMPLE });
        closeStagePreview();
        // Picture in Picture's own window is Simple Mode's only while it is chosen for it: without it, the window's
        // button is gone there, so the window goes too. What is on the screens stays (LIVE's line takes it off).
        if (!simpleFeatures.chosen().includes('picture-in-picture')) toolWindows?.close('pip');
      }
      sendToOperator(IPC.app.modeChanged, { mode: next });
      // A phone shows only what Simple Mode allows, and opens its playlist (Session 55, Part 9): it reads the hall again.
      network?.hint('mode');
    },
    menu: () => {
      rebuildMenu();
    },
    log: (line) => {
      log.info(line);
    },
  });
  mode = modes.mode;
  // A start in Simple Mode (after an unexpected stop in it, or with Simple access): its playlist from before.
  if (mode === 'simple') simplePlaylist.keep();
  // The list's answer each check: Simple access puts this computer in Simple Mode within one check.
  onAccessChange(() => {
    modes.accessChanged();
    if (!isLetIn() || simpleAccess()) {
      cancelSourceEdits();
    }
  });
  simpleNow = () => mode === 'simple';
  /**
   * Simple Mode's open playlist and what it holds, and (Session 56) every playlist and folder as the bounds read them,
   * read as each request comes (simple-mode.ts's bounds).
   */
  const simpleScope = (): SimpleScope => {
    const one = simplePlaylist.current();
    const rows = () => (one === null ? [] : playlists.itemsOf(one));
    return {
      playlistId: one,
      playlistOf: (itemId) => playlists.playlistOf(itemId),
      holdsMedia: (mediaId) => rows().some((i) => i.kind === 'media' && i.mediaId === mediaId),
      holdsPresentation: (presentationId) =>
        rows().some((i) => i.kind === 'presentation' && i.presentationId === presentationId),
      kindOf: (id) => playlists.kindOf(id),
      listsMedia: (mediaId) => playlists.listsMedia(mediaId),
      listsPresentation: (presentationId) => playlists.listsPresentation(presentationId),
      // Session 56: Audio's tracks (its right-click Trim and Rename), and what an edit kept for Undo covers (made
      // below, before any request reaches the lock).
      inMusic: (mediaId) =>
        musicService?.view().playlists.some((p) => p.tracks.some((t) => t.mediaId === mediaId)) ?? false,
      revisionCovers: (revisionId) => revisions.covers(revisionId),
      // The chat (alpha.23): today's chat phones, which Simple Mode may remove (made below, before any request).
      isChatPhone: (id) => chat.device(id) !== null,
    };
  };
  /** Simple Mode's phone controls use every active playlist, with the same bounds as the window. */
  const simplePhones = (): SimplePhoneScope | null =>
    mode === 'simple'
      ? {
          ...simpleScope(),
          activePlaylist: (id) => playlists.activePlaylist(id),
          activeItem: (id, itemId) => playlists.activeItem(id, itemId),
          plays: (id, from) => playlists.playsPresentation(id, from),
          refusal: () => simplePhoneRefusalText(modes.simpleOnly()),
        }
      : null;
  // While it is on, every request that would change the library, screens or sound is refused here, but what Simple
  // Mode offers (Session 55, Part 18), each within its bounds.
  lockChannels(
    () => mode === 'simple',
    simpleModeRefusals(
      () => audioOutput.status,
      () => simpleRefusalText(modes.simpleOnly()),
    ),
    simpleModeBounds(simpleScope, () => simpleFeatures.chosen()),
  );
  handle(IPC.app.getMode, () => mode);
  // The playlist Simple Mode shows (Session 55, Part 18): null in Pro Mode.
  handle(IPC.app.simplePlaylist, () => (mode === 'simple' ? simplePlaylist.current() : null));
  // Edit › Simple Mode Features… (alpha.22): read in either mode; changed in Pro Mode only (Simple Mode's lock refuses
  // it before it comes here), at most three.
  handle(IPC.app.simpleFeatures, () => [...simpleFeatures.chosen()]);
  handle(IPC.app.setSimpleFeature, (e, feature, on) => {
    if (!fromOperator(e))
      return { ok: false as const, message: 'Only the operator window can choose Simple Mode’s tools.' };
    return simpleFeatures.set(feature, on);
  });
  handle(IPC.app.setMode, async (e, wanted): Promise<ModeResult> => {
    if (!fromOperator(e) || !isOperatorMode(wanted))
      return { ok: false, message: 'Only the operator window can switch the mode.' };
    // The Lower Thirds studio first: kept open (its changes not saved), Pro Mode stays (its line says so).
    if (wanted === 'simple' && mode === 'pro' && !(await letSimpleMode()))
      return { ok: false, message: STUDIO_KEPT_SIMPLE };
    return modes.request(wanted);
  });
  const switchMode = () => {
    // Either way at once (nothing to type since Session 55, Part 18); Pro Mode never with Simple access. To Simple
    // Mode, the Lower Thirds studio first (as the operator window's switch).
    if (mode !== 'pro') {
      modes.menuSwitch();
      return;
    }
    void letSimpleMode().then((go) => {
      if (go && mode === 'pro') modes.menuSwitch();
    });
  };

  // The operator's library list refreshes at most every 2 s during an import, and at once afterwards.
  let changedTimer: NodeJS.Timeout | null = null;
  let lastChanged = 0;
  // The presentations the changes name, for the phones' hint (QA24-PHONE-C): a phone reads again only those of its
  // rows. `ids` left out: the change cannot name them, so any may have changed (the phones read every row again).
  const changedPresentations = new ChangedPresentations();
  const libraryChanged = (now = false, ids?: readonly string[]) => {
    changedPresentations.add(ids);
    const send = () => {
      changedTimer = null;
      // Quitting: the library has closed (Session 23: a change during an import came 2 s later).
      if (db === null) return;
      lastChanged = Date.now();
      // Renditions are known before an imported item is first drawn as a thumbnail.
      looksChanged();
      // The presentations it names, when it can (F1, alpha.27): the window reads again only those it shows.
      const ids = changedPresentations.take();
      const changed = { at: lastChanged, what: 'presentations' as const, ...(ids ? { ids } : {}) };
      sendToOperator(IPC.library.changed, changed);
      // The slide editor's own window: its pictures, videos and sounds to choose from (Session 55, Part 17a).
      slideEditor?.send(IPC.library.changed, changed);
      // Picture in Picture's own window: its pictures and videos to put in the box (alpha.28 P8).
      toolWindows?.sendTo('pip', IPC.library.changed, changed);
      network?.hint('presentations', ids);
      // What the nodes should copy may have changed.
      wantedMedia?.invalidate();
      nodeService?.libraryChanged();
      // A sharpened picture's file may have come back, or gone (Session 26f).
      void sharpened.refresh();
      void refreshDisplayCopies();
      // A sound in an audio playlist may have been converted, found or lost.
      if (musicService) sendToOperator(IPC.music.changed, musicService.view());
      // A wallpaper's picture may have been deleted, found or lost (Session 55, Part 6).
      wallpaperService?.mediaChanged();
      changesMayDiffer?.();
    };
    if (now) {
      if (changedTimer) clearTimeout(changedTimer);
      send();
    } else {
      changedTimer ??= setTimeout(send, Math.max(0, lastChanged + 2000 - Date.now()));
    }
  };
  stops.add('library change notices', () => {
    if (changedTimer) clearTimeout(changedTimer);
    changedTimer = null;
  });
  /** Message templates or Shastra texts changed: the operator's lists of them reload at once. */
  const listChanged = (what: Exclude<LibraryChange, 'presentations'>) => {
    sendToOperator(IPC.library.changed, { at: Date.now(), what });
    network?.hint(what);
  };
  // ---- PDF, PowerPoint and Keynote as pictures (Session 15) --------------------------------------
  // The import worker asks; a hidden window of its own draws each page with pdf.js.
  const pdfPictures = new PdfPictures({
    open: createPicturesWindow,
    size: () => pictureSize(screenRepo.allScreens(), screenRepo.firstGroup('audience')),
    assetDirs: (kind) => {
      const folder = kind === 'wasmUrl' ? 'wasm' : kind === 'cMapUrl' ? 'cmaps' : 'standard_fonts';
      // The built app's copy; from the source, the package's own.
      return [
        join(rendererDir(), 'pdfjs', folder),
        join(app.getAppPath(), 'node_modules', 'pdfjs-dist', folder),
      ];
    },
    log: (message) => {
      log.info(message);
    },
    // Several pages at once (Session 56) only while nothing is up on the screens and the stream is neither on air nor
    // recording: an import never takes from the show.
    wide: () => !(streaming.inUse() || testOnAir) && nothingUp(engine.snapshot().state.layers),
  });
  const documentReaders = new SourceReaderQueue(
    sourceReader((request) => pdfPictures.readEditable(request), pptxReader(spawnPptxReaderWorker)),
  );
  const pdfGeometry = new PdfPrintGeometry();
  const pdfCopies = new PdfCopySession({
    open: createPdfCopyWindow,
    scaleFactor: (win) => electronScreen.getDisplayMatching(win.getBounds()).scaleFactor,
    assetDirs: (kind) => {
      const folder = kind === 'wasmUrl' ? 'wasm' : kind === 'cMapUrl' ? 'cmaps' : 'standard_fonts';
      return [
        join(rendererDir(), 'pdfjs', folder),
        join(app.getAppPath(), 'node_modules', 'pdfjs-dist', folder),
      ];
    },
    normalize: pdfGeometry.normalize,
    // A phone's picture leaves Main as its pixels (C6's review): their byte order on this computer.
    pixelOrder: capturedPixelOrder,
  });
  handle(IPC.pdfExport.job, (e) => pdfCopies.job(e.sender));
  handle(IPC.pdfExport.capture, (e, id, index) => pdfCopies.capture(e.sender, id, index));
  handle(IPC.pdfExport.print, (e, id, index) => pdfCopies.print(e.sender, id, index));
  handle(IPC.pdfExport.normalized, (e, id, index, pages) => pdfCopies.normalized(e.sender, id, index, pages));
  handle(IPC.pdfExport.done, (e, result) => pdfCopies.done(e.sender, result));
  handle(IPC.pdfExport.asset, (e, kind, name) => pdfCopies.asset(e.sender, kind, name));
  stops.add('PDF copies', () => {
    pdfCopies.stop();
    return pdfGeometry.stop();
  });
  let sourceOutputQuarantined = false;
  documentQuit = new SourceQuitGate({
    cancel: () => cancelSourceEdits(),
    stop: async () => {
      pdfPictures.stopEditable();
      pdfCopies.stop();
      await Promise.all([
        documentReaders.stop(),
        drainSourceEdits(),
        pdfGeometry.stop(),
        drainPdfCopies(),
        drainKirtanExports(),
      ]);
      // A bounded retainOutput fallback is not confirmation that an owned writer/process stopped: one given up on is
      // counted by givenUp, below.
      return pdfGeometry.exitConfirmed || pdfGeometry.givenUp;
    },
    // Owned readers given up on (a document reader's retainOutput; the PDF geometry worker that did not confirm its
    // exit): one given up on in a quit's own drain holds that quit, as before. One given up on before it began (while
    // editing: "Restart Drashti before…", or in a refused quit's drain) never holds a later one (O1): its job has ended,
    // so nothing of it reaches the library, its output is kept and none is admitted since. Before, every quit after it
    // was refused at once and Drashti could only be forced to quit.
    givenUp: () => Number(sourceOutputQuarantined) + Number(pdfGeometry.givenUp),
  });
  stops.add('document preparation', () => {
    pdfPictures.stopEditable();
    return documentReaders.stop();
  });
  handle(IPC.pictures.job, (e) => pdfPictures.job(e.sender));
  handle(IPC.pictures.page, (e, page) => pdfPictures.page(e.sender, page));
  handle(IPC.pictures.done, (e, done) => {
    pdfPictures.done(e.sender, done);
    return null;
  });
  handle(IPC.pictures.asset, (e, kind, name) => pdfPictures.asset(e.sender, kind, name));
  // ---- Sabha flow (alpha.23, QA23-FLOW-1/2) ---------------------------------------------------------------
  // The sabha's running order: a PDF the operator chooses in the operator window's panel, Drashti's own copy in the data
  // folder (main/sabha-flow/), its pages drawn once by the pictures window with their text layer read, and Now. The
  // operator window's only: never on a screen; a paired phone gets the same snapshot and pages through its own routes.
  // Paired phones hear of each change too (the network's 'flow' hint): set once the network is made, below.
  let flowToPhones = (): void => undefined;
  const flowStore = new SabhaFlowStore({
    dir: join(app.getPath('userData'), 'sabha-flow'),
    draw: (pdf, outDir, signal) =>
      pdfPictures.drawForFlow(pdf, outDir, SABHA_FLOW_LIMITS.maxPages, FLOW_PAGE_ROOM, signal),
    changed: (snapshot) => {
      sendToOperator(IPC.flow.changed, snapshot);
      flowToPhones();
    },
    log: (message) => {
      log.info(message);
    },
  });
  const flowLoaded = flowStore.load().catch((error: unknown) => {
    log.warn(
      `Sabha flow: the kept flow could not be read (${error instanceof Error ? error.message : 'unknown'})`,
    );
  });
  const notFlowOperator = {
    ok: false as const,
    message: 'Only the operator window can change the Sabha flow.',
  };
  handle(IPC.flow.get, async (e) => {
    await flowLoaded;
    return fromOperator(e) ? flowStore.snapshot() : { flow: null, state: null };
  });
  handle(IPC.flow.choose, async (e, dropped) => {
    if (!fromOperator(e) || !operatorWindow) return notFlowOperator;
    if (dropped !== undefined) {
      const file = droppedPdf(dropped);
      if (file === null) return { ok: false as const, message: ONLY_A_PDF };
      await flowLoaded;
      return flowStore.choose(file);
    }
    const picked = await dialog.showOpenDialog(operatorWindow, {
      title: 'Sabha flow',
      message: 'Choose the running order of the sabha, saved as a PDF.',
      buttonLabel: 'Use This PDF',
      properties: ['openFile'],
      filters: [{ name: 'PDF', extensions: ['pdf'] }],
    });
    const file = picked.canceled ? null : (picked.filePaths[0] ?? null);
    if (file === null) return null;
    await flowLoaded;
    return flowStore.choose(file);
  });
  handle(IPC.flow.remove, async (e) => {
    if (!fromOperator(e)) return null;
    await flowLoaded;
    return flowStore.remove();
  });
  handle(IPC.flow.setNow, async (e, flowId, now) => {
    if (!fromOperator(e)) return notFlowOperator;
    await flowLoaded;
    return flowStore.setNow(flowId, now);
  });
  handle(IPC.flow.edit, async (e, flowId, edit) => {
    if (!fromOperator(e)) return notFlowOperator;
    await flowLoaded;
    return flowStore.edit(flowId, edit);
  });
  handle(IPC.flow.page, async (e, flowId, page) => {
    if (!fromOperator(e)) return null;
    await flowLoaded;
    return flowStore.page(flowId, page);
  });
  // ---- the guides inside Drashti (Sessions 31–36) -------------------------------------------------
  // Read from the files beside the app, for the operator window only. Simple Mode is given the operator's
  // and the presenter's guides: the admin's and the setup day's are about setting Drashti up, Pro Mode's.
  handle(IPC.guides.list, (e) =>
    fromOperator(e)
      ? GUIDES.filter((g) => mode === 'pro' || g.simple).map((g) => ({ id: g.id, tab: g.tab }))
      : [],
  );
  // Tests (DRASHTI_TEST_GUIDES_DELAY_MS): a slow read, so a test sees Loading wait its half second.
  const guidesDelayMs = swMs('DRASHTI_TEST_GUIDES_DELAY_MS');
  handle(IPC.guides.read, async (e, raw): Promise<GuideRead> => {
    if (!fromOperator(e)) return { ok: false, message: 'Only Drashti’s own window can read the guides.' };
    if (guidesDelayMs !== null) await new Promise((resolve) => setTimeout(resolve, guidesDelayMs));
    const id = guideIdSchema.safeParse(raw);
    const guide = id.success ? GUIDES.find((g) => g.id === id.data) : undefined;
    if (!guide) return { ok: false, message: 'There is no such guide.' };
    if (mode === 'simple' && !guide.simple)
      return {
        ok: false,
        // With Simple access (Session 55) no way to Pro Mode is offered, in words either.
        message: modes.simpleOnly()
          ? 'That guide is read in Pro Mode, which this computer’s access does not include: ask the person who looks after Drashti.'
          : 'That guide is read in Pro Mode: double-click Pro Mode at the top right, or ask the admin.',
      };
    const text = guideFiles.read(guide.id);
    return text === null
      ? { ok: false, message: 'This guide is missing from Drashti’s folder: install Drashti again.' }
      : { ok: true, text, sizes: guideFiles.sizesFor(text) };
  });
  // ---- the Drashti Manual (x37, Session 60) ---------------------------------------------------------
  // Read from the files beside the app, for the operator and tracked tool windows, in either mode;
  // printed, or saved as a PDF where the person chooses, from a hidden window of its own (manual-print.ts).
  handle(IPC.manual.read, (e) =>
    fromOperator(e) || toolWindows?.isPage(e.sender)
      ? readManual(guideFiles)
      : { ok: false, message: 'Only Drashti’s own window can read the manual: open it from Help.' },
  );
  // Every printer's one test (the Manual's, a running order's, a kirtan's words'; shared/words/print-waits.ts): never while
  // the show is live (the lead's call of 20 Nov 2026): anything up, or the stream on air or recording, as Trim's and
  // the conversions' background work waits; since alpha.22 also while a video waits at Cue or goes out in a crossfade
  // (a22-review-print S1). A test can say the stream is on air.
  const printingLive = () => testOnAir || printWaits(engine.current, streaming.inUse());
  const manualPrinter = new ManualPrinter({
    files: guideFiles,
    live: printingLive,
    version: () => app.getVersion(),
    tempDir: () => app.getPath('temp'),
    suggestedFolder: () => testDownloadsDir ?? app.getPath('documents'),
    askWhere: async (suggested) => {
      if (!operatorWindow) return null;
      const picked = await dialog.showSaveDialog(operatorWindow, {
        title: 'Save the manual as a PDF',
        defaultPath: suggested,
        buttonLabel: 'Save',
        filters: [{ name: 'PDF', extensions: ['pdf'] }],
      });
      if (picked.canceled || !picked.filePath) return null;
      return picked.filePath.toLowerCase().endsWith('.pdf') ? picked.filePath : `${picked.filePath}.pdf`;
    },
  });
  const notFromOperator = {
    ok: false,
    cancelled: false,
    message: 'Only Drashti’s own window can print the manual: open it from Help.',
  } as const;
  handle(IPC.manual.print, (e) => (fromOperator(e) ? manualPrinter.print() : notFromOperator));
  handle(IPC.manual.pdf, (e) => (fromOperator(e) ? manualPrinter.pdf() : notFromOperator));
  // ---- a singers' sheet (alpha.22): Print words… and Save words as PDF… of a presentation -------------------------
  // Pro Mode's (simple-mode.ts), from the operator window only, never while the show is live (the Manual's rule), from
  // the Manual's hidden window (words-print.ts). It only reads the library.
  const wordsPrinter = new WordsPrinter({
    read: (id) => {
      const name = presentations.get(id)?.name;
      const rows = name === undefined ? null : presentations.content(id);
      return name === undefined || !rows ? null : { name, rows };
    },
    live: printingLive,
    tempDir: () => app.getPath('temp'),
    suggestedFolder: () => testDownloadsDir ?? app.getPath('documents'),
    askWhere: async (suggested) => {
      if (!operatorWindow) return null;
      const picked = await dialog.showSaveDialog(operatorWindow, {
        title: 'Save the words as a PDF',
        defaultPath: suggested,
        buttonLabel: 'Save',
        filters: [{ name: 'PDF', extensions: ['pdf'] }],
      });
      if (picked.canceled || !picked.filePath) return null;
      return picked.filePath.toLowerCase().endsWith('.pdf') ? picked.filePath : `${picked.filePath}.pdf`;
    },
  });
  const wordsNotFromOperator = {
    ok: false,
    cancelled: false,
    message: 'Only the operator window can print a presentation’s words.',
  } as const;
  handle(IPC.library.printWords, (e, presentationId) => {
    const id = idSchema.safeParse(presentationId);
    if (!fromOperator(e) || !id.success) return wordsNotFromOperator;
    return wordsPrinter.print(id.data);
  });
  handle(IPC.library.saveWordsPdf, (e, presentationId) => {
    const id = idSchema.safeParse(presentationId);
    if (!fromOperator(e) || !id.success) return wordsNotFromOperator;
    return wordsPrinter.pdf(id.data);
  });
  // ---- programs a crash left running (Session 31, ROB-3) ----------------------------------------
  // Each program Drashti starts that could outlive it is written down (src/main/system/leftovers.ts): one
  // the last run left running (the very one: id, start time and program) is stopped now, before anything
  // that could start it again or clear the files it was writing.
  const leftovers = new Leftovers({
    file: leftoversFile(userDataDir),
    log: (level, message) => {
      if (level === 'warn') log.warn(message);
      else log.info(message);
    },
  });
  leftovers.stopLeft();
  // After everything that starts one has stopped (the stops run the last made first).
  stops.add('programs written down', () => {
    leftovers.quitting();
  });
  // A deck's import cut short last time (Session 54, C review): its copies in PowerPoint's folder and its work folders.
  // Tests only (never a packaged Drashti): PowerPoint's folder is this one instead, and what the start does in it is
  // counted (globalThis.drashtiTestOfficeFolder), so a test can see a start leave it alone (Session 56).
  const testOffice = packaged() ? undefined : sw('DRASHTI_TEST_OFFICE_FOLDER');
  const officeSeen = { touched: 0, done: false };
  if (testOffice !== undefined)
    (globalThis as { drashtiTestOfficeFolder?: () => typeof officeSeen }).drashtiTestOfficeFolder = () => ({
      ...officeSeen,
    });
  void clearDeckLeftovers({
    copies: new OfficeCopies(officeCopiesFile(userDataDir)),
    ...(testOffice !== undefined ? { office: testOffice } : {}),
    touched: () => {
      officeSeen.touched++;
    },
  })
    .catch(() => 0)
    .then(() => {
      officeSeen.done = true;
    });
  // Tests only (never a packaged Drashti): imports judge media by their headers alone, as before Session 50,
  // and nothing is converted by itself, so a test can try Convert as an operator does.
  const noConvertAtImport = !packaged() && sw('DRASHTI_TEST_NO_CONVERT_AT_IMPORT') === '1';
  // Whether this computer plays HEVC video (Session 51): Chromium says once the operator window has opened, asked in
  // a page of its own (below, question 36), and each import converts HEVC by itself where it cannot; one starting
  // before the answer waits for it (15 s at most). Tests only (never a packaged Drashti): the answer given ('1' plays,
  // '0' cannot), as no test can rely on a real HEVC decoder.
  const testPlaysHevc = packaged() ? undefined : sw('DRASHTI_TEST_PLAYS_HEVC');
  const givenHevc = testPlaysHevc === '1' ? true : testPlaysHevc === '0' ? false : null;
  // Tests only (question 36): the question's answer comes this late (DRASHTI_TEST_HEVC_ANSWER_MS), as Chromium's
  // did on CI's Mac late in a run; with an answer given, that is what comes then, not known from the start.
  const hevcHoldMs = swMs('DRASHTI_TEST_HEVC_ANSWER_MS');
  const hevcTest = hevcHoldMs === null ? null : { holdMs: hevcHoldMs, given: givenHevc };
  const hevc = new HevcAnswer(hevcTest === null ? givenHevc : null);
  const imports = new ImportService({
    spawn: spawnImportWorker,
    children: {
      started: (pid, kind) => void leftovers.started(pid, kind),
      ended: (pid) => {
        leftovers.forget(pid);
      },
    },
    worker: {
      dbFile: libraryFile(),
      mediaDir,
      userDataDir,
      schemaVersion: LATEST_VERSION,
      // Tests only (never a packaged Drashti): as if no Keynote or PowerPoint were installed, or with a
      // stand-in that saves PowerPoint files as PDF (Session 26a).
      converters: packaged()
        ? true
        : sw('DRASHTI_TEST_NO_CONVERTER') === '1'
          ? false
          : sw('DRASHTI_TEST_DECK_CONVERTER') === '1'
            ? 'stand-in'
            : true,
      // Every video and sound read with the bundled FFmpeg at import (Session 50): what Drashti's player
      // cannot play is converted by itself once the import ends (onFinished, below).
      ffmpeg: noConvertAtImport
        ? null
        : findFfmpeg({
            packaged: packaged(),
            resourcesPath: process.resourcesPath,
            appPath: app.getAppPath(),
            platform: process.platform,
            arch: process.arch,
            override: sw('DRASHTI_FFMPEG'),
          }),
      // Tests only (never a packaged Drashti; Session 56's timing check): the stand-in's movie this many lines high, as
      // PowerPoint's own is (1080), and only these apps for a deck (DRASHTI_TEST_DECK_APPS=keynote: Keynote's times).
      standInLines: packaged() ? null : swMs('DRASHTI_TEST_DECK_BAKER_LINES'),
      deckApps: packaged() ? null : deckAppsOf(sw('DRASHTI_TEST_DECK_APPS')),
      // Tests only (never a packaged Drashti; Session 56): the stand-in holds its movie until this file is there, so a
      // test sees a deck's slides preparing.
      standInHold: packaged() ? null : (sw('DRASHTI_TEST_DECK_BAKER_HOLD') ?? null),
    },
    drawPdf: (pdf, outDir, signal, readPageText) => pdfPictures.draw(pdf, outDir, signal, readPageText),
    // alpha.28 (the owner: "any time ppt or pdf opens, no other apps should open"): a .ppt or a .key on a Mac drawn by
    // macOS's Quick Look, its page shown in a window with no script, PowerPoint and Keynote never opened.
    ...(process.platform === 'darwin'
      ? {
          quickLookPictures: (file: string, outDir: string, signal: AbortSignal) =>
            quickLookPictures(
              file,
              outDir,
              {
                drawPdf: (pdf, out) => pdfPictures.draw(pdf, out, signal),
                drawSlides: drawQuickLookSlides,
                canvas: pictureSize(screenRepo.allScreens(), screenRepo.firstGroup('audience')),
              },
              signal,
            ),
        }
      : {}),
    prepareDisplay: (candidate, signal) => displayCopies.prepare(candidate, signal),
    // A deck with its animations where this computer's setting says so (Session 54, C2 and its review). Tests only
    // (never a packaged Drashti): a stand-in makes its movie, or (with the stand-ins or no converter above) no
    // deck's movie is made, as on a computer with no app for it.
    baker: () =>
      packaged()
        ? deckAnimations
        : sw('DRASHTI_TEST_DECK_BAKER') === '1'
          ? 'stand-in'
          : sw('DRASHTI_TEST_NO_CONVERTER') === '1' || sw('DRASHTI_TEST_DECK_CONVERTER') === '1'
            ? false
            : deckAnimations,
    // No deck's movie is made while the stream is on air or recording (Session 54, C2; Session 50's rule).
    onAir: () => streaming.inUse() || testOnAir,
    playsHevc: () => hevc.wait(),
    // HEVC's other kinds, as the window said with its answer (Session 60, x36), read as the import starts.
    hevcKinds: () => hevc.kinds,
    // Each import starts only once no transition runs on the screens (alpha.21, Q60-60 A).
    quiet: () => importQuiet?.() ?? Promise.resolve(),
    transitionsEndAt: () => importTransitionsEnd?.() ?? null,
    // While an import runs, its own connection copies the WAL into the library file, never a write of Main's (Session
    // 58: such a write copied the import's pages and waited for the disk on the main thread).
    running: leaveCopyingToImports(libraryDb),
    onProgress: (progress) => {
      sendToOperator(IPC.library.importProgress, progress);
    },
    onWrote: (wrote) => {
      perfWatch?.note('import wrote a presentation');
      if (wrote.replaced) {
        slides.invalidate(wrote.presentationId);
        // Up next names its new slides at once: Next already puts them up, long before the whole import is over. What is
        // up stays as it is: nobody pressed anything.
        engine.refreshAfterImport(wrote.presentationId);
      }
      // It names the presentation it wrote (F1, alpha.27), unless it changed media others show (wroteNames).
      libraryChanged(false, wroteNames(wrote));
    },
    // Points an import gave a file (Session 54): what is up playing it moves to them at once, as for points saved
    // while it plays (Markers), never only once it goes up again.
    onMarked: (mediaIds) => {
      for (const mediaId of mediaIds) engine.refreshMarkers(mediaId);
    },
    onAutoMarked: (mediaIds) => engine.holdPoints(mediaIds),
    onRecovered: (mediaIds) => {
      void verifiedRecoveredMedia(libraryDb, mediaDir, mediaIds)
        .then((ids) => {
          if (quitting || !libraryDb.open || ids.length === 0) return;
          stageLayouts.mediaReady(ids);
          for (const mediaId of ids)
            for (const win of BrowserWindow.getAllWindows())
              if (!win.isDestroyed()) sendToPage(win, IPC.output.mediaReady, { mediaId, kind: 'repair' });
        })
        .catch(() => {
          log.warn('Recovered stage media could not be revalidated.');
        });
    },
    onFinished: (run, names) => {
      // An import can change what comes next (a replaced presentation, a filled playlist). It can also find a file
      // the library was missing (Find missing media…, or the same file imported again): the slides are read again,
      // so one whose background it is puts it up from now on (Session 52: while it is missing, the background stays
      // as it was), and the slide up names it as missing no more.
      slides.invalidate();
      engine.refreshVideoCaptions();
      engine.refreshFiles();
      engine.refreshNext();
      // Each presentation it wrote was named as it came (onWrote): its end names none, unless media others show changed
      // after its last write (F6, alpha.27: finishNames).
      libraryChanged(true, names);
      // It may have loaded a book (or loaded one again): its passages in playlists are there now, so the playlists
      // are read again, in the window and on the phones (alpha.15, the owner's answer of 4 Nov 2026).
      listChanged('shastra');
      // Its report is read once here: of an import of thousands of files, each reading holds this process a while.
      const report = run ? importRepo.report(run.id) : null;
      const items = report?.items ?? [];
      if (loadedBooks(report)) {
        sendToOperator(IPC.playlists.changed, { at: Date.now() });
        network?.hint('playlists');
      }
      // Or a calendar.
      calendarService?.refresh();
      // What it found Drashti's player cannot play is converted by itself (Session 50): one file at a time,
      // a moment after the import, never while the stream is on air or recording.
      if (run) conversions.convertImported(report);
      // The media it brought in are checked for a lighter playing copy now, not at the idle scan's next minute.
      if (items.some((item) => item.target?.kind === 'media')) proxiesNoticed();
      // The photos it brought in have their blurred copies made now, one at a time (Session 55, D).
      if (run)
        blurred.want(
          items.flatMap((item) =>
            item.target?.kind === 'media' && fillsWithBlur(item.target.id, media.look(item.target.id))
              ? [item.target.id]
              : [],
          ),
        );
      // Each import, counted for the Access List (Session 54): never what.
      if (run) {
        behind?.service.count('imports');
        automaticErrorRuntime?.event('import-completed');
      }
      // Its videos and sounds measured a moment later (Session 55, Part 7); a From a Link… import's videos trimmed past
      // their black and silence too. Bytes it brought back may be new: every file's sound is read from the library again.
      if (run) {
        soundKnown.clear();
        // By the files' own paths, known before the import began (its run's id comes to the link service after this).
        const media = (fromLink: boolean) =>
          items.flatMap((i) =>
            i.target?.kind === 'media' && linkPaths.has(i.sourcePath) === fromLink ? [i.target.id] : [],
          );
        soundPass.imported(media(false), false);
        soundPass.imported(media(true), true);
        for (const i of items) linkPaths.delete(i.sourcePath);
      }
    },
    failRun: (runId, paths, message) => {
      importRepo.failRun(runId, paths, message);
    },
    log: (level, message) => {
      if (level === 'warn') log.warn(message);
      else log.info(message);
    },
    // Keynote or PowerPoint put a message in front of the operator: the keys come back here.
    refocus: () => {
      if (!operatorWindow || operatorWindow.isDestroyed()) return;
      app.focus({ steal: true });
      operatorWindow.focus();
    },
  });
  importer = imports;
  importDisplayHeld = (waiting) => {
    imports.displayHeld(waiting);
  };
  stops.add('imports', () => {
    imports.stop();
  });
  // An operator's edit during an import (Session 16) waits for the import to give way between files, and while another
  // program holds the library (alpha.31), its turn: never in SQLite, where every slide change would wait with it.
  // Starting and stopping video recording had the same wait before Simple Mode gained Record.
  const edits = new Set<string>([
    ...SIMPLE_MODE_LOCKED,
    ...SIMPLE_MODE_BOUNDED.keys(),
    IPC.stream.startRecording,
    IPC.stream.stopRecording,
  ]);
  edits.add(IPC.playlists.setPlayOptions);
  for (const c of [IPC.library.importPaths, IPC.library.pickImportPaths, IPC.library.relinkMedia])
    edits.delete(c);
  // The slide editor's picture import joins the same queue, as does a lower third's logo (alpha.28).
  edits.delete(IPC.slideEditor.addPicture);
  edits.delete(IPC.library.keepBackground);
  edits.delete(IPC.lowerThirds.pickLogo);
  // Its file reads and queued import finish before playlistFileWrite takes the library’s write lock.
  edits.delete(IPC.playlists.importM3u);
  // Export reads the library and writes only the chosen file; no library write lock spans its dialog.
  edits.delete(IPC.playlists.exportM3u);
  // A running order only reads the library (alpha.22): copied, printed or saved where the person chooses.
  edits.delete(IPC.playlists.copyRunningOrder);
  edits.delete(IPC.playlists.printRunningOrder);
  edits.delete(IPC.playlists.saveRunningOrderPdf);
  // So do Print words… and Save words as PDF… (a singers' sheet, alpha.22).
  edits.delete(IPC.library.printWords);
  edits.delete(IPC.library.saveWordsPdf);
  // These wait for the write lock themselves, after the file dialog and background reading have ended.
  edits.delete(IPC.videoCaptions.add);
  edits.delete(IPC.videoCaptions.select);
  // On the hall's screens, a dialog, a stop, or a list that is not in the library: nothing to wait for.
  for (const c of [
    IPC.lowerThirds.show,
    IPC.lowerThirds.hide,
    IPC.wallpapers.pickFiles,
    IPC.media.stopSave,
    IPC.media.stopClipExport,
    IPC.media.stopCombine,
    IPC.links.stop,
    IPC.chat.clear,
    IPC.chat.delete,
    IPC.youtube.endBroadcast,
    ...ACCESS_LIST_EDITS,
  ])
    edits.delete(c);
  // The Screens dialog's own two that Simple Mode does not lock.
  edits.add(IPC.screens.widePicture);
  edits.add(IPC.screens.separatePictures);
  /** Heard at once, whatever another program does with the library: an import gives way within a moment. */
  const onAirNow = new Set<string>([
    IPC.stream.setLayout,
    IPC.chat.remove,
    IPC.chat.removeChatPhones,
    IPC.stream.goLive,
    IPC.stream.end,
    IPC.stream.stopWaiting,
    IPC.stream.startRecording,
    IPC.stream.stopRecording,
  ]);
  setGiveWay((channel) => {
    if (!edits.has(channel)) return null;
    const importing = imports.activeRunId !== null;
    if (!importing && (onAirNow.has(channel) || !requestLogged(channel))) return null;
    // Usually the lock is free (the import holds it only while it writes a group): go at once.
    const turn = libraryTurns.turn();
    if (!turn) {
      if (importing) imports.wayStats.free++;
      return null;
    }
    // Taken: ask the import to give way, and go the moment the lock is free (its group's own commit may come first).
    const way = imports.giveWay();
    return turn.then(() => way.done);
  });

  // What holds a save the operator asked for (alpha.22, the owner's "Trim on a row"; shared/library/save-waits.ts): a row's
  // Trim, Edit Video's Save and Export clip… wait only while a video or a sound plays, the stream is on air (the tests'
  // hook too) or a recording goes on, never for a still slide, a picture or the Wallpaper up; in the operator's words.
  // A video or a sound that does not go round no longer holds them once it has played to its end (alpha.23), by the
  // engine's clock (Date.now, as the engine's own).
  const saveWaits = (): string | null =>
    saveWaitsFor(
      engine.current,
      {
        onAir: testOnAir || streaming.wanted().live,
        recording: streaming.wanted().recording,
      },
      Date.now(),
    );
  const saveIdle = () => saveWaits() === null;
  // ---- converting media Drashti cannot play -----------------------------------------
  const conversions = new ConvertService({
    prepareDisplay: (candidate, signal) => displayCopies.prepare(candidate, signal),
    db: libraryDb,
    mediaDir,
    // Every video and sound FFmpeg never read, read once at idle moments (alpha.20, "Plays anything"); not in a test
    // that judges files by their headers alone, as before Session 50.
    reread: !noConvertAtImport,
    children: {
      started: (pid, partFile) => void leftovers.started(pid, 'conversion', { partFile }),
      ended: (pid) => {
        leftovers.forget(pid);
      },
    },
    ffmpegPath: () =>
      findFfmpeg({
        packaged: packaged(),
        resourcesPath: process.resourcesPath,
        appPath: app.getAppPath(),
        platform: process.platform,
        arch: process.arch,
        override: sw('DRASHTI_FFMPEG'),
      }),
    // A test can say the stream is on air (DRASHTI_TEST_ON_AIR_HOOK; Session 50: conversions at import wait).
    busy: () =>
      streaming.inUse() || testOnAir
        ? 'Waits while the stream is on air or recording, then carries on by itself.'
        : null,
    showBusy: (butMusic = false) =>
      !(butMusic ? nothingUpButMusic : nothingUp)(engine.current.layers) || stageMediaHolds(engine.current),
    saveBusy: saveWaits,
    gently: () => (strain?.held() ?? false) || powerMonitor.getSystemIdleTime() < HAND_AWAY_S,
    freeBytes: diskFreeBytes,
    changed: (jobs) => {
      sendToOperator(IPC.media.conversionsChanged, jobs);
    },
    libraryChanged: () => {
      // What is on the screens keeps playing the original; slides read from now on use the copy. Every presentation's
      // slides are read again (Session 52: not only those it moved), as a copy whose bytes were deleted from the
      // library before brings that file back for every slide that names it, no longer missing (the slide up too).
      slides.invalidate();
      engine.refreshFiles();
      engine.refreshNext();
      libraryChanged(true);
      sendToOperator(IPC.playlists.changed, { at: Date.now() });
      network?.hint('playlists');
      // A copy published (or an original back from an undo) is checked for a lighter playing copy now.
      proxiesNoticed();
    },
    log: (level, message) => {
      if (level === 'warn') log.warn(message);
      else log.info(message);
    },
    // The conversions not finished, kept with the library's settings (Session 51): those waiting or going on when
    // Drashti quits or stops start again by themselves at its next start (resumeWaiting, below).
    kept: {
      load: () => settings.get('conversionsWaiting'),
      save: (mediaIds) => {
        laterSetting('conversionsWaiting', mediaIds);
      },
    },
  });
  const videoAnalysis = new VideoAnalysisService({ mediaDir, row: (id) => media.about(id), conversions });
  const analysisResume = setTimeout(() => videoAnalysis.resume(), AFTER_START_MS);
  stops.add('video analysis', () => {
    clearTimeout(analysisResume);
    videoAnalysis.close();
  });
  handle(IPC.media.videoAnalysis, (e, mediaId, audioStream, retry) =>
    fromOperator(e) &&
    typeof mediaId === 'string' &&
    MEDIA_ID_PATTERN.test(mediaId) &&
    (typeof audioStream === 'number' || audioStream === null) &&
    typeof retry === 'boolean'
      ? videoAnalysis.get(mediaId, audioStream, retry)
      : { ok: false as const, message: 'Open the video in the operator window, then try again.' },
  );
  // A deck's source preparation going (registerSlidesIpc, below): set once it exists.
  let sourcePreparing = (): boolean => false;
  const videoCopies = registerVideoCopies({
    // No unlisted copy is removed while an import or a deck's preparation goes (a22-review-combine2 R-S1).
    importing: () => imports.busy || sourcePreparing(),
    editedExport: (request) =>
      editedClipSource(request, {
        mediaDir,
        sourceId: (id) => videoEdits.sourceId(id),
        row: (id) => media.about(id),
        read: (id) => videoEdits.read(id),
        plan: editPlan,
      }),
    sourceId: (id) => videoEdits.sourceId(id),
    videoEdit: (id) => videoEdits.read(id),
    db: libraryDb,
    media,
    mediaDir,
    conversions,
    fromOperator,
    proMode: () => mode === 'pro',
    idle: () => !streaming.inUse() && !testOnAir && nothingUp(engine.current.layers),
    // Export clip… (and Also add the clip to Media) is a save the operator asked for (alpha.22).
    saveIdle,
    gpuStatus,
    // Tests only (never a packaged Drashti; tests/e2e/video-edit/video-copies.spec.ts): DRASHTI_TEST_DECODE_HARDWARE=none.
    testComputer: copiesTestComputer(packaged(), sw),
    freeBytes: diskFreeBytes,
    pickDest: async (name, container) => {
      if (!operatorWindow || operatorWindow.isDestroyed()) return null;
      const picked = await dialog.showSaveDialog(operatorWindow, {
        title: 'Export video clip',
        defaultPath: name,
        buttonLabel: 'Export',
        filters: [{ name: container === 'mp4' ? 'MP4 video' : 'WebM video', extensions: [container] }],
      });
      return picked.canceled ? null : picked.filePath;
    },
    showFile: (path) => shell.showItemInFolder(path),
    libraryChanged: () => libraryChanged(true),
    // Combine videos…' Also save a copy to a file: Export…'s own save dialog (media:export-file, below).
    exportDialog: async (name) => {
      if (!operatorWindow || operatorWindow.isDestroyed()) return null;
      const picked = await dialog.showSaveDialog(operatorWindow, {
        title: 'Export video',
        defaultPath: join(testDownloadsDir ?? app.getPath('downloads'), name),
        buttonLabel: 'Export',
      });
      return picked.canceled || !picked.filePath ? null : picked.filePath;
    },
    // Combine videos… from the open playlist (combine27): the new video into that playlist too, read again in Main's own
    // playlists; in a smart playlist, its file into the followed folder. The window hears of it as of any playlist
    // change. smartFolders and playlistsChanged are made further down; a combine finishes long after.
    combineInto: {
      playlists,
      smart: {
        folder: (playlistId, nearItemId) => smartFolders.combineFolder(playlistId, nearItemId),
        kept: (playlistId, file, itemId) => smartFolders.kept(playlistId, file, itemId),
      },
      changed: () => {
        playlistsChanged();
      },
      log: (line) => log.info(line),
    },
  });
  proxySourceOf = (id) => videoCopies.proxies.sourceOf(id);
  proxyReadyFor = (id) => videoCopies.proxies.readyFor(id);
  proxiesNoticed = () => {
    videoCopies.proxies.noticed();
  };
  stops.add('video copies', () => videoCopies.close());
  const editedCopies = new EditService({
    repo: videoEdits,
    mediaDir,
    source: (id) => {
      const row = media.kindAndFile(id);
      const named = media.kindAndName(id);
      return row?.kind === 'video' && !row.missing && named
        ? { path: join(mediaDir, row.path), name: named.name }
        : null;
    },
    idle: saveIdle,
    conversions,
    register: (file, info, name, signal) =>
      registerEditedFile({
        db: libraryDb,
        mediaDir,
        file,
        info,
        name,
        signal,
        idle: saveIdle,
        freeBytes: diskFreeBytes,
        write: sourceWrite(libraryDb, () => imports.giveWay()),
      }),
    changed: (edit) => {
      sendToOperator(IPC.media.videoEditChanged, edit);
      libraryChanged(true);
    },
    write: sourceWrite(libraryDb, () => imports.giveWay()),
  });
  stops.add('video edits', () => editedCopies.close());
  conversionActivityChanged = () => conversions.activityChanged();
  let displayWasIdle = nothingUp(engine.current.layers) && !displayOnAir();
  const offDisplayActivity = engine.onChange(() => {
    const idle = nothingUp(engine.current.layers) && !displayOnAir();
    if (idle && !displayWasIdle) void refreshDisplayCopies();
    displayWasIdle = idle;
  });
  stops.add('display activity', offDisplayActivity);
  const offConversionActivity = engine.onChange((state) => {
    if (conversionsLookAt(state)) conversions.activityChanged();
  });
  stops.add('conversions', () => {
    conversionActivityChanged = undefined;
    offConversionActivity();
    conversions.close();
  });
  // ---- Drashti's own sound with everything else (Session 55, Part 7; main/sound/, shared/video-and-sound/sound.ts) ----------------
  // Each video's and sound's loudness and length read once in the background (an import's first, the library's a
  // while after the start), and a From a Link… video's points set past its black and silence (never on air).
  /** The files a From a Link… download gave the import, by path, until the import has read them. */
  const linkPaths = new Set<string>();
  const soundView = () => ({ stepsAside, evenOff: soundRepo.evenOff() });
  // Tests only (never a packaged Drashti): the library's files measured sooner after the start, or not at all ('off').
  const testSoundPass = packaged() ? undefined : sw('DRASHTI_TEST_SOUND_PASS');
  const soundPass = new SoundPass({
    repo: soundRepo,
    mediaDir,
    ffmpegPath: () =>
      testSoundPass === 'off'
        ? null
        : findFfmpeg({
            packaged: packaged(),
            resourcesPath: process.resourcesPath,
            appPath: app.getAppPath(),
            platform: process.platform,
            arch: process.arch,
            override: sw('DRASHTI_FFMPEG'),
          }),
    busy: () => (streaming.inUse() || testOnAir ? 'the stream is on air or recording' : null),
    write: (key, run) => {
      later.write(key, run);
    },
    measured: (mediaId, lengthMs) => {
      soundKnown.delete(mediaId);
      engine.refreshSound();
      // Its length known now (P3): what plays it says its time left.
      if (lengthMs !== null) engine.learnLength(mediaId, lengthMs);
    },
    keepPoints: (mediaId, points) => {
      const was = media.markersOf(mediaId) ?? NO_MARKERS;
      if (was.startMs !== null || was.endMs !== null) return false;
      if (!media.setMarkers(mediaId, { ...was, startMs: points.startMs, endMs: points.endMs })) return false;
      engine.refreshMarkers(mediaId);
      return true;
    },
    log: (level, message) => {
      if (level === 'warn') log.warn(message);
      else log.info(message);
    },
    ...(testSoundPass !== undefined && /^\d+$/u.test(testSoundPass)
      ? { afterStartMs: Number(testSoundPass) }
      : {}),
  });
  stops.add('sound pass', () => {
    soundPass.close();
  });
  soundPass.startLibrary();
  handle(IPC.sound.view, () => soundView());
  /** A video's or sound's loudness as measured, and its own switch (the Even loudness notice, the tests). */
  const loudnessSettings = editedSoundSettings(soundRepo, (id) => editedPlaying.sourceId(id));
  const fileSound = (mediaId: string) => {
    const known = loudnessSettings.read(mediaId);
    if (!known) return null;
    const loudness = known.loudness;
    return {
      even: known.even,
      measured: loudness !== null,
      lufs: loudness?.lufs ?? null,
      gainDb: loudness && known.even ? evenGainDb(loudness) : 0,
    };
  };
  handle(IPC.sound.file, (_e, mediaId) =>
    typeof mediaId === 'string' && MEDIA_ID_PATTERN.test(mediaId) ? fileSound(mediaId) : null,
  );
  const setMusicStepsAside = (on: boolean) => {
    stepsAside = on;
    laterSetting('music.stepsAside', on);
    engine.refreshSound();
    log.info(`Sound: the music ${on ? 'steps aside' : 'no longer steps aside'} under a video with sound`);
    const view = soundView();
    sendToOperator(IPC.sound.changed, view);
    network?.hint('music');
    return { ok: true as const, view };
  };
  handle(IPC.sound.setStepsAside, (e, on) =>
    fromOperator(e) && typeof on === 'boolean'
      ? setMusicStepsAside(on)
      : { ok: false as const, message: 'Only the operator window can change Audio’s switches.' },
  );
  // The operator's Audio and Video levels and mutes (X33): every sound plays at them at once, in the hall and the stream.
  /** A level is said in the log once it has stayed put a moment (a drag sends several a second). */
  let levelLogged: ReturnType<typeof setTimeout> | null = null;
  const levelsChanged = (result: SoundLevelsResult, what: string | null): SoundLevelsResult => {
    if (!result.ok) return result;
    engine.refreshSound();
    if (what !== null) log.info(`Sound: ${what}`);
    else {
      if (levelLogged) clearTimeout(levelLogged);
      levelLogged = setTimeout(() => {
        levelLogged = null;
        const { audio, video } = soundLevels.levels();
        log.info(
          `Sound: Audio at ${String(Math.round(audio.level * 100))} %, Video at ${String(Math.round(video.level * 100))} %`,
        );
      }, 1000);
    }
    return result;
  };
  stops.add('sound levels log', () => {
    if (levelLogged) clearTimeout(levelLogged);
  });
  const levelsRefused = {
    ok: false as const,
    message: 'Only the operator window can change the sound’s levels.',
  };
  handle(IPC.sound.setLevel, (e, kind, level) =>
    fromOperator(e) ? levelsChanged(soundLevels.setLevel(kind, level), null) : levelsRefused,
  );
  handle(IPC.sound.setMuted, (e, kind, muted) =>
    fromOperator(e)
      ? levelsChanged(
          soundLevels.setMuted(kind, muted),
          `${kind === 'video' ? 'Video' : 'Audio'} ${muted === true ? 'muted' : 'sound on again'}`,
        )
      : levelsRefused,
  );
  handle(IPC.sound.setEven, (e, mediaId, on) => {
    if (
      !fromOperator(e) ||
      typeof mediaId !== 'string' ||
      !MEDIA_ID_PATTERN.test(mediaId) ||
      typeof on !== 'boolean'
    )
      return { ok: false as const, message: 'Only the operator window can change a file’s loudness.' };
    const changed = loudnessSettings.set(mediaId, on);
    if (!changed.ok)
      return { ok: false as const, message: 'Even loudness is for a video or a sound in the library.' };
    soundKnown.delete(changed.sourceId);
    engine.refreshSound();
    sendToOperator(IPC.sound.changed, soundView());
    log.info(`Sound: a file plays ${on ? 'at the even loudness' : 'as it is'}`);
    const now = fileSound(mediaId);
    return now
      ? { ok: true as const, ...now }
      : { ok: false as const, message: 'That file is not in the library.' };
  });
  handle(IPC.sound.trimEdges, async (e, mediaId) => {
    if (!fromOperator(e) || typeof mediaId !== 'string' || !MEDIA_ID_PATTERN.test(mediaId))
      return { ok: false as const, message: 'Only the operator window can trim a video.' };
    const found = await soundPass.edgesNow(mediaId);
    if (!found.ok) return found;
    if (!found.points) {
      const was = media.markersOf(mediaId) ?? NO_MARKERS;
      return { ok: true as const, points: null, before: { startMs: was.startMs, endMs: was.endMs } };
    }
    const before = trimmedVideos.setSoundEdges(mediaId, found.points);
    if (!before)
      return { ok: false as const, message: 'Only a video in the library has black and silence to trim.' };
    engine.refreshMarkers(mediaId);
    log.info('Sound: a video’s start and end points were set past its black and silence');
    return { ok: true as const, points: found.points, before };
  });
  handle(IPC.media.convert, (e, ids) =>
    fromOperator(e)
      ? conversions.convert(ids)
      : { ok: false as const, message: 'Only the operator window can convert.' },
  );
  handle(IPC.media.retryConversion, (e, id) =>
    fromOperator(e)
      ? conversions.retryImported(id)
      : { ok: false as const, message: 'Only the operator window can retry a conversion.' },
  );
  handle(IPC.media.cancelLinkConversion, (e, id) =>
    fromOperator(e)
      ? conversions.cancelLinkConversion(id)
      : { ok: false as const, message: 'Only the operator window can stop a link conversion.' },
  );
  handle(IPC.media.cancelConversion, (e, id) =>
    fromOperator(e)
      ? conversions.cancel(id)
      : { ok: false as const, message: 'Only the operator window can convert.' },
  );
  handle(IPC.media.conversions, () => conversions.list());
  // Whether this computer plays HEVC video, once known (question 36: told again when it comes, below).
  handle(IPC.media.playsHevc, () => hevc.now);
  handle(IPC.media.undoConversion, (e, id) =>
    fromOperator(e)
      ? conversions.undo(id)
      : { ok: false as const, message: 'Only the operator window can convert.' },
  );
  // ---- Save as MP4… (Session 26e): a video's part copied as it is, run as converting is ----
  const saveFfmpeg = () =>
    findFfmpeg({
      packaged: packaged(),
      resourcesPath: process.resourcesPath,
      appPath: app.getAppPath(),
      platform: process.platform,
      arch: process.arch,
      override: sw('DRASHTI_FFMPEG'),
    });
  const saves = new TrimSaves({
    video: (mediaId) => {
      const row = media.kindAndFile(mediaId);
      const named = media.kindAndName(mediaId);
      return row?.kind === 'video' && !row.missing && named
        ? { path: join(mediaDir, row.path), name: named.name }
        : null;
    },
    media: async (mediaId) => {
      const row = media.kindAndFile(mediaId);
      const named = media.kindAndName(mediaId);
      if (!row || (row.kind !== 'video' && row.kind !== 'audio') || row.missing || !named) return null;
      if (row.kind === 'video') return { kind: row.kind, path: join(mediaDir, row.path), name: named.name };
      try {
        const [root, file] = await Promise.all([
          fsPromises.realpath(mediaDir),
          fsPromises.realpath(join(mediaDir, row.path)),
        ]);
        const current = media.kindAndFile(mediaId);
        return isInside(root, file) &&
          current?.kind === row.kind &&
          current.path === row.path &&
          !current.missing
          ? { kind: row.kind, path: file, name: named.name }
          : null;
      } catch {
        return null;
      }
    },
    audioCurrent: (mediaId, path) => {
      const row = media.kindAndFile(mediaId);
      if (row?.kind !== 'audio' || row.missing) return false;
      try {
        const root = realpathSync.native(mediaDir),
          file = realpathSync.native(join(root, row.path));
        return file === path && isInside(root, file);
      } catch {
        return false;
      }
    },
    ffmpegPath: () => saveFfmpeg(),
    readInfo: async (file) => {
      const ffmpeg = saveFfmpeg();
      return ffmpeg ? readInfo(ffmpeg, file) : { durationMs: null, video: null, audio: null };
    },
    pickDest: async (defaultName, kind) => {
      if (!operatorWindow) return null;
      const folderSetting = kind === 'audio' ? 'trim.audioFolder' : 'trim.folder';
      const last = settings.get(folderSetting);
      const folder =
        typeof last === 'string' && isAbsolute(last)
          ? last
          : (testDownloadsDir ?? app.getPath(kind === 'audio' ? 'music' : 'videos'));
      const picked = await dialog.showSaveDialog(operatorWindow, {
        title: kind === 'audio' ? 'Save as M4A' : 'Save as MP4',
        defaultPath: join(folder, defaultName),
        buttonLabel: 'Save',
        filters:
          kind === 'audio'
            ? [{ name: 'M4A audio', extensions: ['m4a'] }]
            : [{ name: 'MP4 video', extensions: ['mp4'] }],
      });
      if (picked.canceled || !picked.filePath) return null;
      const extension = kind === 'audio' ? '.m4a' : '.mp4';
      const path = picked.filePath.toLowerCase().endsWith(extension)
        ? picked.filePath
        : `${picked.filePath}${extension}`;
      settings.set(folderSetting, dirname(path));
      return path;
    },
    saveCopy: (source, dest, info, copy) => conversions.saveCopy(source, dest, info, copy),
    cancelFile: (id) => conversions.cancelFile(id),
    importFile: async (path) => (await imports.start([path], {})).ok,
    changed: (jobs) => {
      sendToOperator(IPC.media.savesChanged, jobs);
    },
    log: (level, message) => {
      if (level === 'warn') log.warn(message);
      else log.info(message);
    },
    readRate: !packaged() && sw('DRASHTI_TEST_SAVE_READRATE') === '1',
  });
  // Trim's background work waits for a quiet moment (Q57-7): nothing up on LIVE, no stream on air or recording.
  const trimWorkQuiet = () =>
    !quitStarted && !streaming.inUse() && !testOnAir && nothingUp(engine.current.layers);
  // Trim's records (FT-4): the cuts accepted and waiting, and the copies not yet taken in, kept in a small file written
  // in the background (no longer library settings written on Main, which waited there for an import's write lock).
  // New Trim records left by alpha.17 carry on after an upgrade or downgrade. A restored library begins with its
  // own settings.
  const clearTrimSettings = libraryDb.transaction(() => {
    settings.set('playlistTrimsWaiting', []);
    settings.set('playlistTrimCopies', []);
  });
  const trimRecords = new TrimRecords(join(userDataDir, TRIM_RECORDS_FILE), {
    before: {
      waiting: () => settings.get('playlistTrimsWaiting'),
      copies: () => settings.get('playlistTrimCopies'),
      // Clear both settings together once the record file has them (LOW-2).
      clear: () => {
        later.write('trim record settings', clearTrimSettings);
      },
    },
    afterDowngrade: settings.get('lastStartVersion') === '1.0.0-alpha.17',
    otherLibrary: restoredInUse,
    log: (message) => {
      log.warn(message);
    },
  });
  // A playlist video's Trim makes a cut in the background, then changes just that row (Session 57).
  const playlistTrims = new PlaylistTrims({
    repo: trimmedVideos,
    mediaDir,
    readInfo: async (file) => {
      const ffmpeg = saveFfmpeg();
      return ffmpeg ? readTrimInfo(ffmpeg, file) : { durationMs: null, video: null, audio: null };
    },
    frameAt: (file, atMs) => {
      const ffmpeg = saveFfmpeg();
      return ffmpeg ? frameAtOrBefore(ffmpeg, file, atMs) : Promise.resolve(null);
    },
    // Trusted session repoints add holds only for legacy sounds without a known source row.
    isLive: (itemId, mediaId) =>
      rowVideoLive(engine.current, itemId, mediaId) ||
      rowAudioLive(
        engine.current,
        itemId,
        mediaId,
        (playing, current) => resolveMediaRepoint(libraryDb, playing) === current,
      ),
    // A cut is made, checked and carried on while nothing plays (alpha.22); the unused cuts' sweep still waits until
    // nothing is up (trimCleanupQuiet).
    quiet: () => !quitStarted && saveIdle(),
    waits: saveWaits,
    hash: (file, signal) => hashOffMain(file, signal),
    kept: trimRecords.kept,
    spaceProblem: (file, durationMs, lengthMs, kind) =>
      conversions.trimSpaceProblem(
        file,
        dirname(file),
        durationMs,
        lengthMs,
        kind === 'audio' ? audioTrimEstimatedBytes(lengthMs) : undefined,
      ),
    copies: trimRecords.copies,
    saveNow: () => {
      trimRecords.saveNow();
    },
    trash: (file) => shell.trashItem(file),
    queue: (input, beforePublish) =>
      queueTrimCopy(
        {
          saveCopy: (source, dest, info, copy) =>
            conversions.saveCopy(source, dest, info, { ...copy, beforePublish }),
        },
        input,
        join(mediaDir, PIECES_FOLDER),
      ),
    cancel: (id) => conversions.cancelFile(id),
    pendingChanged: (ids) => sendToOperator(IPC.media.preparingTrimsChanged, ids),
    statusChanged: (statuses) => sendToOperator(IPC.media.trimStatusesChanged, statuses),
    // Its trimmed video is in Media (alpha.22): the notice says so, with Show in Media.
    saved: (mediaId, name) => sendToOperator(IPC.app.notice, { text: trimSavedNotice(name), mediaId }),
    rowChanged: (added) => {
      if (added) {
        libraryChanged(true);
        soundPass.imported([added], false);
      }
      playlistsChanged();
    },
    markersChanged: (id) => engine.refreshMarkers(id),
    notice: (text) => sendToOperator(IPC.app.notice, { text }),
  });
  // The cuts accepted before Drashti last closed carry on from the moment kept conversions do (resumeWhenQuiet,
  // below), and the copies nothing carries on go to the Trash then.
  // The unused cuts sweep also waits until nothing Oops, Put it back or Back could bring back (sweepQuiet).
  const trimCleanupQuiet = () => trimWorkQuiet() && sweepQuiet(engine);
  // Tests only, never packaged (DRASHTI_TEST_TRASH_DIR, TM-8): the sweep moves its cuts into this folder in place of
  // the computer's Trash.
  const testTrash = packaged() ? undefined : sw('DRASHTI_TEST_TRASH_DIR');
  const trashCut = (file: string) =>
    testTrash === undefined
      ? shell.trashItem(file)
      : fsPromises.rename(file, join(testTrash, basename(file)));
  const trimCleanup = new TrimCleanup(
    trimCleanupQuiet,
    async (signal) => {
      const gone = await mediaRemoval.trashUnusedTrims(mediaDir, trashCut, trimCleanupQuiet, signal, () =>
        playlistTrims.heldMedia(),
      );
      // A cut's file that a quit left in Media during its move goes now (FT-8), named in the same notice.
      gone.push(
        ...(await mediaRemoval.trashLeftTrims(mediaDir, trashCut, trimCleanupQuiet, signal, {
          held: () => playlistTrims.heldFiles(),
          log: (message) => {
            log.info(message);
          },
        })),
      );
      if (gone.length === 0 || quitStarted) return;
      libraryChanged(true);
      log.info(`Media: moved ${String(gone.length)} unused Trim cut(s) to the Trash`);
      // The operator is told which, in one notice (TM-4): the sweep runs only while nothing is up.
      const text = trashedTrimsNotice(gone);
      if (text) sendToOperator(IPC.app.notice, { text });
    },
    (error) => log.warn('Media: could not check unused Trim cuts', error),
    AFTER_START_MS,
  );
  trimActivityChanged = () => {
    playlistTrims.activityChanged();
    trimCleanup.activityChanged();
  };
  testTrimActivityChanged = trimActivityChanged;
  // A video or a sound up that does not go round stops holding a save at its end point, nothing changing on LIVE when
  // its last picture stays up (alpha.23): the row's cuts look again then (save-wake.ts).
  const saveWake = new SaveWake({
    endsAt: () => saveWaitEndsAt(engine.current, Date.now()),
    now: Date.now,
    wake: () => {
      playlistTrims.activityChanged();
    },
  });
  saveWake.changed();
  const offTrimActivity = engine.onChange(() => {
    playlistTrims.activityChanged();
    trimCleanup.activityChanged();
    saveWake.changed();
  });
  stops.add('playlist trims', () => {
    offTrimActivity();
    saveWake.close();
    trimActivityChanged = undefined;
    testTrimActivityChanged = undefined;
    trimCleanup.close();
    playlistTrims.close();
    // Trim's records on the disk before Drashti ends, and any change from here on at once (FT-4).
    trimRecords.quit();
  });
  const noTrim = { ok: false as const, message: 'Open a video row’s Trim to change that playlist.' };
  handle(IPC.media.rowTrim, (e, itemId) => {
    const id = idSchema.safeParse(itemId);
    return fromOperator(e) && id.success ? trimmedVideos.view(id.data) : null;
  });
  handle(IPC.media.applyRowTrim, (e, itemId, request) => {
    const id = idSchema.safeParse(itemId);
    const parsed = rowTrimRequestSchema.safeParse(request);
    if (!fromOperator(e) || !id.success) return noTrim;
    return parsed.success
      ? playlistTrims.apply(id.data, parsed.data)
      : { ok: false as const, message: 'Choose a valid start and end, with the end later.' };
  });
  handle(IPC.media.resetRowTrim, (e, itemId, mediaId) => {
    const item = idSchema.safeParse(itemId);
    const video = idSchema.safeParse(mediaId);
    return fromOperator(e) && item.success && video.success
      ? playlistTrims.reset(item.data, video.data)
      : noTrim;
  });
  handle(IPC.media.stopRowTrim, (e, itemId, mediaId) => {
    const item = idSchema.safeParse(itemId);
    const video = idSchema.safeParse(mediaId);
    return fromOperator(e) && item.success && video.success
      ? playlistTrims.stop(item.data, video.data)
      : noTrim;
  });
  handle(IPC.media.undoRowTrim, (e, itemId, undoId) => {
    const item = idSchema.safeParse(itemId),
      token = idSchema.safeParse(undoId);
    return fromOperator(e) && item.success && token.success
      ? playlistTrims.undo(token.data, item.data)
      : noTrim;
  });
  handle(IPC.media.preparingTrims, (e) => (fromOperator(e) ? playlistTrims.list() : []));
  handle(IPC.media.trimStatuses, (e) => (fromOperator(e) ? playlistTrims.statuses() : {}));
  // Export… (alpha.22, the owner's "export button as well to download"): a finished video in Media (a row's trimmed
  // video) copied byte for byte where the operator chooses, the save dialog beginning in Downloads.
  handle(IPC.media.exportFile, (e, mediaId) => {
    const id = idSchema.safeParse(mediaId);
    if (!fromOperator(e) || !id.success)
      return { ok: false as const, message: 'Open Export… in the operator window, then try again.' };
    return exportMediaFile(
      {
        video: (mediaId) => {
          const row = media.kindAndFile(mediaId);
          const named = media.kindAndName(mediaId);
          return row?.kind === 'video' && !row.missing && row.path !== '' && named
            ? { path: join(mediaDir, row.path), name: named.name }
            : null;
        },
        media: (mediaId) => {
          const row = media.kindAndFile(mediaId),
            named = media.kindAndName(mediaId);
          if (!row || !named || (row.kind !== 'audio' && row.kind !== 'video') || row.missing || !row.path)
            return null;
          if (row.kind === 'video')
            return { kind: row.kind, path: join(mediaDir, row.path), name: named.name };
          try {
            const root = realpathSync.native(mediaDir),
              file = realpathSync.native(join(root, row.path));
            return isInside(root, file) ? { kind: row.kind, path: file, name: named.name } : null;
          } catch {
            return null;
          }
        },
        pickDest: async (name, kind) => {
          if (!operatorWindow || operatorWindow.isDestroyed()) return null;
          const picked = await dialog.showSaveDialog(operatorWindow, {
            title: kind === 'audio' ? 'Export audio' : 'Export video',
            defaultPath: join(testDownloadsDir ?? app.getPath('downloads'), name),
            buttonLabel: 'Export',
          });
          return picked.canceled || !picked.filePath ? null : picked.filePath;
        },
      },
      id.data,
    );
  });

  const notSaving = { ok: false as const, message: 'Only the operator window can save a video’s part.' };
  handle(IPC.media.keyframe, async (e, mediaId, startMs) => {
    const id = idSchema.safeParse(mediaId);
    const at = z
      .number()
      .int()
      .min(0)
      .max(24 * 3600 * 1000)
      .safeParse(startMs);
    if (!fromOperator(e) || !id.success || !at.success) return notSaving;
    return saves.keyframe(id.data, at.data);
  });
  handle(IPC.media.saveTrim, async (e, request) => {
    const r = saveRequestSchema.safeParse(request);
    if (!fromOperator(e)) return notSaving;
    if (!r.success) return { ok: false as const, message: 'Its end must come after its start.' };
    return saves.save(r.data);
  });
  handle(IPC.media.saves, () => saves.list());
  handle(IPC.media.stopSave, (e, jobId) =>
    fromOperator(e) && typeof jobId === 'string' ? saves.stop(jobId) : false,
  );
  handle(IPC.media.showSave, (e, jobId) => {
    const path = saves.list().find((j) => j.id === jobId)?.path ?? null;
    if (fromOperator(e) && path) shell.showItemInFolder(path);
    return null;
  });

  const importPaths = async (rawPaths: unknown, rawOptions: unknown): Promise<ImportResult> => {
    const asked = importPathsOf(rawPaths);
    const options = importOptionsSchema.safeParse(rawOptions ?? {});
    if (!asked.ok) return asked;
    if (!options.success) return { ok: false, message: 'Those import options are not valid.' };
    if (!asked.paths.every((p) => isAbsolute(p)))
      return { ok: false, message: 'Import needs full file paths.' };
    // Simple Mode keeps its own formats and conflict policy. A retried link can carry the 1080p cap.
    const simpleOptions = { ...SIMPLE_IMPORT, maxVideoHeight: options.data.maxVideoHeight };
    return imports.start(asked.paths, mode === 'simple' ? simpleOptions : options.data);
  };

  // ---- IPC ----------------------------------------------------------------
  handle(IPC.app.getInfo, () => appInfo());
  // The operator window's own start in the log (question 36 of Session 54): where a slow start's time went.
  handle(IPC.app.windowStarted, (e, raw) => {
    const marks = fromOperator(e) ? parseStartMarks(raw) : null;
    if (marks) {
      log.info(windowStartLine(marks));
      afterFirstWindow.begin();
    }
    return null;
  });
  handle(IPC.app.recovery, async () => {
    // A video input put back after the restart (Session 50): the notice waits for the first screen to say whether
    // it is on this computer (20 s at most), and names it when it was not (it has come off the screens).
    const gone = await inputs.settled();
    if (gone !== null && recovery) recovery = { ...recovery, input: null, inputGone: gone };
    // One put back in the picture-in-picture box (Session 51): the same, the box taken off.
    const boxGone = await inputs.boxSettled();
    if (boxGone !== null && recovery) recovery = { ...recovery, pip: false, pipInputGone: boxGone };
    return recovery;
  });
  handle(IPC.app.startNotice, (e) => {
    if (!fromOperator(e)) return null;
    // Waits for no FFmpeg: only the cuts that cannot carry on are named (TR-5).
    const interruptedTrim = playlistTrims.reportInterrupted();
    const text = [startNotice, interruptedTrim].filter(Boolean).join(' ') || null;
    startNotice = null;
    startNoticeTaken = true;
    // The window is there, and the operator is told: from here on the restore is over.
    try {
      restoreSettled(app.getPath('userData'));
    } catch (error) {
      log.warn('A restore could not be noted as over; the next start tells of it once more', error);
    }
    operatorAsked = true;
    return text;
  });
  /** Tell the operator: at once, or as the operator window's page opens while it is down or loading again (x53). */
  const tellOperator = (text: string) => {
    if (operatorAsked && pageAlive(operatorWindow) && !operatorWindow.webContents.isCrashed())
      sendToOperator(IPC.app.notice, { text });
    else startNotice = startNotice ? `${startNotice}\n\n${text}` : text;
  };
  // Chromium's own list of what was typed, in the page that asks (ui/panels/edit-undo.ts).
  handle(IPC.app.undoTyping, (e, how) => {
    if (how === 'redo') e.sender.redo();
    else e.sender.undo();
    return null;
  });
  handle(IPC.app.dismissRecovery, (e) => {
    if (fromOperator(e)) recovery = null;
    return null;
  });
  // The reads a window needs as it opens (Session 39): a failure fails the request, so the window says what
  // it could not read with Try again, and the log names it once. Tests only (never packaged):
  // DRASHTI_TEST_UNREADABLE holds the reads it names failing until globalThis.drashtiTestReadable(name).
  const windowReads = startupReads(sw('DRASHTI_TEST_UNREADABLE'), (line) => {
    log.warn(line);
  });
  if (sw('DRASHTI_TEST_UNREADABLE') !== undefined)
    (globalThis as { drashtiTestReadable?: (name: string) => void }).drashtiTestReadable = (name) => {
      windowReads.readable(name);
    };
  handle(IPC.engine.videoCueReady, (event, cueId, kind, ready) => {
    const word = cueReadyWord(ready);
    if (typeof cueId !== 'string' || cueId.length > 128 || word === null) return null;
    const picture =
      fromOperator(event) ||
      manager.screenIdFor(event.sender.id) !== undefined ||
      streaming.isProgram(event.sender);
    const sound = event.sender.id === audioWindow?.webContents.id || streaming.isStreamSound(event.sender);
    if ((kind === 'picture' && picture) || (kind === 'sound' && sound)) {
      // Kept as well (F1), and told to the engine; a ready said early taken back (U4): the stream's page warm before Go.
      pageCueWord(engine, cueAcks, cueId, `${kind}:${event.sender.id}`, word);
    }
    return null;
  });
  handle(IPC.engine.subscribe, (event) =>
    windowReads.read('engine', () => {
      transport.add(event.sender);
      cueAcks.forgetPage(event.sender.id);
      engine.videoCuePageJoined(`picture:${event.sender.id}`);
      engine.videoCuePageJoined(`sound:${event.sender.id}`);
      return engine.snapshot();
    }),
  );
  handle(IPC.engine.snapshot, () => engine.snapshot());
  toolWindows = new OperatorToolWindows({
    workArea: () =>
      (operatorWindow && !operatorWindow.isDestroyed()
        ? electronScreen.getDisplayMatching(operatorWindow.getBounds())
        : electronScreen.getPrimaryDisplay()
      ).workArea,
    background: () => appearance.background(),
    track: (win) => appearance.track(win),
    watchdog,
    // Picture in Picture's window opens on the kind last put in the box (pip/pip-places.ts), as its panel did.
    pipLast: () => pipPlaces.lastKind(),
  });
  stops.add('Messages and Timers windows', () => toolWindows?.close());
  // A small window to write a new message or timer in (edit null), or to change one (its id): alpha.28, P11.
  handle(IPC.tools.open, (event, kind, edit, byKeyboard) => {
    const id = edit === null ? null : idSchema.safeParse(edit);
    if (!fromOperator(event) || !isToolWindowKind(kind) || (id !== null && !id.success))
      return { ok: false as const, message: 'This window cannot open that tool.' };
    return (
      toolWindows?.open(kind, id === null ? null : id.data, byKeyboard === true) ?? { ok: true as const }
    );
  });
  handleToolWindowsClose({ fromOperator, windows: () => toolWindows });
  handle(IPC.tools.command, (event, command, seen) =>
    runEngineCommand(
      engine,
      command,
      toolWindows?.allows(event.sender, command) ?? false,
      controllersHaveActions() ? (seen ?? null) : undefined,
    ),
  );
  let controllersHaveActions = () => false;
  handle(IPC.engine.command, (event, command, seen) =>
    runEngineCommand(
      engine,
      command,
      fromOperator(event),
      controllersHaveActions() ? (seen ?? null) : undefined,
    ),
  );
  // The deck slide the operator points at (C3, Session 58: Q57-26): its first clip loaded ahead, where a click on its
  // row starts it, by every screen that loads what comes next (each output's Preloader, a node's too), never while
  // this computer is short of memory (main/playlists/point-ahead.ts).
  const pointAhead = new PointAhead({
    deckAt: (t) => playable.order(t.presentationId, t.arrangementId)?.slides[t.slideIndex]?.slide.deck,
    styleOf: (id) => lowerThirds.get(id)?.look.style ?? null,
    changesIn: function* ({ presentationId, playlistId }) {
      // A slide without a change of its own comes with Drashti's default.
      yield defaultTransition(settings).kind;
      if (presentationId !== null) yield* presentations.changeKinds(presentationId);
      if (playlistId !== null)
        for (const id of playlists.presentationsIn(playlistId)) yield* presentations.changeKinds(id);
    },
    onAir: () => displayOnAir(),
    room: (again) => roomToLoadAhead(process.getSystemMemoryInfo(), process.platform, again),
    tell: (pointed) => {
      for (const w of BrowserWindow.getAllWindows())
        if (!w.isDestroyed()) sendToPage(w, IPC.output.pointed, pointed);
      nodeService?.tellPointed(pointed);
    },
  });
  airChanged = () => {
    pointAhead.update();
  };
  changesMayDiffer = () => {
    void pointAhead.read();
  };
  handle(IPC.output.getPointed, ({ sender }) =>
    manager.screenIdFor(sender.id) !== undefined || streaming.isProgram(sender)
      ? pointAhead.current()
      : NOTHING_POINTED,
  );
  stops.add('pointing ahead', () => {
    pointAhead.stop();
  });
  handle(IPC.engine.pointAt, (event, raw) => {
    if (!fromOperator(event)) return null;
    const target = pointAtSchema.safeParse(raw);
    pointAhead.point(target.success ? target.data : null);
    return null;
  });
  handle(IPC.library.listPresentations, () => presentations.list());
  handle(IPC.library.listMedia, () => media.list());
  // Edited slides and applied themes go into the library; Undo writes the kept copy back.
  const revisions = new Revisions();
  const contentChanged = (ids: string[]) => {
    for (const id of ids) {
      slides.invalidate(id);
      engine.refreshLive(id);
    }
    libraryChanged(true, ids);
  };
  const wordsChanges = registerWordsIpc({
    db,
    presentations,
    revisions,
    fromOperator,
    lookFor: (themeId, size) => themeLook(themes.themeOrDefault(themeId), size.width, size.height),
    changed: contentChanged,
    styleNew: (id) => {
      const rows = presentations.content(id);
      if (rows) presentations.setContent(styleNewText(rows, themes.themeOrDefault(null)));
    },
  });
  /**
   * A window's question that a quit waited for is answered, and the window closed: once that is done, on it goes. With a
   * show begun meanwhile it is over: "Quit Drashti?" would open over the show, for a quit from before it.
   */
  const quitAgain = () => {
    setImmediate(() => {
      if (!shouldConfirmQuit(showingCount(), false, noQuitConfirm, streaming.inUse())) app.quit();
    });
  };
  const drafts = new UnsavedDrafts(quitAgain);
  handle(IPC.drafts.dirty, (e, what, dirty) => {
    if (fromOperator(e) && isDraftWindow(what)) drafts.setDirty(what, dirty === true);
    return null;
  });
  // The slide editor (Session 55, Part 17a): a window of its own, so the show goes on in the operator window meanwhile.
  slideEditor = new SlideEditorWindow({
    quitAgain,
    workArea: () =>
      (operatorWindow && !operatorWindow.isDestroyed()
        ? electronScreen.getDisplayMatching(operatorWindow.getBounds())
        : electronScreen.getPrimaryDisplay()
      ).workArea,
    background: () => appearance.background(),
    closed: () => cancelSourceEdits(),
    watchdog,
    lost: () => {
      lostIn('The slide editor');
    },
    track: (win) => {
      appearance.track(win);
    },
    log: (line) => {
      log.info(line);
    },
  });
  const editorWindow = slideEditor;
  stops.add('slide editor', () => {
    editorWindow.close();
  });
  // Simple Mode may edit presentations that its playlists hold. An unscoped read lists PDFs for Add pages.
  const mayEditSlides = (presentationId?: string) =>
    !stops.done &&
    !quitStarted &&
    documentQuit?.closing !== true &&
    isLetIn() &&
    (mode === 'pro'
      ? !simpleAccess()
      : presentationId === undefined || aPlaylistsPresentation(simpleScope(), presentationId));
  /** One picture added to the library as Add files… adds it: a slide's, a lower third's logo, or one Drashti made. */
  const pictures = new LibraryPictures({
    start: (file, signal) => imports.start([file], mode === 'simple' ? SIMPLE_IMPORT : {}, signal),
    report: (runId) => importRepo.report(runId),
    isVideo: (mediaId) => media.kindAndName(mediaId)?.kind === 'video',
    turn: () => libraryTurns.turn(),
    takeBack: (mediaId) => {
      if (!isDeepStrictEqual(mediaRemoval.usage([mediaId]), NOT_USED)) return;
      mediaRemoval.remove([mediaId]);
      mediaRemovalChanged();
    },
    log: (message) => {
      log.warn(message);
    },
  });
  handleSlideEditor({
    editor: editorWindow,
    fromOperator,
    exists: (presentationId) => presentations.content(presentationId) !== null,
    pictures: {
      allowed: mayEditSlides,
      choose: async (e) => {
        const parent = BrowserWindow.fromWebContents(e.sender);
        if (!parent) return null;
        const picked = await dialog.showOpenDialog(parent, {
          title: 'Choose a picture or video for this slide',
          buttonLabel: 'Add',
          properties: ['openFile'],
          filters: [
            {
              name: 'Pictures and videos',
              extensions: [...IMAGE_FILE_FILTER.extensions, ...VIDEO_EXTENSIONS],
            },
          ],
        });
        return picked.canceled ? null : (picked.filePaths[0] ?? null);
      },
      importFile: (file) => pictures.take(file),
    },
    // The show's F-keys from the editor's window: pressed in the operator window's page, which acts on them.
    showKey: (key) => {
      const page = operatorWindow && !operatorWindow.isDestroyed() ? operatorWindow.webContents : null;
      if (!page || page.isDestroyed()) return;
      page.sendInputEvent({ type: 'keyDown', keyCode: key });
      page.sendInputEvent({ type: 'keyUp', keyCode: key });
    },
  });
  handle(IPC.slideEditor.fontFamilies, (event) =>
    isLetIn() && editorWindow.isPage(event.sender) ? systemFontFamilies() : [],
  );
  const pdfReadIdle = () => !streaming.inUse() && nothingUp(engine.snapshot().state.layers);
  const slideEdits = registerSlidesIpc({
    prepareDisplay: (candidate, signal) => displayCopies.prepare(candidate, signal),
    // Media a deck's source preparation or Insert PDF pages brought back (review3's S1 on F1): told unnamed.
    mediaShown: mediaRemovalChanged,
    defaultChanged: () => {
      engine.refreshNext();
      changesMayDiffer();
    },
    mayChangeTranslations: () => mode === 'pro',
    choosePdfFile: async (e) => {
      const parent = BrowserWindow.fromWebContents(e.sender);
      const options = {
        title: 'Choose a PDF',
        buttonLabel: 'Choose PDF',
        properties: ['openFile'] as 'openFile'[],
        filters: [{ name: 'PDF', extensions: ['pdf'] }],
      };
      const chosen = parent
        ? await dialog.showOpenDialog(parent, options)
        : await dialog.showOpenDialog(options);
      return chosen.canceled ? null : (chosen.filePaths[0] ?? null);
    },
    db,
    presentations,
    revisions,
    settings,
    // The operator window, and the slide editor's own window (Session 55, Part 17a).
    fromOperator: (e) => fromOperator(e) || editorWindow.isPage(e.sender),
    mayPrepareSource: (e, presentationId) =>
      mayEditSlides(presentationId) &&
      !e.sender.isDestroyed() &&
      (fromOperator(e) || editorWindow.isPage(e.sender)),
    sourceReader: async (request) => {
      // Its hidden PDF window (or PowerPoint reader) is made once the live commands pause (alpha.24, show-still.ts:
      // making it held Main's UI thread 44-270 ms on CI's Mac, and a Next pressed then waited behind it).
      if (!(await showStill.still(request.signal)))
        return {
          ok: false,
          message: 'Reading the original’s words and shapes was stopped. The slides still show as before.',
        };
      const result = await documentReaders.read(request);
      if (!result.ok && result.retainOutput) sourceOutputQuarantined = true;
      return result;
    },
    // After the requested PDF pages have opened, the reading behind ends its job whenever the show needs the computer
    // (anything up, or the stream on air or recording), and waits here, outside every queue, until the show is idle.
    showBusy: () => !pdfReadIdle(),
    // Copy pages out… to a new presentation and its Undo/Redo wait off air (x85); everything else here goes on.
    onAir: () => streaming.inUse() || testOnAir,
    waitForPdfIdle: (signal) => {
      if (signal.aborted || pdfReadIdle()) return Promise.resolve(!signal.aborted);
      return new Promise<boolean>((resolve) => {
        const finish = (allowed: boolean) => {
          offEngine();
          pdfReadWaits.delete(check);
          signal.removeEventListener('abort', stop);
          resolve(allowed);
        };
        const check = () => {
          if (pdfReadIdle()) finish(true);
        };
        const stop = () => finish(false);
        const offEngine = engine.onChange(check);
        pdfReadWaits.add(check);
        signal.addEventListener('abort', stop, { once: true });
      });
    },
    sourceWrite: sourceWrite(libraryDb, () => imports.giveWay()),
    lookFor: (themeId, size) => themeLook(themes.themeOrDefault(themeId), size.width, size.height),
    changed: contentChanged,
    // A save in the editor's window: one change for the operator window's Undo.
    saved: (saved, e) => {
      if (editorWindow.isPage(e.sender)) sendToOperator(IPC.slideEditor.edited, saved);
    },
    editorOpen: (page) => !page.isDestroyed() && editorWindow.isPage(page),
  });
  sourcePreparing = () => slideEdits.sourcePreparing();
  /** Make a slide…'s keeping (set below, where the open playlist is known). */
  let keepPageSlide: (
    png: Uint8Array | Uint8Array[],
    name: string,
    place: MadeSlidePlace,
    current: () => boolean,
  ) => Promise<MakeSlideResult> = () =>
    Promise.resolve({ ok: false, message: 'Drashti is still starting: try again in a moment.' });
  const pdfEditor = new PdfEditor({
    db: libraryDb,
    mediaDir,
    session: pdfCopies,
    allowed: (e) =>
      !stops.done &&
      documentQuit?.closing !== true &&
      isLetIn() &&
      !simpleAccess() &&
      mode === 'pro' &&
      !e.sender.isDestroyed() &&
      (fromOperator(e) || editorWindow.isPage(e.sender)),
    onAir: () => streaming.inUse() || testOnAir,
    stamp: (presentationId) => stampOf(libraryDb, presentationId)?.stamp ?? null,
    validate: (id, doc, stamp) => slideEdits.documentForExport(id, doc, stamp),
    chooseOutput: async (e, name) => {
      const parent = BrowserWindow.fromWebContents(e.sender);
      const options = {
        title: 'Save as PDF',
        buttonLabel: 'Save',
        defaultPath: name.replace(/[\\/:*?"<>|]/gu, ' ').trim() + ' copy.pdf',
        filters: [{ name: 'PDF', extensions: ['pdf'] }],
      };
      const chosen = parent
        ? await dialog.showSaveDialog(parent, options)
        : await dialog.showSaveDialog(options);
      return chosen.canceled ? null : chosen.filePath;
    },
    // Make a slide… (alpha.21): the part drawn from the page just printed, at the size a PDF's pages are imported at.
    drawPart: (pdf, part, signal) => pdfPictures.drawPart(pdf, part, signal),
    keepSlide: ({ png, name, place }, current) => keepPageSlide(png, name, place, current),
  });
  // Make a slide… (alpha.21, the owner's "add a slide button to create a slide in drashti"): the editor's window (or the
  // operator window) asks; Pro Mode only, as Save as PDF is.
  handle(IPC.slideEditor.makeSlide, (e, request) => pdfEditor.makeSlide(e, request));
  handle(IPC.slideEditor.slidePlace, (e): SlidePlace => {
    if (!(fromOperator(e) || editorWindow.isPage(e.sender)) || mode !== 'pro') return { playlist: null };
    return { playlist: openPlaylistForSlides() };
  });
  const stopPdfOnAir = () => {
    if (streaming.inUse() || testOnAir) pdfEditor.cancelBatch();
  };
  pdfReadWaits.add(stopPdfOnAir);
  stops.add('PDF off-air guard', () => {
    pdfReadWaits.delete(stopPdfOnAir);
  });
  handle(IPC.library.exportPdf, (e, id, doc, stamp, pages) => pdfEditor.export(e, id, doc, stamp, pages));
  handle(
    IPC.library.pdfWorkAllowed,
    (e) =>
      mayEditSlides() &&
      mode === 'pro' &&
      !streaming.inUse() &&
      !testOnAir &&
      !e.sender.isDestroyed() &&
      (fromOperator(e) || editorWindow.isPage(e.sender)),
  );
  handle(IPC.library.showExtractedPdfCopy, (e, id, visible) => pdfEditor.showExtractedCopy(e, id, visible));
  cancelPdfCopies = () => pdfEditor.cancel();
  drainPdfCopies = () => pdfEditor.stop();
  cancelSourceEdits = () => {
    slideEdits.cancelSourcePreparation();
    cancelPdfCopies();
  };
  drainSourceEdits = () => slideEdits.drainSourcePreparation();
  stops.add('editor source generations', cancelSourceEdits);
  // The QR code… window's logo and Download… (Q60-28): Choose a Picture… and Download… are the system's own dialogs,
  // and every picture of a code is made, and read back, in the QR worker, off Main's thread (library/qr/qr-service.ts).
  const qr = new QrService({
    settings,
    mediaDir,
    make: (job) => runQrJob(job),
    pickPicture: async () => {
      if (!operatorWindow || operatorWindow.isDestroyed()) return null;
      const picked = await dialog.showOpenDialog(operatorWindow, {
        title: 'Choose a picture for the middle of the code',
        buttonLabel: 'Choose',
        properties: ['openFile'],
        filters: [{ name: 'Pictures (PNG or JPEG)', extensions: ['png', 'jpg', 'jpeg'] }],
      });
      return picked.canceled ? null : (picked.filePaths[0] ?? null);
    },
    pickSave: async (defaultPath) => {
      if (!operatorWindow || operatorWindow.isDestroyed()) return null;
      const picked = await dialog.showSaveDialog(operatorWindow, {
        title: 'Download the QR code',
        defaultPath,
        buttonLabel: 'Save',
        filters: [{ name: 'PNG picture (an SVG is saved beside it)', extensions: ['png'] }],
      });
      return picked.canceled || !picked.filePath ? null : picked.filePath;
    },
    downloads: () => testDownloadsDir ?? app.getPath('downloads'),
  });
  const qrNotOperator = { ok: false as const, message: 'Only the operator window can do that.' };
  handle(IPC.library.qrChoices, (e) =>
    fromOperator(e) ? qr.choices() : { logo: null, useLogo: false, wordsUnder: true },
  );
  handle(IPC.library.pickQrLogo, (e) => (fromOperator(e) ? qr.pickLogo() : qrNotOperator));
  handle(IPC.library.keepQrLogo, async (e, name, png) => {
    if (!fromOperator(e)) return qrNotOperator;
    const kept = await qr.keepLogo(name, png);
    if (kept.ok) log.info('QR code: a logo was kept for the middle of the code');
    return kept;
  });
  handle(IPC.library.setQrChoices, (e, change) => (fromOperator(e) ? qr.setChoices(change) : qrNotOperator));
  handle(IPC.library.downloadQr, async (e, text, options) => {
    if (!fromOperator(e)) return qrNotOperator;
    const done = await qr.download(text, options);
    if (done.ok) log.info('QR code: a code was saved where the operator chose');
    return done;
  });
  registerMadeBackgrounds({
    allowed: (e, presentationId) =>
      presentationId === null
        ? fromOperator(e)
        : editorWindow.isPage(e.sender) &&
          mayEditSlides(presentationId) &&
          presentations.content(presentationId) !== null,
    keep: (jpeg, fileName, signal) => pictures.keep(jpeg, fileName, 'drashti-background-', signal),
  });
  // New › QR code… (Session 55, Part 8, G): the code made offline, since alpha.20 in the QR worker and read back first
  // (with the logo in the middle when the window asks, Q60-28), kept as a picture in the library through an import as
  // any picture is, and one slide holding it large, with the words under it unless the window leaves them off.
  handle(IPC.library.newQrSlide, async (e, text, options): Promise<NewFromWordsResult> => {
    if (!fromOperator(e)) return { ok: false, message: 'Only the operator window can make a slide.' };
    const words = typeof text === 'string' ? nfc(text) : '';
    if (words.trim() === '') return { ok: false, message: 'Paste a link or type the words first.' };
    const code = qrWords(words);
    if (code === null)
      return {
        ok: false,
        message: `That is too long for a code a phone can read across the hall: ${String(QR_TEXT_MAX)} letters at most.`,
      };
    const asked: { logo?: unknown; words?: unknown } =
      typeof options === 'object' && options !== null ? options : {};
    const made = await qr.slidePicture(code, asked.logo === true);
    if (!made.ok) return { ok: false, message: made.message };
    const kept = await pictures.keep(made.png, 'QR code.png', 'drashti-qr-');
    if (!kept.ok) return kept;
    await libraryTurns.turn();
    const libraryId = presentations.ensureLibrary('Default');
    const look = themeLook(themes.themeOrDefault(null), 1920, 1080);
    const id = presentations.insert(
      qrSlidePresentation(
        libraryId,
        presentations.uniqueName(libraryId, qrSlideName(words)),
        words,
        kept.mediaId,
        look,
        asked.words !== false,
      ),
    );
    contentChanged([id]);
    log.info('Library: a QR-code slide made');
    return { ok: true, id };
  });
  const bundleExporter = new KirtanBundleExporter({
    spawn: spawnImportWorker,
    dbFile: libraryFile(),
    mediaDir,
    schemaVersion: LATEST_VERSION,
    onAir: () => streaming.inUse() || testOnAir,
  });
  drainKirtanExports = () => bundleExporter.stop();
  stops.add('kirtan bundle exports', () => bundleExporter.stop());
  registerKirtanBundleIpc({
    fromOperator,
    canExport: () => mode === 'pro' && documentQuit?.closing !== true,
    exporter: bundleExporter,
    pickOutput: async () => {
      if (!operatorWindow || operatorWindow.isDestroyed()) return null;
      const picked = await dialog.showSaveDialog(operatorWindow, {
        title: 'Export kirtan bundle',
        defaultPath: join(app.getPath('documents'), 'Kirtans.drashti-kirtans'),
        buttonLabel: 'Save bundle',
        filters: [{ name: 'Drashti kirtan bundle', extensions: ['drashti-kirtans'] }],
      });
      if (picked.canceled || !picked.filePath) return null;
      if (isInside(userDataDir, picked.filePath))
        throw new Error('Choose a folder outside Drashti’s data folder.');
      return picked.filePath;
    },
  });
  registerKirtansIpc({
    presentations,
    revisions,
    fromOperator,
    changed: contentChanged,
    mediaExists: (mediaId) => {
      const found = media.file(mediaId);
      return found !== null && found.deleted !== true;
    },
    settings,
  });
  // Themes, Props and the Logo are gone from the window (Session 55, Part 12): a presentation keeps the look its theme
  // gave it, new words start in the library's default look (themeLook, styleNewText), and the props, the logo's
  // setting and the themes stay in the library, unseen.
  handle(IPC.library.search, (_e, query) =>
    search.search(typeof query === 'string' ? cutText(query, 200) : ''),
  );
  handle(IPC.library.legacyPresentations, () => search.legacyPresentations());
  // Message templates: kept here; showing one goes through the engine.
  const messageTemplates = new MessageRepo(db);
  const badMessage: MessageResult = {
    ok: false,
    message: 'A message needs a name and some words (up to 300).',
  };
  const messageChange = (e: IpcMainInvokeEvent, run: () => MessageResult): MessageResult => {
    if (!fromOperator(e) && !toolWindows?.isPage(e.sender, 'messages'))
      return { ok: false, message: 'Only the operator window or Messages window can change messages.' };
    const result = run();
    if (result.ok) listChanged('messages');
    return result;
  };
  handle(IPC.messages.list, () => messageTemplates.list());
  handle(IPC.messages.create, (e, template) =>
    messageChange(e, () => {
      const t = messageTemplateSchema.safeParse(template);
      return t.success ? { ok: true, id: messageTemplates.create(t.data) } : badMessage;
    }),
  );
  handle(IPC.messages.update, (e, templateId, template) =>
    messageChange(e, () => {
      const id = idSchema.safeParse(templateId);
      const t = messageTemplateSchema.safeParse(template);
      if (!id.success || !t.success) return badMessage;
      const before = messageTemplates.get(id.data);
      if (!messageTemplates.update(id.data, t.data))
        return { ok: false, message: 'That message no longer exists.' };
      // Changed in its own small window (alpha.28, P11), which closes as it saves: Undo is the operator window's.
      if (before && !fromOperator(e)) sendToPage(operatorWindow, IPC.tools.messageChanged, before);
      return { ok: true, id: id.data };
    }),
  );
  handle(IPC.messages.remove, (e, templateId) =>
    messageChange(e, () => {
      const id = idSchema.safeParse(templateId);
      return id.success && messageTemplates.remove(id.data)
        ? { ok: true, id: id.data }
        : { ok: false, message: 'That message no longer exists.' };
    }),
  );
  // Undo of a change or a removal (Session 55): the template as it was, by its id.
  handle(IPC.messages.restore, (e, template) =>
    messageChange(e, () => {
      const t = keptTemplateSchema.safeParse(template);
      if (!t.success) return badMessage;
      messageTemplates.put(t.data);
      return { ok: true, id: t.data.id };
    }),
  );
  // ---- audio playlists (Session 14): music on the audio layer, independent of the slides ------------
  const audioPlaylists = new AudioPlaylistRepo(db);
  // Music deleted, or tracks taken out, before this start can no longer be undone (Session 26a).
  audioPlaylists.purge();
  const music = new MusicService({
    repo: audioPlaylists,
    settings: { get: (key) => settings.get(key), set: laterSetting },
    engine: { state: () => engine.current, dispatch: (command) => engine.dispatch(command) },
    changed: (view) => {
      sendToOperator(IPC.music.changed, view);
      // A phone lists them too (Session 54, D5).
      network?.hint('music');
    },
    log: (message) => {
      log.info(message);
    },
  });
  musicService = music;
  // A folder's sounds in Audio too (Session 44, music/folder-audios.ts): "<folder> - Audios", in step with its
  // playlist after every change to playlists, and once now for the ones an earlier version made.
  const folderAudios = {
    playlists,
    audio: audioPlaylists,
    settings: {
      get: (key: string) => settings.get(key),
      set: (key: string, value: unknown) => {
        settings.set(key, value);
      },
    },
  };
  syncAudios = () => {
    try {
      if (syncFolderAudios(folderAudios)) sendToOperator(IPC.music.changed, music.view());
    } catch (error) {
      log.warn(`Audio: a folder's sounds could not be brought into Audio (${String(error)})`);
    }
  };
  syncAudios();
  const notMusicOperator = { ok: false as const, message: 'Only the operator window can change music.' };
  handle(IPC.music.view, () => music.view());
  handle(IPC.music.create, (e, name) => (fromOperator(e) ? music.create(name) : notMusicOperator));
  handle(IPC.music.rename, (e, id, name) => (fromOperator(e) ? music.rename(id, name) : notMusicOperator));
  handle(IPC.music.remove, (e, id) => (fromOperator(e) ? music.remove(id) : notMusicOperator));
  handle(IPC.music.setOptions, (e, id, options) =>
    fromOperator(e) ? music.setOptions(id, options) : notMusicOperator,
  );
  handle(IPC.music.addTracks, (e, id, mediaIds, at) =>
    fromOperator(e) ? music.addTracks(id, mediaIds, at) : notMusicOperator,
  );
  handle(IPC.music.moveTrack, (e, id, to) => (fromOperator(e) ? music.moveTrack(id, to) : notMusicOperator));
  handle(IPC.music.removeTrack, (e, id) => (fromOperator(e) ? music.removeTrack(id) : notMusicOperator));
  handle(IPC.music.restore, (e, id) => (fromOperator(e) ? music.restore(id) : notMusicOperator));
  handle(IPC.music.restoreTrack, (e, id, at) =>
    fromOperator(e) ? music.restoreTrack(id, at) : notMusicOperator,
  );
  handle(IPC.music.play, (e, playlistId, trackIndex) => {
    // No track asked (alpha.20): the one it was stopped on part-way, else its first (music-service.ts).
    const parsed = musicPlaySchema.safeParse({ playlistId, index: trackIndex });
    if (!fromOperator(e) || !parsed.success) return notMusicOperator;
    return music.play(parsed.data.playlistId, parsed.data.index);
  });
  // ---- scheduled backups (Session 14): into a folder picked for them, at their times --------------
  let eventsBackupsWas: ScheduledBackupsView | null = null;
  const scheduledBackups = new ScheduledBackups({
    settings,
    keepLater: laterSetting,
    now: scheduleNow,
    engineNow: Date.now,
    onAir: () => streaming.inUse(),
    busy: handBackupRunning,
    spawn: spawnBackupWorker,
    dbFile: libraryFile(),
    mediaDir,
    userData: userDataDir,
    app: app.getVersion(),
    schema: LATEST_VERSION,
    changed: (view) => {
      sendToOperator(IPC.backups.changed, view);
      eventsOut.emit(backupEvents(eventsBackupsWas, view));
      eventsBackupsWas = view;
    },
    log: (level, message) => {
      if (level === 'warn') log.warn(message);
      else log.info(message);
    },
    indexesDamaged: () => {
      log.warn('An index of the library is damaged: all are built again at the next start');
      try {
        indexesAnewAtStart(libraryDb);
      } catch (error) {
        log.warn('The library could not be marked for it; the next backup looks at it once more', error);
      }
    },
    ...(testBackupRate ? { bytesPerSecond: testBackupRate } : {}),
  });
  eventsBackupsWas ??= scheduledBackups.view();
  // A self-test runs no schedule (Session 54).
  if (selfTestRun) scheduledBackups.dispose();
  stops.add('scheduled backups', () => {
    scheduledBackups.dispose();
  });
  const notBackupsOperator = { ok: false as const, message: 'Only the operator window can change backups.' };
  handle(IPC.backups.view, () => scheduledBackups.view());
  handle(IPC.backups.save, (e, schedule) =>
    fromOperator(e) ? scheduledBackups.save(schedule) : notBackupsOperator,
  );
  handle(IPC.backups.runNow, (e) => (fromOperator(e) ? scheduledBackups.runNow() : notBackupsOperator));
  handle(IPC.backups.dismiss, () => scheduledBackups.dismiss());
  // Events out (Session 28): Pro Mode's (Simple Mode's lock), the operator window's.
  const notEventsOperator = {
    ok: false as const,
    message: 'Only the operator window can change events out.',
  };
  handle(IPC.events.view, () => eventsOut.view());
  handle(IPC.events.add, (e, url, allowInternet) =>
    fromOperator(e) ? eventsOut.add(url, allowInternet) : notEventsOperator,
  );
  handle(IPC.events.update, (e, id, patch) =>
    fromOperator(e) ? eventsOut.update(id, patch) : notEventsOperator,
  );
  handle(IPC.events.remove, (e, id) => (fromOperator(e) ? eventsOut.remove(id) : notEventsOperator));
  handle(IPC.events.rotate, (e, id) => (fromOperator(e) ? eventsOut.rotate(id) : notEventsOperator));
  handle(IPC.events.test, (e, id) => (fromOperator(e) ? eventsOut.test(id) : notEventsOperator));
  // The new secret's Copy (alpha.20), by the main process as Media information's is (copyWords): never kept or logged.
  handle(IPC.events.copySecret, (e, secret) => copyWords(e, secret));
  handle(IPC.backups.pickFolder, async (e) => {
    if (!fromOperator(e) || !operatorWindow) return notBackupsOperator;
    const picked = await dialog.showOpenDialog(operatorWindow, {
      title: 'Back Up Into',
      message: 'Choose where scheduled backups go: a USB stick or another drive is best.',
      buttonLabel: 'Choose',
      properties: ['openDirectory', 'createDirectory', 'promptToCreate'],
    });
    return { ok: true as const, folder: picked.canceled ? null : (picked.filePaths[0] ?? null) };
  });
  // ---- updates (Session 14): checked, downloaded and installed when Drashti quits, when asked -----
  const updates = new UpdateService({
    current: appVersion(),
    platform: process.platform,
    arch: process.arch,
    base: updateBase,
    dir: join(userDataDir, 'Updates'),
    // Packaged, an update's files come from GitHub only (Session 30).
    packaged: packaged(),
    fetch: electronUpdateFetch(electronNet),
    installer: defaultInstaller({
      platform: process.platform,
      isPackaged: packaged(),
      execPath: process.execPath,
      testLog: testInstallLog,
      updater: autoUpdater,
    }),
    onAir: () => streaming.inUse() || testOnAir,
    autoCheck: {
      get: () => settings.get('updates.autoCheck') === true,
      set: (on) => {
        settings.set('updates.autoCheck', on);
      },
    },
    now: Date.now,
    changed: (view) => {
      sendToOperator(IPC.updates.changed, view);
    },
    log: (level, message) => {
      if (level === 'warn') log.warn(message);
      else log.info(message);
    },
    ...(testUpdateRate ? { bytesPerSecond: testUpdateRate } : {}),
  });
  // The very last step: the installer may close Drashti as it starts, so everything else is done first.
  // An install's checks can take a slow computer a minute, and the library is closed by now.
  stops.addLast('longer for an install', () => {
    lastDeadline?.later(UPDATE_DEADLINE_MS);
  });
  stops.addLast('updates (an install at quit)', () => {
    updates.quit();
    lastDeadline?.later(testQuitDeadline ?? QUIT_DEADLINE_MS);
  });
  const notUpdatesOperator = { ok: false as const, message: 'Only the operator window can update Drashti.' };
  handle(IPC.updates.view, () => updates.view());
  handle(IPC.updates.check, (e) => (fromOperator(e) ? updates.check() : notUpdatesOperator));
  handle(IPC.updates.download, (e) => (fromOperator(e) ? updates.download() : notUpdatesOperator));
  handle(IPC.updates.cancel, (e) => (fromOperator(e) ? updates.cancel() : notUpdatesOperator));
  handle(IPC.updates.setInstallOnQuit, (e, on) =>
    fromOperator(e) && typeof on === 'boolean' ? updates.setInstallOnQuit(on) : notUpdatesOperator,
  );
  handle(IPC.updates.setAutoCheck, (e, on) =>
    fromOperator(e) && typeof on === 'boolean' ? updates.setAutoCheck(on) : notUpdatesOperator,
  );
  handle(IPC.updates.showFile, (e) => {
    const file = updates.downloadedFile();
    if (fromOperator(e) && file) shell.showItemInFolder(file);
    return null;
  });
  // ---- Import from a Link (Session 25b): saved in a folder chosen there, then the normal import ----
  const links = new LinkService({
    children: {
      started: (pid, group) => void leftovers.started(pid, 'yt-dlp', { group }),
      ended: (pid) => {
        leftovers.forget(pid);
      },
    },
    // A Dropbox folder as one playlist (Session 26c, src/main/playlists/folder-playlist.ts), in either mode: Simple Mode
    // (Session 55, Part 18) put its files at the end of its own playlist until Session 56 made its From a Link… whole.
    folderPlaylist: ({ name, runId, files }) => {
      const made = makeFolderPlaylist(playlists, name, importRepo.report(runId)?.items ?? [], files);
      if (made) {
        sendToOperator(IPC.playlists.changed, { at: Date.now() });
        syncAudios();
      }
      return made;
    },
    addToFolderPlaylist: ({ playlistId, runId, files }) => {
      const added = addToFolderParts(playlists, playlistId, importRepo.report(runId)?.items ?? [], files);
      if (added > 0) {
        engine.refreshNext();
        sendToOperator(IPC.playlists.changed, { at: Date.now() });
        syncAudios();
      }
      return added;
    },
    spawn: spawnDownloadWorker,
    onAir: () => streaming.inUse() || testOnAir,
    freeBytes: diskFreeBytes,
    defaultFolder: join(testDownloadsDir ?? app.getPath('videos'), 'Drashti downloads'),
    lastFolder: {
      get: () => {
        const folder = settings.get('links.folder');
        return typeof folder === 'string' && isAbsolute(folder) ? folder : null;
      },
      set: (folder) => {
        settings.set('links.folder', folder);
      },
    },
    captionPreferences: {
      get: () => {
        const folder = settings.get('links.captionsFolder');
        return {
          enabled: settings.get('links.captions') !== false,
          folder: typeof folder === 'string' && isAbsolute(folder) ? folder : null,
        };
      },
      set: (value) => {
        settings.set('links.captions', value.enabled);
        settings.set('links.captionsFolder', value.folder);
      },
    },
    pickFolder: async (current, target) => {
      if (!operatorWindow) return null;
      const picked = await dialog.showOpenDialog(operatorWindow, {
        title: target === 'captions' ? 'Captions for Learning' : 'Save Downloads In',
        message: 'Choose where the downloaded files are saved. Drashti never moves or deletes them.',
        defaultPath: current,
        buttonLabel: 'Choose',
        properties: ['openDirectory', 'createDirectory', 'promptToCreate'],
      });
      return picked.canceled ? null : (picked.filePaths[0] ?? null);
    },
    importFiles: async (paths, maxVideoHeight) => {
      // Its videos' start and end points go past their black and silence (Session 55, Part 7): known by their paths,
      // as the import ends before its run comes back here.
      for (const path of paths) linkPaths.add(path);
      // The cap is set here for pasted Dropbox links. The playable original can be added while its copy waits.
      const options = { ...(mode === 'simple' ? SIMPLE_IMPORT : {}), maxVideoHeight };
      const result = await imports.start(paths, options);
      if (!result.ok) for (const path of paths) linkPaths.delete(path);
      return result.ok ? { ok: true, runId: result.run.id } : { ok: false, message: result.message };
    },
    changed: (view) => {
      sendToOperator(IPC.links.changed, view);
    },
    log: (level, message) => {
      if (level === 'warn') log.warn(message);
      else log.info(message);
    },
    record: join(userDataDir, 'link-downloads.json'),
    workDir: join(userDataDir, 'Link downloads'),
    // The highest video quality (Session 25c), kept with the library's settings.
    maxHeight: {
      get: () => {
        const height = settings.get('links.maxHeight');
        return isLinkHeight(height) ? height : DEFAULT_LINK_MAX_HEIGHT;
      },
      set: (height) => {
        settings.set('links.maxHeight', height);
      },
    },
    // The playlist the last download went into (Session 54), offered first: kept with the library, everyone's.
    lastPlaylist: {
      get: () => {
        const id = settings.get('links.playlist');
        return typeof id === 'string' ? id : null;
      },
      set: (id) => {
        settings.set('links.playlist', id);
      },
    },
    // A Dropbox video above the cap is fitted in the background after the show, stream and recording are idle.
    fitVideo: (path, outDir, maxHeight, report) =>
      conversions.fitHeight(path, outDir, {
        maxHeight,
        waiting: (note) => {
          report(note, null);
        },
        progress: (fraction) => {
          report(null, fraction);
        },
      }),
    // YouTube (Session 25c): Drashti's own yt-dlp and Deno; in tests only ever the fake (never the real one).
    youtubeLaunch: (work) =>
      youtubeLaunch(
        {
          packaged: packaged(),
          platform: process.platform,
          testing: anyTestSwitch(),
          fake: packaged() ? null : (sw('DRASHTI_TEST_FAKE_YT_DLP') ?? null),
          fakeConfig: packaged() ? null : (sw('DRASHTI_TEST_FAKE_YT_DLP_CONFIG') ?? null),
          execPath: process.execPath,
          tools: findYoutubeTools({
            packaged: packaged(),
            resourcesPath: process.resourcesPath,
            appPath: app.getAppPath(),
            platform: process.platform,
            arch: process.arch,
          }),
          ffmpeg: findFfmpeg({
            packaged: packaged(),
            resourcesPath: process.resourcesPath,
            appPath: app.getAppPath(),
            platform: process.platform,
            arch: process.arch,
            override: sw('DRASHTI_FFMPEG'),
          }),
        },
        toolFolders(work),
      ),
    route: { testOrigin: testLinkOrigin, guard: testLinkGuard || testLinkOrigin !== null },
  });
  stops.add('links', () => {
    links.close();
  });
  const notLinksOperator = {
    ok: false as const,
    message: 'Only the operator window can import from a link.',
  };
  handle(IPC.links.view, () => links.view());
  handle(IPC.links.start, (e, text, audio, intoOpenPlaylist, options) =>
    fromOperator(e) &&
    typeof text === 'string' &&
    typeof audio === 'boolean' &&
    typeof intoOpenPlaylist === 'boolean'
      ? links.start(text, audio, intoOpenPlaylist, options)
      : notLinksOperator,
  );
  handle(IPC.links.look, (e, kind, link) =>
    fromOperator(e) && (kind === 'dropbox' || kind === 'youtube') && typeof link === 'string'
      ? links.look(kind, link)
      : notLinksOperator,
  );
  handle(IPC.links.pickFolder, (e, target) =>
    fromOperator(e) ? links.pickFolder(target) : notLinksOperator,
  );
  handle(IPC.links.download, (e, choice) => (fromOperator(e) ? links.download(choice) : notLinksOperator));
  handle(IPC.links.stop, (e) => (fromOperator(e) ? links.stop() : notLinksOperator));
  handle(IPC.links.reset, (e) => (fromOperator(e) ? links.reset() : notLinksOperator));
  handle(IPC.links.addWaiting, (e) => (fromOperator(e) ? links.addWaiting() : notLinksOperator));
  handle(IPC.links.setMaxHeight, (e, height) =>
    fromOperator(e) ? links.setMaxHeight(height) : notLinksOperator,
  );
  handle(IPC.links.setPlaylist, (e, id) => (fromOperator(e) ? links.setPlaylist(id) : notLinksOperator));
  handle(IPC.links.showSaved, (e, runId) => {
    const saved = links.savedPath(typeof runId === 'string' ? runId : null);
    if (fromOperator(e) && saved) shell.showItemInFolder(saved);
    return null;
  });
  if (artiTestClock) {
    const testClock = globalThis as {
      drashtiArtiClock?: (wallMs: number) => void;
      drashtiArtiClockHold?: (held: boolean) => void;
    };
    testClock.drashtiArtiClock = (wallMs) => {
      artiClock.move(wallMs);
      scheduledBackups.check();
    };
    // Let go, it runs on from where it was held: nothing jumps, so no backup comes due by it.
    testClock.drashtiArtiClockHold = (held) => {
      artiClock.hold(held);
    };
  }
  // ---- Samvat and tithi: today's entry from the loaded calendars -------------------------
  const calendars = new CalendarService({
    repo: new CalendarRepo(db),
    engine: { setCalendar: (day) => engine.setCalendar(day) },
    now: Date.now,
    changed: (view) => {
      sendToOperator(IPC.calendar.changed, view);
    },
    log: (level, message) => {
      if (level === 'warn') log.warn(message);
      else log.info(message);
    },
  });
  calendarService = calendars;
  stops.add('calendars', () => {
    calendars.dispose();
  });
  handle(IPC.calendar.view, () => calendars.view());
  handle(IPC.calendar.remove, (e, id) => {
    const which = calendarIdSchema.safeParse(id);
    return fromOperator(e) && which.success
      ? calendars.remove(which.data)
      : { ok: false as const, message: 'Only the operator window can remove a calendar.' };
  });
  // ---- the quote of the day into the engine, and what the idle rotation was ----------------
  // The idle rotation is gone (Session 55, Part 12): its settings and quotes stay in the library, unseen. A stage
  // layout's Quote box still shows the quote of the day from its quotes; and what it was set to show is read by
  // oldIdleRotation (main/idle/idle-service.ts), for Part 6 to make a wallpaper set of it.
  const quotes = new QuoteRepo(db);
  const quoteOfTheDay = new QuoteOfTheDay({
    quotes,
    engine: { setQuote: (quote) => engine.setQuote(quote) },
    now: Date.now,
  });
  quoteService = quoteOfTheDay;
  stops.add('quote of the day', () => {
    quoteOfTheDay.dispose();
  });
  /** What the idle rotation was set to show (Part 6 turns it into a wallpaper set). */
  const idleRotationWas = () =>
    oldIdleRotation({
      settings,
      quotes,
      picture: (id) => {
        const m = media.kindAndName(id);
        return m?.kind === 'image' ? { name: m.name } : null;
      },
    });
  log.info(
    `The idle rotation kept (unseen): ${String(idleRotationWas().pictures.length)} picture(s), ${String(quotes.list().length)} quote(s)`,
  );
  // ---- Wallpapers (Session 55, Part 6, main/wallpapers/) ------------------------------------------------------------
  // The chosen one on every audience screen whenever nothing is up, and under the Wallpaper; the idle rotation made
  // into one, once; a quote's picture imported as any picture is.
  wallpaperService = registerWallpapers({
    db,
    settings,
    media: (id) => media.kindAndName(id),
    engine,
    fromOperator,
    operatorWindow: () => operatorWindow,
    pictureExtensions: () => IMPORTABLE_EXTENSIONS.filter((ext) => mediaKindOf(`x.${ext}`) === 'image'),
    keepPicture: (png, name) => pictures.keep(png, `${name}.png`, 'drashti-quote-'),
    changed: (view) => {
      sendToOperator(IPC.wallpapers.changed, view);
      // The phones list them too (Session 55, Part 9).
      network?.hint('wallpapers');
      // Nodes copy the wallpapers' pictures.
      wantedMedia?.invalidate();
      nodeService?.libraryChanged();
    },
    idleRotationWas,
    log: (line) => {
      log.info(line);
    },
  });
  // ---- Lower Thirds (Session 44, shared/lower-thirds/lower-thirds.ts): the library's, shown and hidden as engine commands --
  const lowerThirds = new LowerThirdRepo(db);
  // Those deleted before this start can no longer be undone.
  lowerThirds.purge();
  // Live behind the studio's preview (alpha.22, lower-thirds/studio-live.ts): a still about once a second while the
  // studio shows Live (not while it is minimized), never otherwise, from a picture already drawn: this computer's first
  // audience screen showing, as the Screens dashboard's pictures are taken (captureLocal). With none here (alpha.23),
  // from Live's copy, closed again the moment Live stops or a hall screen shows. Read only.
  const studioLive: StudioLive = new StudioLive({
    take: async () => {
      const roles = new Map(screenRepo.groupIds().map((g) => [g.id, g.role]));
      const showingNow = () =>
        new Set(
          manager
            .status()
            .filter((st) => st.state === 'showing')
            .map((st) => st.screenId),
        );
      const showing = showingNow();
      const screenId = hallScreenOf(
        screenRepo.screens(),
        (groupId) => roles.get(groupId) ?? null,
        (id) => showing.has(id) && pageAlive(outputWindows.get(id)),
      );
      const hall = screenId === null ? undefined : outputWindows.get(screenId);
      if (screenId === null || !hall || hall.isDestroyed()) {
        // A hall screen here stopped (its page kept crashing): no copy of that scene (a22-review-ltlive S5).
        const states = new Map(manager.status().map((st) => [st.screenId, st.state]));
        if (
          stoppedHallHere(
            screenRepo.screens(),
            (groupId) => roles.get(groupId) ?? null,
            (id) => states.get(id) ?? 'unassigned',
          )
        ) {
          closeLiveCopy();
          return null;
        }
        // No hall screen showing here: Live's copy (opened now if it is not open). While its page loads, "Getting the
        // live picture…" once; then each new picture, saying what is live that it cannot draw (a video input); the same
        // picture again is not sent.
        const drawn = liveCopy.still();
        if (drawn === WAITING) {
          if (copyWaitingSaid) return undefined;
          copyWaitingSaid = true;
          return { waiting: true };
        }
        if (!drawn) return null;
        const unseen = unseenInCopy(engine.current.layers);
        const said = unseen.join(',');
        if (copyStillSent?.image === drawn && copyStillSent.unseen === said) return undefined;
        copyStillSent = { image: drawn, unseen: said };
        return livePictureOf(drawn, 'copy', Date.now(), unseen);
      }
      // A hall screen here: its picture, as in alpha.22; the copy, if one was open, goes.
      closeLiveCopy();
      const image = await hall.webContents.capturePage();
      // Taken as its window closed (its screen switched off, say), it is not what the hall shows: none (as captureLocal).
      if (hall.isDestroyed() || outputWindows.get(screenId) !== hall || !showingNow().has(screenId))
        return null;
      return livePictureOf(image, 'screen', Date.now());
    },
    send: (picture) => {
      studio.sendLive(picture);
    },
    log: (line) => {
      log.info(line);
    },
    // Another backdrop, the studio minimized or closed: the copy goes at once.
    stopped: () => {
      closeLiveCopy();
    },
  });
  // Tests only (never a packaged Drashti): whether Live's stills are being taken, how many have been, and Live's copy
  // while it is open (its size inside, frames a second, muted, its warm-up as loaded).
  if (!packaged())
    (globalThis as { drashtiTestStudioLive?: () => unknown }).drashtiTestStudioLive = () => {
      const win = liveCopyWindow;
      const copy =
        win && !win.isDestroyed() && liveCopy.isOpen
          ? (() => {
              const [width = 0, height = 0] = win.getContentSize();
              const warmUp = URL.canParse(win.webContents.getURL())
                ? new URL(win.webContents.getURL()).searchParams.get('warmUp')
                : null;
              return {
                width,
                height,
                frameRate: win.webContents.getFrameRate(),
                muted: win.webContents.isAudioMuted(),
                warmUp,
                paints: liveCopy.paints(),
              };
            })()
          : null;
      return { watching: studioLive.watching, taken: studioLive.taken, copy };
    };
  // The Lower Thirds studio (Session 55, Part 16): a window of its own, where they are made, shown and hidden.
  const studio = new LowerThirdsStudio({
    quitAgain,
    workArea: () =>
      (operatorWindow && !operatorWindow.isDestroyed()
        ? electronScreen.getDisplayMatching(operatorWindow.getBounds())
        : electronScreen.getPrimaryDisplay()
      ).workArea,
    background: () => appearance.background(),
    track: (win) => {
      appearance.track(win);
    },
    closed: () => {
      studioLive.stop();
    },
    minimized: (on) => {
      studioLive.pause(on);
    },
    watchdog,
    lost: (closes) => {
      lostIn('The Lower Thirds studio', closes);
    },
    log: (line) => {
      log.info(line);
    },
  });
  closeStudio = () => studio.close();
  letSimpleMode = () =>
    studioLetsSimpleMode(studio, (text) => {
      sendToOperator(IPC.app.notice, { text });
    });
  stops.add('Lower Thirds studio', () => {
    studio.close();
    // Closing the studio stops Live, which closes its copy; said again here, so nothing keeps the quit waiting.
    closeLiveCopy();
  });
  handleStudio({
    studio,
    fromOperator,
    get: (id) => lowerThirds.get(id),
    engine,
    live: studioLive,
    log: (line) => {
      log.info(line);
    },
  });
  const fromLowerThirds = (e: IpcMainInvokeEvent) => fromOperator(e) || studio.isPage(e.sender);
  const lowerThirdsChanged = () => {
    const list = lowerThirds.list();
    sendToOperator(IPC.lowerThirds.changed, list);
    studio.send(list);
    // A phone lists them too (Session 54, D5).
    network?.hint('lowerThirds');
  };
  const notLowerThirdOperator = {
    ok: false as const,
    message: 'Only the operator window and the Lower Thirds studio can change lower thirds.',
  };
  const lowerThirdIds = z.array(idSchema).max(500);
  handle(IPC.lowerThirds.list, () => lowerThirds.list());
  handle(IPC.lowerThirds.save, (e, id, raw) => {
    if (!fromLowerThirds(e)) return notLowerThirdOperator;
    const which = idSchema.nullable().safeParse(id);
    const input = lowerThirdInputSchema.safeParse(raw);
    if (!which.success || !input.success)
      return { ok: false as const, message: 'That lower third cannot be kept: it needs words on a line.' };
    const saved =
      which.data === null
        ? lowerThirds.create(input.data)
        : lowerThirds.update(which.data, input.data)
          ? which.data
          : null;
    if (saved === null) return { ok: false as const, message: 'That lower third no longer exists.' };
    lowerThirdsChanged();
    // One on the screens takes its new words and look at once, without playing its in again.
    const shown = lowerThirds.get(saved);
    if (shown && engine.current.layers.lowerThird?.id === saved)
      engine.dispatch({ type: 'showLowerThird', lowerThird: shown });
    log.info(`Lower thirds: ${which.data === null ? 'made' : 'changed'} one`);
    // Just made or changed, it is the one that may be shown next: the screens make it ready.
    pointAhead.point({ lowerThirdId: saved });
    return { ok: true as const, id: saved };
  });
  handle(IPC.lowerThirds.remove, (e, raw) => {
    if (!fromLowerThirds(e)) return notLowerThirdOperator;
    const ids = lowerThirdIds.safeParse(raw);
    if (!ids.success) return { ok: false as const, message: 'Those lower thirds cannot be deleted.' };
    const removed = lowerThirds.remove(ids.data);
    if (removed.length > 0) lowerThirdsChanged();
    return { ok: true as const, ids: removed };
  });
  handle(IPC.lowerThirds.restore, (e, raw) => {
    if (!fromLowerThirds(e)) return notLowerThirdOperator;
    const ids = lowerThirdIds.safeParse(raw);
    if (!ids.success) return { ok: false as const, message: 'Those lower thirds cannot be brought back.' };
    const back = lowerThirds.restore(ids.data);
    if (back.length > 0) lowerThirdsChanged();
    return { ok: true as const, ids: back };
  });
  // A lower third's logo (alpha.28): a picture chosen in the open dialog, added to the library (the user's own picture,
  // in its media folder), as a slide's picture is.
  handle(IPC.lowerThirds.pickLogo, async (e) => {
    if (!fromLowerThirds(e)) return notLowerThirdOperator;
    const parent = BrowserWindow.fromWebContents(e.sender);
    if (!parent) return { ok: true as const, mediaId: null };
    const picked = await dialog.showOpenDialog(parent, {
      title: 'Choose a logo',
      buttonLabel: 'Choose',
      properties: ['openFile'],
      filters: [IMAGE_FILE_FILTER],
    });
    const file = picked.canceled ? null : (picked.filePaths[0] ?? null);
    if (file === null) return { ok: true as const, mediaId: null };
    if (mediaKindOf(file) !== 'image')
      return {
        ok: false as const,
        message: unreadPictureWords(extOf(file)) ?? 'Choose a picture such as JPEG or PNG.',
      };
    if (!fromLowerThirds(e)) return notLowerThirdOperator;
    return pictures.take(file);
  });
  // The MIDI controller's settings: which device, and what its notes and controllers do.
  const midiNow = () => midiSettingsNow(settings.get('midi'));
  // The MIDI devices the operator window sees, and what a phone asked it to learn (Session 54: the phone as a full
  // Drashti chooses among this computer's own devices, and learns from a press on its controller).
  let seenMidi: MidiSeen | null = null;
  let midiLearning: MidiLearnable | null = null;
  /** Keep MIDI settings, the window's or a phone's alike: a learn waiting is done, and the phones read them again. */
  const keepMidi = (raw: unknown) => {
    const parsed = midiSettingsSchema.safeParse(raw);
    if (!parsed.success) return { ok: false as const, message: 'Those MIDI settings cannot be kept.' };
    settings.set('midi', parsed.data);
    midiLearning = null;
    net.hint('setup');
    return { ok: true as const, settings: parsed.data };
  };
  handle(IPC.midi.get, () => midiNow());
  handle(IPC.midi.set, (e, raw) =>
    fromOperator(e)
      ? keepMidi(raw)
      : { ok: false as const, message: 'Only the operator window can set up MIDI.' },
  );
  handle(IPC.midi.report, (e, raw) => {
    const seen = fromOperator(e) ? midiSeenSchema.safeParse(raw) : null;
    if (seen?.success && JSON.stringify(seen.data) !== JSON.stringify(seenMidi)) {
      seenMidi = seen.data;
      net.hint('setup');
    }
    return null;
  });

  // ---- the local network ----------------------------------------------------------
  // Phones and tablets on the mandir's Wi-Fi, once paired (docs/reference/phones.md). Off until
  // the operator turns it on (Pro Mode only); the server runs in a worker of its own.
  /** The playlist open in Pro Mode's window, as it says. */
  let openInPro: string | null = null;
  /** Make a slide… (alpha.21): the playlist a made slide can go into, Pro Mode's open one (a playlist, not a folder). */
  const openPlaylistForSlides = (): { id: string; name: string } | null => {
    if (mode !== 'pro' || openInPro === null) return null;
    const row = libraryDb
      .prepare(
        'SELECT id, name FROM playlists WHERE id = ? AND deleted_at IS NULL AND is_folder = 0 AND is_template = 0',
      )
      .get(openInPro) as { id: string; name: string } | undefined;
    return row ?? null;
  };
  /**
   * Make a slide… (alpha.21): the part of a PDF page, drawn at the hall's picture size, kept in the library as a
   * picture (an import, as any picture is), a presentation of one slide holding it, and a row at the end of the open
   * playlist when asked; the operator window is told, for its Undo.
   */
  keepPageSlide = async (png, name, place, current) => {
    const playlist = place === 'playlist' ? openPlaylistForSlides() : null;
    const canKeep = () =>
      current() &&
      (place !== 'playlist' || (playlist !== null && openPlaylistForSlides()?.id === playlist.id));
    const cancelled = {
      ok: false as const,
      message: 'The editor or open playlist changed. Choose where the slides go and try again.',
    };
    if (!canKeep()) return cancelled;
    // The picture's file is named as its slide is (Media lists it by that name).
    const file = `${cutText(name.replace(/[\\/:*?"<>|]/gu, ' ').trim(), 120) || 'Page'}.png`;
    const pages = Array.isArray(png) ? png : [png];
    const mediaIds: string[] = [];
    for (const [index, picture] of pages.entries()) {
      if (!canKeep()) return cancelled;
      const kept = await pictures.keep(
        picture,
        pages.length === 1 ? file : `${String(index + 1)} ${file}`,
        'drashti-page-slide-',
      );
      if (!kept.ok) return kept;
      mediaIds.push(kept.mediaId);
    }
    if (!canKeep()) return cancelled;
    const libraryId = presentations.ensureLibrary('Default');
    const size = pictureSize(screenRepo.allScreens(), screenRepo.firstGroup('audience'));
    const madeName = presentations.uniqueName(libraryId, name);
    const { id, itemId } = libraryDb.transaction(() => {
      const id = presentations.insert(pageSlidePresentation(libraryId, madeName, mediaIds, size));
      const [itemId = null] = playlist
        ? playlists.addItems(playlist.id, null, [{ kind: 'presentation', presentationId: id }])
        : [];
      return { id, itemId };
    })();
    contentChanged([id]);
    if (itemId !== null) playlistsChanged();
    sendToOperator(IPC.slideEditor.slideMade, { presentationId: id, name: madeName, itemId });
    log.info(`Library: a slide made from a PDF page${itemId !== null ? ', in the open playlist' : ''}`);
    return {
      ok: true,
      presentationId: id,
      name: madeName,
      playlist: itemId !== null && playlist ? playlist.name : null,
    };
  };
  // The playlists an earlier Drashti shared with its phones, and what its phones left half sent (network/phones/phone-files.ts).
  const phoneFiles = new PhoneFiles({
    settings,
    playlists,
    dir: join(mediaDir, UPLOADS_DIR),
    log: (message) => {
      log.warn(message);
    },
  });
  // The library's changes a phone makes as the window does (Session 54, the phone as a full Drashti): filled in
  // below, where the window's own requests for them are registered.
  let playlistChanges: PlaylistChanges | null = null;
  // The phone's own (Session 55, Part 9): the wallpapers (made above), and the quick bar's pins (set further down).
  const wallpapers = (): WallpaperService => {
    return wallpaperService;
  };
  let quickBarNow: { view(): QuickPin[]; set(pins: QuickPin[]): QuickBarResult } | null = null;
  const STILL_STARTING = { ok: false as const, message: 'Drashti is still starting: try again in a moment.' };
  let presentationChanges: Pick<DesktopLibrary, 'removePresentations' | 'restorePresentations'> | null = null;
  // The chat with paired phones (alpha.23, QA23-CHAT-1, main/chat/): the day's chat in one file of the data folder
  // (never the library, so never a backup or a Report a Problem), its rules, and the phones from the Chat QR, paired
  // for the day. Every message is kept in the chat logs, a file a day in the data folder's chat/logs (alpha.27, the
  // owner's "save the logs"; deleted and cleared ones too); nothing of a message or a name is ever in Drashti's log.
  const chatLog = (level: 'info' | 'warn', message: string) => {
    if (level === 'warn') log.warn(message);
    else log.info(message);
  };
  // Its clock is the schedules' (scheduleNow): only a test moves it (DRASHTI_TEST_ARTI_CLOCK, never when packaged), so
  // a test steps midnight and the Chat QR's 10 minutes; the day, the Chat QR and every chat limit read it alike.
  const chatStore = new ChatStore({
    file: join(userDataDir, 'chat', 'today.json'),
    now: scheduleNow,
    log: chatLog,
  });
  chatStore.load();
  const chatLogs = new ChatLogs({
    folder: join(userDataDir, 'chat', 'logs'),
    now: scheduleNow,
    log: chatLog,
  });
  // The operator's Chat section reads the chat again a moment after a change: one view for a burst of messages, at
  // most twice a second (review S2).
  let chatViewWaiting = false;
  const chatChanged = () => {
    if (chatViewWaiting) return;
    chatViewWaiting = true;
    setTimeout(() => {
      chatViewWaiting = false;
      if (stops.done) return;
      sendToOperator(IPC.chat.changed, net.chatView());
    }, 500);
  };
  const chat = new ChatService({
    store: chatStore,
    now: scheduleNow,
    toPhones: (event) => {
      net.chatEvent(event);
    },
    changed: chatChanged,
    devicesChanged: () => {
      net.chatDevicesChanged();
    },
    log: chatLog,
    keep: chatLogs,
  });
  const net = new NetworkService({
    // Phones and tablets work only while Drashti is let in (Session 54): every request, pairing and file refused.
    letIn: isLetIn,
    devices: new DeviceRepo(db),
    write: (key, run) => {
      later.write(key, run);
    },
    settings,
    nodePort: () => nodeService?.portInUse ?? null,
    spawn: () =>
      perfNetworkInMain
        ? inProcessNetworkWorker()
        : spawnNetworkWorker((line) => {
            log.info(`[network worker] ${line}`);
          }),
    serverOptions: (port) => ({
      port,
      bind: networkLocalOnly || perfTest ? '127.0.0.1' : '0.0.0.0',
      webDir: rendererDir(),
      ffmpeg: findFfmpeg({
        packaged: packaged(),
        resourcesPath: process.resourcesPath,
        appPath: app.getAppPath(),
        platform: process.platform,
        arch: process.arch,
        override: sw('DRASHTI_FFMPEG'),
      }),
      previewDir: join(app.getPath('userData'), 'Network', 'previews'),
      localName: localName(),
      refuseLoopback: networkRefuseLoopback,
    }),
    localName: () => networkShown?.localName ?? localName(),
    // Tests only: a file's addresses, so an end-to-end test moves this computer to another network (alpha.28).
    ...(networkShown
      ? { interfaceAddresses: () => networkShown.addresses }
      : networkAddressesFile
        ? { interfaceAddresses: () => addressesFromFile(networkAddressesFile) }
        : { goesOutBy }),
    // The secure address for Remote and Stage phones (alpha.28): its certificate for this computer's own addresses
    // and name (never the shown placeholders), its authority's key with the system's secure storage.
    phoneTls: ((store) => ({
      kept: () => store.kept(),
      prepare: () => store.prepare(phoneNames(localInterfaceAddresses(), localName())),
    }))(new PhoneTlsStore(app.getPath('userData'), safeStorage, noSafeStorage)),
    engine: {
      dispatch: (command) => engine.dispatch(command),
      snapshot: () => withoutCaptions(engine.snapshot()),
      state: () => stateWithoutCaptions(engine.current),
    },
    // A phone's Save captures nothing while the stream is on air or recording (C6's review, MEDIUM 3).
    onAir: () => streaming.inUse() || testOnAir,
    nativeSlidePicture: (slide, looks, current, signal) =>
      captureWithShowAbort(
        (changed) => engine.onChange(changed),
        current,
        signal,
        (stopped) => pdfCopies.picture(slide, looks, current, stopped),
      ),
    reads: {
      playlists: () => playlists.tree(),
      items: (playlistId) => playlists.itemsOf(playlistId),
      presentation: (id) => (isRepeatId(id) || isPassageId(id) ? playableDoc(id) : phonesPresentation(id)),
      // The presenter's remote (Session 18): the library a page at a time (no files), and searched.
      library: (offset, limit) => {
        const all = presentations.list();
        return {
          total: all.length,
          presentations: all.slice(offset, offset + limit).map((p) => ({
            id: p.id,
            name: p.name,
            libraryName: p.libraryName,
            slideCount: p.slideCount,
            category: listedKirtan(p.kirtan)?.category ?? null,
          })),
        };
      },
      search: (query) => search.search(query),
      shastraTexts: () =>
        shastra.list().map((t) => ({ name: t.name, abbreviation: t.abbreviation, itemCount: t.itemCount })),
      passage: (reference) => shastra.resolve(reference),
      messages: () => messageTemplates.list(),
      mediaSource: (mediaId) =>
        previewSource(mediaId, {
          mediaDir,
          kindAndFile: (id) => media.kindAndFile(id),
          display: (id, key) => {
            const found = media.file(id);
            return found?.sha256 && !found.missing ? displayCopies.relativePath(found.sha256, key) : null;
          },
          sharpened: (id, step) => {
            const found = media.file(id);
            return found && !found.missing ? sharpened.relativePath(found.sha256, step) : null;
          },
          // A picture's blurred copy (Session 55, D): a phone draws it behind a photo as the screens do.
          blurred: (id) => {
            const found = media.file(id);
            return found && !found.missing ? blurred.relativePath(found.sha256) : null;
          },
        }),
      // A sound plays on a phone only while a playlist shared with phones has it (Session 54, D3).
      sharedSound: (mediaId) =>
        sharedSoundFile(mediaId, {
          mediaDir,
          kindAndFile: (id) => media.kindAndFile(id),
          shared: (id) => playlists.isSharedMedia(id),
        }),
      stage: () => {
        const groupId = screenRepo.firstGroup('stage');
        return { groupId, languages: groupId ? looks.liveLanguages(groupId) : null };
      },
      // A layout's audience picture box on a tablet (Session 51): the hall as this computer's stage screens draw it.
      hallGroups: () => screenRepo.groups(),
      hall: () => ({ groupId: screenRepo.firstGroup('audience') }),
      // Audience and Stage (Session 50): a Remote says which are off.
      switches: () => manager.switches(),
      clockStyle: mainClockStyle,
    },
    // The phone as a mirror of the operator window (Session 54, D5): read as the window reads them, never changed.
    mirror: {
      media: () =>
        media.list().map((m) => ({
          id: m.id,
          name: m.name,
          kind: m.kind,
          missing: m.missing,
          unplayable: m.unplayable,
        })),
      lowerThirds: () => lowerThirds.list(),
      music: () =>
        music.view().playlists.map((p) => ({ id: p.id, name: p.name, trackCount: p.tracks.length })),
      keys: () => ({ platform: process.platform, singleKeys: settings.get('singleLetterKeys') !== false }),
      // An item's first step in a Repeat Slides playlist (D5 review), as the window's Start on an item finds it.
      repeatStep: (playlistId, itemId) =>
        playableDoc(repeatPresentationId(playlistId))?.groups.find((g) => g.id === itemId)?.slides[0]
          ?.index ?? null,
    },
    audio: { music, stepsAside: () => stepsAside, setStepsAside: setMusicStepsAside },
    playMusic: (who, playlistId, index) => {
      const played = music.play(playlistId, index);
      if (played.ok) log.info(`Music: ${who} played it`);
      return played.ok ? { ok: true as const } : { ok: false as const, message: played.message };
    },
    chat,
    chatChanged,
    chatNow: scheduleNow,
    // The phone as a full Drashti (Session 54): the computer's screens and Audience and Stage, as the window's own
    // requests change them; covering the controls is asked in the computer's own box, never taken from a phone.
    desktop: {
      screens: {
        snapshot: () => screens.snapshot(),
        controlsDisplayId: () => operatorDisplayId(),
        createGroup: (name) => screenChanges.createGroup(name),
        renameGroup: (id, name) => screenChanges.renameGroup(id, name),
        setGroupRole: (id, role) => screenChanges.setGroupRole(id, role),
        deleteGroup: (id) => screenChanges.deleteGroup(id),
        assignDisplay: (groupId, displayId, options) =>
          screenChanges.assignDisplay(groupId, displayId, options),
        updateScreen: (id, patch, options) => screenChanges.updateScreen(id, patch, options),
        setDisplayJob: (displayId, job, options) => screenChanges.setJob(displayId, job, options),
        removeScreen: (id) => screenChanges.removeScreen(id),
        identify: () => {
          screenChanges.identify();
        },
        pending: () => keepScreens.current(),
        keep: () => keepScreens.keep(),
        goBack: () => keepScreens.goBack(),
      },
      switches: {
        get: () => screenSwitches.get(),
        asksFirst: (which) => screenSwitches.asksFirst(which),
        turn: (which, on) => screenSwitches.turn(which, on),
      },
      // The stage layout every stage screen shows (Session 55), as the Stage screen panel's Layout chooses it.
      stageLayouts: {
        list: () => stageLayouts.list().map(({ id, name }) => ({ id, name })),
        chosenId: () => stageLayouts.chosenId(),
        choose: (id) => stageLayouts.choose(id),
      },
      inputs: {
        view: () => inputs.view(),
        access: () => inputs.access(),
        cameras: () => seenCameras,
        add: (fields) => inputs.add(fields),
        update: (id, fields) => inputs.update(id, fields),
        remove: (id) => inputs.remove(id),
      },
      midi: {
        view: () => ({ settings: midiNow(), seen: seenMidi, learning: midiLearning }),
        listen: () => {
          sendToOperator(IPC.midi.ask, { listen: true });
        },
        set: (next) => {
          const kept = keepMidi(next);
          if (kept.ok) sendToOperator(IPC.midi.changed, kept.settings);
          return kept;
        },
        learn: (action) => {
          midiLearning = action;
          sendToOperator(IPC.midi.ask, { listen: true });
          sendToOperator(IPC.midi.ask, { learn: action });
          net.hint('setup');
        },
      },
      library: {
        newFromWords: (name, words) => wordsChanges.newFromWords(name, words),
        removePresentations: (ids) =>
          presentationChanges?.removePresentations(ids) ?? { ok: false, message: 'Nothing was removed.' },
        restorePresentations: (ids) =>
          presentationChanges?.restorePresentations(ids) ?? { ok: false, message: 'Nothing was restored.' },
        playlists: () => playlistChanges,
      },
      simple: () => simpleNow(),
      confirmCover: async (question) => {
        const box = coverBox(question, process.platform);
        const parent = operatorWindow && !operatorWindow.isDestroyed() ? operatorWindow : undefined;
        const answer = parent ? await dialog.showMessageBox(parent, box) : await dialog.showMessageBox(box);
        return answer.response === 1;
      },
    },
    files: phoneFiles,
    // The phone's own (Session 55, Part 9): each the very function the window's own request calls.
    phone: {
      wallpapers: {
        view: () => wallpapers().view(),
        choose: (id) => wallpapers().choose(id),
        rename: (id, name) => wallpapers().rename(id, name),
        remove: (id) => wallpapers().remove(id),
        restore: (id) => wallpapers().restore(id),
      },
      quickBar: {
        view: () => quickBarNow?.view() ?? [],
        set: (pins) => quickBarNow?.set(pins) ?? STILL_STARTING,
      },
      looks: {
        look: (mediaId) => (MEDIA_ID_PATTERN.test(mediaId) ? media.look(mediaId) : null),
        photo: (mediaId) => MEDIA_ID_PATTERN.test(mediaId) && media.photoByDefault(mediaId),
        set: (mediaId, look) => keepLook(mediaId, look),
      },
      rename: {
        media: (mediaId, name) => renameMediaFile(mediaId, name),
        presentation: (presentationId, name) => renamePresentationNamed(presentationId, name),
      },
      whenEnds: (itemId, whenEnds) => playlistChanges?.setWhenEnds(itemId, whenEnds) ?? STILL_STARTING,
    },
    // With the window request's own arguments where a phone's has them (Session 55, Part 9: Simple Mode's bounds).
    refused: (channel, args) => refusalFor(channel, args) !== undefined,
    giveWay: giveWayFor,
    // In words true for this computer's access (Session 55).
    refusal: () => simpleRefusalText(modes.simpleOnly()),
    // In Simple Mode a phone does only what its window does (Session 55, the owner's answer of 30 Oct 2026).
    simple: simplePhones,
    // A phone's PowerPoint or PDF from an open playlist, in its row (alpha.23, QA23-PHONE-1), as Simple Mode's reads.
    phoneLists: {
      activePlaylist: (id) => playlists.activePlaylist(id),
      plays: (id, from) => playlists.playsPresentation(id, from),
      // Which are a phone's PowerPoint or PDF, a playlist's rows in one query (the review's S2).
      decks: (ids) => presentations.phoneDecks(ids),
    },
    changed: (status) => {
      sendToOperator(IPC.network.changed, status);
    },
    log: (level, message) => {
      if (level === 'warn') log.warn(message);
      else log.info(message);
    },
    notice: (text) => sendToOperator(IPC.app.notice, { text }),
    now: Date.now,
    // Sabha flow (alpha.23): the operator's current flow and its pages, read only, as the window's flow:get and
    // flow:page answer them; and the tools Simple Mode Features brought in (a phone shows the flow there only while it
    // is one).
    flow: {
      snapshot: () => flowStore.snapshot(),
      page: (flowId, page) => flowStore.page(flowId, page),
    },
    simpleFeatures: () => simpleChosen(),
  });
  network = net;
  // Each change of the Sabha flow, and the one kept from the last run once it is loaded (a phone may have read none
  // before), told to the phones.
  flowToPhones = () => {
    net.hint('flow');
  };
  void flowLoaded.then(flowToPhones);
  stops.add('network', () => net.close());
  // The chat's day (alpha.23): a new day empties it (and unpairs its phones) within a minute of midnight, even with no
  // one asking; what waits to be written is written as Drashti quits.
  const chatDayCheck = setInterval(() => {
    chat.tick();
  }, 60_000);
  chatDayCheck.unref();
  stops.add('chat', () => {
    clearInterval(chatDayCheck);
    chatStore.flush();
    chatLogs.flush();
  });
  const osc = new OscService({
    settings: { get: (key) => settings.get(key), set: laterSetting },
    letIn: isLetIn,
    canConfigure: () => mode === 'pro',
    run: (action) => net.runShowAction(action).status === 200,
    changed: (status) => sendToOperator(IPC.osc.changed, status),
    log: (level, message) => {
      if (level === 'warn') log.warn(message);
      else log.info(message);
    },
  });
  void osc.resume();
  stops.add('OSC', () => osc.close());
  handle(IPC.osc.status, (e) => {
    if (!fromOperator(e)) throw new Error('Only the operator window can read OSC settings.');
    return osc.status();
  });
  handle(IPC.osc.configure, (e, settings) =>
    fromOperator(e)
      ? osc.configure(settings)
      : { ok: false as const, message: 'Only the operator window can change OSC settings.' },
  );

  // ---- output nodes (Session 13) ----------------------------------------------------------------
  const nodeRepo = new NodeRepo(db);
  // Asked of every screen, so once for each list: for each of 2,000 pictures it held Main most of a second (alpha.33).
  let copySizes: readonly PixelSize[] = [];
  const wanted = new WantedMedia(
    db,
    // The wallpapers' pictures (Session 55, Part 6), so a node shows the chosen one at once.
    () => wallpaperService.pictureIds(),
    Date.now,
    // A picture's sharpened copy (Session 26f), once it is ready: one more file for the node, copied as
    // media is, right after the picture's own.
    {
      sizes: () => JSON.stringify((copySizes = displayTargets())),
      display: (mediaId) => {
        const found = media.file(mediaId);
        const copy =
          found?.sha256 && !found.missing
            ? displayCopies.ready(found.sha256, media.look(mediaId), copySizes)
            : null;
        return copy
          ? { id: displayMediaId(mediaId, copy.key), sha256: copy.hash, bytes: copy.bytes, ext: copy.ext }
          : null;
      },
      want: (mediaId) => {
        const look = media.look(mediaId);
        const step = look ? sharpenStep(look.sharpness) : 0;
        const found = step > 0 ? media.file(mediaId) : null;
        const file = found && !found.missing ? sharpened.fileOf(found.sha256, step) : null;
        return file
          ? { id: copyMediaId(mediaId, step), sha256: file.hash, bytes: file.bytes, ext: file.ext }
          : null;
      },
      // A picture's blurred copy (Session 55, D), once it is ready and the picture is drawn with it.
      blurred: (mediaId) => {
        const found = media.file(mediaId);
        if (!found || found.missing || !fillsWithBlur(mediaId, media.look(mediaId))) return null;
        const file = blurred.fileOf(found.sha256);
        return file ? { id: blurMediaId(mediaId), sha256: file.hash, bytes: file.bytes, ext: 'jpg' } : null;
      },
      source: (copyId) => {
        const display = displayOfId(copyId);
        if (display) {
          const found = media.file(display.mediaId);
          const file =
            found?.sha256 && !found.missing ? displayCopies.fileOf(found.sha256, display.key) : null;
          return file
            ? { path: join(mediaDir, file.path), sha256: file.hash, bytes: file.bytes, ext: file.ext }
            : null;
        }
        const blurOf = blurOfId(copyId);
        if (blurOf) {
          const found = media.file(blurOf);
          const relative = found && !found.missing ? blurred.relativePath(found.sha256) : null;
          const file = found ? blurred.fileOf(found.sha256) : null;
          return relative && file
            ? { path: join(mediaDir, relative), sha256: file.hash, bytes: file.bytes, ext: 'jpg' }
            : null;
        }
        const copy = copyOfId(copyId);
        const found = copy ? media.file(copy.mediaId) : null;
        if (!copy || !found || found.missing) return null;
        const relative = sharpened.relativePath(found.sha256, copy.step);
        const file = sharpened.fileOf(found.sha256, copy.step);
        return relative && file
          ? { path: join(mediaDir, relative), sha256: file.hash, bytes: file.bytes, ext: file.ext }
          : null;
      },
    },
  );
  wantedMedia = wanted;
  const mainName = () =>
    testComputerName ?? localName()?.replace(/\.local$/u, '') ?? hostname().replace(/\.local$/u, '');
  /** Main's identity for its nodes, read (or made) once, when a node is paired or being paired. */
  let identityLoad: IdentityLoad | null = null;
  /** How each of Main's own outputs draws (they report every few seconds), for the dashboard. */
  const localReports = new Map<
    string,
    { droppedFrames: number; paintedRev: number; missingFonts: string[] }
  >();
  // A paired node's report (x49) is kept by Main's reports, made further on: until then, the node keeps it.
  let reportsForNodes: ReportService | null = null;
  const nodes = new NodeService({
    nodes: nodeRepo,
    write: (key, run) => {
      later.write(key, run);
    },
    screens: screenRepo,
    settings,
    phonePorts: () => net.ports,
    pointed: () => pointAhead.current(),
    spawn: () =>
      spawnLinkWorker((line) => {
        log.info(`[node link worker] ${line}`);
      }),
    identity: () => {
      if (!identityLoad) {
        identityLoad = loadIdentity(userDataDir, mainName(), {
          log: (line) => {
            log.warn(line);
          },
        });
        // Could not be read (Session 23): the operator is told now, and Screens > Nodes says it too.
        if (!identityLoad.ok) {
          const text = identityLoad.problem;
          if (startNoticeTaken) sendToOperator(IPC.app.notice, { text });
          else startNotice = startNotice ? `${startNotice}\n\n${text}` : text;
        }
      }
      if (!identityLoad.ok) return { problem: identityLoad.problem };
      const kept = identityLoad.identity;
      return {
        cert: kept.certPem,
        key: kept.keyPem,
        fingerprint: kept.fingerprint,
        id: kept.id,
        name: mainName(),
      };
    },
    newIdentity: () => {
      identityLoad = { ok: true, identity: makeNewIdentity(userDataDir, mainName()) };
    },
    version: appVersion(),
    clockStyle: mainClockStyle,
    // A node with no audience screen of its own draws this hall in a stage layout's box (Session 51).
    hall: hallHere,
    // A node's screen being adjusted in Screens shows its grid too (x27).
    adjusting: (screenId) => adjustingScreen(screenId),
    // Listening on this computer only (tests, the performance check), this computer is the only address.
    addresses: () =>
      networkLocalOnly || perfTest
        ? ['127.0.0.1']
        : [
            ...localInterfaceAddresses().filter((a) => !a.includes(':')),
            ...(localName() ? [localName() ?? ''] : []),
          ],
    bind: networkLocalOnly || perfTest ? '127.0.0.1' : '0.0.0.0',
    engine: {
      snapshot: () => withoutCaptions(engine.snapshot()),
      state: () => stateWithoutCaptions(engine.current),
      rev: () => engine.rev,
      acceptsPress: (rev, session, press) => engine.acceptsPress(rev, session, press),
      session: engine.session,
    },
    runShowAction: (command, who) => net.runShowAction({ op: 'command', args: command }, who),
    wanted: (state, everything) => wanted.list(state, everything),
    wantedSoon: (state, everything) => wanted.listSoon(state, everything),
    mediaFile: (mediaId) => wanted.source(mediaId, mediaDir),
    nodeReport: (node, body) =>
      reportsForNodes
        ? reportsForNodes.fromNode(node, body)
        : Promise.resolve({ ok: false as const, message: 'Main is starting: the report goes in a moment.' }),
    onAir: () => streaming.inUse(),
    changed: (status) => {
      engine.videoCuePageJoined('');
      sendToOperator(IPC.nodes.changed, status);
    },
    screensChanged: () => {
      sendToOperator(IPC.screens.changed, screens.snapshot());
      slideEditor?.send(IPC.screens.changed, screens.snapshot());
      // A node's displays or screens changed: copies follow the screens' size, a node's included (Session 26h).
      void sharpened.screensChanged();
    },
    thumbs: (thumbs) => {
      sendToOperator(IPC.nodes.thumbs, thumbs);
    },
    // A paired computer's screen could not play a video (Q60-44, the owner's answer A): it keeps what it showed; the
    // video plays on everywhere else, and the operator is told, once for each node and showing (media/playing/cannot-play.ts).
    videoCue: (nodeId, report) => {
      if (
        screenRepo.screen(report.screenId)?.nodeId !== nodeId ||
        engine.current.videoCue?.id !== report.cueId
      )
        return;
      // Still copying the cue's file there: not waited for until its page has loaded it (N2, NodeCopies); a ready taken
      // back (U4): not ready, and no failure.
      nodeScreenCueWord(engine, nodeCopies, report.cueId, `node:${nodeId}:${report.screenId}`, report.state);
    },
    cannotPlay: (node, report) => {
      const file = media.kindAndName(report.mediaId);
      if (file?.kind !== 'video') return;
      // Its screen's words, as Screens says them (S1-1): a node's screens are among all the screens, never this
      // computer's own list, which named it by its id.
      const screen = screenWords().get(report.screenId) ?? report.screenId;
      const told = nodeCannotPlay.heard(node, screen, file, report);
      if (!told) return;
      log.warn(told.log);
      sendToOperator(IPC.app.notice, { text: told.notice });
    },
    localOutputs: () =>
      manager.status().flatMap((st): NodeOutputStatus[] =>
        st.state === 'showing' || st.state === 'missing-display' || st.state === 'disabled'
          ? [
              {
                screenId: st.screenId,
                state: st.state,
                displayId: st.displayId,
                droppedFrames: localReports.get(st.screenId)?.droppedFrames ?? 0,
                paintedRev: localReports.get(st.screenId)?.paintedRev ?? -1,
                ...((localReports.get(st.screenId)?.missingFonts.length ?? 0) > 0
                  ? { missingFonts: localReports.get(st.screenId)?.missingFonts }
                  : {}),
              },
            ]
          : [],
      ),
    notice: (text) => sendToOperator(IPC.app.notice, { text }),
    log: (level, message) => {
      if (level === 'warn') log.warn(message);
      else log.info(message);
    },
    now: Date.now,
    portOverride: nodePortOverride,
    copyRateOverride: testCopyRate,
  });
  nodeService = nodes;
  nodes.resume();
  // With the nodes known: the phones' secure address keeps off their port.
  net.resume();
  stops.add('nodes', () => nodes.close());
  // Pictures of Main's own outputs for the dashboard, every few seconds while it is open.
  let localThumbs: NodeJS.Timeout | null = null;
  const captureLocal = () => {
    for (const [screenId, win] of outputWindows) {
      if (win.isDestroyed()) continue;
      void win.webContents
        .capturePage()
        .then((image) => {
          if (image.isEmpty()) return;
          // Taken as its window closed (its screen switched off, say: Session 51), it is not what its display
          // shows: never sent, so the dashboard never shows it.
          const state = manager.status().find((st) => st.screenId === screenId)?.state;
          if (win.isDestroyed() || outputWindows.get(screenId) !== win) return;
          if (state !== 'showing' && state !== 'stopped') return;
          const jpeg = image.resize({ width: 320, quality: 'good' }).toJPEG(60).toString('base64');
          const thumb: ScreenThumb = {
            screenId,
            nodeId: null,
            url: `data:image/jpeg;base64,${jpeg}`,
            at: Date.now(),
          };
          sendToOperator(IPC.nodes.thumbs, [thumb]);
        })
        .catch(() => undefined);
    }
  };
  const notNodesOperator = { ok: false as const, message: 'Only the operator window can change the nodes.' };
  handle(IPC.nodes.status, () => nodes.status());
  handle(IPC.nodes.startPairing, (e) => (fromOperator(e) ? nodes.startPairing() : notNodesOperator));
  handle(IPC.nodes.cancelPairing, (e) => (fromOperator(e) ? nodes.cancelPairing() : notNodesOperator));
  handle(IPC.nodes.rename, (e, id, name) => (fromOperator(e) ? nodes.rename(id, name) : notNodesOperator));
  handle(IPC.nodes.remove, (e, id) => {
    if (!fromOperator(e)) return notNodesOperator;
    const removed = nodes.remove(id);
    // Its screens went with it (Session 51): the hall's picture may be another group's now. Reconciled, as after any
    // change to the screens, so this computer's stage screens, the other nodes and a tablet's stage display are told
    // (onChange). Not on every node report (the dependency the service calls): each would push every node's screens.
    if (removed.ok) manager.reconcile();
    return removed;
  });
  handle(IPC.nodes.newIdentity, (e) => (fromOperator(e) ? nodes.newIdentity() : notNodesOperator));
  handle(IPC.nodes.everything, (e, id, on) =>
    fromOperator(e) ? nodes.setEverything(id, on) : notNodesOperator,
  );
  controllersHaveActions = () => nodes.hasControllerActions();
  handle(IPC.nodes.setControllerAreas, (e, id, areas) =>
    fromOperator(e) ? nodes.setControllerAreas(id, areas) : notNodesOperator,
  );
  handle(IPC.nodes.setController, (e, id, on) =>
    fromOperator(e) ? nodes.setController(id, on) : notNodesOperator,
  );
  handle(IPC.nodes.reload, (e, nodeId, screenId) => {
    if (!fromOperator(e)) return notNodesOperator;
    const sid = idSchema.safeParse(screenId);
    if (!sid.success) return { ok: false as const, message: 'That screen no longer exists.' };
    if (nodeId === null) {
      const win = outputWindows.get(sid.data);
      if (!win || win.isDestroyed()) return { ok: false as const, message: 'That screen is not showing.' };
      // Stopped (given up on, Session 23): Try again, with the watchdog's count starting afresh.
      if (manager.status().some((st) => st.screenId === sid.data && st.state === 'stopped')) {
        log.info('Trying a stopped output again, as the operator asked');
        watchdog.retryNow(win.webContents, 'Try again');
      } else {
        log.info('Reloading an output from the screens dashboard');
        // Screens' Try again for a screen that keeps restarting (a23-heartbeat) too: its restarts start afresh.
        heartbeat.afresh(sid.data);
        win.webContents.reload();
      }
      return { ok: true as const, status: nodes.status() };
    }
    const nid = idSchema.safeParse(nodeId);
    return nid.success
      ? nodes.reload(nid.data, sid.data)
      : { ok: false as const, message: 'That node is no longer paired.' };
  });
  handle(IPC.nodes.identify, (e, nodeId, displayId) => {
    if (!fromOperator(e)) return null;
    const display = typeof displayId === 'number' && Number.isFinite(displayId) ? displayId : null;
    if (nodeId === null) {
      // Main's own: the output on that display says its name, or the display its number.
      const shownOn = listDisplays()
        .map((d, i) => ({ d, n: i + 1 }))
        .filter(({ d }) => display === null || d.id === display);
      for (const { d, n } of shownOn) {
        const st = manager.status().find((x) => x.displayId === d.id && x.state === 'showing');
        const win = st ? outputWindows.get(st.screenId) : undefined;
        const sc = st ? screenRepo.screen(st.screenId) : null;
        if (win && sc)
          sendToPage(win, IPC.output.identify, {
            name: `${n}: ${sc.name}`,
            groupName: screenRepo.groupName(sc.groupId) ?? '',
          });
        else if (operatorDisplayId() !== d.id)
          showDisplayNumber(d, n, { windowed: windowedOutputs, forMs: 5000 });
      }
      return null;
    }
    const nid = idSchema.safeParse(nodeId);
    if (nid.success) nodes.identify(nid.data, display);
    return null;
  });
  handle(IPC.nodes.watch, (e, on) => {
    if (!fromOperator(e)) return null;
    const watching = on === true;
    nodes.watch(watching);
    if (localThumbs) clearInterval(localThumbs);
    localThumbs = null;
    if (watching) {
      captureLocal();
      localThumbs = setInterval(captureLocal, 3000);
    }
    return null;
  });
  /** Each output page's first painted frame already said (its time, on this computer's clock). */
  const firstPaints = new Map<string, number>();
  /** Each output page's warm-up end already said (when it ended, on its page's clock): Session 58, WU-2. */
  const warmUpEnds = new Map<string, number>();
  /** Told as each output page's first frame is said (the opening waits for them: set further down). */
  let firstPainted: () => void = () => undefined;
  handle(IPC.output.report, (e, raw) => {
    // Live's copy (alpha.23) is no screen: of its report only its first painted frame counts, for Live's own wait
    // (until then its pictures are its page's black, a22-review-ltlive S1).
    if (isLiveCopy(e.sender)) {
      const painted = (raw as { firstPaint?: { wallAt?: unknown } | null } | null)?.firstPaint;
      if (typeof painted?.wallAt === 'number') liveCopy.shown();
      return null;
    }
    const screenId = manager.screenIdFor(e.sender.id);
    // Tests only (DRASHTI_TEST_HEARTBEAT_FAST): a page that does not answer sends no report.
    if (screenId && heartbeatDeaf.has(screenId)) return null;
    const r = raw as {
      droppedFrames?: unknown;
      commandMs?: unknown;
      paintedRev?: unknown;
      warming?: unknown;
      missingFonts?: unknown;
      firstPaint?: { rev?: unknown; wallAt?: unknown } | null;
      warmUp?: unknown;
      videos?: unknown;
      deckClips?: unknown;
    } | null;
    // How its page's warm-up ended and how long it took, once per page (Session 58, WU-2).
    const warmUpEnd = warmUpEndOf(r?.warmUp);
    if (screenId && warmUpEnd && warmUpEnds.get(screenId) !== warmUpEnd.at) {
      warmUpEnds.set(screenId, warmUpEnd.at);
      const name = outputNames.get(screenId) ?? 'an output';
      log.info(warmUpEndLine(name, warmUpEnd));
      // Which path it took at its cap: the rest drawn at once (sc-warm), on a line of its own.
      if (warmUpEnd.atOnce) log.info(warmUpAtOnceLine(name));
      // One drawn whole: an output opened from now on draws without a warm-up of its own (outputs/warm-up/outputs-warm.ts), and
      // so does the stream's page (Session 60, X21), never by one begun before the GPU process stopped (alpha.31).
      const counted = outputsWarmed.ended(warmUpEnd, e.sender.id);
      if (counted) streamPageWarmUp.hallEnded(warmUpEnd);
      // Every pass of it drawn: none at the next start (outputs/warm-up/warmed-before.ts).
      if (warmUpEnd.whole) warmedBefore.drewWhole('hall');
    }
    // Its page's first painted frame, once per page: the start's last phase line (Sessions 31–36, PERF-1).
    const first = r?.firstPaint;
    if (
      screenId &&
      typeof first?.rev === 'number' &&
      typeof first.wallAt === 'number' &&
      firstPaints.get(screenId) !== first.wallAt
    ) {
      firstPaints.set(screenId, first.wallAt);
      firstPainted();
      log.info(
        phaseLine(
          `${outputNames.get(screenId) ?? 'an output'} first painted revision ${String(first.rev)}`,
          first.wallAt,
        ),
      );
    }
    if (screenId && typeof r?.droppedFrames === 'number' && typeof r.paintedRev === 'number') {
      const missingFonts = missingFontsIn(r.missingFonts);
      const before = localReports.get(screenId)?.missingFonts.join('|') ?? '';
      if (typeof r.commandMs === 'number')
        health.sample(`output:${e.sender.id}`, 'command-ms', r.commandMs, 250, Date.now());
      watchHealthContents(e.sender);
      health.sample(`output:${e.sender.id}`, 'late-frames', r.droppedFrames, 0, Date.now());
      const videoHealth = videosIn(r.videos);
      if (videoHealth)
        health.sample(
          `output:${e.sender.id}`,
          'video-not-ready',
          videoHealth.filter((v) => !v.paused && v.readyState < 2).length,
          0,
          Date.now(),
        );
      localReports.set(screenId, { droppedFrames: r.droppedFrames, paintedRev: r.paintedRev, missingFonts });
      // A font found missing (or there now): the dashboard says so.
      if (missingFonts.join('|') !== before) nodes.localOutputsChanged();
      hearReport(heartbeat, screenId, r);
      // A deck's step clip with no first frame there yet (alpha.28, the owner's "Measure, then show"): LIVE says it is
      // starting on that screen while its report says so, from 2 s after its step went up (outputs/warm-up/deck-clip-starting.ts).
      const deckClipLog = liveLines.deckClipsHeard(
        screenId,
        deckClipsIn(r.deckClips),
        engine.drawn,
        engine.drawnNow(),
        screenWords().get(screenId) ?? screenId,
      );
      if (deckClipLog !== null) log.info(deckClipLog);
      // A large background losing frames there (s60-video4k3): checked by the manager, told on only as it changes.
      manager.reportSlowVideo(screenId, (raw as { slowVideo?: unknown } | null)?.slowVideo);
      // Reporting from a page loaded since it was given up on: it draws again.
      if (loadedSinceStopped.has(screenId)) manager.setStopped(screenId, false);
      // A page whose picture failed, having painted a change since its last failure (its boundary draws the scene
      // again at each change; a failure would have been said before this report): it draws again (x53). Given up on
      // for it, it is back by itself, no reload.
      const failedAt = pictureFailedAt.get(screenId);
      const win = outputWindows.get(screenId);
      if (failedAt !== undefined && r.paintedRev > failedAt && win && !win.isDestroyed()) {
        pictureFailedAt.delete(screenId);
        watchdog.drawsAgain(win.webContents);
        manager.setStopped(screenId, false);
      }
    }
    return null;
  });
  // Render errors in any window (Session 23): logged; an output draws black and is reloaded once, or given up on if it
  // fails again (x53), unless the video it keeps failing on comes off (keepsFailing, above).
  hearRenderErrors({
    log: (line) => {
      log.warn(line);
    },
    watchdog,
    // The failing output's own page (S1-1): two of one name are each their own.
    failed: ({ name, output }) => {
      const screenId = screenOfOutput(output);
      const failing = failingPage(name, output);
      if (screenId === undefined || !failing) return false;
      // A failure from a draw of what was just taken off is not a new one (keeps-failing.ts): nothing more is done.
      if (
        keepsFailing.stillDrawingWhatWentOff(
          failing.key,
          Date.now(),
          localReports.get(screenId)?.paintedRev ?? null,
        )
      )
        return true;
      pictureFailedAt.set(screenId, engine.rev);
      const tookOff = takeOffWhatFails(name, failing.key, failing.where, 'its picture failed as it drew');
      if (tookOff) keepsFailing.tookOff(failing.key, engine.rev, Date.now());
      return tookOff;
    },
    windowOf: (sender) => {
      const screenId = manager.screenIdFor(sender.id);
      const output = screenId ? outputWindows.get(screenId) : undefined;
      if (screenId && output && !output.isDestroyed())
        return { name: outputNames.get(screenId) ?? 'an output', output: output.webContents };
      if (operatorWindow && !operatorWindow.isDestroyed() && sender.id === operatorWindow.webContents.id)
        return { name: 'operator', output: null };
      if (streaming.isProgram(sender)) return { name: 'the stream’s page', output: null };
      if (streaming.isStreamSound(sender)) return { name: 'the stream’s sound page', output: null };
      if (isLiveCopy(sender)) return { name: 'Live’s copy', output: null };
      return { name: 'a window', output: null };
    },
  });
  // Tests only (never a packaged Drashti): every output's clock held at one moment of the engine's time, or
  // let go (null), so two screens can be compared pixel for pixel part-way through a transition (Session 26d),
  // the stream's picture too (Session 27). Says how many pages it reached.
  if (testClockHold)
    (globalThis as { drashtiTestHoldClock?: (at: number | null) => number }).drashtiTestHoldClock = (at) => {
      let reached = 0;
      for (const win of outputWindows.values())
        if (pageAlive(win)) {
          sendToPage(win, IPC.output.testClock, { at });
          reached++;
        }
      const program = streaming.programContents();
      if (program && !program.isDestroyed()) {
        program.send(IPC.output.testClock, { at });
        reached++;
      }
      const sound = streaming.soundContents();
      if (sound && !sound.isDestroyed()) sound.send(IPC.output.testClock, { at });
      return reached;
    };
  // Tests only: LIVE's clock in the operator window held the same way (Session 54, C review), on its own so a test that
  // holds the screens' clock still sees the controls' time move. Says whether it reached it.
  if (testClockHold)
    (globalThis as { drashtiTestHoldLive?: (at: number | null) => boolean }).drashtiTestHoldLive = (at) => {
      if (!operatorWindow || operatorWindow.isDestroyed()) return false;
      operatorWindow.webContents.send(IPC.output.testClock, { at });
      return true;
    };
  // Tests only (never a packaged Drashti): every screen group moves Calm or Bold, as the performance check's Bold
  // transitions ask (Session 55: Movement went with Looks and every group is Calm; the specs that draw Bold ask here).
  // On the event loop, never inside the test's call itself: that can come between a query's steps, and the library's
  // connection refuses another query then ("This database connection is busy executing a query").
  if (!packaged())
    (globalThis as { drashtiTestMovement?: (movement: Movement) => void }).drashtiTestMovement = (
      movement,
    ) => {
      setImmediate(() => {
        looks.moveAll(movement);
      });
    };
  if (testRenderErrors)
    (
      globalThis as { drashtiTestRenderError?: (screenId?: string, whileUp?: string | null) => number }
    ).drashtiTestRenderError = (screenId, whileUp) => {
      let sent = 0;
      for (const [id, win] of outputWindows)
        if (screenId === undefined || id === screenId) {
          // A file named (null: none): the scene fails each time it draws while that file is up (x53), and the page
          // keeps the word until it loads again; else it fails at once, whatever is up, until it loads again.
          if (whileUp === undefined) sendToPage(win, IPC.output.testThrow, {});
          else sendToPage(win, IPC.output.testThrowWhile, { mediaId: whileUp });
          sent++;
        }
      return sent;
    };
  handle(IPC.screens.assignNodeDisplay, (e, groupId, nodeId, displayId) =>
    fromOperator(e)
      ? keepScreens.change(() => screens.assignNodeDisplay(groupId, nodeId, displayId))
      : notAllowed,
  );
  registerWifiJoinIpc({
    store: new WifiCredentialStore(userDataDir, safeStorage, noSafeStorage),
    fromOperator,
    proMode: () => mode === 'pro',
  });
  const notNetworkOperator = {
    ok: false as const,
    message: 'Only the operator window can change the network.',
  };
  handle(IPC.network.status, () => net.status());
  handle(IPC.network.setOn, (e, on) => (fromOperator(e) ? net.setOn(on) : notNetworkOperator));
  handle(IPC.network.setPort, (e, port) => (fromOperator(e) ? net.setPort(port) : notNetworkOperator));
  handle(IPC.network.startPairing, (e, kind, name) =>
    fromOperator(e) ? net.startPairingReady(kind, name) : notNetworkOperator,
  );
  handle(IPC.network.cancelPairing, (e) => (fromOperator(e) ? net.cancelPairing() : notNetworkOperator));
  handle(IPC.network.renameDevice, (e, id, name) =>
    fromOperator(e) ? net.renameDevice(id, name) : notNetworkOperator,
  );
  handle(IPC.network.revokeDevice, (e, id) => (fromOperator(e) ? net.revokeDevice(id) : notNetworkOperator));

  // The chat (alpha.23): the operator window's Chat section only. Simple Mode's lock answers Clear chat, Remove and
  // the Chat QR (simple-mode.ts); sending as the operator is Simple Mode Features' (a22-chat-operator).
  const notChatOperator = { ok: false as const, message: 'Only the operator window can use the chat.' };
  const chatViewNow = () => ({ ok: true as const, view: net.chatView() });
  handle(IPC.chat.view, (e) =>
    fromOperator(e)
      ? net.chatView()
      : { day: '', messages: [], people: [], members: [], invite: null, reachable: false },
  );
  handle(IPC.chat.send, (e, text) => {
    if (!fromOperator(e)) return notChatOperator;
    const sent = chat.sendAsOperator(text);
    return sent.ok ? chatViewNow() : sent;
  });
  handle(IPC.chat.clear, (e) => {
    if (!fromOperator(e)) return notChatOperator;
    chat.clear();
    return chatViewNow();
  });
  // A message deleted for everyone (alpha.27): the operator may delete any (Simple Mode's while Chat is chosen, as Send).
  handle(IPC.chat.delete, (e, messageId) => {
    if (!fromOperator(e)) return notChatOperator;
    const deleted = chat.deleteAsOperator(messageId);
    return deleted.ok ? chatViewNow() : deleted;
  });
  // The chat logs' folder (alpha.27), made if need be and opened in Finder or File Explorer: Pro Mode's. Tests: said
  // in the log, never opened in another app (as Report a Problem's Show file).
  const chatLogsShow = !packaged() && sw('DRASHTI_TEST_REPORT_SHOW') === 'log';
  handle(IPC.chat.openLogs, async (e) => {
    if (!fromOperator(e)) return notChatOperator;
    const cannot = {
      ok: false as const,
      message:
        'Drashti could not open the chat logs’ folder: try again, or open chat/logs in its data folder.',
    };
    let folder: string;
    try {
      folder = chatLogs.makeFolder();
    } catch {
      return cannot;
    }
    if (chatLogsShow) {
      log.info('Chat: would open the chat logs’ folder');
      return chatViewNow();
    }
    return (await shell.openPath(folder)) === '' ? chatViewNow() : cannot;
  });
  handle(IPC.chat.remove, (e, personId) =>
    fromOperator(e) ? net.removeChatPerson(personId) : notChatOperator,
  );
  handle(IPC.chat.removeChatPhones, (e) => (fromOperator(e) ? net.removeChatPhones() : notChatOperator));
  handle(IPC.chat.invite, (e) => {
    if (!fromOperator(e)) return notChatOperator;
    const shown = net.startChatInvite();
    return shown.ok ? chatViewNow() : { ok: false as const, message: shown.message };
  });
  handle(IPC.chat.endInvite, (e) => {
    if (!fromOperator(e)) return notChatOperator;
    net.endChatInvite();
    return chatViewNow();
  });

  // Timers: made and edited here, started and paused through the engine.
  const timerChange = (e: IpcMainInvokeEvent, run: () => TimerResult): TimerResult => {
    if (
      !fromOperator(e) &&
      !toolWindows?.isPage(e.sender, 'timers') &&
      !(slideEditor?.isPage(e.sender) ?? false)
    )
      return { ok: false, message: 'Only the operator window can change timers.' };
    const result = run();
    if (result.ok) engine.setTimers(timers.list());
    return result;
  };
  const badTimer: TimerResult = {
    ok: false,
    message: 'A timer needs a name, and a length or a time of day (HH:MM).',
  };
  handle(IPC.timers.create, (e, fields) =>
    timerChange(e, () => {
      const f = timerFieldsSchema.safeParse(fields);
      return f.success ? { ok: true, id: timers.create(f.data) } : badTimer;
    }),
  );
  // A slide timer's own time and kind, from the slide editor's window too (Session 55, Parts 15 and 17a).
  handle(IPC.timers.update, (e, timerId, fields) =>
    timerChange(e, () => {
      const id = idSchema.safeParse(timerId);
      const f = timerFieldsSchema.safeParse(fields);
      if (!id.success || !f.success) return badTimer;
      return timers.update(id.data, f.data)
        ? { ok: true, id: id.data }
        : { ok: false, message: 'That timer no longer exists.' };
    }),
  );
  handle(IPC.timers.remove, (e, timerId) =>
    timerChange(e, () => {
      const before = timers.list().find((t) => t.id === timerId);
      if (!before || !timers.remove(before.id)) return { ok: false, message: 'That timer no longer exists.' };
      // Deleted in its own small window, which closes: Undo is the operator window's (alpha.31), as a message's is.
      if (!fromOperator(e)) sendToPage(operatorWindow, IPC.tools.timerRemoved, before);
      return { ok: true, id: before.id };
    }),
  );
  handle(IPC.timers.restore, (e, timer) =>
    timerChange(e, () => {
      const t = keptTimerSchema.safeParse(timer);
      if (!t.success) return badTimer;
      timers.put(t.data);
      return { ok: true, id: t.data.id };
    }),
  );
  /**
   * Countdown to the start (Session 55, Part 15): the sabha's time counted down over the wallpaper on the audience and
   * the stage, gone by itself at zero. Its one timer (by its name) made, or changed to this time, then shown.
   */
  const startCountdown = (time: unknown): TimerResult => {
    const at = startTimeSchema.safeParse(time);
    if (!at.success)
      return { ok: false, message: 'Write the sabha’s time as hours and minutes, for example 19:30.' };
    // A time already come (just after midnight, last night's too) would go at once.
    if (startTimeGone(at.data, Date.now()))
      return { ok: false, message: 'That time has already come: write one still to come.' };
    const fields = startCountdownFields(at.data);
    const was = timers.list().find((t) => t.name === START_COUNTDOWN_NAME);
    const id = was ? (timers.update(was.id, fields) ? was.id : null) : timers.create(fields);
    if (id === null) return { ok: false, message: 'That timer no longer exists.' };
    engine.setTimers(timers.list());
    const shown = engine.dispatch({ type: 'showAudienceTimer', timerId: id });
    return shown.ok ? { ok: true, id } : { ok: false, message: shown.message };
  };
  handle(IPC.timers.startCountdown, (e, time) =>
    fromOperator(e) || toolWindows?.isPage(e.sender, 'timers')
      ? startCountdown(time)
      : { ok: false, message: 'Only the operator window or Timers window can do that.' },
  );
  const playlistsChanged = () => {
    changesMayDiffer();
    // A live item's order may have changed, and what comes next may be different.
    engine.reorderLive();
    engine.refreshNext();
    // A video row's When it ends (Session 55, Part 6), changed while it plays.
    engine.refreshEnds();
    sendToOperator(IPC.playlists.changed, { at: Date.now() });
    net.hint('playlists');
    syncAudios();
  };
  // A video input added, renamed or removed in Media (Session 51): the items naming one are read again, here and
  // on the phones, marked as on this computer or not, and Next goes to it or past it.
  inputsChanged = playlistsChanged;
  // Playlist playback and M3U (x50): only the operator chooses files; the import remains today’s queued import.
  const playlistFileWrite = sourceWrite(libraryDb, () => imports.giveWay());
  handle(IPC.playlists.setPlayOptions, (e, playlistId, raw) => {
    const id = idSchema.safeParse(playlistId);
    const options = playlistPlayOptionsSchema.safeParse(raw);
    if (!fromOperator(e) || simpleNow() || !id.success || !options.success)
      return { ok: false, message: 'Only the operator window in Pro Mode can change playlist playback.' };
    if (!playlists.setPlayOptions(id.data, options.data))
      return { ok: false, message: 'That playlist no longer exists.' };
    playlistsChanged();
    return { ok: true, ids: [id.data] };
  });
  const playlistFileFailure = (message: string): M3uResult => ({ ok: false, message });
  handle(IPC.playlists.importM3u, async (e, audio, targetId): Promise<M3uResult> => {
    if (
      !fromOperator(e) ||
      typeof audio !== 'boolean' ||
      (targetId !== null && !idSchema.safeParse(targetId).success)
    )
      return playlistFileFailure('Only the operator window can import a playlist file.');
    const parent = BrowserWindow.fromWebContents(e.sender);
    if (!parent) return playlistFileFailure('The operator window is no longer open.');
    const picked = await dialog.showOpenDialog(parent, {
      title: audio ? 'Import Sounds or a Playlist File' : 'Import a Playlist File (M3U)',
      properties: audio ? ['openFile', 'multiSelections'] : ['openFile'],
      filters: audio
        ? [{ name: 'Sounds or M3U playlists', extensions: [...SOUND_EXTENSIONS, 'm3u', 'm3u8'] }]
        : [{ name: 'M3U playlists', extensions: ['m3u', 'm3u8'] }],
    });
    if (picked.canceled) return { ok: true, id: null, notTaken: [] };
    try {
      let id: string | null = null;
      const notTaken: M3uNotTaken[] = [];
      const guard = {
        signal: new AbortController().signal,
        allowed: () => !e.sender.isDestroyed() && fromOperator(e) && !accessShut(),
      };
      const importFiles = async (paths: string[]) => {
        const result = await imports.start(paths, mode === 'simple' ? SIMPLE_IMPORT : {});
        if (!result.ok) throw new M3uError(result.message);
        return importRepo.report(result.run.id)?.items ?? [];
      };
      for (const file of picked.filePaths.filter((path) => /\.m3u8?$/iu.test(path))) {
        const result = await importM3u(file, audio, {
          importFiles,
          isAudio: (mediaId) => media.kindAndName(mediaId)?.kind === 'audio',
          make: (name, rows, sounds) =>
            playlistFileWrite(guard, () => {
              if (sounds) {
                const made = audioPlaylists.create(cutText(name, 120));
                audioPlaylists.addTracks(
                  made,
                  rows.flatMap((r) => (r.item.kind === 'media' ? [r.item.mediaId] : [])),
                  null,
                );
                sendToOperator(IPC.music.changed, music.view());
                net.hint('music');
                return made;
              }
              const made = playlists.create(freeName(playlists, cutText(name, 180)), null, false);
              if (!made) throw new M3uError('The playlist could not be made: try importing the file again.');
              const added = playlists.addItems(
                made,
                null,
                rows.map((r) => r.item),
              );
              added.forEach((item, index) => {
                const title = rows[index]?.title;
                if (title) playlists.setItemLabel(item, title);
              });
              return made;
            }),
        });
        id = result.id ?? id;
        notTaken.push(...result.notTaken);
      }
      const sounds = audio ? picked.filePaths.filter((path) => !/\.m3u8?$/iu.test(path)) : [];
      if (sounds.length) {
        const report = await importFiles(sounds);
        const items = itemsMadeBy(report, sounds);
        id = await playlistFileWrite(guard, () => {
          const made =
            typeof targetId === 'string' && audioPlaylists.get(targetId)
              ? targetId
              : audioPlaylists.create('Audio playlist');
          audioPlaylists.addTracks(
            made,
            items.flatMap((i) =>
              i.kind === 'media' && media.kindAndName(i.mediaId)?.kind === 'audio' ? [i.mediaId] : [],
            ),
            null,
          );
          sendToOperator(IPC.music.changed, music.view());
          net.hint('music');
          return made;
        });
      }
      playlistsChanged();
      return { ok: true, id, notTaken };
    } catch (error) {
      return playlistFileFailure(error instanceof M3uError ? error.message : fileProblem(error, 'read'));
    }
  });
  handle(IPC.playlists.exportM3u, async (e, playlistId, audio): Promise<M3uResult> => {
    const parsed = idSchema.safeParse(playlistId);
    if (!fromOperator(e) || !parsed.success || typeof audio !== 'boolean')
      return playlistFileFailure('Only the operator window can export a playlist file.');
    const list = audio
      ? audioPlaylists.get(parsed.data)
      : playlists.tree().find((p) => p.id === parsed.data && !p.isFolder && !p.template);
    if (!list) return playlistFileFailure('That playlist no longer exists.');
    const parent = BrowserWindow.fromWebContents(e.sender);
    if (!parent) return playlistFileFailure('The operator window is no longer open.');
    try {
      const rows: M3uExportRow[] =
        audio && 'tracks' in list
          ? list.tracks.flatMap((t) => {
              const file = media.file(t.mediaId);
              return file
                ? [
                    {
                      label: t.name,
                      durationMs: t.playingMs ?? t.durationMs,
                      path: join(mediaDir, file.path),
                    },
                  ]
                : [];
            })
          : playlists.itemsOf(parsed.data).flatMap((item): M3uExportRow[] => {
              if (item.kind === 'media') {
                const file = media.file(item.mediaId);
                return file && !file.deleted
                  ? [
                      {
                        label: item.label,
                        durationMs: item.playingMs ?? item.durationMs,
                        path: join(mediaDir, file.path),
                      },
                    ]
                  : [];
              }
              return [
                {
                  label: item.label,
                  comment:
                    item.kind === 'presentation' ? 'Presentation' : item.kind === 'header' ? 'Header' : 'Row',
                },
              ];
            });
      const text = writeM3u(rows);
      const picked = await dialog.showSaveDialog(parent, {
        title: 'Export as M3U',
        defaultPath: `${list.name.replace(/[\\/:*?"<>|]/gu, '_')}.m3u8`,
        filters: [{ name: 'UTF-8 M3U playlist', extensions: ['m3u8'] }],
      });
      if (picked.canceled || !picked.filePath) return { ok: true, id: null, notTaken: [] };
      const file = /\.m3u8$/iu.test(picked.filePath) ? picked.filePath : `${picked.filePath}.m3u8`;
      if (file !== picked.filePath && existsSync(file)) {
        const replace = await dialog.showMessageBox(parent, {
          type: 'question',
          buttons: ['Replace', 'Cancel'],
          defaultId: 1,
          cancelId: 1,
          message: `Replace “${basename(file)}”?`,
          detail: 'A file with this name already exists.',
          noLink: true,
        });
        if (replace.response !== 0) return { ok: true, id: null, notTaken: [] };
      }
      await fsPromises.writeFile(file, text, 'utf8');
      return { ok: true, id: null, notTaken: [] };
    } catch (error) {
      return playlistFileFailure(error instanceof M3uError ? error.message : fileProblem(error, 'write'));
    }
  });
  // ---- a playlist's running order (alpha.22; main/playlists/running-order.ts) ----------------------------------
  // For the sanchalak, the anchor and the sound desk before a sabha: one of the operator's playlists (never a folder,
  // a template or an audio playlist), read as it is now. Copy running order puts its plain lines on the clipboard, by
  // the main process (a page's own clipboard is refused: windows/security.ts).
  const runningOrderSource = (playlistId: unknown) => {
    const parsed = idSchema.safeParse(playlistId);
    if (!parsed.success) return null;
    const list = playlists.tree().find((p) => p.id === parsed.data && !p.isFolder && !p.template);
    return list ? { name: list.name, items: playlists.itemsOf(list.id) } : null;
  };
  handle(IPC.playlists.copyRunningOrder, async (e, playlistId) => {
    if (!fromOperator(e))
      return { ok: false, message: 'Only Drashti’s own window can copy a running order.' } as const;
    const source = runningOrderSource(playlistId);
    if (!source) return { ok: false, message: 'That playlist no longer exists.' } as const;
    const rows = source.items.filter((i) => i.kind !== 'header').length;
    return clipboard.writeText(runningOrderLines(source)).then(
      () => ({ ok: true, rows }) as const,
      () => ({ ok: false, message: 'The running order could not be copied: try again.' }) as const,
    );
  });
  // Print running order… and Save running order as PDF…: from a hidden window as the manual is (main/guides/manual-print.ts),
  // one page at a time across every printer, and never while the show is live (printingLive, the Manual's).
  const runningOrderPrinter = new RunningOrderPrinter({
    source: (playlistId) => runningOrderSource(playlistId),
    printed: () => {
      const style = mainClockStyle();
      return new Intl.DateTimeFormat(style.locale, { dateStyle: 'full', timeZone: style.timeZone }).format(
        Date.now(),
      );
    },
    live: printingLive,
    tempDir: () => app.getPath('temp'),
    suggestedFolder: () => testDownloadsDir ?? app.getPath('documents'),
    askWhere: async (suggested) => {
      if (!operatorWindow) return null;
      const picked = await dialog.showSaveDialog(operatorWindow, {
        title: 'Save the running order as a PDF',
        defaultPath: suggested,
        buttonLabel: 'Save',
        filters: [{ name: 'PDF', extensions: ['pdf'] }],
      });
      if (picked.canceled || !picked.filePath) return null;
      return picked.filePath.toLowerCase().endsWith('.pdf') ? picked.filePath : `${picked.filePath}.pdf`;
    },
  });
  const notPrintedHere = {
    ok: false,
    cancelled: false,
    message: 'Only Drashti’s own window can print a running order.',
  } as const;
  handle(IPC.playlists.printRunningOrder, (e, playlistId) =>
    fromOperator(e) && typeof playlistId === 'string'
      ? runningOrderPrinter.print(playlistId)
      : notPrintedHere,
  );
  handle(IPC.playlists.saveRunningOrderPdf, (e, playlistId) =>
    fromOperator(e) && typeof playlistId === 'string' ? runningOrderPrinter.pdf(playlistId) : notPrintedHere,
  );

  // Renamed (Session 52): the library's playlist items and slides that named it take its new name in one write, and
  // only that write can refuse the rename. What it returns runs once the library has the new name, the rename
  // standing whatever happens there (a failure is only logged), and before the list's change is told
  // (inputsChanged, just above, then reads the items and what comes next again, by the new name): those slides are
  // read again from now on (first, so what comes next reads them whatever fails after), the slides' copies kept for
  // Undo name it so too, and the operator's library, the phones and the nodes hear they changed. What is on the
  // screens keeps playing.
  inputRenamed = whenInputRenamed({
    carry: (from, to, kept) => carryInputName(libraryDb, from, to, kept),
    slides,
    revisions,
    changed: (ids) => libraryChanged(true, ids),
    log: (line) => log.info(line),
  });
  // ---- Smart playlists (Session 26c): a playlist that follows a folder on the computer ----
  /** A folder's files, brought in by themselves: the smart playlists' and the drop folder's. */
  const importFromFolder = async (paths: string[], options: ImportOptions): Promise<FolderImport> => {
    const result = await imports.start(paths, options);
    return result.ok ? { ok: true, runId: result.run.id } : result;
  };
  const smartFolders = new SmartFolders({
    db: libraryDb,
    playlists,
    turn: () => libraryTurns.turn(),
    importFiles: importFromFolder,
    report: (runId) => importRepo.report(runId),
    freeBytes: () => diskFreeBytes(mediaDir),
    importNotice,
    changed: playlistsChanged,
    views: (views) => {
      sendToOperator(IPC.playlists.smartChanged, views);
    },
    log: (level, message) => {
      if (level === 'warn') log.warn(message);
      else log.info(message);
    },
    now: () => Date.now(),
    scanMs: swMs('DRASHTI_TEST_SMART_SCAN_MS') ?? 10_000,
    settleMs: swMs('DRASHTI_TEST_SMART_SETTLE_MS') ?? 3000,
    watch: nodeWatch,
    // Session 28: what joins waits while the stream is on air or recording, as conversions and backups do.
    onAir: () => streaming.inUse() || testOnAir,
  });
  void smartFolders.start();
  stops.add('smart playlists', () => {
    smartFolders.stop();
  });
  // ---- the drop folder (Session 28) ------------------------------------------------
  const dropFolder = new DropFolder({
    db: libraryDb,
    settings,
    dataDir: userDataDir,
    importFiles: importFromFolder,
    report: (runId) => importRepo.report(runId),
    onAir: () => streaming.inUse() || testOnAir,
    simpleMode: () => mode === 'simple',
    notice: (text) => {
      sendToOperator(IPC.app.notice, { text });
    },
    importNotice,
    mediaChanged: () => {
      libraryChanged(true);
    },
    changed: (view) => {
      sendToOperator(IPC.drop.changed, view);
    },
    log: (level, message) => {
      if (level === 'warn') log.warn(message);
      else log.info(message);
    },
    now: () => Date.now(),
    scanMs: 10_000,
    settleMs: DROP_SETTLE_MS,
    watch: nodeWatch,
  });
  if (!selfTestRun) void dropFolder.start();
  stops.add('drop folder', () => {
    dropFolder.stop();
  });
  // The computer asleep: the outputs' heartbeat counts none of that time against a page's limits (ALPHA30-DEFERRED #13).
  powerMonitor.on('suspend', () => {
    heartbeat.asleep();
    clockSteps.sleeps();
  });
  // After the computer sleeps, the folder may have changed with no word of it.
  powerMonitor.on('resume', () => {
    heartbeat.awake();
    clockSteps.wakes();
    engine.sayClock();
    dropFolder.rescan();
    // The stream's encoder watchdog never counts a sleep as an encoder stuck (alpha.27 encwatch).
    stream.resumed();
  });
  // The power source and the processor's limits in the log, at start and as they change (alpha.27 powerlog).
  stops.add('power log', logPower(powerMonitor, log.info, process.platform));
  const watched = watchStrain(powerMonitor, () => {
    log.info(
      watched.held()
        ? 'This computer is held back: lighter work and shorter movements'
        : 'This computer is no longer held back',
    );
    appearance.chipMayHaveChanged();
    conversions.activityChanged();
  });
  strain = watched;
  stops.add('strain', () => watched.stop());
  const notDropOperator = {
    ok: false as const,
    message: 'Only the operator window can change the drop folder.',
  };
  handle(IPC.drop.view, () => dropFolder.view());
  handle(IPC.drop.pickFolder, async (e) => {
    if (!fromOperator(e) || !operatorWindow) return notDropOperator;
    const picked = await dialog.showOpenDialog(operatorWindow, {
      title: 'Drop Folder',
      message: 'Choose a folder: pictures and videos put in it are imported by themselves.',
      buttonLabel: 'Use This Folder',
      properties: ['openDirectory', 'createDirectory'],
    });
    const folder = picked.canceled ? null : (picked.filePaths[0] ?? null);
    return folder === null ? null : dropFolder.setFolder(folder);
  });
  handle(IPC.drop.setOn, (e, on) =>
    fromOperator(e) && typeof on === 'boolean' ? dropFolder.setOn(on) : notDropOperator,
  );
  handle(IPC.drop.importAnyway, (e, name) =>
    fromOperator(e) ? dropFolder.importAnyway(name) : notDropOperator,
  );
  // Today's Continue (alpha.28 UI pass, P8; the owner's yes to the pass's one saved setting): where the operator left
  // off, the playlist last opened and the row and slide last put up from it, saved through the later writes.
  const continueKeeper = new ContinueKeeper({
    saved: settings.get(CONTINUE_SETTING),
    save: (value) => {
      laterSetting(CONTINUE_SETTING, value);
    },
    now: () => new Date(),
  });
  engine.onChange((state) => {
    continueKeeper.live(state.live);
  });
  playlistChanges = registerPlaylistIpc({
    repo: playlists,
    fromOperator,
    reads: windowReads,
    continueAt: () => continueKeeper.view(),
    firstSlide: (presentationId) => slides.order(presentationId)?.slides[0]?.slide ?? null,
    changed: playlistsChanged,
    smart: {
      pickFolder: async () => {
        if (!operatorWindow) return null;
        const picked = await dialog.showOpenDialog(operatorWindow, {
          title: 'Smart Playlist from a Folder',
          message:
            'Choose a folder: what Drashti imports there, and in its folders, joins the playlist by itself.',
          buttonLabel: 'Follow This Folder',
          properties: ['openDirectory'],
        });
        return picked.canceled ? null : (picked.filePaths[0] ?? null);
      },
      create: (folder) => smartFolders.create(folder),
      fromDrop: (paths) => smartFolders.fromDrop(paths),
      views: () => smartFolders.views(),
      removeMissing: (playlistId) => smartFolders.removeMissing(playlistId),
      itemsRestored: (itemIds) => {
        smartFolders.itemsRestored(itemIds);
      },
      refresh: () => smartFolders.refresh(),
    },
    opened: (playlistId) => {
      continueKeeper.opened(playlistId);
      pointAhead.opened({ playlistId });
      // The window says which it has open, or that it closed it: Simple Mode takes Pro Mode's as it comes (Session 55),
      // and since Session 56 follows what its own window opens; a phone then opens that one (it reads the hall again).
      if (simplePlaylist.opened(playlistId, mode)) network.hint('mode');
      // Make a slide… puts its slide there (alpha.21).
      if (mode === 'pro') openInPro = playlistId;
      if (playlistId === null) return;
      // Opened on Main, a playlist from an earlier week counts as this week's: nodes copy its media.
      const since = new Date(Date.now() - RECENT_DAYS * 24 * 3600 * 1000).toISOString();
      later.write(`opened:${playlistId}`, () => {
        if (playlists.markOpened(playlistId, since)) {
          wanted.invalidate();
          nodes.libraryChanged();
        }
      });
    },
  });
  const inTurn = oneATurn();
  handle(IPC.library.getPresentation, (_event, id) => {
    const parsed = idSchema.safeParse(id);
    if (!parsed.success) return null;
    return inTurn(() => windowReads.read('presentation', () => playableDoc(parsed.data)));
  });
  // ---- Shastra texts (Session 12) ----------------------------------------------------
  const textIdSchema = idSchema;
  handle(IPC.shastra.list, () => shastra.list());
  handle(IPC.shastra.tree, (_e, textId) => {
    const parsed = textIdSchema.safeParse(textId);
    return parsed.success ? shastra.tree(parsed.data) : null;
  });
  handle(IPC.shastra.resolve, (_e, reference) => {
    const parsed = referenceInputSchema.safeParse(reference);
    return parsed.success
      ? shastra.resolve(parsed.data)
      : { ok: false as const, message: 'Type a reference, for example “SD 14”.' };
  });
  handle(IPC.shastra.search, (_e, query) => {
    const parsed = shastraSearchSchema.safeParse(query);
    return parsed.success ? shastra.search(parsed.data) : [];
  });
  handle(IPC.shastra.passage, (_e, id) => {
    const parsed = passageIdSchema.safeParse(id);
    return parsed.success ? shastra.info(parsed.data) : null;
  });
  handle(IPC.shastra.remove, (e, textId) => {
    if (!fromOperator(e))
      return { ok: false as const, message: 'Only the operator window can remove a book.' };
    const t = textIdSchema.safeParse(textId);
    if (!t.success || !shastra.remove(t.data))
      return { ok: false as const, message: 'That book is not loaded.' };
    listChanged('shastra');
    // Its passages in playlists are missing now: the playlists are read again (and what comes next).
    playlistsChanged();
    return { ok: true as const, texts: shastra.list() };
  });

  handle(IPC.library.importPaths, (e, paths, options) =>
    fromOperator(e)
      ? importPaths(paths, options)
      : { ok: false as const, message: 'Only the operator window can import.' },
  );
  handle(IPC.library.cancelImport, (e, runId) => {
    const parsed = runIdSchema.safeParse(runId);
    return fromOperator(e) && parsed.success ? imports.cancel(parsed.data) : false;
  });
  handle(IPC.library.listImportRuns, () => importRepo.listRuns());
  handle(IPC.library.pickImportPaths, async (e, kind) => {
    if (!fromOperator(e) || !operatorWindow) return [];
    // Add files…, a folder, the Audio panel's sounds (Session 44) or Add a video…'s videos (8 Dec 2026, item 6).
    const picked = await dialog.showOpenDialog(operatorWindow, importPickerOptions(kind, mode));
    return picked.canceled ? [] : picked.filePaths;
  });
  handle(IPC.library.relinkMedia, async (e, ids) => {
    const parsed = idListSchema.optional().safeParse(ids);
    if (!fromOperator(e) || !operatorWindow || !parsed.success) {
      return { ok: false as const, message: 'Only the operator window can relink media.' };
    }
    const picked = await dialog.showOpenDialog(operatorWindow, {
      title: 'Find missing media',
      buttonLabel: 'Look here',
      properties: ['openDirectory'],
    });
    const folder = picked.filePaths[0];
    if (picked.canceled || !folder) return { ok: false as const, message: 'No folder was chosen.' };
    return imports.relink(folder, parsed.data);
  });
  registerArrangementIpc({
    fromOperator,
    presentations,
    slides,
    engine,
    changed: (ids) => libraryChanged(true, ids),
  });
  // Presentations taken out of the library and put back: the window's and a phone's alike (Session 54).
  presentationChanges = {
    removePresentations: (ids) => {
      const parsed = idListSchema.safeParse(ids);
      if (!parsed.success) return { ok: false as const, message: 'Nothing was removed.' };
      const removed = presentations.remove(parsed.data);
      for (const id of removed) slides.invalidate(id);
      engine.refreshNext();
      log.info(`Removed ${removed.length} presentation(s)`);
      libraryChanged(true, removed);
      return { ok: true as const, ids: removed };
    },
    restorePresentations: (ids) => {
      const parsed = idListSchema.safeParse(ids);
      if (!parsed.success) return { ok: false as const, message: 'Nothing was restored.' };
      const restored = presentations.restore(parsed.data);
      for (const id of restored) slides.invalidate(id);
      engine.refreshNext();
      log.info(`Restored ${restored.length} presentation(s)`);
      libraryChanged(true, restored);
      return { ok: true as const, ids: restored };
    },
  };
  const changingPresentations = presentationChanges;
  handle(IPC.library.removePresentations, (e, ids) =>
    fromOperator(e)
      ? changingPresentations.removePresentations(ids)
      : { ok: false as const, message: 'Nothing was removed.' },
  );
  handle(IPC.library.restorePresentations, (e, ids) =>
    fromOperator(e)
      ? changingPresentations.restorePresentations(ids)
      : { ok: false as const, message: 'Nothing was restored.' },
  );
  handle(IPC.library.getImportReport, (_e, runId) => {
    const parsed = runIdSchema.safeParse(runId);
    return parsed.success ? importRepo.report(parsed.data) : null;
  });
  handle(IPC.library.takeAutomaticImportNotices, (e) => {
    if (!fromOperator(e)) return [];
    return importNotices.take();
  });
  handle(IPC.media.saveStill, async (e, mediaId, jpeg) => {
    // The slide editor too: a video put on a slide from there has no still yet, and was a dark box without one. And
    // the hidden page that prints slides, for a video no window has shown yet.
    const from = fromOperator(e) || editorWindow.isPage(e.sender) || pdfCopies.prints(e.sender);
    if (!from || typeof mediaId !== 'string' || !MEDIA_ID_PATTERN.test(mediaId)) {
      return { ok: false as const, message: 'This window cannot keep still frames.' };
    }
    const file = media.file(mediaId);
    if (!file?.sha256 || file.missing) return { ok: false as const, message: 'That media item has no file.' };
    return saveStill(mediaDir, file.sha256, jpeg);
  });
  // Media information… (alpha.20, Q60-34 item 1; the owner's "Yes, all A" to Q60-39): a video's or a sound's file read
  // by the bundled FFmpeg at low priority, one at a time, with the library's notes on it. It only reads, so Simple Mode
  // has it too; nothing on the screens or in the library changes.
  const mediaDetails = new MediaDetailsService({
    mediaDir,
    row: (id) => media.about(id),
    ffmpeg: pictureFfmpeg,
    converting: (id) =>
      conversions.list().some((j) => j.mediaId === id && (j.state === 'waiting' || j.state === 'converting')),
  });
  handle(IPC.media.details, (e, mediaId) =>
    fromOperator(e) && typeof mediaId === 'string' && MEDIA_ID_PATTERN.test(mediaId)
      ? mediaDetails.details(mediaId)
      : { ok: false as const, message: 'Only the operator window can read a file’s information.' },
  );
  // Resume where it stopped, last played and play counts (alpha.20, the owner's Q60-34 item 3 and his "Yes, all A" to
  // Q60-39): Main follows the engine's state; each write waits while the library is busy. An audio playlist stopped
  // part-way plays on from its track. What plays at a quit keeps where it is.
  const historyMedia = editedPlayHistory(media, {
    sourceId: (id) => editedPlaying.sourceId(id),
    renditionOf: (id) => editedPlaying.renditionOf(id),
  });
  const history = new PlayHistory(
    {
      later: (key, run) => later.write(key, run),
      media: historyMedia,
      now: () => engine.drawnNow(),
      date: () => Date.now(),
    },
    engine.drawn,
  );
  engine.onChange((state) => {
    history.changed(engine.drawn);
    music.follow(state);
  });
  stops.add('play history', () => {
    history.quitting();
    music.quitting();
  });
  handle(IPC.media.resumePoint, (e, mediaId) =>
    fromOperator(e) && typeof mediaId === 'string' && MEDIA_ID_PATTERN.test(mediaId)
      ? historyMedia.resumeOf(mediaId)
      : null,
  );
  // Snapshot (alpha.20, the time bar's ⋯; the owner's "Yes, all A" to Q60-39 P6 (d) A): the frame on the screens, made
  // from the video's own file (media/pictures/snapshot.ts), a PNG in Media through the import, never put up. Pro Mode's.
  handle(IPC.media.snapshot, (e, playing) => {
    const ref = playingSchema.safeParse(playing);
    if (!fromOperator(e) || !ref.success)
      return { ok: false as const, message: 'Only the operator window can make a snapshot.' };
    return takeSnapshot(
      {
        state: () => engine.current,
        now: () => Date.now(),
        file: (id) => {
          const row = media.about(id);
          return row && !row.missing && !row.deleted && row.path !== ''
            ? { path: join(mediaDir, row.path), name: row.name }
            : null;
        },
        ffmpeg: pictureFfmpeg,
        importFile: async (path) => {
          const done = await imports.start([path], {});
          if (!done.ok) return { ok: false as const, message: done.message };
          const item = importRepo.report(done.run.id)?.items[0];
          if (item?.target?.kind === 'media') return { ok: true as const, mediaId: item.target.id };
          return {
            ok: false as const,
            message:
              item?.issues.find((problem) => problem.severity === 'error')?.message ??
              'Drashti could not add the snapshot to Media. Try again.',
          };
        },
      },
      ref.data,
    );
  });
  // Its Copy: the window's words on the clipboard, by the main process (copyWords).
  handle(IPC.media.copyDetails, (e, text) => copyWords(e, text));
  // Sound and picture… (alpha.20; the owner's "Yes, all A" to Q60-39 P2 A and P6 (a) A): a video's or a sound's own
  // tone and delays, kept with it; the engine stamps them again at once, so the hall and the stream follow. Pro Mode's.
  handle(IPC.media.playback, (e, mediaId) =>
    fromOperator(e) && typeof mediaId === 'string' && MEDIA_ID_PATTERN.test(mediaId)
      ? playbackOfFile(mediaId)
      : null,
  );
  handle(IPC.media.setPlayback, (e, mediaId, settings) => {
    const parsed = playbackSettingsSchema.safeParse(settings);
    if (!fromOperator(e) || typeof mediaId !== 'string' || !MEDIA_ID_PATTERN.test(mediaId) || !parsed.success)
      return {
        ok: false as const,
        message: 'Those settings could not be kept: open Sound and picture… again and set them once more.',
      };
    const sourceId = editedPlaying.sourceId(mediaId);
    if (!media.setPlayback(sourceId, parsed.data))
      return {
        ok: false as const,
        message: 'Only a video or a sound has these settings: choose one in Media.',
      };
    ownPlayback.set(sourceId, parsed.data);
    engine.refreshSound();
    engine.refreshVideoCaptions();
    engine.refreshVideoShapes();
    return { ok: true as const };
  });
  handle(IPC.audio.getOutput, () => audioOutput.status);
  // The sound player's red notice's Try again (x53, the owner's Q60-50 (2) A), in either mode: tried again now, its
  // count afresh; the notice goes as it is tried, and comes again if it is given up on again.
  handle(IPC.audio.tryAgain, (e) => {
    if (!fromOperator(e))
      return { ok: false as const, message: 'Only the operator window can try the sound again.' };
    if (!pageAlive(audioWindow))
      return { ok: false as const, message: 'Drashti’s sound player is not running.' };
    log.info('Trying the sound player again, as the operator asked');
    watchdog.retryNow(audioWindow.webContents, 'Try again');
    return { ok: true as const };
  });
  handle(IPC.audio.setOutput, (e, device) =>
    fromOperator(e) ? audioOutput.choose(device) : audioOutput.status,
  );
  // A window playing a video or sound says how long it is: kept, and the layer playing it says so.
  const lengthSchema = z
    .number()
    .positive()
    .max(24 * 3600 * 1000);
  handle(IPC.media.reportLength, (e, mediaId, durationMs) => {
    const player = manager.screenIdFor(e.sender.id) !== undefined || fromAudioPlayer(e);
    const ms = lengthSchema.safeParse(durationMs);
    if (!player || typeof mediaId !== 'string' || !MEDIA_ID_PATTERN.test(mediaId) || !ms.success) return null;
    const rounded = Math.round(ms.data);
    later.write(`length:${mediaId}`, () => {
      media.setLength(mediaId, rounded);
    });
    engine.learnLength(mediaId, rounded);
    return null;
  });
  // A video's picture cannot be drawn on this computer (Session 60, x36: the owner's bug, his "Yes, A"): an output or
  // the operator window found it plays as sound only. What of it is up comes off (the background, with its sound; the
  // box, Q60-46) or waits paused (on the slide); the operator window says so, once a file; and it is converted by itself
  // once the show is idle. Only for a video that was up, so a page's word never takes off anything else; the other
  // windows that found the same showing find it off already, and say nothing more.
  // How much of a library file Main has sent so far (Q60-51): a page waiting on a video's first frame counts it as
  // progress.
  handle(IPC.media.served, (_e, mediaId) =>
    typeof mediaId === 'string' && MEDIA_ID_PATTERN.test(mediaId) ? (mediaServed.get(mediaId) ?? 0) : 0,
  );
  handle(IPC.media.noPicture, (e, mediaId, startedAt) => {
    const drawsShow = fromOperator(e) || manager.screenIdFor(e.sender.id) !== undefined;
    if (!drawsShow || typeof mediaId !== 'string' || !MEDIA_ID_PATTERN.test(mediaId)) return null;
    if (typeof startedAt !== 'number' || !Number.isFinite(startedAt)) return null;
    const file = media.kindAndName(mediaId);
    if (file?.kind !== 'video' || !engine.noPicture(mediaId, startedAt)) return null;
    log.warn(`A video's picture cannot be drawn here (sound only): ${mediaId}; taken off`);
    const converting = conversions.convertUndrawable(mediaId);
    sendToOperator(IPC.app.notice, { text: noPictureNotice(file.name, converting) });
    return null;
  });
  // The videos still up that a screen could not play (alpha.23, a22-halldrop), as LIVE names them under its picture:
  // read as the operator window opens, and told again as one goes off. Two of one name told apart, "… (2)", as its
  // Stopped notice and Screens say it (S1-1, the review's S1).
  const nameOfScreen = (screenId: string) => screenWords().get(screenId);
  const notOnList = () => liveLines.list(nameOfScreen);
  hallWordsChanged = () => {
    sendToOperator(IPC.media.notOnScreensChanged, notOnList());
  };
  handle(IPC.media.notOnScreens, (e) => (fromOperator(e) ? notOnList() : []));
  // Play on a video a screen said it could not play is followed by the take-off (the owner's QA23-HALLDROP-1 (b),
  // "Take it off at Play (Rec.)", as his Q60-31; media/playing/not-on-screens-follow.ts).
  liveLines.connectPlay({
    later: (run) => {
      setImmediate(run);
    },
    state: () => engine.drawn,
    takeOff: (mediaId, startedAt) => engine.cannotPlay(mediaId, startedAt),
    tell: (text) => {
      sendToOperator(IPC.app.notice, { text });
    },
    log: (line) => {
      log.warn(line);
    },
    nameOf: nameOfScreen,
  });
  // A screen with no first frame of a showing 2 s after it went up (the owner's QA23-HALLDROP-1 (a), "Words during the
  // wait (Rec.)"): LIVE says it is starting there until it draws or the verdict comes. Nothing on the screens changes;
  // the heartbeat gives that page 15 s, not 3 s, to paint a change, for 20 s at most and until it draws again (a-watchdog).
  handle(IPC.media.noFrameYet, (e, mediaId, startedAt) => {
    const screenId = manager.screenIdFor(e.sender.id);
    if (screenId === undefined || typeof mediaId !== 'string' || !MEDIA_ID_PATTERN.test(mediaId)) return null;
    if (typeof startedAt !== 'number' || !Number.isFinite(startedAt)) return null;
    const file = media.kindAndName(mediaId);
    if (file?.kind !== 'video' || !stillUp(engine.drawn, mediaId, startedAt)) return null;
    heartbeat.starting(screenId);
    const screenName = nameOfScreen(screenId) ?? screenId;
    if (liveLines.starting(mediaId, startedAt, screenId, screenName, file.name))
      log.info(`A video had no first frame on the screen “${screenName}” 2 s after it went up: ${mediaId}`);
    return null;
  });
  // A screen's page that said a showing could not play drew it after all (the review's MUST-2): no longer named.
  handle(IPC.media.playsHere, (e, mediaId, startedAt) => {
    const screenId = manager.screenIdFor(e.sender.id);
    if (screenId === undefined || typeof mediaId !== 'string' || !MEDIA_ID_PATTERN.test(mediaId)) return null;
    if (typeof startedAt !== 'number' || !Number.isFinite(startedAt)) return null;
    const changed = liveLines.drew(mediaId, startedAt, screenId);
    log.info(
      `A video drew on the screen “${nameOfScreen(screenId) ?? screenId}” after all: ${mediaId}${changed ? '' : ' (nothing named there)'}`,
    );
    return null;
  });
  engine.onChange(() => {
    liveLines.showChanged(engine.drawn);
  });
  // A video whose element failed on a page that draws the show (Q60-31, the owner's own bug: the hall went black while
  // its sound played on, never taken off, nobody told): taken off as one whose picture cannot be drawn (its sound with
  // it; on the slide, paused; the box off), said by its name and where it failed, and logged with the error's kind,
  // after a short wait; unless a GPU process stopped then, whose videos load again by themselves.
  handle(IPC.media.cannotPlay, (e, mediaId, startedAt, code, words) => {
    const screenId = manager.screenIdFor(e.sender.id);
    const where: CannotPlayWhere | null =
      screenId !== undefined
        ? { screen: screenWords().get(screenId) ?? screenId, id: screenId }
        : fromOperator(e)
          ? 'live'
          : streaming.isProgram(e.sender)
            ? 'stream'
            : null;
    if (where === null || typeof mediaId !== 'string' || !MEDIA_ID_PATTERN.test(mediaId)) return null;
    if (typeof startedAt !== 'number' || !Number.isFinite(startedAt)) return null;
    if (typeof code !== 'number' || typeof words !== 'string') return null;
    const file = media.kindAndName(mediaId);
    if (file?.kind !== 'video') return null;
    // A screen's new word: a drawing it said before is not this one's (a22-halldrop's re-review, MUST-4).
    if (screenId !== undefined) hallWords.saidAgain(mediaId, startedAt, screenId);
    // The error's kind and Chromium's words, for the log only (the notice names the file and where).
    const kind = errorKindWords(code);
    const detail = words === '' ? '' : `: ${cutText(words, 300, '…')}`;
    // No first frame within FIRST_FRAME_MS (Q60-44): heeded from Main's own screens, what the hall sees; LIVE's or the
    // stream's page alone only logs it (shared/screens/no-picture.ts).
    if ((code === NO_FIRST_FRAME || code === NO_START_IN_TIME) && screenId === undefined) {
      log.info(
        `A video had ${kind} on ${whereWords([where])}: ${mediaId}; left up (only a screen’s takes it off)`,
      );
      return null;
    }
    // Every page that says so within the wait is named, the screens first (cannot-play.ts whereWords). What it took, or
    // that it was up but not playing (alpha.23, a22-halldrop: until then dropped without a word), is said and logged,
    // and LIVE names the screens while it stays up (cannot-play.ts heardOutcome); what the screens show is not changed.
    cannotPlay.heard(
      `${mediaId}@${String(startedAt)}`,
      where,
      (_named, wheres) => {
        const took = engine.cannotPlay(mediaId, startedAt);
        const { outcome: said, changed } = hallWords.heard(
          {
            name: file.name,
            mediaId,
            wheres,
            code,
            words,
            took,
            stillUp: stillUp(engine.drawn, mediaId, startedAt),
          },
          startedAt,
        );
        if (said.log?.level === 'warn') log.warn(said.log.line);
        else if (said.log) log.info(said.log.line);
        if (said.notice !== null) sendToOperator(IPC.app.notice, { text: said.notice });
        if (changed) hallWordsChanged?.();
      },
      (named) => {
        log.info(
          `A video could not play on ${named} (${kind}${detail}) as the GPU process stopped: ${mediaId}; it loads again`,
        );
      },
    );
    return null;
  });
  handle(IPC.audio.reportDevices, (e, devices, state) => {
    if (fromAudioPlayer(e)) audioOutput.report(devices, state);
    return null;
  });
  // ---- stage layouts (Session 55: one chosen for every stage screen, made further up) ------------------------
  stageLayoutsChanged = (layouts) => {
    sendToOperator(IPC.stageLayouts.changed, layouts);
    // A phone's Layout picker reads them again (Session 55).
    net.hint('setup');
  };
  const notLayoutOperator = {
    ok: false as const,
    message: 'Only the operator window can change stage layouts.',
  };
  handle(IPC.stageLayouts.list, () => stageLayouts.list());
  handle(IPC.stageLayouts.save, (e, id, layout) =>
    fromOperator(e) ? stageLayouts.save(id, layout) : notLayoutOperator,
  );
  handle(IPC.stageLayouts.remove, (e, id) => (fromOperator(e) ? stageLayouts.remove(id) : notLayoutOperator));
  handle(IPC.stageLayouts.rename, (e, id, name) =>
    fromOperator(e) ? stageLayouts.rename(id, name) : notLayoutOperator,
  );
  handle(IPC.stageLayouts.restore, (e, layout, at, chosen) =>
    fromOperator(e) ? stageLayouts.restore({ layout, at, chosen }) : notLayoutOperator,
  );
  handle(IPC.stageLayouts.choose, (e, id) => (fromOperator(e) ? stageLayouts.choose(id) : notLayoutOperator));

  // A test's first moments (Session 51, S2-4): the operator window's first ask for the screens answered this long
  // after it asks, so a test presses a key before the window knows which screens are open. Never packaged.
  let screensLateMs = swMs('DRASHTI_TEST_SCREENS_LATE_MS');
  handle(IPC.screens.get, async () => {
    const late = screensLateMs;
    screensLateMs = null;
    if (late !== null)
      await new Promise((resolve) => {
        setTimeout(resolve, late);
      });
    return screens.snapshot();
  });
  // The screens' changes, as the window's requests and a phone's make them alike (Session 54: the phone as a full
  // Drashti, network/phones/desktop-answers.ts). Only the window's own request ever says it agreed to cover the controls.
  const screenChanges = {
    createGroup: (name: unknown) => screens.createGroup(name),
    setGroupRole: (id: unknown, role: unknown) => {
      // Shows (Session 51, S3-3): another picture on the group's displays asks Keep these screens? too.
      const result = keepScreens.change(() => screens.setGroupRole(id, role));
      // A stage display in a browser shows the stage group's languages.
      net.hint('screens');
      return result;
    },
    renameGroup: (id: unknown, name: unknown) => screens.renameGroup(id, name),
    deleteGroup: (id: unknown) => {
      const result = screens.deleteGroup(id);
      streaming.contextChanged();
      // A stage display in a browser follows the first stage group: it may be another now.
      net.hint('screens');
      return result;
    },
    // Use this display and On (Session 50): a change that puts an output on a display asks Keep these screens?; so
    // does a key and fill pair's Sends (Session 51, S3-3: the key is another picture), through updateScreen.
    assignDisplay: (groupId: unknown, displayId: unknown, options?: unknown) =>
      keepScreens.change(() => screens.assignDisplay(groupId, displayId, options)),
    updateScreen: (id: unknown, patch: unknown, options?: unknown) =>
      keepScreens.change(() => screens.updateScreen(id, patch, options)),
    // A display's job in one click (Session 55): asked only when it puts an output on the controls' display.
    setJob: (displayId: unknown, job: unknown, options?: unknown) => {
      const result = keepScreens.change(() => screens.setDisplayJob(displayId, job, options));
      streaming.contextChanged();
      net.hint('screens');
      return result;
    },
    removeScreen: (id: unknown) => screens.removeScreen(id),
    identify: () => {
      for (const [screenId, win] of outputWindows) {
        const s = screenRepo.screen(screenId);
        if (s) {
          sendToPage(win, IPC.output.identify, {
            name: s.name,
            groupName: screenRepo.groupName(s.groupId) ?? '',
          });
        }
      }
    },
  };
  handle(IPC.screens.createGroup, (e, name) =>
    fromOperator(e) ? screenChanges.createGroup(name) : notAllowed,
  );
  handle(IPC.screens.setGroupRole, (e, id, role) =>
    fromOperator(e) ? screenChanges.setGroupRole(id, role) : notAllowed,
  );
  handle(IPC.screens.setGroupLanguages, (e, id, languages) => {
    if (!fromOperator(e)) return notAllowed;
    const result = screens.setGroupLanguages(id, languages);
    // The stream group's languages are the stream's lower third's and slides'; a stage display's too.
    streaming.contextChanged();
    net.hint('screens');
    return result;
  });
  handle(IPC.screens.renameGroup, (e, id, name) =>
    fromOperator(e) ? screenChanges.renameGroup(id, name) : notAllowed,
  );
  handle(IPC.screens.deleteGroup, (e, id) => (fromOperator(e) ? screenChanges.deleteGroup(id) : notAllowed));
  handle(IPC.screens.assignDisplay, (e, groupId, displayId, options) =>
    fromOperator(e) ? screenChanges.assignDisplay(groupId, displayId, options) : notAllowed,
  );
  handle(IPC.screens.updateScreen, (e, id, patch, options) =>
    fromOperator(e) ? screenChanges.updateScreen(id, patch, options) : notAllowed,
  );
  handle(IPC.screens.setJob, (e, displayId, job, options) =>
    fromOperator(e) ? screenChanges.setJob(displayId, job, options) : notAllowed,
  );
  // A screen's geometry (x27): One wide picture and Separate pictures, and the grid while it is adjusted; the operator
  // window's only (a phone never adjusts a picture).
  handle(IPC.screens.widePicture, (e, groupId, overlap) =>
    fromOperator(e) ? screens.makeWidePicture(groupId, overlap) : notAllowed,
  );
  handle(IPC.screens.separatePictures, (e, groupId) =>
    fromOperator(e) ? screens.separatePictures(groupId) : notAllowed,
  );
  handle(IPC.screens.adjusting, (e, screenId, on) =>
    fromOperator(e) ? screens.setAdjusting(screenId, on) : notAllowed,
  );
  // What the screens did by themselves (Session 55), for a window that opened after it was said, until it is closed.
  handle(IPC.screens.lastSaid, (e) => (fromOperator(e) ? saidNow : []));
  // The Stage preview (alpha.22): opened, or brought forward, from the Stage screen panel.
  handle(IPC.screens.openStagePreview, (e) => {
    if (fromOperator(e)) openStagePreview();
    return null;
  });
  handle(IPC.screens.saidClosed, (e, id) => {
    if (fromOperator(e)) saidNow = saidNow.filter((s) => s.id !== id);
    return null;
  });
  handle(IPC.screens.uncoverOperator, (e) => {
    if (!fromOperator(e)) return notAllowed;
    uncover();
    return { ok: true as const, snapshot: screens.snapshot() };
  });
  // The stopped-screen notice's Try again (Session 26h): only a screen on this computer that the watchdog
  // gave up on, with its count starting afresh, as Screens' own Try again does. In Simple Mode too, and for
  // a volunteer: it changes nothing but brings a hall screen back.
  handle(IPC.screens.tryAgain, (e, screenId) => {
    if (!fromOperator(e)) return notAllowed;
    const sid = idSchema.safeParse(screenId);
    // A node's screen (Sessions 31–36): the node's own watchdog tries it again.
    const onNode = sid.success ? screenRepo.screen(sid.data)?.nodeId : null;
    if (sid.success && onNode) {
      const nodeStopped = nodes
        .screenStatus()
        .some((st) => st.screenId === sid.data && st.state === 'stopped');
      if (!nodeStopped) return { ok: false as const, message: 'That screen is not stopped now.' };
      log.info('Trying a stopped screen on a node again, as the operator asked');
      const sent = nodes.tryAgain(onNode, sid.data);
      return sent.ok ? { ok: true as const } : { ok: false as const, message: sent.message };
    }
    const win = sid.success ? outputWindows.get(sid.data) : undefined;
    const stopped =
      sid.success && manager.status().some((st) => st.screenId === sid.data && st.state === 'stopped');
    if (!win || win.isDestroyed() || !stopped)
      return { ok: false as const, message: 'That screen is not stopped now.' };
    log.info('Trying a stopped output again, as the operator asked from its notice');
    watchdog.retryNow(win.webContents, 'Try again');
    return { ok: true as const };
  });
  handle(IPC.screens.removeScreen, (e, id) =>
    fromOperator(e) ? screenChanges.removeScreen(id) : notAllowed,
  );
  // Audience and Stage (Session 50): anyone's in Pro Mode, in Simple Mode only on.
  handle(IPC.screenSwitches.get, () => screenSwitches.get());
  handle(IPC.screenSwitches.turn, (e, which, on) =>
    fromOperator(e)
      ? screenSwitches.turn(which, on)
      : { ok: false as const, message: 'Only the operator window can turn the screens off or on.' },
  );
  // The window's question before one goes off (Session 51): shown too on an output over the controls.
  handle(IPC.screenSwitches.asking, (e, which) => ({
    covered: fromOperator(e) ? switchQuestion.asking(which) : false,
  }));
  // Its answer on that output, were the output ever to have the keyboard (none does: an output over the controls is
  // full screen and never takes it, and windowed outputs never cover the controls): the window acts on it.
  handle(IPC.output.switchAnswer, (e, yes) => {
    const screenId = manager.screenIdFor(e.sender.id);
    if (screenId !== undefined) switchQuestion.answer(screenId, yes);
    return null;
  });
  screenSwitches.onChanged((switches) => {
    // Stage off (Session 55): every stage screen shows exactly the audience picture, from the engine's state.
    engine.setStage({ off: !switches.stage });
    // Kept for the next start (alpha.22), written as the mode is: never on the main thread under an import's lock
    // (a22-review-stage S2).
    keepStage({ set: laterSetting }, switches.stage);
    sendToOperator(IPC.screenSwitches.changed, switches);
    // The View menu's ticks, and a Remote's word on which are off.
    rebuildMenu();
    net.hint('screens');
  });
  // Keep these screens? (Session 50): answered in the operator window, by whoever made the change (in Simple Mode
  // too), or on the output over the controls (Enter keeps, Esc goes back).
  handle(IPC.screens.pending, (e) => (fromOperator(e) ? keepScreens.current() : null));
  handle(IPC.screens.keep, (e) => (fromOperator(e) ? keepScreens.keep() : notAllowed));
  handle(IPC.screens.goBack, (e) => (fromOperator(e) ? keepScreens.goBack() : notAllowed));
  handle(IPC.output.keepAnswer, (e, keep) => {
    const screenId = manager.screenIdFor(e.sender.id);
    // Only the output the question is on answers it, and only with a yes or a no.
    if (screenId === undefined || typeof keep !== 'boolean' || keepQuestionFor(screenId) === null)
      return null;
    log.info(`Keep these screens?: answered on the output over the controls (${keep ? 'Enter' : 'Esc'})`);
    // Once its answer has gone back to it: going back closes that very output.
    setImmediate(() => {
      if (keep) keepScreens.keep();
      else keepScreens.goBack();
    });
    return null;
  });
  handle(IPC.screens.identify, (e) => {
    if (fromOperator(e)) screenChanges.identify();
    return null;
  });
  // ---- streaming (operator window; the stream's page for its own calls) ---------------
  const notOperator = { ok: false as const, message: 'Only the operator window can change the stream.' };
  handle(IPC.stream.status, () => streaming.status());
  handle(IPC.stream.openCompletion, async (e, id) => {
    if (!fromOperator(e)) return notOperator;
    const target = typeof id === 'string' ? streaming.completionTarget(id) : null;
    if (!target)
      return { ok: false as const, message: 'That finished recording or stream is no longer available.' };
    try {
      if ('file' in target) {
        const error = await shell.openPath(target.file);
        if (error) throw new Error('Open failed');
      } else await openSafeExternal(target.url);
      return { ok: true as const, status: streaming.status() };
    } catch {
      return {
        ok: false as const,
        message: 'Could not open it. Check the recording folder or stream address.',
      };
    }
  });
  handle(IPC.stream.setLayout, (e, layout) => (fromOperator(e) ? streaming.setLayout(layout) : notOperator));
  handle(IPC.stream.watchPreview, (e, on) => {
    if (fromOperator(e)) streaming.watchPreview(e.sender, on === true);
    return null;
  });
  handle(IPC.stream.profiles, (e) => {
    // The operator turned to the stream: its group (and languages) appear in Screens.
    if (fromOperator(e) && mode === 'pro') streaming.ensureStreamGroup();
    return streaming.profilesView();
  });
  handle(IPC.stream.saveProfile, (e, id, input) =>
    fromOperator(e) ? streaming.saveProfile(id, input) : notOperator,
  );
  handle(IPC.stream.setInputs, (e, camera, sound) =>
    fromOperator(e) ? streaming.setInputs(camera, sound) : notOperator,
  );
  handle(IPC.stream.removeProfile, (e, id) => (fromOperator(e) ? streaming.removeProfile(id) : notOperator));
  handle(IPC.stream.useProfile, (e, id) => (fromOperator(e) ? streaming.useProfile(id) : notOperator));
  // A profile's own key typed or removed by hand: it no longer streams to its YouTube broadcast (x31).
  const ownKey = (place: unknown) => place === undefined || place === null || place === '';
  handle(IPC.stream.setKey, (e, id, key, place) => {
    if (!fromOperator(e)) return notOperator;
    const kept = streaming.setKey(id, key, place);
    if (kept.ok && ownKey(place) && typeof id === 'string') youtube.keyChangedByHand(id);
    return kept;
  });
  handle(IPC.stream.removeKey, (e, id, place) => {
    if (!fromOperator(e)) return notOperator;
    const removed = streaming.removeKey(id, place);
    if (removed.ok && ownKey(place) && typeof id === 'string') youtube.keyChangedByHand(id);
    return removed;
  });
  handle(IPC.stream.goLive, (e, confirm) =>
    fromOperator(e) && confirmedSchema.safeParse(confirm).success
      ? streaming.goLive()
      : { ok: false as const, message: 'Going live needs the operator to confirm it.' },
  );
  handle(IPC.stream.end, (e, confirm) => {
    if (!fromOperator(e) || !confirmedSchema.safeParse(confirm).success)
      return { ok: false as const, message: 'Ending the stream needs the operator to confirm it.' };
    // Its profile's YouTube broadcast ends there too (x31): in the background, after the encoder was told to stop.
    return endStream({
      end: () => streaming.end(),
      profileInUse: () => streaming.activeProfile().id,
      streamEnded: (profileId) => youtube.streamEnded(profileId),
      drained: () => streaming.drained(),
      warn: (line) => log.warn(line),
    });
  });
  handle(IPC.stream.stopWaiting, (e) => (fromOperator(e) ? streaming.stopWaiting() : notOperator));
  handle(IPC.stream.startRecording, (e) => (fromOperator(e) ? streaming.startRecording() : notOperator));
  handle(IPC.stream.startSoundRecording, (e) =>
    fromOperator(e) ? streaming.startSoundRecording() : notOperator,
  );
  handle(IPC.stream.stopRecording, (e) => (fromOperator(e) ? streaming.stopRecording() : notOperator));
  handle(IPC.stream.pickFolder, (e) =>
    fromOperator(e) ? streaming.pickFolder(operatorWindow) : notOperator,
  );
  handle(IPC.stream.dismissResume, (e) => {
    if (fromOperator(e)) streaming.dismissResume();
    return null;
  });
  // Open in Simple Mode and to every role, as a stopped hall screen's Try again is (Session 31).
  handle(IPC.stream.tryAgain, (e) => (fromOperator(e) ? streaming.tryAgainPage() : notOperator));
  handle(IPC.stream.pageContext, (e) =>
    streaming.isProgram(e.sender) || streaming.isStreamSound(e.sender) ? streaming.context() : null,
  );
  // Tests only (the stream-clock seam): never a clip in a packaged Drashti (streamTestSound is null there).
  handle(IPC.stream.pageTestSound, async (e) => {
    if (!streamTestSound || !streaming.isStreamSound(e.sender)) return null;
    try {
      return readTestWav(await fsPromises.readFile(streamTestSound));
    } catch {
      return null;
    }
  });
  handle(IPC.stream.pageInputs, (e, inputs) => {
    streaming.reportInputs(e.sender, inputs);
    return null;
  });
  // The stream's page drew its warm-up whole (K15): a hall screen decided from then draws the show at once, never
  // holding the stream's frames with a warm-up of its own (outputs/warm-up/outputs-warm.ts). From the stream's page only, its
  // one word only: anything else, and a hall screen warms itself up as before.
  handle(IPC.stream.pageWarmUp, (e, word: unknown) => {
    if (streaming.isProgram(e.sender)) outputsWarmed.streamSaid(word);
    return null;
  });
  handle(IPC.stream.pageFrames, (e, grid: unknown) => {
    const told = grid as Partial<FrameGrid> | null;
    if (
      streaming.isProgram(e.sender) &&
      typeof told?.at === 'number' &&
      Number.isFinite(told.at) &&
      typeof told.periodMs === 'number' &&
      told.periodMs >= 10 &&
      told.periodMs <= 100
    )
      streamFrames = { at: told.at, periodMs: told.periodMs, told: Date.now() };
    return null;
  });

  // ---- scheduling on YouTube (x31): the operator window, Pro Mode (Simple Mode refuses all but its status) -------
  const notYouTube = {
    ok: false as const,
    message: 'Only the operator window, in Pro Mode, can schedule streams on YouTube.',
  };
  const youtubeAsks = (e: IpcMainInvokeEvent) => fromOperator(e) && mode === 'pro';
  handle(IPC.youtube.status, () => youtube.status());
  handle(IPC.youtube.setClient, (e, clientId, clientSecret) =>
    youtubeAsks(e) ? youtube.setClient(clientId, clientSecret) : notYouTube,
  );
  handle(IPC.youtube.removeClient, (e) => (youtubeAsks(e) ? youtube.removeClient() : notYouTube));
  handle(IPC.youtube.signIn, (e) => (youtubeAsks(e) ? youtube.signIn() : notYouTube));
  handle(IPC.youtube.cancelSignIn, (e) => (youtubeAsks(e) ? youtube.cancelSignIn() : notYouTube));
  handle(IPC.youtube.signOut, (e) => (youtubeAsks(e) ? youtube.signOut() : notYouTube));
  handle(IPC.youtube.upcoming, (e) => (youtubeAsks(e) ? youtube.upcoming() : notYouTube));
  handle(IPC.youtube.schedule, (e, input) => (youtubeAsks(e) ? youtube.schedule(input) : notYouTube));
  handle(IPC.youtube.useBroadcast, (e, profileId, broadcastId) =>
    youtubeAsks(e) ? youtube.useBroadcast(profileId, broadcastId) : notYouTube,
  );
  handle(IPC.youtube.endBroadcast, (e, profileId) =>
    youtubeAsks(e) ? youtube.endBroadcast(profileId) : notYouTube,
  );

  // ---- picture in picture's remembered place (Session 50) --------------------------------------
  handle(IPC.pip.place, () => pipPlaces.place());
  // Locked in Simple Mode (simple-mode.ts) unless Picture in Picture is chosen for it (alpha.22); moving the box up
  // remembers its place by itself (below).
  handle(IPC.pip.savePlace, (e, place) =>
    fromOperator(e)
      ? pipPlaces.save(place)
      : { ok: false as const, message: 'Only the operator window can change where the box goes.' },
  );
  engine.onChange((state) => {
    pipPlaces.follow(state);
    // The layout the box up went into is the next box's too (alpha.28, P10).
    pipLayouts.follow(state);
  });

  // ---- picture in picture's layouts (alpha.28, P10; the pip/pipl join: its own window too) ----------------------
  // The operator window's editor makes and changes them; it and Picture in Picture's window read them, choose one and
  // ask for the editor (pip/pip-layouts-ipc.ts), each asked of that window's main frame.
  const pipLayoutsIpc = handlePipLayouts({
    layouts: pipLayouts,
    engine,
    fromOperator,
    fromPipWindow: (e) =>
      e.senderFrame === e.sender.mainFrame && (toolWindows?.isPage(e.sender, 'pip') ?? false),
    toOperator: sendToOperator,
    toPipWindow: (channel, payload) => {
      toolWindows?.sendTo('pip', channel, payload);
    },
    showOperator: () => {
      if (!pageAlive(operatorWindow)) return;
      if (operatorWindow.isMinimized()) operatorWindow.restore();
      operatorWindow.show();
      operatorWindow.focus();
    },
  });
  pipLayoutsChanged = pipLayoutsIpc.changed;
  handle(IPC.zoom.open, (e) => {
    if (fromOperator(e) && mode === 'pro') zoom.open();
    return null;
  });
  handle(IPC.zoom.program, (e) => (zoom.isZoomPage(e.sender) ? zoom.program() : null));
  handle(IPC.stream.videoOut, () => videoOut.status());
  handle(IPC.stream.setVideoOut, (e, raw) =>
    fromOperator(e) && mode === 'pro'
      ? videoOut.set(raw)
      : { ok: false as const, message: 'Only the operator window, in Pro Mode, can change video out.' },
  );
  // The screens' pages only: an output, the stream's page, and the operator window's pictures of them.
  const screenPage = (e: IpcMainInvokeEvent) =>
    fromOperator(e) || manager.screenIdFor(e.sender.id) !== undefined || streaming.isProgram(e.sender);
  /** Who asks (outputs/setup/stage-preview.ts liveAnswer): the Stage preview, or a screen's page. */
  const livePage = (e: IpcMainInvokeEvent) => ({
    preview: isStagePreview(e.sender.id),
    screen: screenPage(e),
  });
  const cameraOwners = new CameraReceiverOwners({
    service: cameras,
    allowed: (e) =>
      liveAnswer('list', livePage(e)) === 'yes' &&
      !accessShut() &&
      refusedLater(IPC.wirelessCameras.attach, e) === null,
    status: (contents, status) => contents.send(IPC.wirelessCameras.changed, status),
    receiver: (contents, event) => contents.send(IPC.wirelessCameras.receiver, event),
  });
  revokeCameraSetup = registerCameraIpc({
    service: cameras,
    owners: cameraOwners,
    operator: (e) => fromOperator(e) && mode === 'pro',
  });
  // ---- video inputs (Session 50) ----------------------------------------------------------
  // Naming them: the operator window, Pro Mode (Simple Mode locks these channels).
  const notOperatorInputs = {
    ok: false as const,
    message: 'Only the operator window can change the video inputs.',
  };
  // The list: the operator window's Media, and every screen's page, which opens only an input listed here.
  // The slide editor's window too (Session 55, Part 17a): a slide's background is a video input by its name.
  // And Picture in Picture's own window (alpha.28 P8): the camera to put in the box, by its name (it opens none).
  // Never the Stage preview (alpha.23, QA23-STAGE8-1): it names the input, and opens no camera.
  handle(IPC.videoInputs.list, (e) =>
    liveAnswer('list', livePage(e)) === 'yes' ||
    (slideEditor?.isPage(e.sender) ?? false) ||
    (toolWindows?.isPage(e.sender, 'pip') ?? false)
      ? inputs.view()
      : { inputs: [] },
  );
  handle(IPC.videoInputs.add, (e, fields) => (fromOperator(e) ? inputs.add(fields) : notOperatorInputs));
  handle(IPC.videoInputs.update, (e, id, fields) =>
    fromOperator(e) ? inputs.update(id, fields) : notOperatorInputs,
  );
  handle(IPC.videoInputs.remove, (e, id) => (fromOperator(e) ? inputs.remove(id) : notOperatorInputs));
  // The chosen one (Session 55): the stage's video input box and LIVE's one press.
  handle(IPC.videoInputs.choose, (e, id) => (fromOperator(e) ? inputs.choose(id) : notOperatorInputs));
  // Whether Drashti may use the cameras; a Mac asks only from the operator window, in Pro Mode, after it said why.
  handle(IPC.videoInputs.access, () => inputs.access());
  handle(IPC.videoInputs.askAccess, (e) =>
    fromOperator(e) && mode === 'pro' ? inputs.askAccess() : inputs.access(),
  );
  handle(IPC.videoInputs.openSettings, async (e) => {
    if (fromOperator(e)) await inputs.openSettings();
    return null;
  });
  // How the input up now stands: said by the screens' pages drawing it (an output, the stream's page, the
  // operator window's LIVE picture); a page that closes is forgotten.
  const reportingPages = new Set<number>();
  handle(IPC.videoInputs.report, (e, report) => {
    // The Stage preview is no screen: it never says how the input stands (alpha.23, QA23-STAGE8-1). Its page never
    // does; were it to, said in the log and never heard.
    const answer = liveAnswer('report', livePage(e));
    if (answer === 'refused') {
      log.warn('Video inputs: the Stage preview said how an input stands: not heard (it is no screen)');
      return null;
    }
    if (answer === 'no') return null;
    const page = e.sender;
    const id = page.id;
    if (!reportingPages.has(id)) {
      reportingPages.add(id);
      page.once('destroyed', () => {
        reportingPages.delete(id);
        inputs.pageGone(id);
      });
    }
    inputs.report(id, report);
    return null;
  });
  // Asking macOS whether the cameras may be used holds the main process for a moment, the first time: never while the
  // operator window is still drawing (alpha.31).
  handle(IPC.videoInputs.status, async () => {
    await afterFirstWindow.wait();
    return inputs.status();
  });
  // The cameras the operator window sees, by name (Session 54): a phone naming an input chooses among them.
  handle(IPC.videoInputs.cameras, (e, raw) => {
    const names = fromOperator(e) ? cameraNamesIn(raw) : null;
    if (names && JSON.stringify(names) !== JSON.stringify(seenCameras)) {
      seenCameras = names;
      net.hint('setup');
    }
    return null;
  });

  // ---- the setup wizard ----------------------------------------------------------
  // Tests start with it closed, unless a test is about it; the self-tests never open it (a dialog
  // would take the show's keys).
  const wizardOff = sw('DRASHTI_TEST_NO_WIZARD') === '1' || sw('DRASHTI_SELFTEST') !== undefined;
  // The first start's welcome (Session 26g): once per library, before anything was set up; never in Simple Mode or on
  // a node. The opening (Session 55) gives way to it, and to Simple Mode's first steps.
  const welcomeNow = () =>
    mode === 'pro' &&
    !wizardOff &&
    settings.get('welcome') === undefined &&
    settings.get('setupWizard') === undefined;
  const simpleStepsNow = () =>
    mode === 'simple' && !wizardOff && settings.get('simpleFirstRun') === undefined;
  handle(IPC.setup.state, () => ({
    // The wizard by itself on a first start, in Pro Mode (anyone's since Session 54, E5: roles are gone).
    firstRun: mode === 'pro' && !wizardOff && settings.get('setupWizard') === undefined,
    welcome: welcomeNow(),
    operatorDisplayId: operatorDisplayId(),
    // Session 44: the display the controls are on, windowed outputs or not (Session 55: never taken by itself).
    controlsDisplayId: controlsDisplay(),
  }));
  handle(IPC.setup.setSeen, (e) => {
    if (fromOperator(e)) settings.set('setupWizard', new Date().toISOString());
    return null;
  });
  handle(IPC.setup.welcomeSeen, (e) => {
    if (fromOperator(e)) {
      settings.set('welcome', new Date().toISOString());
      log.info('Setup: the first start’s welcome was answered');
    }
    return null;
  });
  // Simple Mode's first steps (Sessions 31–36): three, once per library, through channels Simple Mode allows
  // (the welcome's is locked there). Like the wizard, tests start without them unless a test is about them.
  handle(IPC.app.simpleFirstRun, (e) => fromOperator(e) && simpleStepsNow());
  handle(IPC.app.simpleFirstRunSeen, (e) => {
    if (fromOperator(e) && settings.get('simpleFirstRun') === undefined) {
      settings.set('simpleFirstRun', new Date().toISOString());
      log.info('Simple Mode: its first steps were seen');
    }
    return null;
  });
  // ---- the opening (Session 55, the owner's brief of 3 Nov 2026; alpha.16, his words of 11 Nov: shared/wallpapers/opening.ts) ---
  // Two seconds as Drashti starts, over the operator window only, decided once (opening/opening-start.ts); its photo
  // and the pack's sound kept with the library and changed in File › Opening… (Pro Mode). Never their names in the log.
  const opening = new OpeningService({
    settings,
    later: laterSetting,
    boot: {
      selfTest: selfTestRun,
      // A test sees it only when it asks (DRASHTI_TEST_OPENING=1); a packaged Drashti honours no test switch.
      testNotAsking: anyTestSwitch() && sw('DRASHTI_TEST_OPENING') !== '1',
      cleanQuit: startup.cleanQuit,
      // An unexpected stop longer ago starts afresh, and so the opening plays (the owner's answer of 4 Nov 2026).
      recentStop: startup.recentStop,
      restored: restored.restored,
      version: appVersion(),
    },
    picture: (mediaId) => {
      const file = media.file(mediaId);
      const known = media.kindAndName(mediaId);
      return known?.kind === 'image' && file && !file.missing && !file.deleted && file.sha256
        ? { sha256: file.sha256, name: known.name }
        : null;
    },
    hasCopy: (sha256) => existsSync(join(mediaDir, openingCopyPath(sha256))),
    // With nothing chosen, Drashti's default photo; its file missing, the lamp, as before (and the log says so).
    defaultPhoto: () => openingPhotoThere(openingPhoto),
    // Its push-in clip beside it (alpha.28): played in its place with motion on, if the window can play it.
    defaultMotion: () => openingPhotoThere(openingMotion),
    film: (film) =>
      OPENING_FILM_PARTS.every((part) => openingPhotoThere(openingFilmPlace(openingFrom, film, part))),
    ground: {
      read: () => readSignInGround(app.getPath('userData')),
      keep: (ground) => {
        keepSignInGround(app.getPath('userData'), ground);
      },
    },
    mediaDir,
    welcome: () => welcomeNow() || simpleStepsNow(),
    importPhotos: async (paths) => {
      const done = await imports.start(paths, {});
      if (!done.ok) return { ok: false, message: done.message };
      const items = importRepo.report(done.run.id)?.items ?? [];
      const ids: string[] = [];
      for (const [i, path] of paths.entries()) {
        const item = items.find((it) => it.sourcePath === path);
        const id = item?.target?.kind === 'media' ? item.target.id : null;
        if (id === null)
          return {
            ok: false,
            message: `Photo ${String(i + 1)} of the opening pack could not be brought into Media${
              item?.message ? `: ${item.message}` : ''
            }. Nothing was changed.`,
          };
        ids.push(id);
      }
      libraryChanged(true);
      return { ok: true, ids };
    },
    log: (line) => {
      log.info(line);
    },
  });
  openingSoundFile = (sha256) => opening.soundFile(sha256);
  /** When the operator window was made; whether its page was loaded again (or its process ended) since. */
  let openingWindowAt = 0;
  let openingPageAgain = false;
  /** When it started playing, while it plays. */
  let openingSince: number | null = null;
  /** The hall's screens on this computer still getting ready: one without its first frame said. */
  const screensWarming = () => [...outputWindows.keys()].some((id) => !firstPaints.has(id));
  /** Waiting to tell the operator window that every screen has drawn. */
  let openingWaits = false;
  firstPainted = () => {
    if (!openingWaits || screensWarming()) return;
    openingWaits = false;
    sendToOperator(IPC.opening.screens, { at: Date.now() });
  };
  let openingLimit: NodeJS.Timeout | null = null;
  /** The operator window has been on screen since it was made: its first 'show' (a Mac's comes as it is uncovered). */
  let operatorSeen = false;
  /** It waits for the operator window to be on screen: covered from its start (alpha.28, a-openshown). */
  let openingUnseen = false;
  let openingLength = 0;
  // Any key ends it, and the main process keeps that key from the page and the menu (Space never moves the show on).
  const openingKeys = new OpeningKeys(() => {
    sendToOperator(IPC.opening.key, { at: Date.now() });
  });
  /** The operator window keeps the reveal's warm field while its opening is to come or plays (alpha.28). */
  let operatorOnField = false;
  /** The operator window's own colour again (it opened on the reveal's warm field: alpha.28). */
  const operatorColourBack = () => {
    if (!operatorOnField) return;
    operatorOnField = false;
    if (operatorWindow && !operatorWindow.isDestroyed())
      operatorWindow.setBackgroundColor(appearance.background());
  };
  const openingOver = () => {
    // The start has settled: the stream's page may now draw without a warm-up of its own (Session 60, X21).
    streamPageWarmUp.openingOver();
    operatorColourBack();
    openingWaits = false;
    openingUnseen = false;
    openingKeys.stop();
    if (openingLimit) clearTimeout(openingLimit);
    openingLimit = null;
  };
  handle(IPC.opening.atStart, (e) => {
    if (!fromOperator(e)) return null;
    const plan = opening.atStart({ pageAgain: openingPageAgain, sinceWindow: Date.now() - openingWindowAt });
    if (!plan) {
      // No opening at this start: the stream's page may draw without a warm-up of its own (Session 60, X21).
      streamPageWarmUp.openingOver();
      operatorColourBack();
      return null;
    }
    // Until it ends, the stream's page warms itself up as before (Session 60, X21).
    streamPageWarmUp.openingPlays();
    openingSince = Date.now();
    openingKeys.start();
    // A Mac with one display, a show screen restored over the operator window before that window was ever on screen:
    // a Mac never counts it as shown, and the opening's sound made in it stayed silent (CI's Mac, P10). It waits for
    // the window to be on screen, told here (openingWindowSeen). Never otherwise: the start is as before (a-openshown).
    openingUnseen = openingWaitsToBeSeen({
      mac: process.platform === 'darwin',
      seen: operatorSeen,
      covering: coveringScreens(manager.status(), operatorDisplayId()).length,
    });
    if (openingUnseen)
      log.info('Opening: waits for the operator window to be on screen (a screen covers it)');
    // A page that never says it ended (it stopped, say) leaves the keys to the show soon after its two seconds.
    // Its longest hold (the window's, longer than the screens': OPENING_START_HOLD_MS), its photo's wait and its two
    // seconds, with room to spare (Session 58); covered from its start, its wait for the window first.
    openingLength = openingTimesOf(plan).end;
    openingLimit = setTimeout(openingOver, openingKeysLimitMs(openingUnseen, openingLength));
    // It never moves while the hall's screens are getting ready: told here once they all have drawn.
    openingWaits = screensWarming();
    return openingUnseen ? { ...plan, hold: openingWaits, unseen: true } : { ...plan, hold: openingWaits };
  });
  /** The operator window is on screen (its first 'show'): an opening covered from its start may prepare and move. */
  const openingWindowSeen = () => {
    operatorSeen = true;
    if (!openingUnseen) return;
    openingUnseen = false;
    log.info('Opening: the operator window is on screen');
    sendToOperator(IPC.opening.shown, { at: Date.now() });
    // From here its limit is that of a start never covered.
    if (openingLimit) clearTimeout(openingLimit);
    openingLimit = setTimeout(openingOver, openingKeysLimitMs(false, openingLength));
  };
  handle(IPC.opening.ended, (e, how, figures) => {
    if (!fromOperator(e) || openingSince === null) return null;
    openingOver();
    // With the window's figures for it (Session 58), read whole by the service.
    opening.ended(how === 'key' || how === 'click' ? how : 'itself', Date.now() - openingSince, figures);
    openingSince = null;
    return null;
  });
  handle(IPC.opening.view, () => opening.view());
  handle(IPC.opening.setOn, (e, on) =>
    fromOperator(e) && typeof on === 'boolean'
      ? opening.setOn(on)
      : { ok: false as const, message: 'Only the operator window can change the opening.' },
  );
  handle(IPC.opening.setChoice, (e, choice) =>
    fromOperator(e)
      ? opening.setChoice(choice)
      : { ok: false as const, message: 'Only the operator window can change the opening.' },
  );
  handle(IPC.opening.loadPack, async (e) => {
    if (!fromOperator(e) || !operatorWindow)
      return { ok: false as const, message: 'Only the operator window can load the opening pack.' };
    const picked = await dialog.showOpenDialog(operatorWindow, {
      title: 'Load the Opening Pack',
      message: 'Choose the opening pack’s folder: the one with the photos folder in it.',
      buttonLabel: 'Load',
      properties: ['openDirectory'],
    });
    const dir = picked.canceled ? null : (picked.filePaths[0] ?? null);
    return dir === null ? null : opening.loadPack(dir);
  });
  handle(IPC.opening.removeSound, (e) =>
    fromOperator(e)
      ? opening.removeSound()
      : { ok: false as const, message: 'Only the operator window can change the opening.' },
  );
  handle(IPC.opening.saveCopy, (e, mediaId, bytes) =>
    fromOperator(e) && typeof mediaId === 'string'
      ? opening.saveCopy(mediaId, bytes)
      : { ok: false as const, message: 'Only the operator window can keep a photo’s copy.' },
  );
  // The pack's kept sound's bytes for the operator window's Web Audio (alpha.28, a28-hidden): the same file, under the
  // same checks, as drashti-media://opening-sound/<sha256> serves; never a media element a launch's media hold keeps
  // silent (CI's Mac, P10). Counted for P10's evidence in tests only, as the scheme's requests were.
  handle(IPC.opening.sound, (e, sha256) => {
    if (!fromOperator(e) || typeof sha256 !== 'string') return null;
    const read = () =>
      openingSoundBytes(
        sha256,
        { mediaDir, openingSound: (sha) => opening.soundFile(sha), warn: (m) => log.warn(m) },
        OPENING_SOUND_MAX_BYTES,
      );
    return openingSoundSeen ? openingSoundSeen.answer(read) : read();
  });
  // ---- Ready? (Session 55, Part 8, H): read only when pressed, never at start and never the keychain; the files on
  // the disk and the notifications' state are read asynchronously, so nothing here holds up the show ----------------
  const readyDeps: ReadyDeps = {
    platform: process.platform,
    home: app.getPath('home'),
    now: Date.now,
    screens: () => {
      const here = controlsDisplay();
      const snapshot = screens.snapshot();
      const known = new Map(
        snapshot.groups.flatMap((g) =>
          g.screens.map((sc) => [sc.id, { name: sc.name, role: g.role, node: sc.nodeId !== null }] as const),
        ),
      );
      const now = Date.now();
      const outputs = snapshot.status.flatMap((st): ReadyOutput[] => {
        const sc = known.get(st.screenId);
        if (!sc) return [];
        // Open for a while and not heard from: its page is not drawing (the heartbeat restarts it by itself too).
        const seen = sc.node || st.state !== 'showing' ? null : heartbeat.lastSeen(st.screenId);
        const quiet =
          seen !== null &&
          now - seen.since > OPEN_GRACE_MS &&
          (seen.reportAt === null || now - seen.reportAt > REPORT_STALE_MS);
        return [{ name: sc.name, role: sc.role, state: quiet ? 'not-drawing' : st.state, node: sc.node }];
      });
      return {
        others: listDisplays().filter((d) => d.id !== here).length,
        mirrored: displayIds.mirroredOnto().length > 0,
        switches: screenSwitches.get(),
        outputs,
      };
    },
    sound: () => {
      const st = audioOutput.status;
      return {
        state: st.state,
        checked: st.checked,
        chosen: st.chosen?.label ?? null,
        // Down and given up on (x53) is not running: Ready? says so.
        playerRunning: pageAlive(audioWindow) && !audioWindow.webContents.isCrashed(),
      };
    },
    videoInput: () => {
      const chosen = inputs.chosen();
      return {
        chosen: chosen ? { name: chosen.name, device: chosen.device } : null,
        access: inputs.access(),
        seen: seenCameras,
      };
    },
    access: () => {
      const view = behind?.service.view();
      return {
        phase: view?.phase ?? accessState().phase,
        stopsInMs: view?.stopsInMs ?? null,
        endsInMs: view?.endsInMs ?? null,
      };
    },
    playlist: (id) => {
      const found = playlists.list().find((p) => p.id === id);
      return found ? { name: found.name, rows: playlists.itemsOf(id) } : null;
    },
    mediaFile: (mediaId) => {
      const found = media.kindAndFile(mediaId);
      if (!found || found.path === '') return null;
      return isAbsolute(found.path) ? found.path : join(mediaDir, found.path);
    },
    exists: (path) =>
      fsPromises.access(path).then(
        () => true,
        () => false,
      ),
    onBattery: () => powerMonitor.isOnBatteryPower(),
    keptAwake: () => sleepGuard.held,
    readFile: (path) => fsPromises.readFile(path, 'utf8'),
    powershell: (script) => runPowerShell(script, {}, 15_000),
  };
  handle(IPC.ready.check, async (e, openPlaylistId) => {
    if (!fromOperator(e)) return null;
    const open = typeof openPlaylistId === 'string' && openPlaylistId.length <= 200 ? openPlaylistId : null;
    const report = await readyReport(readyDeps, open);
    log.info(
      `Ready?: ${report.lines.map((l) => `${l.id} ${l.ok ? 'green' : l.unknown === true ? 'amber (can’t tell)' : 'amber'}`).join(', ')}`,
    );
    return report;
  });
  // ---- The quick bar (Session 55, Part 8, F): up to 8 pinned items, kept in the library's settings ------------------
  // A pin that can't be read is left out as it is read; a change is the whole bar, checked whole (at most 8, each once).
  // Simple Mode refuses changing it (simple-mode.ts), and its window shows none.
  let quickPins = readQuickBar(settings.get('quickBar'));
  /** The whole bar, checked already, from the window or a phone (Session 55, Part 9): kept, and everyone told. */
  const setQuickPins = (pins: QuickPin[]) => {
    quickPins = pins;
    laterSetting('quickBar', quickPins);
    sendToOperator(IPC.quickBar.changed, quickPins);
    net.hint('quickBar');
    log.info(`Quick bar: ${String(quickPins.length)} pinned`);
    return { ok: true as const, pins: quickPins };
  };
  quickBarNow = { view: () => quickPins, set: setQuickPins };
  handle(IPC.quickBar.view, () => quickPins);
  handle(IPC.quickBar.set, (e, pins) => {
    if (!fromOperator(e))
      return { ok: false as const, message: 'Only the operator window can change the quick bar.' };
    const parsed = quickPinsSchema.safeParse(pins);
    if (!parsed.success)
      return {
        ok: false as const,
        message: `The quick bar holds at most ${String(QUICK_BAR_MAX)} things, each once.`,
      };
    return setQuickPins(parsed.data);
  });
  handle(IPC.setup.identifyDisplays, (e) => {
    if (!fromOperator(e)) return { shown: 0 };
    const here = operatorDisplayId();
    const shown = listDisplays()
      .map((d, i) => ({ d, n: i + 1 }))
      .filter(({ d }) => d.id !== here);
    for (const { d, n } of shown) showDisplayNumber(d, n, { windowed: windowedOutputs, forMs: 5000 });
    log.info(`Setup: showed the numbers of ${shown.length} display(s)`);
    return { shown: shown.length };
  });
  handle(IPC.setup.testTone, (e, device) => {
    const parsed = audioDeviceSchema.nullable().safeParse(device ?? null);
    if (!fromOperator(e) || !parsed.success) return { ok: false };
    return { ok: sendToPage(audioWindow, IPC.audio.testTone, { deviceId: parsed.data?.id ?? '' }) };
  });
  handle(IPC.setup.finish, (e, rawPlan, options): SetupResult => {
    if (!fromOperator(e)) return { ok: false, message: 'Only the operator window can change the screens.' };
    const plan = setupPlanSchema.safeParse(rawPlan);
    if (!plan.success) return { ok: false, message: 'That setup cannot be applied.' };
    const { outputs, sound } = plan.data;
    // The screens first: covering the operator's display asks before anything changes.
    if (outputs) {
      // Keep these screens? (Session 50): Go back puts back the screens only; the sound stays as chosen.
      const applied = keepScreens.change(() => screens.applySetup(outputs, options));
      if (!applied.ok) return applied;
      net.hint('screens');
    }
    if (sound !== 'skip') audioOutput.choose(sound);
    settings.set('setupWizard', new Date().toISOString());
    // No test slide (Session 55): each screen shows what is up, or nothing (black) until something is put up.
    log.info(
      `Setup finished: ${outputs ? `${outputs.length} display(s) set` : 'screens kept'}; sound ${sound === 'skip' ? 'kept' : 'chosen'}`,
    );
    const snapshot = screens.snapshot();
    return { ok: true, snapshot, showing: snapshot.status.filter((st) => st.state === 'showing').length };
  });

  handle(IPC.output.getContext, (event) => {
    // The Stage preview (alpha.22): a stage screen's page, never a screen.
    if (isStagePreview(event.sender.id)) return stagePreviewContext();
    // Live's copy (alpha.23): the screens' page off screen for the Lower Thirds studio, never a screen.
    if (isLiveCopy(event.sender)) return liveCopyContextNow();
    const screenId = manager.screenIdFor(event.sender.id);
    // Keep these screens? on an output over the controls that opened, or loaded again, as a change waits: sent
    // before the answer, so after the page listens for it (output-store.ts listens first).
    const question = screenId ? keepQuestionFor(screenId) : null;
    if (question && screenId) sendToPage(outputWindows.get(screenId), IPC.output.keepQuestion, question);
    // Audience and Stage's question too (Session 51), the same way.
    if (screenId) switchQuestion.loaded(screenId);
    return screenId ? contextFor(screenId) : null;
  });

  // ---- windows --------------------------------------------------------------
  const showingCount = () => manager.status().filter((st) => st.state === 'showing').length;
  /** The windows that have changes not saved. */
  const unsavedWindows = () =>
    [
      { name: 'slide editor', win: slideEditor?.unsaved() },
      { name: 'Lower Thirds studio', win: studio.unsaved() },
      ...drafts.unsaved(),
    ].flatMap(({ name, win }) => (win ? [{ name, win }] : []));
  /** Before a restart is asked about: gone to and said, when one has changes that the restart would throw away. */
  const unsavedFirst = (): boolean => {
    const [first] = unsavedWindows();
    if (!first) return false;
    sendToOperator(IPC.app.notice, {
      text: `The ${first.name} has changes that are not saved. Save them or close it, then try again.`,
    });
    bringForward(first.win);
    return true;
  };
  /** Ask before anything that would black out the screens or end the stream. Returns true when it is fine to quit. */
  const confirmQuit = (): boolean => {
    // Stopped (Session 54): the screens are black and the stream has ended; Quit is the one thing that works.
    if (accessState().phase === 'stopped') return true;
    if (!shouldConfirmQuit(showingCount(), quitConfirmed, noQuitConfirm, streaming.inUse()))
      // With nothing on the screens that is not asked, and changes not saved ask for themselves, one window at a time.
      return (
        quitConfirmed ||
        noQuitConfirm ||
        ![slideEditor, studio, drafts].some((editor) => editor?.asksBeforeQuit())
      );
    // The question holds the main thread up for as long as it is open: no quit from before watches it.
    unwatchQuit();
    const parent = operatorWindow && !operatorWindow.isDestroyed() ? operatorWindow : undefined;
    const unsaved = unsavedWindows();
    const options = {
      type: 'warning' as const,
      buttons: ['Keep showing', 'Quit Drashti', ...unsaved.map(({ name }) => `Go to the ${name}`)],
      defaultId: 0,
      cancelId: 0,
      message: 'Quit Drashti?',
      detail:
        quitDetail(showingCount(), streaming.wanted()) +
        unsaved
          .map(({ name }) => ` The ${name} has changes that are not saved: quitting throws them away.`)
          .join(''),
    };
    const choice = parent ? dialog.showMessageBoxSync(parent, options) : dialog.showMessageBoxSync(options);
    quitConfirmed = choice === 1;
    const goTo = unsaved[choice - 2];
    if (goTo && !goTo.win.isDestroyed()) bringForward(goTo.win);
    return quitConfirmed;
  };

  /** The operator window made again after a refused source stop (review S3): set where its listeners are known. */
  let reopenOperatorWindow: () => void = () => undefined;
  /** The edits asked before this quit: waited for, or all gone; null: no quit now. */
  let editsBeforeQuit: 'waits' | 'gone' | null = null;
  /** When a quit last stayed open for one that could not be saved. */
  let staysOpenAt = -Infinity;
  const quitResume: QuitResume = {
    libraryOpen: () => db !== null,
    reset: () => {
      editsBeforeQuit = null;
      quitStarted = false;
      quitting = false;
      quitConfirmed = false;
      unwatchQuit();
      lastDeadline?.stop();
      lastDeadline = null;
      const restart = restarting;
      restarting = null;
      // Never thrown on: the screens still come back after it.
      try {
        restart?.refused();
      } catch (error) {
        log.error('Drashti could not take back what its restart was for', error);
      }
    },
    // Told as the quit went ahead (before-quit, below), before the source stop's gate refused it (bughunt S3-2).
    partsBack: () => {
      streaming.cancelQuitting();
      studio.cancelQuitting();
      net.cancelQuitting();
      slideEditor?.cancelQuitting();
    },
    screens: () => {
      manager.cancelQuitting();
    },
    operatorOpen: () => operatorWindow !== null && !operatorWindow.isDestroyed(),
    openOperator: () => {
      reopenOperatorWindow();
    },
  };
  // Cancellation can come from a later listener or any window's beforeunload (macOS included).
  // Observe after synchronous listeners finish, while the library and stop list are still live.
  const resumeAfterQuitRefused = () => {
    resumeAfterRefusal(quitResume, false);
  };
  /**
   * The operator's edits that wait for the library (alpha.31) are made first, while every window is there (each waits
   * 5 s at most), and the quit goes on by itself: once, never for what a phone goes on asking. One refused is said, and
   * Drashti stays open: nothing is lost without a word. Quit pressed again within a minute quits, whatever is refused.
   * Whether the quit is held for them.
   */
  const editsFirst = (event: { preventDefault: () => void }): boolean => {
    if (editsBeforeQuit === 'gone') return false;
    const made = editsBeforeQuit === 'waits' ? null : libraryTurns.drained();
    if (made) {
      const refused = unsavedCount;
      void made.then(() => {
        editsBeforeQuit = 'gone';
        const said = performance.now() - staysOpenAt < 60_000;
        if (unsavedCount === refused || said) {
          app.quit();
          return;
        }
        staysOpenAt = performance.now();
        resumeAfterRefusal(quitResume, true);
      });
      editsBeforeQuit = 'waits';
    } else if (!editsBeforeQuit) {
      editsBeforeQuit = 'gone';
      return false;
    }
    event.preventDefault();
    return true;
  };
  /**
   * Drashti quits and starts again, its question asked already. `sure` runs as nothing can refuse the quit any more
   * (will-quit), `refused` as something did: until then nothing is written, and no later start or quit is another one
   * for it (alpha.31: a crash after such a refusal was taken for a quit on purpose, and the show did not come back).
   */
  const quitAndRestart = (sure: () => void, refused: () => void) => {
    restarting = {
      sure: () => {
        // Drashti starts again at once: an update waits for a quit of its own.
        updates.holdForNextQuit();
        if (!noRelaunch) app.relaunch();
        sure();
      },
      refused: () => {
        sendToOperator(IPC.app.notice, {
          text: 'Drashti did not restart: something in it was still at work. Nothing was changed. Try again in a moment.',
        });
        refused();
      },
    };
    quitConfirmed = true;
    app.quit();
  };
  // Drashti pressed again while this one is still quitting, its windows gone (alpha.31): on a slow computer that press
  // opened nothing, and nothing said why. It starts once this one has gone. Not with an update to install at this quit:
  // Drashti open would stand in its installer's way.
  app.on('second-instance', () => {
    const window = operatorWindow !== null && !operatorWindow.isDestroyed();
    if (!quitStarted || window || restarting || updates.view().installOnQuit) return;
    log.info('Pressed again while quitting: Drashti starts again once this one has gone');
    restarting = {
      sure: () => {
        if (!noRelaunch) app.relaunch();
      },
      refused: () => undefined,
    };
  });
  const watchQuitRefusal = (window: BrowserWindow) => {
    window.on('close', (event) =>
      onQuitRefused(event, resumeAfterQuitRefused, false, () => editsBeforeQuit === 'waits'),
    );
    window.webContents.on('will-prevent-unload', (event) =>
      onQuitRefused(event, resumeAfterQuitRefused, true),
    );
  };
  for (const window of BrowserWindow.getAllWindows()) watchQuitRefusal(window);
  app.on('browser-window-created', (_event, window) => watchQuitRefusal(window));

  if (process.platform === 'darwin' && (intelMac || sw('DRASHTI_TEST_BRISK') === '1'))
    sizeAtOnce(systemPreferences);
  // Playing the opening, it opens on the lamp-light reveal's warm field, never black (alpha.28, the owner's look of
  // 11 Dec 2026: shared/wallpapers/opening-light.ts); its own colour again once the opening is over (openingOver).
  operatorOnField = opening.coming();
  operatorWindow = createOperatorWindow(
    appearance.background(),
    operatorOnField ? opening.comingField(appearance.shown().base) : undefined,
    // The photo it plays, painted from the window's first frame (the owner, 11 Dec ~23:54: "coulnt see the photo").
    operatorOnField ? opening.comingPhoto() : null,
    // The opening plays from this window's first frame, so it is never kept waiting out of sight.
    operatorOnField ? undefined : behind?.firstShow,
    readFilled(userDataDir),
  );
  appearance.track(operatorWindow);
  // Its page asks for the network's settings as it opens: this computer's name is asked for meanwhile.
  askLocalName();
  // The appearance gives every window its own colour as it changes (the graphics chip said, at start): the field again.
  appearance.onChanged(() => {
    if (operatorOnField && operatorWindow && !operatorWindow.isDestroyed())
      operatorWindow.setBackgroundColor(opening.comingField(appearance.shown().base));
  });
  // The opening (Session 55): timed from the window's making; a page loaded again (the watchdog's reload, Reload
  // Operator Window) or gone never plays it; and while it plays, the keys are its own (before the page and the menu).
  openingWindowAt = Date.now();
  let operatorPages = 0;
  operatorWindow.webContents.on('did-navigate', () => {
    operatorPages += 1;
    if (operatorPages > 1) {
      openingPageAgain = true;
      openingKeys.reset();
    }
  });
  operatorWindow.webContents.on('render-process-gone', () => {
    openingPageAgain = true;
    openingKeys.reset();
  });
  operatorWindow.webContents.on('before-input-event', (event, input) => {
    if (openingKeys.take(input)) event.preventDefault();
  });
  const openTrimCleanup = () => {
    if (operatorWindow?.isVisible() && !operatorWindow.webContents.isLoadingMainFrame()) trimCleanup.open();
  };
  if (sw('DRASHTI_SELFTEST') === undefined) {
    operatorWindow.once('show', openTrimCleanup);
    operatorWindow.webContents.once('did-finish-load', openTrimCleanup);
  }
  operatorWindow.once('show', () => {
    log.info(phaseLine('operator window shown'));
    openingWindowSeen();
  });
  operatorWindow.webContents.once('did-finish-load', () => {
    log.info(phaseLine('operator window loaded'));
  });
  let moveTimer: NodeJS.Timeout | null = null;
  /** The operator window's own listeners: the first one's, and one made again after a refused quit (review S3). */
  const watchOperatorWindow = (win: BrowserWindow) => {
    watchdog.watch(win.webContents, 'operator');
    keepFilled(win, userDataDir, () => {
      log.warn('Whether the operator window filled its display could not be kept');
    });
    drafts.opened(win);
    // Never while the show is live: Windows' own page about it is full screen, and nothing new comes before the hall.
    holdSessionEnd(win, () => !printingLive() && unsavedFirst());
    // Windows shut down, restarted or signed out with Drashti open (bh-review S3): no will-quit comes, only this, so
    // the quit is marked clean here and everything stops as at a quit (an update waits: Windows would end its
    // installer half-way); the next start puts no show back.
    stopAtSessionEnd(
      win,
      {
        holdUpdate: () => {
          updates.holdForNextQuit();
        },
        markClean: () => {
          liveWriter.markClean();
        },
        flushLog,
      },
      stops,
      (line) => {
        log.info(line);
      },
    );
    // Audience and Stage's question on an output over the controls is the window's (Session 51): as the window loads
    // again, or its page stops, the question goes from the outputs too, never left there.
    win.webContents.on('did-start-loading', () => {
      switchQuestion.asking(null);
      // A picture adjusted from the window that is loading again (x27): its grid goes from the screens.
      screens.stopAdjusting();
      // News waits for its page to open (x53: tellOperator).
      operatorAsked = false;
    });
    win.webContents.on('did-start-navigation', (navigation) => {
      if (loadsOperatorPageAgain(navigation, { devServerUrl: devServerUrl(), rendererDir: rendererDir() }))
        importNotices.pause();
    });
    win.webContents.on('render-process-gone', () => {
      importNotices.pause();
      switchQuestion.asking(null);
      screens.stopAdjusting();
      operatorAsked = false;
    });
    win.on('moved', () => {
      if (moveTimer) clearTimeout(moveTimer);
      moveTimer = setTimeout(guardOperator, 250);
    });
    win.on('close', (event) => {
      // Its own X is a quit too, on Windows the usual one, and before-quit comes only once it has closed.
      if (editsFirst(event)) return;
      if (confirmQuit()) watchClosing(quitMark());
      else event.preventDefault();
    });
    win.on('closed', () => {
      if (operatorWindow === win) operatorWindow = null;
      // Output windows would otherwise keep the app alive.
      app.quit();
      // In a quit, app.quit() does nothing more: an output opened once it had begun (QA24-QUITRACE-1: Electron closes
      // only the windows open as it began) closes here, with every other, and none opens again.
      if (quitStarted) manager.closeForQuit();
    });
  };
  watchOperatorWindow(operatorWindow);
  // Whether this computer plays HEVC video (Session 51), unless a test gave the answer: asked once the operator window
  // has loaded, and again at its next load while it could not be told. Never of the operator window itself (question
  // 36): Chromium holds the page that asks until the GPU process has said which video decoders it has (about 15 s on
  // CI's Mac late in a run), so a page of its own asks (convert/plan/hevc-page.ts), made before the audio player. The
  // imports waiting for the answer go on then, and the operator window is told (Media offers to convert HEVC only once
  // it knows this computer cannot play it).
  let hevcPage: HevcPage | null = null;
  const askHevc = () => {
    if (hevc.now !== null || hevcPage !== null || quitStarted) return;
    const page = askInOwnPage(playsHevcScript(hevcTest), hevcKindsScript(hevcTest));
    hevcPage = page;
    // HEVC's other kinds (Session 60, x36), known before the answer is told, so an import has both.
    void page.kinds.then((kinds) => {
      if (kinds === null || quitStarted) return;
      hevc.kinds = kinds;
      log.info(
        `The other kinds of HEVC on this computer: Main 10 ${kinds.main10 ? 'plays' : 'cannot play'}; 4:2:2, 4:4:4 and 12-bit ${kinds.rext ? 'play' : 'cannot play'}`,
      );
    });
    void page.answer.then((answer) => {
      hevcPage = null;
      // Closed as Drashti quits: nothing to tell.
      if (hevc.now !== null || quitStarted) return;
      hevc.tell(answer);
      if (answer === null) {
        log.warn('Whether this computer plays HEVC video could not be told');
        return;
      }
      sendToOperator(IPC.media.playsHevcChanged, answer);
      log.info(
        answer
          ? 'This computer plays HEVC video'
          : 'This computer cannot play HEVC video: imports convert it by itself',
      );
    });
  };
  if (hevc.now === null) operatorWindow.webContents.on('did-finish-load', askHevc);
  // The audio player once the operator window has loaded (or after 5 s whatever happens). Created
  // first, Chromium 152 can hand the operator window the audio player's list of sound outputs.
  let audioStarted = false;
  const startAudioPlayer = () => {
    if (audioStarted || quitStarted) return;
    audioStarted = true;
    audioWindow = createAudioWindow();
    watchdog.watch(audioWindow.webContents, SOUND_PLAYER);
  };
  operatorWindow.webContents.once('did-finish-load', startAudioPlayer);
  operatorWindow.webContents.once('did-finish-load', resumeStream);
  // Conversions waiting when Drashti last stopped start again by themselves (Session 51), now that the stream's own
  // start is known (just above, it may go on air or record again by itself): never while it is. A self-test's run
  // leaves them waiting for the next start.
  if (sw('DRASHTI_SELFTEST') === undefined)
    operatorWindow.webContents.once('did-finish-load', () => {
      conversions.resumeWaiting();
      // Trim cuts accepted before Drashti last closed (TR-5): from the same moment and as long after it as kept
      // conversions, then at the first quiet moment (nothing up, no stream on air or recording).
      setTimeout(() => {
        playlistTrims.resumeWhenQuiet();
        editedCopies.resume();
      }, AFTER_START_MS).unref();
    });
  operatorWindow.webContents.once('did-finish-load', () => {
    holdPriority('with the operator window open');
  });
  setTimeout(startAudioPlayer, 5000);
  // After a refused source stop, the operator window that had closed (review S3): made again with its own listeners,
  // playing no opening (this is no start), the HEVC question and the audio player as a first window's load would.
  reopenOperatorWindow = () => {
    log.info('The quit did not go ahead: the operator window opens again');
    const win = createOperatorWindow(
      appearance.background(),
      undefined,
      null,
      undefined,
      readFilled(userDataDir),
    );
    operatorWindow = win;
    appearance.track(win);
    openingPageAgain = true;
    openingKeys.reset();
    watchOperatorWindow(win);
    if (hevc.now === null) win.webContents.on('did-finish-load', askHevc);
    win.webContents.once('did-finish-load', startAudioPlayer);
    // Never under the screens that came back just before it.
    guardOperator();
  };
  let quitSavingSound = false;
  app.on('before-quit', (event) => {
    // Our bounded sound/source drains resume the quit themselves; preventDefault there is a hold, not refusal.
    let held = false;
    onQuitRefused(event, resumeAfterQuitRefused, false, () => held);
    if (editsFirst(event)) {
      held = true;
      return;
    }
    if (!confirmQuit()) {
      event.preventDefault();
      return;
    }
    // The quit goes ahead: no window may open now (the stream's page, the audio player), or the quit
    // stops (Session 23). Said in the log, with how long Drashti's own stops took (will-quit), so a slow
    // quit says whether Drashti or what came after was slow.
    if (!quitStarted) log.info('Quitting');
    quitStarted = true;
    watchClosing(quitMark());
    // No output opens or is put back now (QA24-QUITRACE-1: the start's display reading, ending 16 ms after Quitting,
    // opened again the output the quit had just closed, and Drashti ran on).
    manager.quitting();
    const soundSaved = streaming.quitting();
    studio.quitting();
    // The network worker is stopped by the quit (its stop at will-quit): one that stops before then is no problem and
    // never started again (the owner, 11 Dec 23:53).
    net.quitting();
    // The HEVC question's own page, if it is still asking (it can be held for seconds): it goes now.
    hevcPage?.close();
    slideEditor?.quitting();
    if (soundSaved) {
      held = true;
      event.preventDefault();
      if (!quitSavingSound) {
        quitSavingSound = true;
        // The WAV is waited for 5 s at most (Session 58, X2: sound-recording.ts's QUIT_FINISH_MS): a disk that does not
        // answer never holds the quit, and the next before-quit is not held again.
        void soundSaved
          .then(
            (how) => {
              if (how === 'late')
                log.warn(
                  'Quit: the sound recording’s disk did not answer in time, so its WAV was left as it was: it plays up to the last whole second its header says, and what had not reached the disk is lost',
                );
            },
            () => {
              log.warn('The sound recording could not be finished before quitting.');
            },
          )
          .then(() => {
            quitSavingSound = false;
            app.quit();
          });
      }
      return;
    }
    const sourceQuit = documentQuit;
    if (
      sourceQuit &&
      !sourceQuit.request(
        event,
        () => app.quit(),
        (result) => {
          // The operator window too, if it had closed (review S3).
          resumeAfterRefusal(quitResume, true);
          log.error(
            `Source preparation did not confirm shutdown (${result.reason}); the library remains open.`,
          );
        },
      )
    ) {
      held = true;
      return;
    }
  });

  const runSelfTest = () =>
    runWatchdogSelfTest({
      operator: () => (operatorWindow && !operatorWindow.isDestroyed() ? operatorWindow : null),
      audioPlayer: () => (audioWindow && !audioWindow.isDestroyed() ? audioWindow : null),
      outputs: () => [...outputWindows.values()].filter((w) => !w.isDestroyed()),
      watchdog,
      dispatch: (command) => engine.dispatch(command),
      engineRev: () => engine.rev,
      firstPresentationId: () => presentations.list()[0]?.id ?? null,
      // A library with none (Session 50): the self-test's own placeholder slides, in, and out again after.
      addPresentation: (doc) => {
        const id = presentations.insert({ libraryId: presentations.ensureLibrary('Default'), ...doc });
        libraryChanged(true);
        return id;
      },
      removePresentation: (id) => {
        for (const removed of presentations.remove([id])) slides.invalidate(removed);
        engine.refreshNext();
        libraryChanged(true);
      },
      ensureOutput: () => ensureTestOutput('Watchdog self-test'),
    });

  /** For the self-tests: an output on the first display, if none is showing; returns an undo function. */
  const ensureTestOutput = async (name: string, count = 1) => {
    if (showingCount() > 0) return () => undefined;
    const created = screens.createGroup(name);
    const groupId = createdGroupId(created, name);
    for (const display of listDisplays().slice(0, count))
      if (groupId) screens.assignDisplay(groupId, display.id, { coverOperator: true });
    await new Promise((resolve) => setTimeout(resolve, 300));
    return () => {
      if (groupId) screens.deleteGroup(groupId);
    };
  };

  const backupUi: BackupUi = {
    parent: () => (operatorWindow && !operatorWindow.isDestroyed() ? operatorWindow : null),
    db: libraryDb,
    userData: userDataDir,
    mediaDir,
    version: app.getVersion(),
    schema: LATEST_VERSION,
    notice: (text) => {
      sendToOperator(IPC.app.notice, { text });
    },
    progress: (progress) => {
      sayTask('backup', progress);
      if (operatorWindow && !operatorWindow.isDestroyed())
        operatorWindow.setProgressBar(progress?.fraction ?? -1);
    },
    read: (file, readonly) => readInWorker(spawnBackupWorker(), file, readonly),
    copy: (to) => copyInWorker(spawnBackupWorker(), libraryFile(), to),
    check: (folder) => checkInWorker(spawnBackupWorker(), folder, LATEST_VERSION),
    showing: () => shouldConfirmQuit(showingCount(), false, noQuitConfirm, streaming.inUse()),
    restart: () => {
      // The operator has already agreed to the screens going black.
      quitAndRestart(
        () => undefined,
        () => withdrawRestore(userDataDir),
      );
    },
    log: {
      info: (message) => {
        log.info(message);
      },
      warn: (message) => {
        log.warn(message);
      },
    },
  };

  /**
   * View › Audience or Stage, turning one off while its screens show something (Session 50): asked first, as the
   * window's switches and keys ask in the window. Never a box that holds the main process up: the show runs on.
   */
  const askSwitchOff = async (which: ScreenSwitch): Promise<boolean> => {
    // In the window's words and case (Session 51, S2-7): Turn off, never Turn Off.
    const box = switchOffBox(which);
    const parent = operatorWindow && !operatorWindow.isDestroyed() ? operatorWindow : undefined;
    const answer = parent ? await dialog.showMessageBox(parent, box) : await dialog.showMessageBox(box);
    return answer.response === 1;
  };

  /** File > Use This Computer as a Node…: asks, then restarts as a node (Pro Mode). */
  const useAsNode = () => {
    if (unsavedFirst()) return;
    unwatchQuit();
    const box = {
      type: 'question' as const,
      buttons: ['Cancel', 'Use as a node'],
      defaultId: 0,
      cancelId: 0,
      message: 'Use this computer as a node?',
      detail:
        'Drashti restarts as a node: it then shows screens for another computer that runs Drashti as Main, and has no library or controls of its own. The screens go black while it restarts. The library stays on this computer, untouched; switching back (in the node’s window) brings it back.',
    };
    const parent = operatorWindow && !operatorWindow.isDestroyed() ? operatorWindow : undefined;
    const choice = parent ? dialog.showMessageBoxSync(parent, box) : dialog.showMessageBoxSync(box);
    if (choice !== 1) return;
    log.info('Restarting as a node');
    quitAndRestart(
      () => writeRole(userDataDir, 'node'),
      () => undefined,
    );
  };
  /** Help › Use Another Gmail… (alpha.31): asks, then signs this computer out and restarts at the lock. */
  const useAnotherGmail =
    behind &&
    anotherGmail({
      fromOperator,
      service: behind.service,
      goesOn: () => {
        if (!nothingUp(engine.current.layers)) return 'something is on the screens';
        if (streaming.inUse() || testOnAir) return 'the stream is on air or recording';
        if (imports.busy || links.busy) return 'an import is running';
        if (conversions.atWork) return 'a video or sound is being converted or saved';
        if (handBackupRunning() || scheduledBackups.view().state === 'running') return 'a backup is running';
        return null;
      },
      unsavedFirst,
      ask: async (question) => {
        const parent = operatorWindow && !operatorWindow.isDestroyed() ? operatorWindow : undefined;
        return (await (parent ? dialog.showMessageBox(parent, question) : dialog.showMessageBox(question)))
          .response;
      },
      say: (text) => {
        sendToOperator(IPC.app.notice, { text });
      },
      nextStart: (problem) => {
        crashJournal.add(problem);
      },
      restart: (sure) => {
        quitAndRestart(sure, () => undefined);
      },
    });
  // ---- View › Access List… (Session 54, E4): the owner's computer only --------------------------------
  const accessList = startAccessList({
    watchdog,
    workArea: () =>
      (operatorWindow && !operatorWindow.isDestroyed()
        ? electronScreen.getDisplayMatching(operatorWindow.getBounds())
        : electronScreen.getPrimaryDisplay()
      ).workArea,
    background: () => appearance.background(),
    track: (win) => {
      appearance.track(win);
    },
    ownerChanged: () => {
      rebuildMenu();
    },
    log: (line) => {
      log.info(line);
    },
    // The lock's own client and way in: one client for every call to the list.
    client: () => Promise.resolve(behind?.client ?? null),
    grant: () => behind?.service.grant() ?? null,
  });
  stops.add('Access List', () => {
    accessList.close();
  });
  // ---- Help › Report a Problem… (x49, the owner's Q60-38 and his "Yes, all A" to Q60-42) ----------------
  // In either mode, while let in: the window's picture taken as it opens (kept in memory only), the files made by the
  // report worker off Main's thread, and each report sent by itself through the access list, never while the stream
  // or a recording is on.
  const reportRetry = packaged() ? undefined : swMs('DRASHTI_TEST_REPORT_RETRY_MS');
  const reportShowFiles = !packaged() && sw('DRASHTI_TEST_REPORT_SHOW') === 'log';
  /**
   * Who and what makes a diagnostics file here (alpha.21, logs for 100+ installs (b)): this computer as the Access
   * List names it, its ids (given by their first letters only), this install, its role and mode, and the period.
   */
  const diagnosticsWho = (period: LogPeriod, now: Date): DiagnosticsWho => {
    const computer = behind?.client?.computer() ?? null;
    const view = accessState();
    return {
      computer: computer?.name ?? computerName(),
      computerId: computer?.id ?? null,
      installId: install.id,
      grantId: behind?.service.grant()?.grantId ?? null,
      role: isLetIn() ? { mode: view.mode === 'simple' ? 'simple' : 'pro', owner: view.owner } : null,
      made: simpleNow() ? 'simple' : 'pro',
      period: periodText(period, now.getTime()),
    };
  };
  const reports = new ReportService({
    dir: join(userDataDir, 'reports'),
    dbFile: libraryFile(),
    client: () => Promise.resolve(behind?.client ?? null),
    grant: () => behind?.service.grant() ?? null,
    letIn: isLetIn,
    gmail: () => accessState().gmail,
    owner: () => isLetIn() && accessState().owner,
    from: () => (simpleNow() ? 'simple' : 'pro'),
    onAir: () => streaming.inUse() || testOnAir,
    crashFiles: () => crashFiles(crashFilesDir),
    diagnostics: async (crashIncluded, period) => {
      const now = new Date();
      return {
        app: appInfo(),
        displays: listDisplays(),
        screens: screens.snapshot(),
        sound: audioOutput.status,
        watchdog: watchdogHistory,
        crashJournal: crashJournal.entries(),
        crashFiles: { files: crashFiles(crashFilesDir), included: crashIncluded, kept: crashFilesKept },
        logFiles: periodLogFiles(period, now.getTime()),
        now,
        graphics: await readGraphics(),
        who: diagnosticsWho(period, now),
      };
    },
    logDays,
    makeFiles: (job) => runReportJob(job),
    // A paired node's report (x49): read, checked and written by a report worker, off Main's thread.
    intake: (job) => runReportIntake(job),
    now: () => Date.now(),
    setTimer: (ms, run) => {
      const t = setTimeout(run, ms);
      return () => {
        clearTimeout(t);
      };
    },
    notice: (text) => {
      sendToOperator(IPC.app.notice, { text });
    },
    changed: () => {
      sendToOperator(IPC.report.changed, { at: Date.now() });
    },
    log: (line) => {
      log.info(line);
    },
    ...(reportRetry ? { retryMs: [reportRetry], startDelayMs: reportRetry } : {}),
  });
  reportsForNodes = reports;
  stops.add('reports', () => {
    reportsForNodes = null;
    reports.dispose();
  });
  // Let in again (an answer after none, or a start), what waits is tried at once.
  let reportsLetIn = isLetIn();
  onAccessChange(() => {
    if (isLetIn() && !reportsLetIn) reports.wake();
    reportsLetIn = isLetIn();
  });
  /** The operator window as it is now, before Report a Problem draws (report/window-picture.ts). */
  const captureOperator = async () =>
    operatorWindow && !operatorWindow.isDestroyed() ? takeWindow(operatorWindow.webContents) : null;
  const notLetIn = { ok: false as const, message: 'Report a Problem works once this computer is let in.' };
  handle(IPC.report.open, async (e) =>
    fromOperator(e) && isLetIn() ? reports.opened(await captureOperator()) : notLetIn,
  );
  handle(IPC.report.picture, (e) => (fromOperator(e) ? reports.picture() : null));
  handle(IPC.report.close, (e) => {
    if (fromOperator(e)) reports.closed();
    return true;
  });
  handle(IPC.report.prepare, (e, raw) => {
    const draft = readReportDraft(raw);
    return fromOperator(e) && draft ? reports.prepare(draft) : Promise.resolve(notLetIn);
  });
  handle(IPC.report.discard, (e, id) => {
    if (fromOperator(e) && isReportId(id)) reports.discard(id);
    return true;
  });
  handle(IPC.report.send, (e, id) =>
    fromOperator(e) && isReportId(id) ? reports.send(id) : Promise.resolve(null),
  );
  handle(IPC.report.list, (e) => (fromOperator(e) ? reports.list() : []));
  handle(IPC.report.forget, (e, id) => fromOperator(e) && isReportId(id) && reports.forget(id));
  handle(IPC.report.copy, async (e, id) => {
    if (!fromOperator(e) || !isReportId(id))
      return { ok: false as const, cancelled: false as const, message: notLetIn.message };
    const options = {
      title: 'Save a Copy of the Report',
      defaultPath: app.getPath('desktop'),
      buttonLabel: 'Save Here',
      properties: ['openDirectory' as const, 'createDirectory' as const],
    };
    const parent = operatorWindow && !operatorWindow.isDestroyed() ? operatorWindow : null;
    const picked = parent
      ? await dialog.showOpenDialog(parent, options)
      : await dialog.showOpenDialog(options);
    const into = picked.filePaths[0];
    if (picked.canceled || !into) return { ok: false as const, cancelled: true as const };
    try {
      const folder = reports.copy(id, into);
      return folder
        ? { ok: true as const, folder }
        : { ok: false as const, cancelled: false as const, message: 'That report is no longer kept here.' };
    } catch (error) {
      return { ok: false as const, cancelled: false as const, message: fileProblem(error, 'write') };
    }
  });
  handle(IPC.report.showFile, async (e, id, name) => {
    const file =
      fromOperator(e) && isReportId(id) && typeof name === 'string' && name.length <= 200
        ? reports.filePath(id, name)
        : null;
    if (!file) return false;
    // Tests: said in the log, never opened in another app.
    if (reportShowFiles) {
      log.info(`Report: would show ${basename(file)}`);
      return true;
    }
    return (await shell.openPath(file)) === '';
  });
  reports.start();
  rebuildMenu = () => {
    // Not let in (a self-test, or stopped, Session 54): Quit and the editing keys only.
    if (!isLetIn()) {
      installLockedMenu();
      return;
    }
    installMenu(menuActions());
  };
  // Help › Save Diagnostics › One Day lists the days the log keeps: built again when they change (a new day, one gone),
  // a turn later, never inside the log line that changed them.
  onLogDaysChanged(() => {
    setImmediate(() => {
      rebuildMenu();
    });
  });
  // ---- View > Show Books, Templates and Kirtan Details (Session 26a) -------------------------------
  // Hidden, not deleted: their code, data and the remote's library stay; the same item brings them back.
  const extrasShown = () => settings.get('showExtras') === true;
  const setExtras = (on: boolean) => {
    settings.set('showExtras', on);
    log.info(`View: Books, Templates and Kirtan Details ${on ? 'shown' : 'hidden'}`);
    sendToOperator(IPC.library.extrasChanged, { on });
    rebuildMenu();
  };
  handle(IPC.library.extras, () => extrasShown());
  // ---- View > Show Safe Areas (Sessions 31–36): the slide editor's guides, anyone's to turn on ---------
  const safeAreasShown = () => settings.get('showSafeAreas') === true;
  handle(IPC.app.safeAreas, () => safeAreasShown());
  // ---- Help › Show Help (alpha.24, helpmenu): ticked as the operator window's Help switch is, both ways ----
  const help = helpMenu(
    () => {
      rebuildMenu();
    },
    (on) => {
      sendToOperator(IPC.app.helpChosen, { on });
    },
  );
  handle(IPC.app.help, (e, on) => {
    if (fromOperator(e)) help.told(on);
    return null;
  });
  // The LIVE picture's warm-up where Chromium draws without a graphics chip (Session 58, WU-1): none, as for the outputs
  // and the stream's page. Asked as the window opens, and told once Chromium has said, should it open before then.
  handle(IPC.app.noGpu, (e) =>
    fromOperator(e) && operatorWindow !== null
      ? warmUpFact(warmUps, operatorWindow, 'the LIVE picture').noGpu === true
      : false,
  );
  // Its warm-up from start to start (alpha.31, outputs/warm-up/warmed-before.ts): drawn whole; or asked, whether it needs none,
  // answered no only once the hall's screens have warmed up, as it begins then.
  handle(IPC.app.liveWarmUp, async (e, word) => {
    if (!fromOperator(e)) return false;
    if (word === 'whole') {
      warmedBefore.drewWhole('live');
      return true;
    }
    if (word !== 'asks') return false;
    if (await warmedBefore.answer('live')) return true;
    await outputsWarmed.settled();
    warmedBefore.begins('live');
    return false;
  });
  warmUps.follow(() =>
    operatorWindow && !operatorWindow.isDestroyed() && !operatorWindow.webContents.isDestroyed()
      ? [
          {
            id: operatorWindow.webContents.id,
            name: 'the LIVE picture',
            tell: () => {
              sendToOperator(IPC.app.noGpuChanged, { on: true });
            },
          },
        ]
      : [],
  );
  // ---- Single-letter keys (Session 37, WCAG 2.1.4): B, . and ? act unless they are turned off ----
  // Kept with the library's settings, as the switch in Help › Keyboard Shortcuts… sets them. Off, they do
  // nothing in the window in either mode (no menu item answers a single key); Black-out and the Logo work
  // from their buttons, a MIDI pad and the phone remote as before.
  // The operator window shows nothing until it knows this (Session 37), so it is always answered (Session 38):
  // a setting that cannot be read (a refused read of the library) answers on, the default, and the log says
  // why, once. Tests only (never a packaged Drashti): DRASHTI_TEST_SINGLE_KEYS_UNREADABLE makes the read fail.
  const singleKeysUnreadable = swOn('DRASHTI_TEST_SINGLE_KEYS_UNREADABLE');
  const singleKeysOn = readOrDefault(
    () => {
      if (singleKeysUnreadable) throw new Error('A test made this read of the library fail');
      return settings.get('singleLetterKeys') !== false;
    },
    true,
    (error) => {
      log.warn(
        `Keys: the single-letter keys setting could not be read, so they are on, as they are by default (${String(error)})`,
      );
    },
  );
  handle(IPC.app.singleKeys, () => singleKeysOn());
  // ---- Appearance (Sessions 39–40): anyone's to choose in Pro Mode (Simple Mode refuses it), per computer ----
  handle(IPC.appearance.view, () => appearance.view());
  handle(IPC.appearance.choose, (e, choice) => {
    if (!fromOperator(e) || typeof choice !== 'string')
      return { ok: false as const, message: 'Only the operator window can change the appearance.' };
    return appearance.choose(choice)
      ? { ok: true as const }
      : { ok: false as const, message: 'That appearance is no longer here: choose another.' };
  });
  // One's own (Session 40): made from a name, a base and an accent, every rule checked here again.
  handle(IPC.appearance.make, (e, fields) => {
    const parsed = ownFieldsSchema.safeParse(fields);
    if (!fromOperator(e) || !parsed.success)
      return { ok: false as const, message: 'Only the operator window can make an appearance.' };
    return appearance.make(parsed.data);
  });
  handle(IPC.appearance.remove, (e, id) => {
    if (!fromOperator(e) || typeof id !== 'string')
      return { ok: false as const, message: 'Only the operator window can delete an appearance.' };
    return appearance.remove(id)
      ? { ok: true as const }
      : { ok: false as const, message: 'Only an appearance of your own can be deleted.' };
  });
  // Interface motion (Session 40): Calm, Lively or Off, this computer's, as the appearance is.
  handle(IPC.appearance.setMotion, (e, motion) => {
    if (!fromOperator(e) || typeof motion !== 'string')
      return { ok: false as const, message: 'Only the operator window can change the interface motion.' };
    return appearance.setMotion(motion)
      ? { ok: true as const }
      : { ok: false as const, message: 'Choose Calm, Lively or Off.' };
  });
  // Moving: On or Off (Session 60, the owner's safety rule), this computer's, as the appearance is.
  handle(IPC.appearance.setMoving, (e, on) => {
    if (!fromOperator(e) || typeof on !== 'boolean')
      return { ok: false as const, message: 'Only the operator window can turn moving on or off.' };
    appearance.setMoving(on);
    return { ok: true as const };
  });
  // Favourites (Session 60): an appearance starred or unstarred in the Appearance window.
  handle(IPC.appearance.setFavourite, (e, id, on) => {
    if (!fromOperator(e) || typeof id !== 'string' || typeof on !== 'boolean')
      return { ok: false as const, message: 'Only the operator window can star an appearance.' };
    return appearance.setFavourite(id, on)
      ? { ok: true as const }
      : { ok: false as const, message: 'That appearance is no longer here.' };
  });
  // How the on/off switches are drawn (alpha.31), this computer's, as the appearance is.
  handle(IPC.appearance.setSwitches, (e, style) => {
    if (!fromOperator(e) || typeof style !== 'string')
      return { ok: false as const, message: 'Only the operator window can change the switches.' };
    return appearance.setSwitches(style)
      ? { ok: true as const }
      : { ok: false as const, message: 'Those switches are not here: choose another.' };
  });
  // The menu's ticks follow the appearance chosen.
  appearance.onChanged(() => {
    menuFollows(appearanceChoices(appearance.list()), appearance.choice, rebuildMenu);
  });
  handle(IPC.app.setSingleKeys, (e, on) => {
    if (!fromOperator(e) || typeof on !== 'boolean')
      return { ok: false as const, message: 'Only the operator window can change the keys.' };
    settings.set('singleLetterKeys', on);
    log.info(`Keys: the single-letter keys (${SINGLE_KEYS_TEXT}) ${on ? 'on' : 'off'}`);
    sendToOperator(IPC.app.singleKeysChanged, { on });
    // A phone's clears name the keys as the window's buttons do (Session 54, D5).
    network.hint('keys');
    return { ok: true as const, on };
  });
  handle(IPC.library.setExtras, (e, on) => {
    if (!fromOperator(e) || typeof on !== 'boolean')
      return { ok: false as const, message: 'Only the operator window can change what it shows.' };
    setExtras(on);
    return { ok: true as const, on };
  });
  // View › Audience and Stage chosen again within 0.7 s (Session 51): a held ⌘1 or ⌘2 repeating, where the Mac's
  // menu still answers them (under one of the system's own boxes), never an operator choosing twice. One for each.
  const menuSwitchChoice: Record<ScreenSwitch, () => boolean> = {
    audience: choiceGuard(REPEAT_CHOICE_MS),
    stage: choiceGuard(REPEAT_CHOICE_MS),
  };
  const menuActions = (): Parameters<typeof installMenu>[0] => ({
    mode,
    // Simple access (Session 55): no way back to Pro Mode in the menu.
    simpleOnly: modes.simpleOnly(),
    switchMode,
    setUpScreens: () => {
      if (mode === 'pro') sendToOperator(IPC.setup.open, { at: Date.now() });
    },
    zoomWindow: () => {
      if (mode === 'pro') zoom.open();
    },
    accessList:
      mode === 'pro' && accessList.offered()
        ? () => {
            accessList.open();
          }
        : null,
    backUpLibrary: () => {
      if (mode === 'pro') void backUp(backupUi);
    },
    restoreLibrary: () => {
      if (mode === 'pro' && !unsavedFirst()) void restore(backupUi);
    },
    importFromLink: () => {
      if (mode === 'pro') sendToOperator(IPC.links.open, { at: Date.now() });
    },
    scheduledBackups: () => {
      if (mode === 'pro') sendToOperator(IPC.backups.open, { at: Date.now() });
    },
    eventsOut: () => {
      if (mode === 'pro') sendToOperator(IPC.events.open, { at: Date.now() });
    },
    dropFolder: () => {
      if (mode === 'pro') sendToOperator(IPC.drop.open, { at: Date.now() });
    },
    opening: () => {
      if (mode === 'pro') sendToOperator(IPC.opening.open, { at: Date.now() });
    },
    checkForUpdates: () => {
      if (mode === 'pro') sendToOperator(IPC.updates.open, { at: Date.now() });
    },
    keyboardShortcuts: () => {
      sendToOperator(IPC.app.showKeys, { at: Date.now() });
    },
    guides: () => {
      sendToOperator(IPC.app.showGuides, { at: Date.now() });
    },
    // Help › Show Help (alpha.24, helpmenu), in either mode: the tick follows the switch, not the click.
    help: { on: help.on(), toggle: help.chosen },
    // Help › Drashti Manual… (x37, Session 60), in either mode.
    manual: () => {
      sendToOperator(IPC.app.showManual, { at: Date.now() });
    },
    // Help › Report a Problem… (x49): the window asks for its picture and opens.
    reportProblem: () => {
      sendToOperator(IPC.app.showReport, { at: Date.now() });
    },
    anotherGmail: () => {
      void useAnotherGmail?.();
    },
    // Help › About Drashti (alpha.28, ui29 P13), in either mode.
    about: () => {
      sendToOperator(IPC.app.showAbout, { at: Date.now() });
    },
    // Edit › Simple Mode Features… (alpha.22): Pro Mode's, its window in the operator window.
    simpleFeatures: () => {
      if (mode === 'pro') sendToOperator(IPC.app.showSimpleFeatures, { at: Date.now() });
    },
    // The Tools menu (Session 60, x36): Pro Mode's, each item opening its window in the operator window.
    tools: (tool) => {
      if (mode === 'pro') sendToOperator(IPC.app.showTool, { tool, at: Date.now() });
    },
    priority: (() => {
      const item = priorityItem((text) => {
        rebuildMenu();
        sendToOperator(IPC.app.notice, { text });
      });
      return (
        item && {
          ahead: item.ahead,
          toggle: () => {
            // The tick follows the setting, not the click.
            rebuildMenu();
            if (mode === 'pro') item.toggle();
          },
        }
      );
    })(),
    useAsNode: () => {
      if (mode === 'pro') useAsNode();
    },
    deckAnimations: {
      on: deckAnimations,
      toggle: () => {
        // The tick follows the setting, not the click.
        if (mode === 'pro') {
          deckAnimations = !deckAnimations;
          writeDeckAnimations(app.getPath('userData'), deckAnimations);
          log.info(`Decks with their animations on this computer: ${deckAnimations ? 'on' : 'off'}`);
          sendToOperator(IPC.app.notice, {
            text: deckAnimations
              ? 'A PowerPoint or Keynote deck now comes in with its animations on this computer, where PowerPoint or Keynote can make them.'
              : 'A PowerPoint or Keynote deck now comes in as pictures on this computer, with its videos as real videos.',
          });
        }
        rebuildMenu();
      },
    },
    extras: {
      shown: extrasShown(),
      toggle: () => {
        // The tick follows the setting, not the click.
        rebuildMenu();
        if (mode === 'pro') setExtras(!extrasShown());
      },
    },
    safeAreas: {
      shown: safeAreasShown(),
      toggle: () => {
        const on = !safeAreasShown();
        settings.set('showSafeAreas', on);
        sendToOperator(IPC.app.safeAreasChanged, { on });
        // The slide editor draws them (Session 55, Part 17a: in its own window).
        slideEditor?.send(IPC.app.safeAreasChanged, { on });
        rebuildMenu();
      },
    },
    // View › Appearance (Sessions 39–40): Pro Mode only, anyone's; the choice is this computer's.
    appearance: {
      choices: appearanceChoices(appearance.list()),
      chosen: appearance.choice,
      choose: (id) => {
        if (mode === 'pro') appearance.choose(id);
      },
      open: () => {
        if (mode === 'pro') sendToOperator(IPC.appearance.open, { at: Date.now() });
      },
    },
    // View › Audience and Stage (Session 50): Pro Mode's, an operator's. The tick follows the switch, not the
    // click, until it changes (a question answered Cancel leaves it as it was). A choice within 0.7 s of the last
    // is a held key repeating (Session 51), let go by: a held ⌘1 changes the screens once, never off, on, off.
    screenSwitches: {
      on: screenSwitches.get(),
      toggle: (which) => {
        rebuildMenu();
        if (mode === 'pro' && menuSwitchChoice[which]()) void screenSwitches.toggle(which, askSwitchOff);
      },
    },
    reloadOperator: () => {
      operatorWindow?.webContents.reload();
    },
    // The window with the keyboard takes back its own: what is typed in its field, or its last change (ui/panels/edit-undo.ts).
    undo: { accelerator: acceleratorFor('undo'), run: askEditing(IPC.app.undo) },
    redo: { run: askEditing(IPC.app.redo) },
    uncoverControls: { accelerator: uncoverAccelerator, run: uncover },
    logDays,
    automaticErrorReports:
      isLetIn() && accessState().owner
        ? () => {
            if (operatorWindow && !operatorWindow.isDestroyed())
              void manageErrorReports(
                automaticReports,
                operatorWindow,
                () => isLetIn() && accessState().owner,
              );
          }
        : null,
    // Help › Save Diagnostics (alpha.21, logs (c)): the log of the period chosen; the file is made by a report worker,
    // off Main's thread (a period's log can be days long), and written here.
    saveDiagnostics: (period) => {
      void (async () => {
        try {
          const crash = await chooseCrashFiles();
          if (!crash) return;
          const now = new Date();
          const made = await runDiagnosticsText({
            kind: 'diagnostics-text',
            main: {
              input: {
                app: appInfo(),
                displays: listDisplays(),
                screens: screens.snapshot(),
                sound: audioOutput.status,
                watchdog: watchdogHistory,
                crashJournal: crashJournal.entries(),
                crashFiles: crash,
                logFiles: periodLogFiles(period, now.getTime()),
                now,
                graphics: await readGraphics(),
                who: diagnosticsWho(period, now),
              },
              dbFile: libraryFile(),
            },
            node: null,
          });
          if (!made.ok) throw new Error(made.message);
          const file = writeDiagnosticsFile(app.getPath('desktop'), now, made.text, crash);
          log.info(
            `Diagnostics saved to the Desktop (the log of ${periodText(period, now.getTime())})${crash.included ? ', with the crash files' : ''}`,
          );
          sendToOperator(IPC.app.notice, { text: savedDiagnosticsText(file, crash) });
        } catch (error) {
          log.error('Could not save diagnostics', error);
          sendToOperator(IPC.app.notice, {
            text: 'Could not save diagnostics: see the log in the data folder.',
          });
        }
      })();
    },
    diagnostics: diagnostics
      ? {
          crashOperator: () => {
            operatorWindow?.webContents.forcefullyCrashRenderer();
          },
          crashOutputs: () => {
            for (const w of outputWindows.values())
              if (!w.isDestroyed()) w.webContents.forcefullyCrashRenderer();
          },
          openGallery: () => {
            appearance.track(openGalleryWindow(appearance.background()));
          },
          runSelfTest: () => {
            void runSelfTest().then((result) => {
              const lines = result.checks.map(
                (c) => `${c.ok ? 'PASS' : 'FAIL'}  ${c.name}${c.detail ? ` (${c.detail})` : ''}`,
              );
              const box = {
                type: result.passed ? ('info' as const) : ('error' as const),
                message: result.passed ? 'Watchdog self-test passed' : 'Watchdog self-test FAILED',
                detail: lines.join('\n'),
              };
              const parent = operatorWindow && !operatorWindow.isDestroyed() ? operatorWindow : undefined;
              if (parent) void dialog.showMessageBox(parent, box);
              else void dialog.showMessageBox(box);
            });
          },
        }
      : null,
  });
  rebuildMenu();
  /** The self-tests end on purpose: a clean quit (the stop list's last step), so the next start does not put their slides back. */
  const exitSelfTest = (code: number) => {
    // A self-test's end is not the quit an update waits for.
    updates.holdForNextQuit();
    exitNow(code);
  };
  if (perfTest) {
    operatorWindow.webContents.once('did-finish-load', () => {
      void runPerformanceTestWithScenario({
        operator: () => (operatorWindow && !operatorWindow.isDestroyed() ? operatorWindow : null),
        outputs: () => [...outputWindows.values()].filter((w) => !w.isDestroyed()),
        // Three outputs for that scenario (windowed, with two extra displays, on a runner).
        ensureOutput: () => ensureTestOutput('Performance test', perfScenario === 'three-outputs' ? 3 : 1),
        workerRunning: () =>
          app.getAppMetrics().some((m) => m.type === 'Utility' && m.name === 'Drashti import'),
        diagnostics: { loopDelay: loopDelay(), handlerTimes, gc },
        stream: streaming,
        network: net,
        nodes,
        library: {
          db: libraryDb,
          mediaDir,
          sharpened: async () => {
            await sharpened.refresh();
            await sharpened.idle();
            await refreshDisplayCopies();
            await displayCopies.idle();
          },
        },
        operatorContents: () =>
          operatorWindow && !operatorWindow.isDestroyed() ? operatorWindow.webContents : null,
        music,
        engine,
        setMovement: (movement) => {
          looks.moveAll(movement);
        },
        zoom: {
          open: () => {
            zoom.open();
          },
        },
        program: () => {
          const contents = streaming.programContents();
          return contents ? { webContents: contents } : null;
        },
        ffmpegPath: () =>
          findFfmpeg({
            packaged: packaged(),
            resourcesPath: process.resourcesPath,
            appPath: app.getAppPath(),
            platform: process.platform,
            arch: process.arch,
            override: sw('DRASHTI_FFMPEG'),
          }),
        cpu: () => app.getAppMetrics().reduce((sum, m) => sum + m.cpu.percentCPUUsage, 0),
        // The library's write lock as Main sees it while measured (Session 58): a write then would have waited so long.
        lock: new LockWatch({ free: () => writeLockFree(libraryDb) }),
        // Each page's warm-up marks (Session 58, WU-1): the LIVE picture's, the stream's page's and each output's.
        warmUps: async () => {
          const pages: [string, Electron.WebContents | null][] = [
            [
              'the LIVE picture',
              operatorWindow && !operatorWindow.isDestroyed() ? operatorWindow.webContents : null,
            ],
            ['the stream’s page', streaming.programContents() ?? null],
            ...[...outputWindows.entries()].map(([screenId, w]): [string, Electron.WebContents | null] => [
              outputNames.get(screenId) ?? 'an output',
              w.isDestroyed() ? null : w.webContents,
            ]),
          ];
          return Promise.all(
            pages
              .flatMap(([page, contents]) =>
                !contents || contents.isDestroyed() ? [] : [[page, contents] as const],
              )
              .map(async ([page, contents]): Promise<[string, [string, number][] | null]> => {
                try {
                  const marks = (await contents.executeJavaScript(
                    "performance.getEntriesByType('mark').filter((m) => m.name.startsWith('drashti-warm-up')).map((m) => [m.name, Math.round(m.startTime)])",
                    true,
                  )) as [string, number][];
                  return [page, marks];
                } catch {
                  return [page, null];
                }
              }),
          );
        },
        priority: {
          started: startedPriority,
          others: () =>
            describePriorities(
              app
                .getAppMetrics()
                .filter((m) => m.type !== 'Browser')
                .map((m) => m.pid),
            ),
        },
        ...(perfWatch ? { watch: perfWatch } : {}),
        ...(perfProfileDir ? { profile: new PerfProfile(perfProfileDir) } : {}),
        ...(perfNoImport ? { noImportMs: 20_000 } : {}),
        ...(perfEdits ? { edits: true, wayStats: () => ({ ...(importer?.wayStats ?? {}) }) } : {}),
        ...(perfSongs > 0 ? { songs: perfSongs } : {}),
      }).then(
        (result) => {
          process.stdout.write(`DRASHTI_PERFTEST_RESULT ${JSON.stringify(result)}\n`);
          exitSelfTest(result.passed ? 0 : 1);
        },
        (error: unknown) => {
          const result = {
            passed: false,
            checks: [{ name: 'the test ran', ok: false, detail: String(error) }],
            summary: '',
          };
          process.stdout.write(`DRASHTI_PERFTEST_RESULT ${JSON.stringify(result)}\n`);
          exitSelfTest(1);
        },
      );
    });
  }
  const relaunchWorkDir = sw('DRASHTI_SELFTEST_DIR');
  if (relaunchTest && relaunchWorkDir) {
    operatorWindow.webContents.once('did-finish-load', () => {
      void runRelaunchSelfTest({
        userData: userDataDir,
        workDir: relaunchWorkDir,
        restored,
        names: () => presentations.list().map((p) => p.name),
        backUp: async (into) =>
          (
            await backupLibrary(libraryDb, into, {
              mediaDir: null,
              app: app.getVersion(),
              schema: LATEST_VERSION,
              now: new Date(),
            })
          ).folder,
        add: (name) => {
          presentations.insert({
            libraryId: presentations.ensureLibrary('Default'),
            name,
            groups: [{ name: '', slides: [{ elements: [] }] }],
          });
        },
        requestRestore: (from) => {
          requestRestore(userDataDir, from);
        },
        restart: backupUi.restart,
        exit: exitSelfTest,
      }).catch((error: unknown) => {
        log.error('The restore-relaunch self-test stopped', error);
        exitSelfTest(1);
      });
    });
  }
  if (selfTest) {
    operatorWindow.webContents.once('did-finish-load', () => {
      void runSelfTest().then(
        (result) => {
          process.stdout.write(`DRASHTI_SELFTEST_RESULT ${JSON.stringify(result)}\n`);
          exitSelfTest(result.passed ? 0 : 1);
        },
        (error: unknown) => {
          const result = {
            passed: false,
            checks: [{ name: 'self-test ran', ok: false, detail: String(error) }],
          };
          process.stdout.write(`DRASHTI_SELFTEST_RESULT ${JSON.stringify(result)}\n`);
          exitSelfTest(1);
        },
      );
    });
  }

  // ---- access by Gmail (Session 54): a stop stops everything; Main's nodes and phones hear it ----------------
  stops.add(
    'access effects',
    followAccess({
      stopShow: () => {
        // The captions rehearsal ends first, without starting live captions again (Codex x90's access-stop rule).
        engine.stop();
      },
      stream: streaming,
      tellNodes: (letIn) => {
        nodes.tellAccess(letIn);
      },
      lockMenu: () => {
        rebuildMenu();
      },
      dropShortcuts: () => {
        globalShortcut.unregisterAll();
      },
      uncover: () => {
        const names = screens.uncoverOperator().turnedOff ?? [];
        log.info(
          `Access: the stop’s screen uncovered: turned off ${names.length > 0 ? names.join(', ') : 'nothing'}`,
        );
        if (operatorWindow && !operatorWindow.isDestroyed()) operatorWindow.show();
      },
      later: (ms, run) => {
        setTimeout(run, ms);
      },
      others: [
        { what: 'the window for Zoom', stop: () => zoom.close() },
        { what: 'the drop folder', stop: () => dropFolder.stop() },
        { what: 'downloads', stop: () => links.close() },
        { what: 'imports', stop: () => imports.stop() },
        {
          what: 'kirtan bundle exports',
          stop: () => {
            void bundleExporter.stop();
          },
        },
        { what: 'conversions', stop: () => conversions.close() },
      ],
      every: (ms, run) => {
        const t = setInterval(run, ms);
        return () => {
          clearInterval(t);
        };
      },
      log: (message, error) => {
        if (error === undefined) log.warn(message);
        else log.error(message, error);
      },
    }),
  );
  onAccessChange(() => {
    net.accessChanged();
    void osc.accessChanged();
  });
  // Each presentation put up, counted for the Access List: never which.
  engine.onChange(
    showCounter((kind) => {
      behind?.service.count(kind);
      automaticErrorRuntime?.event('show-started');
    }),
  );

  // Restore the saved screen assignments, and follow display changes: at once, then again once each display's own
  // identity has been read (Session 55), when a display plugged in is given its job.
  // The reading starts a program of the system's own (on Windows, PowerShell compiling a script), so a start with no
  // screen to open reads once the operator window has drawn (alpha.31).
  manager.reconcile();
  displaysRead(readAtOnce(saved !== null, screenRepo.screens()) ? undefined : afterFirstWindow.wait());
  /** The room there is where the controls are. */
  const controlsRoom = () =>
    operatorWindow && !operatorWindow.isDestroyed()
      ? electronScreen.getDisplayMatching(operatorWindow.getBounds()).workArea
      : null;
  let room = controlsRoom();
  watchDisplays((sameDisplays) => {
    // A display change noticed as Drashti quits (QA24-QUITRACE-1), or after the library has closed: nothing to do.
    if (db === null || quitStarted) return;
    manager.reconcile();
    const now = controlsRoom();
    if (operatorWindow && now && (now.width !== room?.width || now.height !== room.height))
      fitControls(operatorWindow, now);
    room = now;
    if (!sameDisplays) displaysRead();
  });
}

if (!app.requestSingleInstanceLock()) {
  const refused = folderRefusal(app.getPath('userData'));
  if (refused !== null) {
    log.error('The data folder cannot be written');
    dialog.showErrorBox('Drashti could not start', `${refused}\n\nFolder: ${app.getPath('userData')}`);
  }
  app.quit();
} else {
  app.on('second-instance', () => {
    const window = operatorWindow ?? openingWindow;
    if (!window || window.isDestroyed()) return;
    if (window.isMinimized()) window.restore();
    window.focus();
  });

  installElectronHardening(app);

  app.on('web-contents-created', (_event, contents) => {
    secureWebContents(contents);
  });

  // Each service tidies up as Drashti quits (well over Node's default of 10 listeners).
  app.setMaxListeners(50);
  // The lock's first question, asked while Chromium starts instead of after it (alpha.31). A node and a self-test have
  // no lock.
  if (!selfTestRun && readRole(app.getPath('userData')) === 'main') askThisComputer();
  void app.whenReady().then(boot);

  app.on('window-all-closed', () => {
    app.quit();
  });

  // Made before any service, so stopped after them all (lifecycle.ts).
  stops.add('shortcuts', () => {
    globalShortcut.unregisterAll();
  });
  stops.add('sleep guard', () => {
    sleepGuard.release();
  });
  /** The main thread's time working so far (ms), or null where the system does not say: never in the quit's way. */
  const mainThreadWork = (): number | null => {
    try {
      const { user, system } = process.threadCpuUsage();
      return (user + system) / 1000;
    } catch {
      return null;
    }
  };
  // S14: the quit waits, at most QUIT_STREAM_MS, for the stream's workers and their FFmpegs to be gone
  // (stream/quit-hold.ts). At will-quit, not before-quit, where a window's "Save changes?" can still refuse the quit.
  // exitNow (app.exit) never comes here, so it never waits. Its callers are node mode's restart as Main, the
  // performance check's refusal and the self-tests' ends; of those only the stream perf check (DRASHTI_PERF_STREAM)
  // has a stream, and it ends the stream and waits 1 s itself first (perf-stream.ts).
  const heldForStream = streamQuitHold({
    wait: () => streamQuitWait(),
    quitAgain: () => {
      app.quit();
    },
    now: () => performance.now(),
    log: (level, line) => {
      if (level === 'warn') log.warn(line);
      else log.info(line);
    },
  });
  app.on('will-quit', (event) => {
    if (heldForStream(event)) return;
    const started = performance.now();
    const workBefore = mainThreadWork();
    stops.run();
    const workAfter = mainThreadWork();
    const took = Math.round(performance.now() - started);
    // How much of that time Drashti's main thread was working (12 Nov 2026): the rest it waited, on the disk (the
    // library's last write), on another process, or on a busy computer. On Windows the thread's time moves in steps
    // of about 16 ms, so it is never said as more than the whole.
    const working =
      workBefore === null || workAfter === null
        ? 'its working time not known'
        : `${String(Math.min(took, Math.round(workAfter - workBefore)))} ms of it working`;
    log.info(`Quit: Drashti's own stops took ${String(took)} ms (${working})`);
    log.info(`Quit: how long each stop took, in ms: ${stopTimes(stops.times)}`);
  });
}
