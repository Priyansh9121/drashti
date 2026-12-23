import type { LiveHealthReport } from './live-health-report';
import type { CaptionCorrection, CaptionReview } from './caption-coordinator';
import type { ToolWindowKind } from './tool-windows';
import type { SaveVideoEdit, VideoEditResult, VideoEditSnapshot } from './video-edit';
import type {
  WirelessCameraConfigView,
  WirelessCameraPairingResult,
  WirelessCameraReceiverEvent,
  WirelessCameraReceiverResult,
  WirelessCamerasResult,
  WirelessCamerasStatus,
} from './wireless-camera-api';
import type { SimpleFeature, SimpleFeatureResult } from './simple-features';

import type {
  ClipExportRequest,
  ClipExportResult,
  ClipExportJob,
  CombineJob,
  CombineRequest,
  CombineResult,
  VideoProxyResult,
} from './video-copies';
import type { VideoAnalysisResult } from './video-analysis';
import type { PlaybackSettings } from './playback-settings';
import type { PlaylistPlayOptions } from './playlist-playback';
import type { M3uResult } from './m3u';
import type { ControllerArea, ControllerReply, ControllerRequest, EngineSeen } from './controller-actions';
import type { VideoCaptionChoice, VideoCaptionResult } from './video-captions';
import type { YouTubeListResult, YouTubeResult, YouTubeScheduleInput, YouTubeStatus } from './youtube';
import type { KirtanBundleExportRequest, KirtanBundleExportResult } from './kirtan-bundles';
import type { SlidePictureResult } from './slide-picture';
import type { PdfPageSource, InsertPdfPagesResult, LinkPdfPageResult } from './slide-edit';
import type { PdfJob, PdfPage, PdfPageReceipt, PdfDone } from './editable-source';
import type { PdfCopyFinished, PdfCopyJob, PdfCopyResult, PdfPrintPage } from './pdf-copy';
import type { ReadyReport } from './ready';
import type { ToolsMenuItem } from './setup-tools';
import type {
  QrChoices,
  QrChoicesChange,
  QrChoicesResult,
  QrDownloadResult,
  QrPicked,
  QrSlideOptions,
} from './qr-picture';
import type { QuickBarResult, QuickPin } from './quick-bar';
import type {
  AppearanceNow,
  AppearanceView,
  InterfaceMotion,
  Layout,
  OwnAppearance,
} from './appearance/appearances';
import type {
  LowerThird,
  LowerThirdDone,
  LowerThirdInput,
  LowerThirdResult,
  LowerThirdsResult,
  StudioCloseReason,
  StudioClosing,
  StudioOpen,
} from './lower-thirds';
import type { StudioLiveMessage } from './studio-live';
import type { NotOnScreen } from './not-on-screens';
import type { WallpaperFiles, WallpaperResult, WallpapersView, WhenEnds } from './wallpapers';
import type { BackupSchedule, BackupsResult, PickFolderResult, ScheduledBackupsView } from './backups';
import type { EventAddressPatch, EventsOutResult, EventsOutView } from './events-out';
import type { DropFolderResult, DropFolderView } from './drop-folder';
import type {
  SabhaFlowChoice,
  SabhaFlowEdit,
  SabhaFlowEditResult,
  SabhaFlowNowResult,
  SabhaFlowSnapshot,
} from './sabha-flow';
import type {
  OpeningChoice,
  OpeningEnd,
  OpeningFigures,
  OpeningPlan,
  OpeningResult,
  OpeningView,
} from './opening';
import type {
  CaptionModelId,
  CaptionSettings,
  CaptionsStatus,
  CaptionTiming,
  LanguageModelLanguage,
} from './captions';
import type { ModelPacksStatus, PackImportResult, PackLicenceResult, PackRemoveResult } from './model-packs';
import type {
  TranslationDraftRequest,
  TranslationDraftResult,
  TranslationEngineStatus,
  TranslationLanguage,
} from './prepared-translations';
import type { CaptionWord, CaptionWordsResult, CaptionWordsView } from './caption-words';
import type { CaptionCleanCount, CaptionCleanResult, CaptionCleanView } from './caption-clean/words';
import type { SpeechLanguage } from './speech';
import type { LinkDownloadOptions, LinkKind, LinkResult, LinkView, YouTubeChoice } from './links';
import type { UpdateResult, UpdateView } from './updates';
import type { MusicResult, MusicView } from './music';
import type { MediaRemovalResult, MediaUsage, PresentationUsage, RevealResult } from './media-removal';
import type { MarkersResult, MediaMarkers } from './markers';
import type { MediaDetailsResult } from './media-details';
import type { ResumePoint } from './play-history';
import type { PlayingRef } from './engine/playing';
import type { SnapshotResult } from './snapshot';
import type { DisplayCopyBlob, PictureAssetKind, SharpenJobView } from './pictures';
import type { MakeSlideRequest, MakeSlideResult, SlideMade, SlidePlace } from './page-part';
import type { CalendarResult, CalendarView } from './calendar';
import type {
  PassageInfo,
  PassageResult,
  ShastraHit,
  ShastraResult,
  ShastraTextInfo,
  ShastraTree,
} from './shastra';
import type { AccessView } from './access';
import type { ReadWordsChoice, ReadWordsProgress, ReadWordsResult } from './read-words';
import type { AppInfo, TaskProgress } from './app-info';
import type { AudioDevice, AudioOutputState, AudioOutputStatus } from './audio';
import type { CommandResult, EngineCommand } from './engine/commands';
import type { EngineMessage, EngineSnapshotMessage } from './engine/protocol';
import type {
  AutomaticImportNotice,
  ImportOptions,
  ImportPickKind,
  ImportProgress,
  ImportReport,
  ImportResult,
  ImportRunSummary,
} from './import';
import type {
  LibraryChange,
  NewFromWordsResult,
  PresentationDoc,
  PresentationListing,
  RemoveResult,
  RevisionResult,
  SaveWordsResult,
  WordsResult,
} from './library';
import type {
  KirtanDetails,
  KirtanResult,
  MakeTranslitResult,
  ManualLines,
  TrackEdit,
  TracksResult,
} from './kirtans';
import type { TranslitStyle } from './translit';
import type { ModeResult, OperatorMode } from './mode';
import type { Lang, RenderSlide, Transition } from './model';
import type {
  CopiedElements,
  EditDoc,
  EditSlidesOpen,
  EditSlidesResult,
  EditSourceRequest,
  EditSourceUpdate,
  SaveSlidesResult,
  SlidesSaved,
} from './slide-edit';
import type { RecoveryNotice } from './recovery';
import type { SetupPlan, SetupResult, SetupState } from './setup';
import type { ConversionJob, ConvertResult } from './convert';
import type {
  DeviceChoice,
  ProgramContext,
  ProgramInputs,
  StreamTestSound,
  StreamLayout,
  StreamProfileInput,
  StreamProfiles,
  StreamProfilesResult,
  StreamResult,
  StreamStatus,
} from './stream';
import type { SavePictureResult, SaveStillResult } from './media';
import type { DeviceKind, NetworkResult, NetworkStatus } from './network';
import type { WifiJoinDetails, WifiJoinResult } from './wifi-qr';
import type { OscResult, OscSettings, OscStatus } from './osc';
import type { NodesResult, NodesStatus, NodeView, NodeViewResult, ScreenThumb } from './nodes';
import type { ChatOperatorView, ChatResult } from './chat';
import type {
  FolderPlaylistResult,
  ItemOrder,
  MediaSummary,
  NewItem,
  PlaylistItemInfo,
  PlaylistNode,
  PlaylistResult,
  SmartFromDrop,
  SmartPlaylistView,
  TemplateRequest,
  TimerCue,
} from './playlists';
import type { TodayFacts } from './today';
import type { RepeatSettings } from './repeat';
import type { GuideId, GuideRead } from './guides';
import type { ManualPrinted, ManualRead } from './manual';
import type { RunningOrderCopied } from './running-order';
import type { WordsPrinted } from './words-print';
import type {
  KeyframeResult,
  RowTrimRequest,
  RowTrimResult,
  RowTrimView,
  SaveJob,
  SaveRequest,
  SaveResult,
  TrimStatuses,
} from './trim';
import type { PictureLook } from './picture-look';
import type { OnSlide } from './picture-on-slide';
import type { ExportFileResult } from './export-file';
import type { MessageResult, MessageTemplate, MessageTemplateFields } from './messages';
import type { StageChoiceResult, StageLayout, StageLayoutResult } from './stage-layouts';
import type { MidiAsk, MidiResult, MidiSeen, MidiSettings } from './midi';
import type { SearchResult } from './search';
import type { RenderErrorReport } from './render-errors';
import type { StartMarks } from './start-marks';
import type { TimerDefinition, TimerFields, TimerResult } from './timers';
import type { VideoOutResult, VideoOutSettings, VideoOutStatus } from './video-out';
import type { ZoomProgram } from './zoom';
import type { AccessListAdd, AccessListResult, AccessListSaved, AccessListView } from './access-list';
import type { AccessLength, AccessMode } from './access-protocol';
import type {
  CameraAccess,
  VideoInputFields,
  VideoInputReport,
  VideoInputResult,
  VideoInputsView,
  VideoInputStatus,
} from './video-inputs';
import type { ScreenSwitch, ScreenSwitches, ScreenSwitchResult } from './screen-switches';
import type { PendingScreens } from './keep-screens';
import type { PointAt, PointedClip } from './point-ahead';
import type { PipSettingsResult } from './pip';
import type { PipLayout, PipLayoutsResult, PipLayoutsState } from './pip-layouts';
import type {
  ReportCopied,
  ReportDraft,
  ReportOpened,
  ReportPrepared,
  ReportRow,
  ReportStateView,
} from './report';
import type { LiveFit, PipPlace } from './engine/state';
import type { FrameGrid } from './video-cue';
import type {
  EvenResult,
  FileSoundView,
  SoundKind,
  SoundLevelsResult,
  SoundView,
  SoundViewResult,
  TrimEdgesResult,
} from './sound';
import type {
  CoverOptions,
  DisplayJob,
  OutputContext,
  OutputReport,
  ScreenPatch,
  ScreenRole,
  ScreensResult,
  ScreensSaid,
  ScreensSnapshot,
} from './screens';

/**
 * IPC channel names. This is the only place channel strings are written;
 * the preload script and the main process both import them from here.
 */
export const IPC = {
  health: { report: 'health:report' },
  tools: {
    open: 'tools:open',
    command: 'tools:command',
    openCalendar: 'tools:open-calendar',
    /** main -> operator: a message changed in its own small window (alpha.28, P11), as it was: Undo is here. */
    messageChanged: 'tools:message-changed',
    /** main -> operator: a timer deleted in its own small window (alpha.31), as it was: Undo is here. */
    timerRemoved: 'tools:timer-removed',
    /** The operator window closes the Messages and Timers windows as the practice show begins (they work the hall). */
    close: 'tools:close',
    /** main -> Picture in Picture's window, open already: the keyboard brings it forward (alpha.31). */
    byKeyboard: 'tools:by-keyboard',
  },
  app: {
    getInfo: 'app:get-info',
    /** main -> operator: Edit > Undo was chosen (the page decides what to undo). */
    undo: 'app:undo',
    /** main -> operator: Edit > Redo was chosen (the slide editor redoes, unless typing). */
    redo: 'app:redo',
    /** What was typed in the page that asks, taken back or typed again by Chromium (ui/edit-undo.ts). */
    undoTyping: 'app:undo-typing',
    /** main -> operator: something to tell the operator (for example where diagnostics were saved). */
    notice: 'app:notice',
    /** What was put back on the screens after an unexpected stop, or null. */
    recovery: 'app:recovery',
    /** The operator has read the recovery notice. */
    dismissRecovery: 'app:dismiss-recovery',
    /** Something to tell the operator as the page opens (how a restore went), once. */
    startNotice: 'app:start-notice',
    /**
     * Simple Mode's first steps (Sessions 31–36): whether to show them, and that they were seen. Simple
     * Mode allows these (the welcome's setup:welcome-seen is locked there).
     */
    simpleFirstRun: 'app:simple-first-run',
    simpleFirstRunSeen: 'app:simple-first-run-seen',
    /** View › Show Safe Areas (Sessions 31–36): whether the slide editor draws them (kept with the library). */
    safeAreas: 'app:safe-areas',
    /** main -> operator: the switch changed. */
    safeAreasChanged: 'app:safe-areas-changed',
    /**
     * Where Chromium draws without a graphics chip (Session 58, WU-1): whether the LIVE picture skips its warm-up, as
     * the outputs and the stream's page do; false until Chromium has said how it draws.
     */
    noGpu: 'app:no-gpu',
    /** main -> operator: Chromium has said it draws without a graphics chip: the LIVE picture's warm-up ends there. */
    noGpuChanged: 'app:no-gpu-changed',
    /**
     * The LIVE picture's warm-up from start to start (alpha.31, Main's outputs/warmed-before.ts): 'asks', whether an
     * earlier start's still counts, so it needs none; 'whole', it drew its own whole.
     */
    liveWarmUp: 'app:live-warm-up',
    /**
     * Single-letter keys (Session 37, WCAG 2.1.4): whether B, . and ? act (kept with the library; on unless
     * turned off), and turning them on or off (never in Simple Mode).
     */
    singleKeys: 'app:single-keys',
    setSingleKeys: 'app:set-single-keys',
    /** main -> operator: the single-letter keys were turned on or off. */
    singleKeysChanged: 'app:single-keys-changed',
    /** main -> operator: a long task's progress, or null when it has ended. */
    progress: 'app:progress',
    /** Simple Mode or Pro Mode. */
    getMode: 'app:get-mode',
    /**
     * Switch, either way at once (operator window only); nothing typed since Session 55, Part 18 (Pro Mode's
     * double-click), and never to Pro Mode with Simple access.
     */
    setMode: 'app:set-mode',
    /** main -> operator: the mode changed. */
    modeChanged: 'app:mode-changed',
    /**
     * Simple Mode's playlist (Session 55, Part 18): the one open in its window (Session 56: as it comes, then whichever
     * it opened); null in Pro Mode, or with none open.
     */
    simplePlaylist: 'app:simple-playlist',
    /** Any of Drashti's windows: a render error, for the log (Session 23). */
    renderError: 'app:render-error',
    /** The operator window: when it knew what it waits for and drew its controls, for the log (question 36). */
    windowStarted: 'app:window-started',
    /** main -> operator: Help > Keyboard Shortcuts… was chosen (Session 25). */
    showKeys: 'app:show-keys',
    /** main -> operator: Help > Guides… was chosen (Sessions 31–36), in either mode. */
    showGuides: 'app:show-guides',
    /** main -> operator: Help › Drashti Manual… was chosen (x37, Session 60), in either mode. */
    showManual: 'app:show-manual',
    /**
     * Help › Show Help (alpha.24, helpmenu): the operator window's Help switch as it stands (at its start and each
     * change), for the item's tick; and main -> operator: the item was chosen, the switch to turn on or off.
     */
    help: 'app:help',
    helpChosen: 'app:help-chosen',
    /** main -> operator: Help › Report a Problem… was chosen (x49), in either mode. */
    showReport: 'app:show-report',
    /** main -> operator: Help › About Drashti was chosen (alpha.28, ui29 P13), in either mode. */
    showAbout: 'app:show-about',
    /** main -> operator: an item of the Tools menu was chosen (Session 60, x36; Pro Mode): which (shared/setup-tools.ts). */
    showTool: 'app:show-tool',
    /**
     * Simple Mode Features (alpha.22, shared/simple-features.ts): which of Pro Mode's tools Simple Mode has, read in either
     * mode, and one turned on or off (Pro Mode's: Simple Mode's lock refuses it).
     */
    simpleFeatures: 'app:simple-features',
    setSimpleFeature: 'app:set-simple-feature',
    /** main -> operator: the tools Simple Mode has changed. */
    simpleFeaturesChanged: 'app:simple-features-changed',
    /** main -> operator: Edit › Simple Mode Features… was chosen (Pro Mode). */
    showSimpleFeatures: 'app:show-simple-features',
  },
  /** Scheduled backups (Session 14, shared/backups.ts): changing them, and Back up now, are Pro Mode's. */
  backups: {
    view: 'backups:view',
    save: 'backups:save',
    /** Choose the folder (a USB drive or another disk); not kept until saved. */
    pickFolder: 'backups:pick-folder',
    runNow: 'backups:run-now',
    /** The status bar's warning about a skipped or stopped backup has been read. */
    dismiss: 'backups:dismiss',
    /** main -> operator: the schedule or how backups stand changed. */
    changed: 'backups:changed',
    /** main -> operator: File > Scheduled Backups… was chosen. */
    open: 'backups:open',
  },
  /**
   * Events out (Session 28, shared/events-out.ts): in Pro Mode only, every request (a window
   * sees each address's host, never its path or secret).
   */
  events: {
    view: 'events:view',
    add: 'events:add',
    update: 'events:update',
    remove: 'events:remove',
    /** A new secret for an address (the old one signs too for a day). */
    rotate: 'events:rotate',
    /** Send a test event now. */
    test: 'events:test',
    /**
     * The new secret's Copy (alpha.20): on the clipboard by the main process (operator window only; a page's own
     * clipboard is refused). Never kept or logged.
     */
    copySecret: 'events:copy-secret',
    /** main -> operator: how the addresses stand changed. */
    changed: 'events:changed',
    /** main -> operator: File > Events Out… was chosen. */
    open: 'events:open',
  },
  /**
   * Sabha flow (alpha.23, shared/sabha-flow.ts): the sabha's running order, a PDF chosen in the operator window's panel,
   * read from its own text, and where the sabha is (Now). Operator window only; never on a screen.
   */
  flow: {
    /** The flow and its Now, together. */
    get: 'flow:get',
    /**
     * Main's file dialog: Drashti's own copy, read and drawn (null: cancelled). With a file (alpha.24, a PDF dropped on
     * the panel), that file instead of the dialog's.
     */
    choose: 'flow:choose',
    remove: 'flow:remove',
    setNow: 'flow:set-now',
    /** A change to the list (alpha.27, flowedit10): an item edited, removed or added; never the PDF. */
    edit: 'flow:edit',
    /** A page's PNG, as drawn when the PDF was chosen. */
    page: 'flow:page',
    /** main -> operator: the flow or Now changed. */
    changed: 'flow:changed',
  },
  /** The drop folder (Session 28, shared/drop-folder.ts): in Pro Mode only. */
  drop: {
    view: 'drop:view',
    /** Choose the folder (and turn it on). */
    pickFolder: 'drop:pick-folder',
    setOn: 'drop:set-on',
    /** A file over the size limit, imported anyway. */
    importAnyway: 'drop:import-anyway',
    /** main -> operator: how the drop folder stands changed. */
    changed: 'drop:changed',
    /** main -> operator: File > Drop Folder… was chosen. */
    open: 'drop:open',
  },
  /**
   * The opening (Session 55, shared/opening.ts; alpha.16: two seconds, one photo, the pack's own sound): as Drashti
   * starts, in the operator window only; its photo chosen in File › Opening… (Pro Mode).
   */
  opening: {
    /** The operator window, as it opens: what to play, or null (main decides: once, and only at the start). */
    atStart: 'opening:at-start',
    /** It ended (by itself, a key, a click or a tap): keys are the show's again. */
    ended: 'opening:ended',
    view: 'opening:view',
    setOn: 'opening:set-on',
    /** The photo (from Media), or none: Drashti's default photo. */
    setChoice: 'opening:set-choice',
    /** Load the opening pack…: a folder chosen, its photo 1 into Media and it and its sound made the opening's. */
    loadPack: 'opening:load-pack',
    /** The pack's sound taken out (alpha.16). */
    removeSound: 'opening:remove-sound',
    /** A photo's copy at the operator window's size, drawn by the window (as a still is). */
    saveCopy: 'opening:save-copy',
    /**
     * The pack's kept sound, its bytes whole, by its sha256 (alpha.28): played by the window's Web Audio from them, never
     * by a media element a launch's media hold keeps silent (CI's Mac, P10). Null: not the one kept, or none.
     */
    sound: 'opening:sound',
    /** main -> operator: a key ended it (main keeps that key from the page and the menu). */
    key: 'opening:key',
    /** main -> operator: every hall screen has drawn its first frame: it may move. */
    screens: 'opening:screens',
    /** main -> operator: the operator window, covered from its start, is on screen: it may prepare and move. */
    shown: 'opening:shown',
    /** main -> operator: File › Opening… was chosen. */
    open: 'opening:open',
  },
  /**
   * Caption words (alpha.22, shared/caption-words.ts): the admin's names and terms for live captions, in Pro Mode
   * only. The list as the Caption Words dialog shows it; a change sends the whole list; Import… and Export… a CSV.
   */
  captionWords: {
    view: 'captionwords:view',
    set: 'captionwords:set',
    import: 'captionwords:import',
    export: 'captionwords:export',
    /** A language's switch: its words go to the captions engine as hints (Gujarati off until turned on). */
    setHints: 'captionwords:set-hints',
  },
  /**
   * Words left out of captions (alpha.24, QA24-CAPCLEAN-1, shared/caption-clean/words.ts): the admin's own words per
   * language, in Pro Mode only, as Caption Words; and how many words captions left out since they were turned on.
   * Drashti's own list never leaves the main process (it is hashes only).
   */
  captionClean: {
    view: 'captionclean:view',
    set: 'captionclean:set',
    import: 'captionclean:import',
    export: 'captionclean:export',
    /** main -> operator: how many words captions left out since they were turned on (a number, never a word). */
    changed: 'captionclean:changed',
  },
  /**
   * Live captions (Session 55, Part 10, shared/captions.ts): in Pro Mode only. A window is never sent a word heard:
   * only how captions stand, and the lines to draw through the engine's state.
   */
  videoCaptions: {
    view: 'videocaptions:view',
    select: 'videocaptions:select',
    add: 'videocaptions:add',
    changed: 'videocaptions:changed',
  },
  captions: {
    prototypeView: 'captions:prototype-view',
    setPrototypeOn: 'captions:prototype-set-on',
    advancePrototype: 'captions:prototype-advance',
    restartPrototype: 'captions:prototype-restart',
    correctPrototype: 'captions:prototype-correct',
    dismissPrototype: 'captions:prototype-dismiss',
    prototypeChanged: 'captions:prototype-changed',
    view: 'captions:view',
    /** Turn captions on or off on this computer (the model downloads once when first turned on). */
    setOn: 'captions:set-on',
    setModel: 'captions:set-model',
    /** The library's settings: the language, the audience screens too, the size and place. */
    setSettings: 'captions:set-settings',
    /** Try the model's download again (after no internet). */
    retry: 'captions:retry',
    /** A model of its own for a language (alpha.22): choose one Drashti knows (or the general model, null). */
    setLanguageModel: 'captions:set-language-model',
    /** Check a language's chosen model file whole again (alpha.22). */
    checkLanguageModel: 'captions:check-language-model',
    /** The live timing on this computer (alpha.22). */
    setTiming: 'captions:set-timing',
    /** main -> operator: how captions stand changed (a download's progress too). */
    changed: 'captions:changed',
    /** main -> operator: File > Live Captions… was chosen. */
    open: 'captions:open',
  },
  /**
   * Caption and translation models (alpha.22, cap-pack; shared/model-packs.ts): Help › Caption and Translation
   * Models… (Pro Mode). An offline pack an admin chooses, checked file by file and kept on this computer; never
   * fetched.
   */
  modelPacks: {
    view: 'modelpacks:view',
    /** Choose a pack's folder or zip (main's own dialog: the page never gives a path) and import it. */
    import: 'modelpacks:import',
    /** Stop the import under way. */
    cancel: 'modelpacks:cancel',
    remove: 'modelpacks:remove',
    /** A licence's own text, from the copy kept. */
    licence: 'modelpacks:get-licence',
    /** main -> operator: how the packs stand changed (an import's progress too). */
    changed: 'modelpacks:changed',
    /** main -> operator: Help › Caption and Translation Models… was chosen. */
    open: 'modelpacks:open',
  },
  /**
   * Updates (Session 14, shared/updates.ts): looking, downloading, installing
   * at quit and the daily look are anyone's in Pro Mode. Simple Mode never
   * sees any of it.
   */
  updates: {
    view: 'updates:view',
    check: 'updates:check',
    download: 'updates:download',
    cancel: 'updates:cancel',
    setInstallOnQuit: 'updates:set-install-on-quit',
    setAutoCheck: 'updates:set-auto-check',
    /** Show the downloaded file (to install it by hand on an unsigned Mac). */
    showFile: 'updates:show-file',
    /** main -> operator: how the update stands changed. */
    changed: 'updates:changed',
    /** main -> operator: Help > Check for Updates… was chosen. */
    open: 'updates:open',
  },
  /**
   * Import from a Link (Session 25b, shared/links.ts): anyone's in Pro
   * Mode; Simple Mode's window's too (Session 55, Part 18; whole, as Pro
   * Mode's, since Session 56), never a phone's or Companion's there.
   */
  links: {
    view: 'links:view',
    start: 'links:start',
    look: 'links:look',
    pickFolder: 'links:pick-folder',
    download: 'links:download',
    stop: 'links:stop',
    /** Start again with a new link. */
    reset: 'links:reset',
    /** A Dropbox folder's PDFs and pictures, saved and waiting: import them into its playlist (Session 26c). */
    addWaiting: 'links:add-waiting',
    /** Show where the files were saved (Finder, Explorer). */
    showSaved: 'links:show-saved',
    /** The highest video quality, for YouTube and Dropbox (Session 25c). */
    setMaxHeight: 'links:set-max-height',
    /** The playlist a download went into, offered first the next time (Session 54): every person's. */
    setPlaylist: 'links:set-playlist',
    /** main -> operator: how the download stands changed. */
    changed: 'links:changed',
    /** main -> operator: File > Import from a Link… was chosen. */
    open: 'links:open',
  },
  /**
   * Audio playlists (Session 14, shared/music.ts): changing them is the
   * operator's (Simple Mode refuses); playing one starts it in the engine,
   * whose own commands pause it and move through it.
   */
  music: {
    view: 'music:view',
    create: 'music:create',
    rename: 'music:rename',
    remove: 'music:remove',
    setOptions: 'music:set-options',
    addTracks: 'music:add-tracks',
    moveTrack: 'music:move-track',
    removeTrack: 'music:remove-track',
    /** Undo: bring back a playlist removed (Session 26a: removing is kept until Drashti next starts). */
    restore: 'music:restore',
    /** Undo: bring back a track taken out, at its place. */
    restoreTrack: 'music:restore-track',
    /** Play a playlist from a track; with none, the one paused plays on or the last one starts (either mode). */
    play: 'music:play',
    /** main -> operator: the audio playlists changed. */
    changed: 'music:changed',
  },
  engine: {
    videoCueReady: 'engine:video-cue-ready',
    /** Start receiving engine messages in this window; returns a snapshot. */
    subscribe: 'engine:subscribe',
    /** A fresh snapshot, for resyncing after a missed revision. */
    snapshot: 'engine:snapshot',
    /** Ask the engine to do something (operator window only). */
    command: 'engine:command',
    /** main -> renderer: an EngineMessage (snapshot or patch). */
    message: 'engine:message',
    /**
     * The operator window's pointer on a slide's row, or null (C3, Session 58: Q57-26): the screens load that deck
     * slide's first clip ahead (shared/point-ahead.ts). Operator window only.
     */
    pointAt: 'engine:point-at',
  },
  library: {
    listPresentations: 'library:list-presentations',
    listMedia: 'library:list-media',
    search: 'library:search',
    words: 'library:words',
    /** The rest change presentations (operator window only). */
    saveWords: 'library:save-words',
    newFromWords: 'library:new-from-words',
    /**
     * Book OCR (alpha.21): New presentation's Read Words from a Page…: choose pictures or a PDF, read their words (a
     * PDF's pages asked for), and stop a reading (operator window only).
     */
    readWordsChoose: 'library:read-words-choose',
    readWords: 'library:read-words',
    stopReadingWords: 'library:stop-reading-words',
    /** main -> operator: how a reading of words goes (null: it has ended). */
    readWordsProgress: 'library:read-words-progress',
    /** New › QR code… (Session 55, Part 8, G): a link or words as one slide, the code large and the words under it. */
    newQrSlide: 'library:new-qr-slide',
    /** The QR code… window's choices (Q60-28): the logo kept for the middle, Logo in the middle, the words under it. */
    qrChoices: 'library:qr-choices',
    /** Logo in the middle: Choose a Picture…, the system's open dialog (operator window only). */
    pickQrLogo: 'library:qr-pick-logo',
    /** The window's copy of that picture (a PNG), kept and remembered (operator window only). */
    keepQrLogo: 'library:qr-keep-logo',
    /** Logo in the middle and the words under the code, remembered (operator window only). */
    setQrChoices: 'library:qr-set-choices',
    /** Download…: the code as a PNG and an SVG, where the person chooses (operator window only). */
    downloadQr: 'library:qr-download',
    restoreRevision: 'library:restore-revision',
    legacyPresentations: 'library:legacy-presentations',
    getPresentation: 'library:get-presentation',
    /** A presentation's slides for the slide editor, and saving them (operator window only). */
    slidesForEdit: 'library:slides-for-edit',
    saveSlides: 'library:save-slides',
    exportPdf: 'library:export-pdf',
    /**
     * A singers' sheet (alpha.22): a presentation's words, group by group in its language tracks, printed or saved as
     * a PDF where the person chooses (operator window, Pro Mode, never while the show is live).
     */
    printWords: 'library:print-words',
    saveWordsPdf: 'library:save-words-pdf',
    extractPdfPages: 'library:extract-pdf-pages',
    showExtractedPdf: 'library:show-extracted-pdf',
    showExtractedPdfCopy: 'library:show-extracted-pdf-copy',
    pdfWorkAllowed: 'library:pdf-work-allowed',
    pdfPageSources: 'library:pdf-page-sources',
    insertPdfPages: 'library:insert-pdf-pages',
    insertPdfFile: 'library:insert-pdf-file',
    linkPdfPage: 'library:link-pdf-page',
    cancelPdfInsertion: 'library:cancel-pdf-insertion',
    /** The transition for presentations without their own; changing it is for the operator window only. */
    getDefaultTransition: 'library:get-default-transition',
    setDefaultTransition: 'library:set-default-transition',
    /** Import files and folders (operator window only). */
    importPaths: 'library:import-paths',
    cancelImport: 'library:cancel-import',
    listImportRuns: 'library:list-import-runs',
    getImportReport: 'library:get-import-report',
    /** Show a file dialog for files or a folder to import; returns the chosen paths. */
    pickImportPaths: 'library:pick-import-paths',
    /** Ask for a folder, then look there for missing media. */
    relinkMedia: 'library:relink-media',
    /** Choose the order a presentation plays in (operator window only). */
    setArrangement: 'library:set-arrangement',
    removePresentations: 'library:remove-presentations',
    restorePresentations: 'library:restore-presentations',
    /**
     * Session 55 (Part 14, the one right-click menu): where presentations are used before deleting them (the playlists
     * that hold them, and whether one is on the screens), a presentation renamed, and its file shown in the Finder or
     * Explorer (the file it was imported from, while it is still there).
     */
    presentationUsage: 'library:presentation-usage',
    renamePresentation: 'library:rename-presentation',
    revealPresentation: 'library:reveal-presentation',
    /** main -> operator: how an import is going. */
    importProgress: 'library:import-progress',
    automaticImportNotice: 'library:automatic-import-notice',
    takeAutomaticImportNotices: 'library:take-automatic-import-notices',
    /** main -> operator: presentations, props, messages or themes were added or changed. */
    changed: 'library:changed',
    /**
     * View › Show Books, Templates and Kirtan Details (Session 26a): whether the operator window shows
     * them (off to begin with, kept with the library's settings); setting it is Pro Mode's.
     */
    extras: 'library:extras',
    setExtras: 'library:set-extras',
    /** main -> operator: the switch changed. */
    extrasChanged: 'library:extras-changed',
  },
  /** Kirtans: their words by language and their details; changing them is for the operator window only. */
  kirtans: {
    exportBundle: 'kirtans:export-bundle',
    tracks: 'kirtans:tracks',
    saveTracks: 'kirtans:save-tracks',
    /** Make a presentation a kirtan with these details, or (null) not a kirtan; its words stay. */
    setDetails: 'kirtans:set-details',
    /** Fill a kirtan's transliteration track from its Gujarati (or Hindi) lines. */
    makeTransliteration: 'kirtans:make-transliteration',
    /** Plain or with accent marks: the app's choice for making transliteration. */
    getTranslitStyle: 'kirtans:get-translit-style',
    setTranslitStyle: 'kirtans:set-translit-style',
    /** The categories a kirtan can have: Drashti's, and any added. */
    categories: 'kirtans:categories',
    addCategory: 'kirtans:add-category',
  },
  media: {
    /** Keep a still frame the operator window made (operator window only). */
    saveStill: 'media:save-still',
    /** Convert media Drashti cannot play, one after another (operator window only). */
    convert: 'media:convert',
    retryConversion: 'media:retry-conversion',
    cancelLinkConversion: 'media:cancel-link-conversion',
    cancelConversion: 'media:cancel-conversion',
    conversions: 'media:conversions',
    /** Put back the original everywhere the conversion moved it (Undo). */
    undoConversion: 'media:undo-conversion',
    /** main -> operator: the conversions changed. */
    conversionsChanged: 'media:conversions-changed',
    /**
     * Whether this computer plays HEVC video (question 36): null until the main process knows (a page of its own
     * asks Chromium, never the operator window), then told to the operator window once.
     */
    playsHevc: 'media:plays-hevc',
    /** main -> operator: whether this computer plays HEVC video, now known. */
    playsHevcChanged: 'media:plays-hevc-changed',
    /**
     * Save as MP4… (Session 26e): where a part saved from a start begins (its keyframe), saving the part
     * (Pro Mode's), the saves going and ended, stopping one, and showing a saved file in the Finder.
     */
    keyframe: 'media:keyframe',
    saveTrim: 'media:save-trim',
    rowTrim: 'media:row-trim',
    applyRowTrim: 'media:apply-row-trim',
    resetRowTrim: 'media:reset-row-trim',
    stopRowTrim: 'media:stop-row-trim',
    undoRowTrim: 'media:undo-row-trim',
    preparingTrims: 'media:preparing-trims',
    preparingTrimsChanged: 'media:preparing-trims-changed',
    /** How each row's cut stands (alpha.22): why it waits, or how far it is. */
    trimStatuses: 'media:trim-statuses',
    trimStatusesChanged: 'media:trim-statuses-changed',
    /** Export… (alpha.22): a finished video in Media copied where the operator chooses, never encoded again. */
    exportFile: 'media:export-file',
    saves: 'media:saves',
    stopSave: 'media:stop-save',
    showSave: 'media:show-save',
    /** main -> operator: the saves changed. */
    savesChanged: 'media:saves-changed',
    /** An output or the audio player learned how long a file is, as it played it (stage screens show the time left). */
    reportLength: 'media:report-length',
    /**
     * An output or the operator window found a video's picture cannot be drawn on this computer (Session 60, x36):
     * Chromium plays such a file as sound only. The show takes it off, says so, and converts it by itself.
     */
    noPicture: 'media:no-picture',
    /**
     * An output, the operator window or the stream's page found a video's element failed (Q60-31): the show takes it
     * off with its sound, says so by its name and where, and logs the error's kind (unless a GPU process stopped then).
     */
    cannotPlay: 'media:cannot-play',
    /**
     * How many bytes of a library file Main has sent the pages so far (Q60-51): a video still coming in is loading, even
     * where its page can tell nothing else.
     */
    served: 'media:served',
    /**
     * The videos still up that one of this computer's screens could not play (alpha.23, a22-halldrop): what LIVE names
     * under its picture (shared/not-on-screens.ts), read as the operator window opens, and told as it changes.
     */
    notOnScreens: 'media:not-on-screens',
    notOnScreensChanged: 'media:not-on-screens-changed',
    /**
     * A screen's page that said a showing could not play drew it after all (a22-halldrop's review, MUST-2): LIVE no
     * longer names that screen for it.
     */
    playsHere: 'media:plays-here',
    /**
     * A screen's page has no first frame of a showing 2 s after it went up (the owner's QA23-HALLDROP-1 (a)): LIVE says
     * it is starting there until it draws (media:plays-here) or the verdict comes.
     */
    noFrameYet: 'media:no-frame-yet',
    /** A video's or sound's start and end points and markers (Session 14); setting them is the operator's. */
    markers: 'media:markers',
    /**
     * Media information… (alpha.20, Q60-34 item 1): what a video's or a sound's file holds, read by the bundled FFmpeg
     * at low priority, with the library's notes on it (the operator window's, Simple Mode's too; it changes nothing).
     */
    details: 'media:details',
    videoAnalysis: 'media:video-analysis',
    proxyStatus: 'media:proxy-status',
    stopProxy: 'media:stop-proxy',
    clipExport: 'media:clip-export',
    clipExports: 'media:clip-clips',
    stopClipExport: 'media:stop-clip-export',
    showClipExport: 'media:show-clip-export',
    /**
     * Combine videos… (alpha.22): two or more videos in Media joined end to end into one new video in Media, by the
     * idle worker (operator window, Pro Mode); the combines and how each is going (read every second while its
     * window is open); and one stopped.
     */
    combineVideos: 'media:combine-videos',
    combineList: 'media:list-combines',
    stopCombine: 'media:stop-combine',
    /** Media information's Copy: its words on the clipboard (operator window only; a page's own clipboard is refused). */
    copyDetails: 'media:copy-details',
    /** Resume where it stopped (alpha.20): where a long file was taken off before its end, and when (operator window). */
    resumePoint: 'media:resume-point',
    /** Snapshot (alpha.20, the time bar's ⋯): the frame on the screens, a PNG in Media (operator window, Pro Mode). */
    snapshot: 'media:snapshot',
    /** Sound and picture… (alpha.20): a video's or a sound's own tone and delays, read and kept (operator window). */
    videoEdit: 'media:video-edit',
    setVideoEdit: 'media:set-video-edit',
    videoEditChanged: 'media:video-edit-changed',
    playback: 'media:playback',
    setPlayback: 'media:set-playback',
    /**
     * A picture's look (Session 26e): read one, every one (the thumbnails), keep one (the Picture editor),
     * and keep the live zoom as the picture's (Keep this zoom).
     */
    look: 'media:look',
    looks: 'media:looks',
    setLook: 'media:set-look',
    keepLiveZoom: 'media:keep-live-zoom',
    /**
     * Session 55 (Part 5): whether a picture is a photo (its blurred fill on unless its look says not), and Save
     * picture… (full size where the operator chooses).
     */
    photo: 'media:photo',
    savePicture: 'media:save-picture',
    /** main -> operator: a picture's look changed. */
    looksChanged: 'media:looks-changed',
    setMarkers: 'media:set-markers',
    /** Where media is used, asked before deleting it (Session 26a). */
    usage: 'media:usage',
    /** Delete media from the library (with what it is in), and Undo it. */
    remove: 'media:remove',
    restore: 'media:restore',
    /**
     * Session 55 (Part 14): a picture, video or sound renamed (its playlist rows that had its name follow), and its
     * file shown in the Finder or Explorer (the one it was imported from while it is still there, else Drashti's copy).
     */
    rename: 'media:rename',
    reveal: 'media:reveal',
  },
  audio: {
    /** The sound output: the operator's choice, the outputs found, and where sound plays. */
    getOutput: 'audio:get-output',
    /** Choose the sound output, null for the system default (operator window only). */
    setOutput: 'audio:set-output',
    /** The audio player tells what outputs it sees and where it plays (audio player only). */
    reportDevices: 'audio:report-devices',
    /** main -> audio player: the operator chose another output. */
    chosen: 'audio:chosen',
    /** main -> audio player: play a short test tone on this output ('' for the system default). */
    testTone: 'audio:test-tone',
    /** main -> operator: the sound output status changed. */
    status: 'audio:status',
    /** The sound player given up on is tried again now (x53, its red notice's Try again; the operator window only). */
    tryAgain: 'audio:try-again',
  },
  /**
   * Drashti's own sound with everything else (Session 55, Part 7): Audio's Music steps aside switch, a file's Even
   * loudness, and Trim black and silence on a video (each the operator window's).
   */
  sound: {
    view: 'sound:view',
    /** A video's or sound's loudness as measured, and its own switch. */
    file: 'sound:file',
    setStepsAside: 'sound:set-steps-aside',
    /** The operator's Audio or Video level, and its mute (X33): every page that plays sound plays by them. */
    setLevel: 'sound:set-level',
    setMuted: 'sound:set-muted',
    setEven: 'sound:set-even',
    trimEdges: 'sound:trim-edges',
    /** main -> operator: Audio's switch or a file's Even loudness changed. */
    changed: 'sound:changed',
  },
  playlists: {
    tree: 'playlists:tree',
    items: 'playlists:items',
    /** Presentations' first slides, for the open playlist's cards (Session 26a). */
    firstSlides: 'playlists:first-slides',
    /**
     * Today (alpha.28 UI pass, P8; the owner's yes to the pass's one read-only call): where the operator left off and
     * the playlists last made, changed or opened. The operator window's alone; it changes nothing.
     */
    today: 'playlists:today',
    /**
     * The operator opened a playlist: it counts as this week's for output nodes (Session 14); and Pro Mode's window
     * says which it has open, or that it closed it (null), for Simple Mode's one playlist (Session 55, Part 18).
     */
    opened: 'playlists:opened',
    /** The rest change playlists (operator window only). */
    create: 'playlists:create',
    rename: 'playlists:rename',
    remove: 'playlists:remove',
    restore: 'playlists:restore',
    addItems: 'playlists:add-items',
    addToFolder: 'playlists:add-to-folder',
    moveItems: 'playlists:move-items',
    removeItems: 'playlists:remove-items',
    restoreItems: 'playlists:restore-items',
    fillPlaceholder: 'playlists:fill-placeholder',
    setItemOrder: 'playlists:set-item-order',
    renameHeader: 'playlists:rename-header',
    /** Sabha templates: kept apart from the playlists, never run themselves. */
    templates: 'playlists:templates',
    saveAsTemplate: 'playlists:save-as-template',
    newFromTemplate: 'playlists:new-from-template',
    /** A slot: a place for a presentation, filled each time (a placeholder with a category). */
    addSlot: 'playlists:add-slot',
    /** A slot's name and category (Session 12). */
    editSlot: 'playlists:edit-slot',
    /** What an item does to timers when it goes up (Session 12). */
    setTimers: 'playlists:set-timers',
    /** A video row's When it ends (Session 55, Part 6). */
    setWhenEnds: 'playlists:set-when-ends',
    setPlayOptions: 'playlists:set-play-options',
    importM3u: 'playlists:import-playlist-file',
    exportM3u: 'playlists:export-playlist-file',
    /**
     * A playlist's running order (alpha.22; main/running-order.ts): its rows as plain lines on the clipboard, written
     * by the main process (a page's own clipboard is refused); printed, or saved as a PDF where the person chooses, from
     * a hidden window of its own, as the manual is. Pro Mode's; never printed while the show is live.
     */
    copyRunningOrder: 'playlists:copy-running-order',
    printRunningOrder: 'playlists:print-running-order',
    saveRunningOrderPdf: 'playlists:save-running-order-pdf',
    /** Duplicate a playlist (Session 55, Part 4): "<name> copy", beside it, with its rows in their order. */
    duplicate: 'playlists:duplicate',
    /** A slide's row dragged out of its deck into an item of its own (Session 55, Part 4b), and its Undo. */
    splitItem: 'playlists:split-item',
    undoSplit: 'playlists:undo-split',
    /** Smart playlists (Session 26c): how following each one's folder goes. */
    smartViews: 'playlists:smart-views',
    /** A smart playlist from a folder chosen in a dialog. */
    createSmart: 'playlists:create-smart',
    /** Session 56 (item 5): a smart playlist from each folder dropped, at once, nothing asked; the rest given back. */
    createSmartFrom: 'playlists:create-smart-from',
    /** Take a smart playlist's missing items out (their files are gone from the folder). */
    removeMissing: 'playlists:remove-missing',
    /** A new Repeat Slides playlist (Session 26d), and its settings (Pro Mode's). */
    createRepeat: 'playlists:create-repeat',
    setRepeat: 'playlists:set-repeat',
    /** main -> operator: playlists changed. */
    changed: 'playlists:changed',
    /** main -> operator: how following the smart playlists' folders goes changed. */
    smartChanged: 'playlists:smart-changed',
  },
  /**
   * The look of Drashti's own windows (Sessions 39–40), kept per computer: what a page draws in as it starts
   * (the preload asks for it at once, before the page draws), every appearance and the choice for the
   * Appearance window, and choosing (anyone, in Pro Mode; Simple Mode has no switch).
   */
  appearance: {
    /** preload -> main, answered at once: the appearance to draw this page in. */
    now: 'appearance:now',
    /** main -> each of Drashti's windows: the appearance (or the motion) changed. */
    changed: 'appearance:changed',
    view: 'appearance:view',
    choose: 'appearance:choose',
    /** Make one's own from a name, a base and an accent, and choose it (Session 40); delete one's own. */
    make: 'appearance:make',
    remove: 'appearance:remove',
    /** Interface motion (Session 40): calm, lively or off. */
    setMotion: 'appearance:set-motion',
    /** The Layout (alpha.28 UI pass): saral, ek or rekha. */
    setLayout: 'appearance:set-layout',
    /** Moving: On or Off (Session 60): whether a live appearance's touch moves at all. */
    setMoving: 'appearance:set-moving',
    /** Star or unstar an appearance (Session 60). */
    setFavourite: 'appearance:set-favourite',
    /** main -> operator: View › Appearance… was chosen. */
    open: 'appearance:open',
  },
  /** Message templates; changing them is for the operator window only. */
  messages: {
    list: 'messages:list',
    create: 'messages:create',
    update: 'messages:update',
    remove: 'messages:remove',
    /** A template put back as it was, by its id (Session 55: Undo of a change or a removal). */
    restore: 'messages:restore',
  },
  /** Changing timers (operator window only); what they count comes with the engine state. */
  timers: {
    create: 'timers:create',
    update: 'timers:update',
    remove: 'timers:remove',
    /** A deleted timer put back as it was, by its id (alpha.31: Undo). */
    restore: 'timers:restore',
    /** Countdown to the start (Session 55, Part 15): the sabha's time, its timer made or changed, and shown. */
    startCountdown: 'timers:start-countdown',
  },
  /** Lower Thirds (Session 44; changing them: operator window, Pro Mode). */
  /** The wallpapers (Session 55, Part 6): changing them, operator window only. */
  wallpapers: {
    view: 'wallpapers:view',
    /** Files offered (a drop, Import…): the pictures, and the rest with why each is not one. */
    sortFiles: 'wallpapers:sort-files',
    /** The system's dialog for pictures (Import…). */
    pickFiles: 'wallpapers:pick-files',
    add: 'wallpapers:add',
    rename: 'wallpapers:rename',
    setPictures: 'wallpapers:set-pictures',
    setTiming: 'wallpapers:set-timing',
    remove: 'wallpapers:remove',
    restore: 'wallpapers:restore',
    choose: 'wallpapers:choose',
    /** A quote of the idle rotation's, drawn as a picture by the operator window. */
    quotePicture: 'wallpapers:quote-picture',
    /** main -> operator: the wallpapers changed. */
    changed: 'wallpapers:changed',
  },
  lowerThirds: {
    list: 'lowerthirds:list',
    save: 'lowerthirds:save',
    remove: 'lowerthirds:remove',
    restore: 'lowerthirds:restore',
    /** main -> operator (and the studio): the lower thirds changed. */
    changed: 'lowerthirds:changed',
    /** The Lower Thirds studio (Session 55, Part 16): the operator window opens it, on one or a new one. */
    studio: 'lowerthirds:studio',
    /** Show one as the library has it, or hide the one up: the operator window or the studio. */
    show: 'lowerthirds:show',
    hide: 'lowerthirds:hide',
    /** main -> the studio: open this one (the studio was open already). */
    edit: 'lowerthirds:edit',
    /** The studio says whether it has changes not saved, and closes once its question is answered. */
    dirty: 'lowerthirds:dirty',
    close: 'lowerthirds:close',
    /**
     * The operator window closes the studio as the practice show or Simple Mode begins (its Show and Hide work the
     * hall): with changes not saved, its page asks first (review 10).
     */
    closeStudio: 'lowerthirds:close-studio',
    /** main -> the studio: its window was asked to close with changes not saved (ask first), and why. */
    askClose: 'lowerthirds:ask-close',
    /** The studio, asked for the practice show or Simple Mode, stays open (its keep button). */
    keepOpen: 'lowerthirds:keep-open',
    /** The studio shows Live behind its preview, or not (alpha.22): main takes its stills only while it does. */
    watchLive: 'lowerthirds:watch-live',
    /** main -> the studio: Live's still (shared/studio-live.ts), or null with nothing to take it from. */
    live: 'lowerthirds:live',
    /** A logo (alpha.28): Choose…, the system's open dialog; the picture is added to the library as Add files… adds one. */
    pickLogo: 'lowerthirds:pick-logo',
  },
  /**
   * The slide editor's window (Session 55, Part 17a): the operator window opens it on a presentation (or brings it
   * forward and tells it which); it says whether it has changes not saved, and closes once its question is answered;
   * main tells the operator window of a save from it (for its Undo).
   */
  slideEditor: {
    open: 'slideeditor:open',
    /** main -> the editor: open this presentation's slides (the window was open already). */
    edit: 'slideeditor:edit',
    sourcePrepared: 'slideeditor:source-prepared',
    dirty: 'slideeditor:dirty',
    close: 'slideeditor:close',
    /** main -> the editor: its window was asked to close with changes not saved (ask first). */
    askClose: 'slideeditor:ask-close',
    /** main -> operator: slides were edited (saved) in the editor's window. */
    edited: 'slideeditor:edited',
    /** The editor's elements copied, kept by main for the next window (and what is kept). */
    copy: 'slideeditor:copy',
    copied: 'slideeditor:copied',
    addPicture: 'slideeditor:add-picture',
    fontFamilies: 'slideeditor:font-families',
    /** One of the show's F-keys pressed in the editor's window: the operator window acts on it, as if pressed there. */
    showKey: 'slideeditor:show-key',
    /** Make a slide… (alpha.21): a PDF page, or a part of it, made a Drashti slide; and where it can go now. */
    makeSlide: 'slideeditor:make-slide',
    slidePlace: 'slideeditor:slide-place',
    /** main -> operator: a slide was made from a PDF page (for its Undo). */
    slideMade: 'slideeditor:slide-made',
    /**
     * Prepare translations (alpha.22, a22-mt): the offline engine's state for a direction, one text box's draft, and
     * stopping it. Pro Mode's, off air only; drafts are never shown before a named reader checks them.
     */
    translationStatus: 'slideeditor:translation-status',
    translationDraft: 'slideeditor:translation-draft',
    translationCancel: 'slideeditor:translation-cancel',
  },
  /** OSC settings belong only to this computer's operator window, in Pro Mode. */
  osc: { status: 'osc:status', configure: 'osc:configure', changed: 'osc:changed' },
  /** The MIDI controller's settings (changing them: operator window, Pro Mode). */
  midi: {
    get: 'midi:get',
    set: 'midi:set',
    /** operator -> main (Session 54): the MIDI devices the operator window sees, for a phone to choose among. */
    report: 'midi:report',
    /** main -> operator (Session 54): a phone asks the window to listen, or to learn the next press for an action. */
    ask: 'midi:ask',
    /** main -> operator (Session 54): the settings changed from a phone. */
    changed: 'midi:changed',
  },
  /**
   * Shastra texts (Session 12): finding passages; removing one is Pro Mode only (Session 55: a text's theme is no
   * longer chosen in the window: each keeps the one it had, with Themes gone).
   */
  shastra: {
    list: 'shastra:list',
    tree: 'shastra:tree',
    resolve: 'shastra:resolve',
    search: 'shastra:search',
    passage: 'shastra:passage',
    itemPassage: 'shastra:item-passage',
    remove: 'shastra:remove',
  },
  /** Samvat and tithi (Session 12): the loaded calendars and today's entry; removing one is Pro Mode only. */
  calendar: {
    view: 'calendar:view',
    remove: 'calendar:remove',
    /** main -> operator: the calendars or today's entry changed. */
    changed: 'calendar:changed',
  },
  /** Stage layouts made in Drashti (changing them: operator window, Pro Mode). */
  stageLayouts: {
    list: 'stage:layouts',
    save: 'stage:save-layout',
    remove: 'stage:remove-layout',
    /** Session 55: its name only (Rename…), a removed one put back (Undo), and the one every stage screen shows. */
    rename: 'stage:rename-layout',
    restore: 'stage:restore-layout',
    choose: 'stage:choose-layout',
    /** main -> operator: the layouts changed. */
    changed: 'stage:layouts-changed',
  },
  screens: {
    get: 'screens:get',
    createGroup: 'screens:create-group',
    renameGroup: 'screens:rename-group',
    setGroupRole: 'screens:set-group-role',
    /** The languages a group shows of a kirtan's slides, in order (null: all). */
    setGroupLanguages: 'screens:set-group-languages',
    deleteGroup: 'screens:delete-group',
    assignDisplay: 'screens:assign-display',
    updateScreen: 'screens:update-screen',
    /** One wide picture from an audience group's screens, with ramps over their overlaps (x27), and undone. */
    widePicture: 'screens:wide-picture',
    separatePictures: 'screens:separate-pictures',
    /** A screen's picture being adjusted in Screens, or no longer (x27): a grid over it meanwhile. */
    adjusting: 'screens:adjusting',
    /** A display's job in one click (Session 55): the audience picture, the stage, or Not used. */
    setJob: 'screens:set-job',
    /** What the screens did by themselves (Session 55), last said: for a window that opened after. */
    lastSaid: 'screens:last-said',
    /** The window closed what the screens said (or followed its Change…): not said again as it opens again. */
    saidClosed: 'screens:said-closed',
    /**
     * The Stage preview (alpha.22): a window on this computer showing what a stage screen would, opened (or brought
     * forward) from the Stage screen panel, so a stage layout can be made and seen with only one projector.
     */
    openStagePreview: 'screens:open-stage-preview',
    /** main -> operator: what the screens did by themselves (a display plugged in given its job), in one line. */
    said: 'screens:said',
    removeScreen: 'screens:remove-screen',
    /** Put a node's display into a group (Session 13). */
    assignNodeDisplay: 'screens:assign-node-display',
    identify: 'screens:identify',
    uncoverOperator: 'screens:uncover-operator',
    /**
     * Try a stopped screen again (Session 26h): the stopped-screen notice's one primary. Only a screen
     * on this computer that the watchdog gave up on (Session 23); in Simple Mode too, and for a volunteer,
     * since it changes nothing but brings a hall screen back.
     */
    tryAgain: 'screens:try-again',
    /** main -> operator: the screen setup or display list changed. */
    changed: 'screens:changed',
    /**
     * Keep these screens? (Session 50): the change waiting for Keep or Go back, or null; keeping it; going back to
     * exactly the screens as they were (also by itself after 15 s). Anyone who may change the screens answers.
     */
    pending: 'screens:pending',
    keep: 'screens:keep',
    goBack: 'screens:go-back',
    /** main -> operator: a change began waiting, or was kept or taken back. */
    pendingChanged: 'screens:pending-changed',
  },
  /**
   * Audience and Stage (Session 50): which of this computer's outputs are on, and turning them off or on (Simple
   * Mode may only turn them on).
   */
  screenSwitches: {
    get: 'screenswitch:get',
    turn: 'screenswitch:turn',
    /** main -> operator: one was turned off or on. */
    changed: 'screenswitch:changed',
    /**
     * The window's question before one goes off opened, or went (null), Session 51: an output over the controls
     * asks the same, large. Answered with whether one does.
     */
    asking: 'screenswitch:asking',
    /** main -> operator: an output over the controls started or stopped asking too, while the window asks. */
    covered: 'screenswitch:covered',
    /** main -> operator: the answer given on that output, as it had the keyboard (Enter yes, Esc no). */
    answered: 'screenswitch:answered',
  },
  /** The setup wizard (operator window only; never in Simple Mode). */
  setup: {
    state: 'setup:state',
    /** It was shown (finished or closed): it does not open by itself again. */
    setSeen: 'setup:set-seen',
    /** The first start's welcome was answered (set up, or skipped): it does not come again. */
    welcomeSeen: 'setup:welcome-seen',
    /** Each connected display's number across it, for a few seconds (not the operator's display). */
    identifyDisplays: 'setup:identify-displays',
    /** A short tone on a sound output (null: the system default), through the audio player. */
    testTone: 'setup:test-tone',
    /** Apply the plan: outputs, languages, sound and theme, then a test slide on every screen. */
    finish: 'setup:finish',
    /** main -> operator: View > Set Up Screens… was chosen. */
    open: 'setup:open',
  },
  /** Built-in streaming (PLAN.md 4.2). */
  stream: {
    /** The stream's state: on air, recording, health, inputs. */
    status: 'stream:status',
    /** Camera or Slides, also while live (operator window only). */
    setLayout: 'stream:set-layout',
    /** The operator window watches the Program's preview (or stops); its port comes on `port`. */
    watchPreview: 'stream:watch-preview',
    profiles: 'stream:profiles',
    saveProfile: 'stream:save-profile',
    /** The camera and sound input of the profile in use (Screens' YouTube card, the setup wizard). */
    setInputs: 'stream:set-inputs',
    removeProfile: 'stream:remove-profile',
    useProfile: 'stream:use-profile',
    /** Keep a profile's key (never sent back to any window). */
    setKey: 'stream:set-key',
    removeKey: 'stream:remove-key',
    /** Public: the window must say the operator confirmed. */
    goLive: 'stream:go-live',
    end: 'stream:end',
    /** End's wait for the places to take the stream's last seconds is cut now (the owner, 10 Dec 2026). */
    stopWaiting: 'stream:stop-waiting',
    startRecording: 'stream:start-recording',
    startSoundRecording: 'stream:start-sound-recording',
    stopRecording: 'stream:stop-recording',
    /** Choose the recordings' folder. */
    pickFolder: 'stream:pick-folder',
    openCompletion: 'stream:open-completion',
    /** The operator let the offer to go live again (after a crash) go. */
    dismissResume: 'stream:dismiss-resume',
    /** Try the stream's page again, stopped after crashing too often (Session 31; open in Simple Mode). */
    tryAgain: 'stream:try-again',
    /** main -> operator: the stream's state changed. */
    changed: 'stream:changed',
    /** main -> a page: a MessagePort for the preview or the encoder ({ role }). */
    port: 'stream:port',
    /** The stream's page asks what to draw and open. */
    pageContext: 'stream:page-context',
    /** The stream's page tells what cameras and sound inputs it sees, and how they are. */
    pageInputs: 'stream:page-inputs',
    /** The stream's page tells its off-screen frame grid while a cue waits (S5, a21-s5: a Go on its frames). */
    pageFrames: 'stream:page-frames',
    /** The stream's page drew its warm-up whole (K15: a hall screen opened from then draws at once). One word. */
    pageWarmUp: 'stream:page-warm-up',
    /** Tests only (alpha.23): the clip the stream's page plays on its own clock, or null (always null packaged). */
    pageTestSound: 'stream:page-test-sound',
    /** main -> the stream's page: its context changed. */
    context: 'stream:context',
    /** Video out (x30): the stream's picture to other software, and how it is going. */
    videoOut: 'stream:video-out',
    /** Turn video out on or off, or name it (operator window only; Pro Mode). */
    setVideoOut: 'stream:set-video-out',
    /** main -> operator: video out changed. */
    videoOutChanged: 'stream:video-out-changed',
  },
  /**
   * Scheduling a YouTube stream from Drashti (x31): the admin's own Google project signs in, in the computer's own
   * browser; a broadcast's key goes into a stream profile in the main process. Never a token or a key to a window.
   * The operator window, Pro Mode (Simple Mode refuses them all but status).
   */
  youtube: {
    status: 'youtube:status',
    /** Keep the admin's own Google client (its Client ID and Client secret), in the secure storage. */
    setClient: 'youtube:set-client',
    removeClient: 'youtube:remove-client',
    /** Open Google's sign-in page in the computer's own browser; the answer comes by `changed`. */
    signIn: 'youtube:sign-in',
    cancelSignIn: 'youtube:cancel-sign-in',
    /** Forget the sign-in on this computer only. */
    signOut: 'youtube:sign-out',
    /** The channel's coming broadcasts. */
    upcoming: 'youtube:upcoming',
    schedule: 'youtube:schedule',
    /** Stream to a coming broadcast from a profile (its key saved there). */
    useBroadcast: 'youtube:use-broadcast',
    /** End a profile's broadcast on YouTube (End it on YouTube). */
    endBroadcast: 'youtube:end-broadcast',
    /** main -> operator: YouTube's state here changed. */
    changed: 'youtube:changed',
  },

  /** Video inputs (Session 50): this computer's cameras and capture inputs, named and kept in Media. */
  videoInputs: {
    /** The named inputs on this computer. */
    list: 'videoinput:list',
    /** Adding, changing and removing one (operator window only; Pro Mode). */
    add: 'videoinput:add',
    update: 'videoinput:update',
    remove: 'videoinput:remove',
    /** The chosen one (Session 55): the stage's video input box and LIVE's one press (operator window only). */
    choose: 'videoinput:choose',
    /** main -> operator: the list changed. */
    changed: 'videoinput:changed',
    /** Whether Drashti may use the cameras (a Mac's Camera setting; Windows' camera privacy setting). */
    access: 'videoinput:access',
    /** A Mac: ask for the camera, after the page has said why (operator window only; Pro Mode). */
    askAccess: 'videoinput:ask-access',
    /** Open System Settings (or Windows' Settings) at the camera's privacy page (operator window only). */
    openSettings: 'videoinput:open-settings',
    /** A page drawing the input up now says it plays, or stopped. */
    report: 'videoinput:report',
    /** How the input on the screens stands (operator window). */
    status: 'videoinput:status',
    /** The camera names the operator window sees (Session 54): a phone naming an input chooses among them. */
    cameras: 'videoinput:cameras',
    /** main -> operator: it stopped, or came back. */
    statusChanged: 'videoinput:status-changed',
  },
  /** Dedicated trusted-origin browser cameras: private setup in Pro Mode, scoped receiver leases on actual screens. */
  wirelessCameras: {
    status: 'wirelesscamera:status',
    readConfig: 'wirelesscamera:read-config',
    configure: 'wirelesscamera:configure',
    setOn: 'wirelesscamera:set-on',
    forget: 'wirelesscamera:forget',
    create: 'wirelesscamera:create',
    pair: 'wirelesscamera:pair',
    cancelPairing: 'wirelesscamera:cancel-pairing',
    disconnect: 'wirelesscamera:disconnect',
    attach: 'wirelesscamera:attach',
    signal: 'wirelesscamera:signal',
    playing: 'wirelesscamera:playing',
    release: 'wirelesscamera:release',
    changed: 'wirelesscamera:changed',
    receiver: 'wirelesscamera:receiver',
  },
  /** Picture in picture (Session 50): where the box goes and how it looks, remembered in the library. */
  pip: {
    place: 'pip:place',
    savePlace: 'pip:save-place',
    /**
     * Its layouts (alpha.28, P10): the operator's own and the one chosen for the next box; saving or deleting one of his
     * own, choosing one (the box up goes into it too), and Edit layouts… (the operator window opens the editor).
     */
    layouts: 'pip:layouts',
    saveLayout: 'pip:save-layout',
    removeLayout: 'pip:remove-layout',
    chooseLayout: 'pip:choose-layout',
    openLayoutEditor: 'pip:open-layout-editor',
    /** main -> pages: the layouts or the chosen one changed. */
    layoutsChanged: 'pip:layouts-changed',
    /** main -> operator: open the layout editor (at this layout, or the chosen one). */
    editLayouts: 'pip:edit-layouts',
  },
  /** The window for Zoom (Session 48): the stream's picture in a window of its own, for Zoom to share. */
  zoom: {
    /** Open it, or bring it forward (operator window only; Pro Mode). */
    open: 'zoom:open',
    /** The window for Zoom's page asks for the stream's picture as it stands now. */
    program: 'zoom:program',
    /** main -> the window for Zoom: the stream's picture is ready again (or gone). */
    programChanged: 'zoom:program-changed',
  },
  /** View › Access List… (Session 54, E4): the owner's window onto the access list; that window only, the owner's only. */
  accessList: {
    /** Every Gmail on the list as it last answered, when, and why it could not be asked. */
    view: 'accesslist:view',
    /** Ask the list again now. */
    refresh: 'accesslist:refresh',
    /** The owner's edits, each sent to the list at once (Revoke asked first, in the window). */
    add: 'accesslist:add',
    approve: 'accesslist:approve',
    reject: 'accesslist:reject',
    revoke: 'accesslist:revoke',
    /** Give access again: a new token by email. */
    regrant: 'accesslist:regrant',
    /** A new length of access for a Gmail approved, counted from now. */
    changeLength: 'accesslist:change-length',
    /** How a Gmail may use Drashti (Session 55): Pro or Simple, heard at its computers' next check. */
    changeMode: 'accesslist:change-mode',
    note: 'accesslist:note',
    /** The rows shown (by Gmail, in their order) saved as a CSV file where the owner chooses. */
    exportCsv: 'accesslist:export-csv',
    /** main -> the Access List: the list answered (or could not be asked). */
    changed: 'accesslist:changed',
  },
  wifiJoin: {
    read: 'wifi:read',
    save: 'wifi:save',
    forget: 'wifi:forget',
  },
  network: {
    /** The local network's state: on or off, its addresses, the paired devices (operator window only). */
    status: 'network:status',
    /** Pro Mode only, as are the rest that change it. */
    setOn: 'network:set-on',
    setPort: 'network:set-port',
    /** Offer a one-time code (and QR code) to pair a device of this kind. */
    startPairing: 'network:start-pairing',
    cancelPairing: 'network:cancel-pairing',
    renameDevice: 'network:rename-device',
    /** Remove a device: cut off at once. */
    revokeDevice: 'network:revoke-device',
    /** main -> operator: the network's state changed. */
    changed: 'network:changed',
  },
  /** The chat with paired phones (alpha.23, shared/chat.ts): the operator window's Chat section. */
  chat: {
    view: 'chat:view',
    /** A message as the operator ("Operator"). */
    send: 'chat:send',
    /** Empty the day's chat, on every phone too. */
    clear: 'chat:clear',
    /** A message deleted for everyone, on every phone too (alpha.27; kept in the day's chat log). */
    delete: 'chat:delete',
    /** Open the chat logs' folder (alpha.27): a plain-text file a day, every message kept. */
    openLogs: 'chat:open-logs',
    /** Remove a person: their device is unpaired and cut off at once. */
    remove: 'chat:remove',
    /** Remove every chat phone at once (O4 NET-10 C, Pro Mode's): each unpaired and cut off, as Remove does. */
    removeChatPhones: 'chat:remove-chat-phones',
    /** Show the pairing dialog's "Chat" QR (a new code; each phone that scans it is paired by itself), and stop it. */
    invite: 'chat:invite',
    endInvite: 'chat:end-invite',
    /** main -> operator: the chat changed (a message, a person, cleared, the QR). */
    changed: 'chat:changed',
  },
  /** Output nodes, on Main (Session 13): pairing, the dashboard's status and actions (operator window only). */
  nodes: {
    status: 'nodes:status',
    /** Pro Mode only, as are the rest that change something. */
    startPairing: 'nodes:start-pairing',
    cancelPairing: 'nodes:cancel-pairing',
    rename: 'nodes:rename',
    /** Remove (unpair) a node: cut off at once, its screens gone. */
    remove: 'nodes:remove',
    /** A new identity for the nodes, in place of one that could not be read (Session 23). */
    newIdentity: 'nodes:new-identity',
    /** Copy every picture and video to this node ("Get everything ready"), or only the week's. */
    everything: 'nodes:everything',
    /** Main's explicit permission to share the show view (Pro Mode only). */
    setController: 'nodes:set-controller',
    setControllerAreas: 'nodes:set-controller-areas',
    /** Reload one output window, on Main or on a node. */
    reload: 'nodes:reload',
    /** A display's number and name on it, on Main or on a node (also in Simple Mode). */
    identify: 'nodes:identify',
    /** The dashboard is open (thumbnails every few seconds) or closed. */
    watch: 'nodes:watch',
    /** main -> operator: the nodes' state changed. */
    changed: 'nodes:changed',
    /** main -> operator: new thumbnails for the dashboard. */
    thumbs: 'nodes:thumbs',
  },
  /** A node's own window (node mode only). */
  node: {
    view: 'node:view',
    action: 'node:action',
    /** Pair with Main at an address, with the code it shows. */
    pair: 'node:pair',
    unpair: 'node:unpair',
    /** Restart as Main (the node's settings stay). */
    useAsMain: 'node:use-as-main',
    /** Each display's number across it, for a few seconds. */
    identify: 'node:identify',
    /** Matching Main's version (Session 14): look for it, download it, quit to install it, or show the file. */
    updateCheck: 'node:update-check',
    updateDownload: 'node:update-download',
    updateInstall: 'node:update-install',
    updateShowFile: 'node:update-show-file',
    /** main -> node window: how it stands changed. */
    changed: 'node:changed',
  },
  output: {
    /** An output window asks which screen it is. */
    getContext: 'output:get-context',
    /** main -> output: this window's screen settings changed. */
    context: 'output:context',
    /** main -> output: show the screen's name for a few seconds. */
    identify: 'output:identify',
    /** An output says how it is drawing: frames that came late, and the revision it last painted. */
    report: 'output:report',
    /** main -> output (on a node): a media file's copy has just landed; load it if it could not be before. */
    mediaReady: 'output:media-ready',
    /**
     * main -> every window that draws the show (Sessions 31–36, ROB-5): the GPU process stopped and Chromium
     * starts another; a video that failed with it plays again.
     */
    gpuRestarted: 'output:gpu-restarted',
    /** main -> output, tests only (never sent by a packaged Drashti): draw an element that throws (Session 23). */
    testThrow: 'output:test-throw',
    /**
     * main -> output, tests only (never sent by a packaged Drashti): the hall screen's scene fails each time it draws
     * while this file is up (x53; null: none), as a layer whose data makes a component throw would.
     */
    testThrowWhile: 'output:test-throw-while',
    /**
     * main -> output, tests only (never sent by a packaged Drashti): hold the page's clock at a moment of the
     * engine's time, or let it go (null), so two screens can be compared part-way through a transition
     * (Session 26d).
     */
    testClock: 'output:test-clock',
    /**
     * main -> output (Session 50): Keep these screens? on the output covering the controls, large, with its
     * countdown (null: answered). Enter keeps and Esc goes back, through keepAnswer.
     */
    keepQuestion: 'output:keep-question',
    keepAnswer: 'output:keep-answer',
    /**
     * main -> output (Session 51): the operator window's "Turn Audience off?" on the output covering the controls
     * (null: answered, or gone). Its own Enter turns it off and Esc cancels, through switchAnswer.
     */
    switchQuestion: 'output:switch-question',
    switchAnswer: 'output:switch-answer',
    /**
     * main -> every window that draws the show (C3, Session 58: Q57-26): the deck slide's first clip to load ahead
     * for the operator's pointer, and from where (null: none). Only the outputs' Preloader loads it.
     */
    pointed: 'output:pointed',
    /** An output or stream page starting after the last pointed event asks what to load. */
    getPointed: 'output:get-pointed',
  },
  pdfExport: {
    capture: 'pdfcopy:capture',
    job: 'pdfcopy:job',
    print: 'pdfcopy:print',
    normalized: 'pdfcopy:normalized',
    done: 'pdfcopy:done',
    asset: 'pdfcopy:asset',
  },
  pictures: {
    /** The hidden window that draws a PDF's pages (Session 15) asks what to draw (that window only). */
    job: 'pictures:job',
    /** It hands over each page as it is drawn; false says to stop. */
    page: 'pictures:page',
    /** And says when it has finished. */
    done: 'pictures:done',
    /** pdf.js's own data (fonts a PDF names without embedding them, and its decoders), by kind and name. */
    asset: 'pictures:asset',
  },
  displayCopies: { next: 'display:copy-next', made: 'display:copy-made' },
  sharpen: {
    /** The hidden window that makes sharpened copies (Session 26f) asks for the next picture (that window only). */
    next: 'sharpen:next',
    /** And hands back each copy as made. */
    made: 'sharpen:made',
  },
  /**
   * The guides inside Drashti (Sessions 31–36): which guides this mode may read, and a guide's text, from
   * the files beside the app. Open in Simple Mode, which is given the operator's and presenter's only.
   */
  guides: {
    list: 'guides:list',
    read: 'guides:read',
  },
  /**
   * The Drashti Manual (x37, Session 60): its chapters' text, from the files beside the app (in either mode), and the
   * whole manual printed, or saved as a PDF where the person chooses, from a hidden window of its own.
   */
  manual: {
    read: 'manual:read',
    pdf: 'manual:pdf',
    print: 'manual:print',
  },
  /**
   * Access by Gmail (Session 54, E2 and E3): the lock screen and the stop, the only requests that run while this
   * computer is not let in (with Quit). The main process decides everything (src/main/access/service.ts).
   */
  access: {
    view: 'access:view',
    /** main -> the lock screen and the operator window: the view changed. */
    changed: 'access:changed',
    /** Request Access: a Gmail (and a name), the approver emailed. */
    request: 'access:request',
    /** What became of the request made from this computer. */
    status: 'access:status',
    /** I Have a Token: a Gmail and the token from its email. */
    redeem: 'access:redeem',
    /** Try Again: the access kept here, checked again. */
    retry: 'access:retry',
    /** Quit, the one button that always works. */
    quit: 'access:quit',
  },
  /** Ready? (Session 55, Part 8, H): one press before the sabha checks the screens, sound, files, power and more. */
  ready: {
    check: 'ready:check',
  },
  /** The quick bar (Session 55, Part 8, F): up to 8 pinned items, kept with the library; Pro Mode changes them. */
  quickBar: {
    view: 'quickbar:view',
    /** The whole bar as it should be now (the operator window only; Simple Mode refuses it). */
    set: 'quickbar:set',
    /** main -> operator: the bar changed. */
    changed: 'quickbar:changed',
  },
  /**
   * Help › Report a Problem… (x49, the owner's Q60-38 and his "Yes, all A" to Q60-42), in either mode, only while this
   * computer is let in: open (the window's picture taken first), Review (the files made off Main's thread, exactly what
   * goes), Send (the outbox sends it by itself through the access list), the reports kept here, Forget, Save a Copy….
   */
  report: {
    open: 'report:open',
    close: 'report:close',
    prepare: 'report:prepare',
    discard: 'report:discard',
    send: 'report:send',
    list: 'report:list',
    forget: 'report:forget',
    copy: 'report:copy',
    /** A file of a report under Review, shown in the computer's own app (the diagnostics' text). */
    showFile: 'report:show-file',
    /** main -> operator: the reports changed (one went, or waits for another reason). */
    changed: 'report:changed',
  },
} as const;

/** Request/response channels: arguments and result for each. */
export interface InvokeContract {
  [IPC.health.report]: { args: [report: LiveHealthReport]; result: null };
  [IPC.tools.close]: { args: []; result: null };
  [IPC.tools.open]: {
    args: [kind: ToolWindowKind, edit: string | null, byKeyboard?: boolean];
    result: { ok: true } | { ok: false; message: string };
  };
  [IPC.tools.command]: { args: [command: EngineCommand, seen?: EngineSeen]; result: CommandResult };
  [IPC.videoCaptions.view]: { args: [mediaId: string]; result: VideoCaptionChoice };
  [IPC.videoCaptions.select]: { args: [mediaId: string, trackId: string | null]; result: VideoCaptionResult };
  [IPC.videoCaptions.add]: { args: [mediaId: string]; result: VideoCaptionResult };
  [IPC.ready.check]: { args: [openPlaylistId: string | null]; result: ReadyReport | null };
  [IPC.quickBar.view]: { args: []; result: QuickPin[] };
  [IPC.quickBar.set]: { args: [pins: QuickPin[]]; result: QuickBarResult };
  [IPC.appearance.view]: { args: []; result: AppearanceView };
  [IPC.appearance.choose]: { args: [choice: string]; result: { ok: true } | { ok: false; message: string } };
  [IPC.appearance.make]: {
    args: [fields: Omit<OwnAppearance, 'id'>];
    result: { ok: true; id: string } | { ok: false; message: string };
  };
  [IPC.appearance.remove]: { args: [id: string]; result: { ok: true } | { ok: false; message: string } };
  [IPC.appearance.setMotion]: {
    args: [motion: InterfaceMotion];
    result: { ok: true } | { ok: false; message: string };
  };
  [IPC.appearance.setLayout]: {
    args: [layout: Layout];
    result: { ok: true } | { ok: false; message: string };
  };
  [IPC.appearance.setMoving]: { args: [on: boolean]; result: { ok: true } | { ok: false; message: string } };
  [IPC.appearance.setFavourite]: {
    args: [id: string, on: boolean];
    result: { ok: true } | { ok: false; message: string };
  };
  [IPC.pictures.job]: { args: []; result: PdfJob | null };
  [IPC.pictures.page]: { args: [page: PdfPage]; result: PdfPageReceipt };
  [IPC.pictures.done]: { args: [done: PdfDone]; result: null };
  [IPC.pictures.asset]: { args: [kind: PictureAssetKind, name: string]; result: Uint8Array | null };
  [IPC.pdfExport.job]: { args: []; result: PdfCopyJob | null };
  [IPC.pdfExport.capture]: { args: [id: string, index: number]; result: Uint8Array | null };
  [IPC.pdfExport.print]: { args: [id: string, index: number]; result: Uint8Array | null };
  [IPC.pdfExport.normalized]: {
    args: [id: string, index: number, pages: PdfPrintPage[]];
    result: Uint8Array | null;
  };
  [IPC.pdfExport.done]: { args: [done: PdfCopyFinished]; result: boolean };
  [IPC.pdfExport.asset]: { args: [kind: PictureAssetKind, name: string]; result: Uint8Array | null };
  [IPC.displayCopies.next]: { args: []; result: SharpenJobView | null };
  [IPC.displayCopies.made]: { args: [key: string, blob: DisplayCopyBlob | null]; result: boolean };
  [IPC.sharpen.next]: { args: []; result: SharpenJobView | null };
  [IPC.sharpen.made]: { args: [key: string, bytes: Uint8Array | null]; result: boolean };
  [IPC.guides.list]: { args: []; result: { id: GuideId; tab: string }[] };
  [IPC.guides.read]: { args: [id: GuideId]; result: GuideRead };
  [IPC.manual.read]: { args: []; result: ManualRead };
  [IPC.report.open]: { args: []; result: ReportOpened };
  [IPC.report.close]: { args: []; result: boolean };
  [IPC.report.prepare]: { args: [draft: ReportDraft]; result: ReportPrepared };
  [IPC.report.discard]: { args: [id: string]; result: boolean };
  [IPC.report.send]: { args: [id: string]; result: ReportStateView | null };
  [IPC.report.list]: { args: []; result: ReportRow[] };
  [IPC.report.forget]: { args: [id: string]; result: boolean };
  [IPC.report.copy]: { args: [id: string]; result: ReportCopied };
  [IPC.report.showFile]: { args: [id: string, name: string]; result: boolean };
  [IPC.manual.pdf]: { args: []; result: ManualPrinted };
  [IPC.manual.print]: { args: []; result: ManualPrinted };
  [IPC.access.view]: { args: []; result: AccessView };
  [IPC.access.request]: { args: [gmail: string, name: string]; result: AccessView };
  [IPC.access.status]: { args: []; result: AccessView };
  [IPC.access.redeem]: { args: [gmail: string, token: string]; result: AccessView };
  [IPC.access.retry]: { args: []; result: AccessView };
  [IPC.access.quit]: { args: []; result: null };
  [IPC.app.getInfo]: { args: []; result: AppInfo };
  [IPC.app.renderError]: { args: [report: RenderErrorReport]; result: null };
  [IPC.app.windowStarted]: { args: [marks: StartMarks]; result: null };
  [IPC.app.recovery]: { args: []; result: RecoveryNotice | null };
  [IPC.app.dismissRecovery]: { args: []; result: null };
  [IPC.app.undoTyping]: { args: [how: 'undo' | 'redo']; result: null };
  [IPC.app.startNotice]: { args: []; result: string | null };
  [IPC.app.simpleFirstRun]: { args: []; result: boolean };
  [IPC.app.simpleFirstRunSeen]: { args: []; result: null };
  [IPC.app.safeAreas]: { args: []; result: boolean };
  [IPC.app.help]: { args: [on: boolean]; result: null };
  [IPC.app.noGpu]: { args: []; result: boolean };
  [IPC.app.liveWarmUp]: { args: [word: 'asks' | 'whole']; result: boolean };
  [IPC.app.singleKeys]: { args: []; result: boolean };
  [IPC.app.setSingleKeys]: {
    args: [on: boolean];
    result: { ok: true; on: boolean } | { ok: false; message: string };
  };
  [IPC.app.getMode]: { args: []; result: OperatorMode };
  [IPC.app.setMode]: { args: [mode: OperatorMode]; result: ModeResult };
  [IPC.app.simplePlaylist]: { args: []; result: string | null };
  [IPC.app.simpleFeatures]: { args: []; result: SimpleFeature[] };
  [IPC.app.setSimpleFeature]: { args: [feature: SimpleFeature, on: boolean]; result: SimpleFeatureResult };
  [IPC.backups.view]: { args: []; result: ScheduledBackupsView };
  [IPC.backups.save]: { args: [schedule: BackupSchedule]; result: BackupsResult };
  [IPC.backups.pickFolder]: { args: []; result: PickFolderResult };
  [IPC.backups.runNow]: { args: []; result: BackupsResult };
  [IPC.backups.dismiss]: { args: []; result: ScheduledBackupsView };
  [IPC.events.view]: { args: []; result: EventsOutView };
  [IPC.events.add]: { args: [url: string, allowInternet: boolean]; result: EventsOutResult };
  [IPC.events.update]: { args: [id: string, patch: EventAddressPatch]; result: EventsOutResult };
  [IPC.events.remove]: { args: [id: string]; result: EventsOutResult };
  [IPC.events.rotate]: { args: [id: string]; result: EventsOutResult };
  [IPC.events.test]: { args: [id: string]; result: { ok: boolean; message: string } };
  [IPC.events.copySecret]: { args: [secret: string]; result: boolean };
  [IPC.flow.get]: { args: []; result: SabhaFlowSnapshot };
  [IPC.flow.choose]: { args: [file?: string | null]; result: SabhaFlowChoice | null };
  [IPC.flow.remove]: { args: []; result: null };
  [IPC.flow.setNow]: { args: [flowId: string, now: number | null]; result: SabhaFlowNowResult };
  [IPC.flow.page]: { args: [flowId: string, page: number]; result: Uint8Array | null };
  [IPC.flow.edit]: { args: [flowId: string, edit: SabhaFlowEdit]; result: SabhaFlowEditResult };
  [IPC.drop.view]: { args: []; result: DropFolderView };
  [IPC.drop.pickFolder]: { args: []; result: DropFolderResult | null };
  [IPC.drop.setOn]: { args: [on: boolean]; result: DropFolderResult };
  [IPC.drop.importAnyway]: { args: [name: string]; result: DropFolderResult };
  [IPC.opening.atStart]: { args: []; result: OpeningPlan | null };
  [IPC.opening.ended]: { args: [how: OpeningEnd, figures?: OpeningFigures]; result: null };
  [IPC.opening.view]: { args: []; result: OpeningView };
  [IPC.opening.setOn]: { args: [on: boolean]; result: OpeningResult };
  [IPC.opening.setChoice]: { args: [choice: OpeningChoice]; result: OpeningResult };
  [IPC.opening.loadPack]: { args: []; result: OpeningResult | null };
  [IPC.opening.removeSound]: { args: []; result: OpeningResult };
  [IPC.opening.sound]: { args: [sha256: string]; result: Uint8Array | null };
  [IPC.opening.saveCopy]: {
    args: [mediaId: string, bytes: Uint8Array];
    result: { ok: true } | { ok: false; message: string };
  };
  [IPC.captions.prototypeView]: { args: []; result: CaptionReview | null };
  [IPC.captions.setPrototypeOn]: { args: [on: boolean]; result: CaptionReview | null };
  [IPC.captions.advancePrototype]: { args: []; result: CaptionReview | null };
  [IPC.captions.restartPrototype]: { args: []; result: CaptionReview | null };
  [IPC.captions.correctPrototype]: { args: [correction: CaptionCorrection]; result: boolean };
  [IPC.captions.dismissPrototype]: { args: [identity: Omit<CaptionCorrection, 'text'>]; result: boolean };
  [IPC.captionWords.view]: { args: []; result: CaptionWordsView };
  [IPC.captionWords.set]: { args: [words: CaptionWord[]]; result: CaptionWordsResult };
  [IPC.captionWords.import]: { args: []; result: CaptionWordsResult };
  [IPC.captionWords.export]: { args: []; result: CaptionWordsResult };
  [IPC.captionWords.setHints]: { args: [language: SpeechLanguage, on: boolean]; result: CaptionWordsResult };
  [IPC.captionClean.view]: { args: []; result: CaptionCleanView };
  [IPC.captionClean.set]: { args: [words: CaptionWord[]]; result: CaptionCleanResult };
  [IPC.captionClean.import]: { args: []; result: CaptionCleanResult };
  [IPC.captionClean.export]: { args: []; result: CaptionCleanResult };
  [IPC.captions.view]: { args: []; result: CaptionsStatus };
  [IPC.captions.setOn]: { args: [on: boolean]; result: CaptionsStatus };
  [IPC.captions.setModel]: { args: [model: CaptionModelId]; result: CaptionsStatus };
  [IPC.captions.setSettings]: { args: [settings: CaptionSettings]; result: CaptionsStatus };
  [IPC.captions.retry]: { args: []; result: CaptionsStatus };
  [IPC.captions.setLanguageModel]: {
    args: [language: LanguageModelLanguage, id: string | null];
    result: CaptionsStatus;
  };
  [IPC.captions.checkLanguageModel]: { args: [language: LanguageModelLanguage]; result: CaptionsStatus };
  [IPC.captions.setTiming]: { args: [timing: CaptionTiming]; result: CaptionsStatus };
  [IPC.modelPacks.view]: { args: []; result: ModelPacksStatus };
  [IPC.modelPacks.import]: { args: [kind: 'folder' | 'zip']; result: PackImportResult };
  [IPC.modelPacks.cancel]: { args: []; result: boolean };
  [IPC.modelPacks.remove]: { args: [packId: string]; result: PackRemoveResult };
  [IPC.modelPacks.licence]: { args: [packId: string, file: string]; result: PackLicenceResult };
  [IPC.updates.view]: { args: []; result: UpdateView };
  [IPC.music.view]: { args: []; result: MusicView };
  [IPC.music.create]: { args: [name: string]; result: MusicResult };
  [IPC.music.rename]: { args: [playlistId: string, name: string]; result: MusicResult };
  [IPC.music.remove]: { args: [playlistId: string]; result: MusicResult };
  [IPC.music.setOptions]: {
    args: [playlistId: string, options: { loop: boolean; shuffle: boolean }];
    result: MusicResult;
  };
  [IPC.music.addTracks]: {
    args: [playlistId: string, mediaIds: string[], at: number | null];
    result: MusicResult;
  };
  [IPC.music.moveTrack]: { args: [trackId: string, to: number]; result: MusicResult };
  [IPC.music.removeTrack]: { args: [trackId: string]; result: MusicResult };
  [IPC.music.restore]: { args: [playlistId: string]; result: MusicResult };
  [IPC.music.restoreTrack]: { args: [trackId: string, at: number]; result: MusicResult };
  [IPC.music.play]: { args: [playlistId: string | null, trackIndex?: number]; result: MusicResult };
  [IPC.updates.check]: { args: []; result: UpdateResult };
  [IPC.updates.download]: { args: []; result: UpdateResult };
  [IPC.updates.cancel]: { args: []; result: UpdateResult };
  [IPC.updates.setInstallOnQuit]: { args: [on: boolean]; result: UpdateResult };
  [IPC.updates.setAutoCheck]: { args: [on: boolean]; result: UpdateResult };
  [IPC.updates.showFile]: { args: []; result: null };
  [IPC.links.view]: { args: []; result: LinkView };
  [IPC.links.start]: {
    args: [text: string, audio: boolean, intoOpenPlaylist: boolean, options?: LinkDownloadOptions];
    result: LinkResult;
  };
  [IPC.links.look]: { args: [kind: LinkKind, link: string]; result: LinkResult };
  [IPC.links.pickFolder]: { args: [target?: 'downloads' | 'captions']; result: LinkResult };
  [IPC.links.download]: { args: [choice?: YouTubeChoice | null]; result: LinkResult };
  [IPC.links.stop]: { args: []; result: LinkResult };
  [IPC.links.reset]: { args: []; result: LinkResult };
  [IPC.links.addWaiting]: { args: []; result: LinkResult };
  [IPC.links.showSaved]: { args: [runId: string | null]; result: null };
  [IPC.links.setMaxHeight]: { args: [height: number]; result: LinkResult };
  [IPC.links.setPlaylist]: { args: [playlistId: string]; result: LinkResult };
  [IPC.engine.videoCueReady]: {
    args: [cueId: string, kind: 'picture' | 'sound', ready: boolean | 'withdrawn'];
    result: null;
  };
  [IPC.engine.subscribe]: { args: []; result: EngineSnapshotMessage };
  [IPC.engine.snapshot]: { args: []; result: EngineSnapshotMessage };
  [IPC.engine.command]: { args: [command: EngineCommand, seen?: EngineSeen]; result: CommandResult };
  [IPC.engine.pointAt]: { args: [target: PointAt | null]; result: null };
  [IPC.library.listPresentations]: { args: []; result: PresentationListing[] };
  [IPC.library.listMedia]: { args: []; result: MediaSummary[] };
  [IPC.library.search]: { args: [query: string]; result: SearchResult };
  [IPC.library.words]: { args: [presentationId: string]; result: WordsResult };
  [IPC.library.saveWords]: { args: [presentationId: string, text: string]; result: SaveWordsResult };
  [IPC.library.newFromWords]: { args: [name: string, text: string]; result: NewFromWordsResult };
  [IPC.library.readWordsChoose]: { args: []; result: ReadWordsChoice };
  [IPC.library.readWords]: {
    args: [fromPage: number | null, toPage: number | null];
    result: ReadWordsResult;
  };
  [IPC.library.stopReadingWords]: { args: []; result: boolean };
  [IPC.library.newQrSlide]: { args: [text: string, options?: QrSlideOptions]; result: NewFromWordsResult };
  [IPC.library.qrChoices]: { args: []; result: QrChoices };
  [IPC.library.pickQrLogo]: { args: []; result: QrPicked };
  [IPC.library.keepQrLogo]: { args: [name: string, png: Uint8Array]; result: QrChoicesResult };
  [IPC.library.setQrChoices]: { args: [change: QrChoicesChange]; result: QrChoicesResult };
  [IPC.library.downloadQr]: { args: [text: string, options: { logo: boolean }]; result: QrDownloadResult };
  [IPC.library.restoreRevision]: { args: [revisionId: string]; result: RevisionResult };
  [IPC.library.legacyPresentations]: { args: []; result: { id: string; name: string }[] };
  [IPC.playlists.tree]: { args: []; result: PlaylistNode[] };
  [IPC.playlists.items]: { args: [playlistId: string]; result: PlaylistItemInfo[] };
  [IPC.playlists.firstSlides]: {
    args: [presentationIds: string[]];
    result: Record<string, RenderSlide | null>;
  };
  [IPC.playlists.opened]: { args: [playlistId: string | null]; result: null };
  [IPC.playlists.today]: { args: []; result: TodayFacts };
  [IPC.playlists.create]: {
    args: [name: string, parentId: string | null, isFolder: boolean];
    result: PlaylistResult;
  };
  [IPC.playlists.rename]: { args: [playlistId: string, name: string]; result: PlaylistResult };
  [IPC.playlists.remove]: { args: [ids: string[]]; result: PlaylistResult };
  [IPC.playlists.restore]: { args: [ids: string[]]; result: PlaylistResult };
  [IPC.playlists.addItems]: {
    args: [playlistId: string, at: number | null, items: NewItem[]];
    result: PlaylistResult;
  };
  [IPC.playlists.addToFolder]: {
    args: [folderId: string, items: NewItem[]];
    result: FolderPlaylistResult;
  };
  [IPC.playlists.moveItems]: {
    args: [playlistId: string, ids: string[], to: number];
    result: PlaylistResult;
  };
  [IPC.playlists.removeItems]: { args: [ids: string[]]; result: PlaylistResult };
  [IPC.playlists.restoreItems]: { args: [ids: string[]]; result: PlaylistResult };
  [IPC.playlists.fillPlaceholder]: { args: [itemId: string, presentationId: string]; result: PlaylistResult };
  [IPC.playlists.setItemOrder]: { args: [itemId: string, order: ItemOrder]; result: PlaylistResult };
  [IPC.playlists.renameHeader]: { args: [itemId: string, label: string]; result: PlaylistResult };
  [IPC.playlists.templates]: { args: []; result: PlaylistNode[] };
  [IPC.playlists.saveAsTemplate]: {
    args: [playlistId: string, request: TemplateRequest];
    result: PlaylistResult;
  };
  [IPC.playlists.newFromTemplate]: {
    args: [templateId: string, name: string, parentId: string | null];
    result: PlaylistResult;
  };
  [IPC.playlists.addSlot]: {
    args: [playlistId: string, at: number | null, slot: { label: string; category: string | null }];
    result: PlaylistResult;
  };
  [IPC.playlists.editSlot]: {
    args: [itemId: string, slot: { label: string; category: string | null }];
    result: PlaylistResult;
  };
  [IPC.playlists.setTimers]: { args: [itemId: string, cues: TimerCue[]]; result: PlaylistResult };
  [IPC.playlists.setPlayOptions]: {
    args: [playlistId: string, options: PlaylistPlayOptions];
    result: PlaylistResult;
  };
  [IPC.playlists.importM3u]: { args: [audio: boolean, targetId: string | null]; result: M3uResult };
  [IPC.playlists.exportM3u]: { args: [playlistId: string, audio: boolean]; result: M3uResult };
  [IPC.playlists.copyRunningOrder]: { args: [playlistId: string]; result: RunningOrderCopied };
  [IPC.playlists.printRunningOrder]: { args: [playlistId: string]; result: ManualPrinted };
  [IPC.playlists.saveRunningOrderPdf]: { args: [playlistId: string]; result: ManualPrinted };
  [IPC.playlists.setWhenEnds]: { args: [itemId: string, whenEnds: WhenEnds]; result: PlaylistResult };
  [IPC.playlists.duplicate]: { args: [playlistId: string]; result: PlaylistResult };
  [IPC.playlists.splitItem]: {
    args: [itemId: string, rest: ItemOrder, alone: ItemOrder, at: number];
    result: PlaylistResult;
  };
  [IPC.playlists.undoSplit]: {
    args: [itemId: string, order: ItemOrder, madeId: string];
    result: PlaylistResult;
  };
  [IPC.playlists.smartViews]: { args: []; result: SmartPlaylistView[] };
  [IPC.playlists.createSmart]: { args: []; result: PlaylistResult };
  [IPC.playlists.createSmartFrom]: { args: [paths: string[]]; result: SmartFromDrop };
  [IPC.playlists.removeMissing]: { args: [playlistId: string]; result: PlaylistResult };
  [IPC.playlists.createRepeat]: { args: [parentId: string | null]; result: PlaylistResult };
  [IPC.playlists.setRepeat]: { args: [playlistId: string, settings: RepeatSettings]; result: PlaylistResult };
  [IPC.library.getPresentation]: { args: [id: string]; result: PresentationDoc | null };
  [IPC.library.slidesForEdit]: {
    args: [presentationId: string, source?: EditSourceRequest];
    result: EditSlidesResult;
  };
  [IPC.library.linkPdfPage]: {
    args: [
      presentationId: string,
      doc: EditDoc,
      stamp: string,
      slideId: string,
      pictureId: string,
      preparedId: string,
    ];
    result: LinkPdfPageResult;
  };
  [IPC.library.pdfPageSources]: { args: []; result: PdfPageSource[] };
  [IPC.library.insertPdfPages]: {
    args: [presentationId: string, stamp: string, sourceId: string];
    result: InsertPdfPagesResult;
  };
  [IPC.library.insertPdfFile]: {
    args: [presentationId: string, stamp: string];
    result: InsertPdfPagesResult;
  };
  [IPC.library.cancelPdfInsertion]: { args: [presentationId: string, stamp: string]; result: boolean };
  [IPC.library.exportPdf]: {
    args: [presentationId: string, doc: EditDoc, stamp: string, pages?: number[]];
    result: PdfCopyResult;
  };
  [IPC.library.printWords]: { args: [presentationId: string]; result: WordsPrinted };
  [IPC.library.saveWordsPdf]: { args: [presentationId: string]; result: WordsPrinted };
  [IPC.library.extractPdfPages]: {
    args: [presentationId: string, doc: EditDoc, stamp: string, pages: number[]];
    result: { ok: true; id: string; name: string } | { ok: false; message: string };
  };
  [IPC.library.showExtractedPdf]: {
    args: [id: string, visible: boolean];
    result: boolean;
  };
  [IPC.library.pdfWorkAllowed]: { args: []; result: boolean };
  [IPC.library.showExtractedPdfCopy]: { args: [id: string, visible: boolean]; result: boolean };
  [IPC.library.saveSlides]: {
    args: [presentationId: string, doc: EditDoc, stamp: string, force: boolean];
    result: SaveSlidesResult;
  };
  [IPC.library.getDefaultTransition]: { args: []; result: Transition };
  [IPC.library.extras]: { args: []; result: boolean };
  [IPC.library.setExtras]: {
    args: [on: boolean];
    result: { ok: true; on: boolean } | { ok: false; message: string };
  };
  [IPC.library.setDefaultTransition]: {
    args: [transition: Transition];
    result: { ok: true; transition: Transition } | { ok: false; message: string };
  };
  [IPC.library.importPaths]: { args: [paths: string[], options?: ImportOptions]; result: ImportResult };
  [IPC.library.cancelImport]: { args: [runId: string]; result: boolean };
  [IPC.library.listImportRuns]: { args: []; result: ImportRunSummary[] };
  [IPC.library.getImportReport]: { args: [runId: string]; result: ImportReport | null };
  [IPC.library.takeAutomaticImportNotices]: { args: []; result: AutomaticImportNotice[] };
  [IPC.library.pickImportPaths]: { args: [kind: ImportPickKind]; result: string[] };
  [IPC.library.relinkMedia]: { args: [mediaIds?: string[]]; result: ImportResult };
  [IPC.library.setArrangement]: {
    args: [presentationId: string, arrangementId: string | null];
    result: { ok: true } | { ok: false; message: string };
  };
  [IPC.library.removePresentations]: { args: [ids: string[]]; result: RemoveResult };
  [IPC.library.restorePresentations]: { args: [ids: string[]]; result: RemoveResult };
  [IPC.library.presentationUsage]: { args: [ids: string[]]; result: PresentationUsage };
  [IPC.library.renamePresentation]: { args: [id: string, name: string]; result: RemoveResult };
  [IPC.library.revealPresentation]: { args: [id: string]; result: RevealResult };
  [IPC.kirtans.exportBundle]: {
    args: [request: KirtanBundleExportRequest];
    result: KirtanBundleExportResult;
  };
  [IPC.kirtans.tracks]: { args: [presentationId: string]; result: TracksResult };
  [IPC.kirtans.saveTracks]: { args: [presentationId: string, edits: TrackEdit[]]; result: KirtanResult };
  [IPC.kirtans.setDetails]: {
    args: [presentationId: string, details: KirtanDetails | null];
    result: KirtanResult;
  };
  [IPC.kirtans.makeTransliteration]: {
    args: [presentationId: string, style: TranslitStyle, manual: ManualLines];
    result: MakeTranslitResult;
  };
  [IPC.kirtans.getTranslitStyle]: { args: []; result: TranslitStyle };
  [IPC.kirtans.categories]: { args: []; result: string[] };
  [IPC.kirtans.addCategory]: {
    args: [name: string];
    result: { ok: true; categories: string[] } | { ok: false; message: string };
  };
  [IPC.kirtans.setTranslitStyle]: {
    args: [style: TranslitStyle];
    result: { ok: true; style: TranslitStyle } | { ok: false; message: string };
  };
  [IPC.media.saveStill]: { args: [mediaId: string, jpeg: Uint8Array]; result: SaveStillResult };
  [IPC.media.convert]: { args: [mediaIds: string[]]; result: ConvertResult };
  [IPC.media.retryConversion]: { args: [jobId: string]; result: ConvertResult };
  [IPC.media.cancelLinkConversion]: { args: [jobId: string]; result: ConvertResult };
  [IPC.media.cancelConversion]: { args: [jobId: string | null]; result: ConvertResult };
  [IPC.media.conversions]: { args: []; result: ConversionJob[] };
  [IPC.media.playsHevc]: { args: []; result: boolean | null };
  [IPC.media.reportLength]: { args: [mediaId: string, durationMs: number]; result: null };
  [IPC.media.noPicture]: { args: [mediaId: string, startedAt: number]; result: null };
  [IPC.media.cannotPlay]: {
    args: [mediaId: string, startedAt: number, code: number, words: string];
    result: null;
  };
  [IPC.media.served]: { args: [mediaId: string]; result: number };
  [IPC.media.notOnScreens]: { args: []; result: NotOnScreen[] };
  [IPC.media.playsHere]: { args: [mediaId: string, startedAt: number]; result: null };
  [IPC.media.noFrameYet]: { args: [mediaId: string, startedAt: number]; result: null };
  [IPC.media.markers]: { args: [mediaId: string]; result: MediaMarkers };
  [IPC.media.proxyStatus]: { args: [mediaId: string, retry: boolean]; result: VideoProxyResult };
  [IPC.media.stopProxy]: { args: [mediaId: string]; result: boolean };
  [IPC.media.clipExport]: { args: [request: ClipExportRequest]; result: ClipExportResult };
  [IPC.media.clipExports]: { args: []; result: ClipExportJob[] };
  [IPC.media.stopClipExport]: { args: [jobId: string]; result: boolean };
  [IPC.media.showClipExport]: { args: [jobId: string]; result: null };
  [IPC.media.combineVideos]: { args: [request: CombineRequest]; result: CombineResult };
  [IPC.media.combineList]: { args: []; result: CombineJob[] };
  [IPC.media.stopCombine]: { args: [jobId: string]; result: boolean };
  [IPC.media.videoAnalysis]: {
    args: [mediaId: string, audioStream: number | null, retry: boolean];
    result: VideoAnalysisResult;
  };
  [IPC.media.details]: { args: [mediaId: string]; result: MediaDetailsResult };
  [IPC.media.copyDetails]: { args: [text: string]; result: boolean };
  [IPC.media.resumePoint]: { args: [mediaId: string]; result: ResumePoint | null };
  [IPC.media.snapshot]: { args: [playing: PlayingRef]; result: SnapshotResult };
  [IPC.media.videoEdit]: { args: [mediaId: string]; result: VideoEditResult };
  [IPC.media.setVideoEdit]: { args: [request: SaveVideoEdit]; result: VideoEditResult };
  [IPC.media.playback]: { args: [mediaId: string]; result: PlaybackSettings | null };
  [IPC.media.setPlayback]: {
    args: [mediaId: string, settings: PlaybackSettings];
    result: { ok: true } | { ok: false; message: string };
  };
  [IPC.media.setMarkers]: { args: [mediaId: string, markers: MediaMarkers]; result: MarkersResult };
  [IPC.media.usage]: { args: [mediaIds: string[]]; result: MediaUsage };
  [IPC.media.remove]: { args: [mediaIds: string[]]; result: MediaRemovalResult };
  [IPC.media.restore]: { args: [mediaIds: string[]]; result: MediaRemovalResult };
  [IPC.media.rename]: { args: [mediaId: string, name: string]; result: MediaRemovalResult };
  [IPC.media.reveal]: { args: [mediaId: string]; result: RevealResult };
  [IPC.media.undoConversion]: {
    args: [conversionId: string];
    result: { ok: true } | { ok: false; message: string };
  };
  [IPC.media.keyframe]: { args: [mediaId: string, startMs: number]; result: KeyframeResult };
  [IPC.media.look]: { args: [mediaId: string]; result: PictureLook | null };
  [IPC.media.looks]: { args: []; result: Record<string, PictureLook> };
  [IPC.media.setLook]: {
    args: [mediaId: string, look: PictureLook | null];
    result: { ok: true } | { ok: false; message: string };
  };
  [IPC.media.keepLiveZoom]: { args: []; result: { ok: true } | { ok: false; message: string } };
  [IPC.media.photo]: { args: [mediaId: string]; result: boolean };
  [IPC.media.savePicture]: {
    args: [mediaId: string, name: string, onSlide?: OnSlide];
    result: SavePictureResult;
  };
  [IPC.media.saveTrim]: { args: [request: SaveRequest]; result: SaveResult };
  [IPC.media.rowTrim]: { args: [itemId: string]; result: RowTrimView | null };
  [IPC.media.applyRowTrim]: { args: [itemId: string, request: RowTrimRequest]; result: RowTrimResult };
  [IPC.media.resetRowTrim]: { args: [itemId: string, mediaId: string]; result: RowTrimResult };
  [IPC.media.stopRowTrim]: { args: [itemId: string, mediaId: string]; result: RowTrimResult };
  [IPC.media.undoRowTrim]: { args: [itemId: string, undoId: string]; result: RowTrimResult };
  [IPC.media.preparingTrims]: { args: []; result: string[] };
  [IPC.media.trimStatuses]: { args: []; result: TrimStatuses };
  [IPC.media.exportFile]: { args: [mediaId: string]; result: ExportFileResult };
  [IPC.media.saves]: { args: []; result: SaveJob[] };
  [IPC.media.stopSave]: { args: [jobId: string]; result: boolean };
  [IPC.media.showSave]: { args: [jobId: string]; result: null };
  [IPC.sound.view]: { args: []; result: SoundView };
  [IPC.sound.file]: { args: [mediaId: string]; result: FileSoundView | null };
  [IPC.sound.setStepsAside]: { args: [on: boolean]; result: SoundViewResult };
  [IPC.sound.setLevel]: { args: [kind: SoundKind, level: number]; result: SoundLevelsResult };
  [IPC.sound.setMuted]: { args: [kind: SoundKind, muted: boolean]; result: SoundLevelsResult };
  [IPC.sound.setEven]: { args: [mediaId: string, on: boolean]; result: EvenResult };
  [IPC.sound.trimEdges]: { args: [mediaId: string]; result: TrimEdgesResult };
  [IPC.audio.getOutput]: { args: []; result: AudioOutputStatus };
  [IPC.audio.setOutput]: { args: [device: AudioDevice | null]; result: AudioOutputStatus };
  [IPC.audio.reportDevices]: { args: [devices: AudioDevice[], state: AudioOutputState]; result: null };
  [IPC.audio.tryAgain]: { args: []; result: { ok: true } | { ok: false; message: string } };
  [IPC.messages.list]: { args: []; result: MessageTemplate[] };
  [IPC.messages.create]: { args: [template: MessageTemplateFields]; result: MessageResult };
  [IPC.messages.update]: {
    args: [templateId: string, template: MessageTemplateFields];
    result: MessageResult;
  };
  [IPC.messages.remove]: { args: [templateId: string]; result: MessageResult };
  [IPC.messages.restore]: { args: [template: MessageTemplate]; result: MessageResult };
  [IPC.timers.create]: { args: [fields: TimerFields]; result: TimerResult };
  [IPC.timers.update]: { args: [timerId: string, fields: TimerFields]; result: TimerResult };
  [IPC.timers.remove]: { args: [timerId: string]; result: TimerResult };
  [IPC.timers.restore]: { args: [timer: TimerDefinition]; result: TimerResult };
  [IPC.wallpapers.view]: { args: []; result: WallpapersView };
  [IPC.wallpapers.sortFiles]: { args: [paths: string[]]; result: WallpaperFiles };
  [IPC.wallpapers.pickFiles]: { args: []; result: string[] };
  [IPC.wallpapers.add]: { args: [mediaIds: string[], into: string | null]; result: WallpaperResult };
  [IPC.wallpapers.rename]: { args: [id: string, name: string]; result: WallpaperResult };
  [IPC.wallpapers.setPictures]: { args: [id: string, mediaIds: string[]]; result: WallpaperResult };
  [IPC.wallpapers.setTiming]: {
    args: [id: string, timing: { secondsEach: number; fadeMs: number }];
    result: WallpaperResult;
  };
  [IPC.wallpapers.remove]: { args: [id: string]; result: WallpaperResult };
  [IPC.wallpapers.restore]: { args: [id: string]; result: WallpaperResult };
  [IPC.wallpapers.choose]: { args: [id: string | null]; result: WallpaperResult };
  [IPC.wallpapers.quotePicture]: {
    args: [into: string, quoteId: string, png: Uint8Array];
    result: WallpaperResult;
  };
  [IPC.timers.startCountdown]: { args: [time: string]; result: TimerResult };
  [IPC.lowerThirds.list]: { args: []; result: LowerThird[] };
  [IPC.lowerThirds.save]: { args: [id: string | null, input: LowerThirdInput]; result: LowerThirdResult };
  [IPC.lowerThirds.remove]: { args: [ids: string[]]; result: LowerThirdsResult };
  [IPC.lowerThirds.restore]: { args: [ids: string[]]; result: LowerThirdsResult };
  [IPC.lowerThirds.studio]: { args: [open: StudioOpen]; result: LowerThirdDone };
  [IPC.lowerThirds.show]: { args: [id: string]; result: LowerThirdDone };
  [IPC.lowerThirds.hide]: { args: []; result: LowerThirdDone };
  [IPC.lowerThirds.dirty]: { args: [dirty: boolean]; result: null };
  [IPC.lowerThirds.close]: { args: []; result: null };
  [IPC.lowerThirds.closeStudio]: { args: [why: StudioCloseReason]; result: StudioClosing };
  [IPC.lowerThirds.keepOpen]: { args: []; result: null };
  [IPC.lowerThirds.watchLive]: { args: [on: boolean]; result: null };
  [IPC.lowerThirds.pickLogo]: { args: []; result: SlidePictureResult };
  [IPC.slideEditor.open]: {
    args: [presentationId: string, slideId: string | null];
    result: { ok: true } | { ok: false; message: string };
  };
  [IPC.slideEditor.dirty]: { args: [dirty: boolean]; result: null };
  [IPC.slideEditor.copy]: { args: [copied: CopiedElements]; result: null };
  [IPC.slideEditor.copied]: { args: []; result: CopiedElements | null };
  [IPC.slideEditor.addPicture]: {
    args: [presentationId: string, path: string | null];
    result: SlidePictureResult;
  };
  [IPC.slideEditor.fontFamilies]: { args: []; result: readonly string[] };
  [IPC.slideEditor.showKey]: { args: [key: string]; result: null };
  [IPC.slideEditor.makeSlide]: { args: [request: MakeSlideRequest]; result: MakeSlideResult };
  [IPC.slideEditor.slidePlace]: { args: []; result: SlidePlace };
  [IPC.slideEditor.translationStatus]: {
    args: [from: TranslationLanguage, to: TranslationLanguage];
    result: TranslationEngineStatus;
  };
  [IPC.slideEditor.translationDraft]: {
    args: [request: TranslationDraftRequest];
    result: TranslationDraftResult;
  };
  [IPC.slideEditor.translationCancel]: { args: []; result: boolean };
  [IPC.slideEditor.close]: { args: []; result: null };
  [IPC.osc.status]: { args: []; result: OscStatus };
  [IPC.osc.configure]: { args: [settings: OscSettings]; result: OscResult };
  [IPC.midi.get]: { args: []; result: MidiSettings };
  [IPC.midi.set]: { args: [settings: MidiSettings]; result: MidiResult };
  [IPC.midi.report]: { args: [seen: MidiSeen]; result: null };
  [IPC.shastra.list]: { args: []; result: ShastraTextInfo[] };
  [IPC.shastra.tree]: { args: [textId: string]; result: ShastraTree | null };
  [IPC.shastra.resolve]: { args: [reference: string]; result: PassageResult };
  [IPC.shastra.search]: { args: [query: string]; result: ShastraHit[] };
  [IPC.shastra.passage]: { args: [passageId: string]; result: PassageInfo | null };
  [IPC.shastra.itemPassage]: { args: [itemId: string]; result: PassageInfo | null };
  [IPC.shastra.remove]: { args: [textId: string]; result: ShastraResult };
  [IPC.calendar.view]: { args: []; result: CalendarView };
  [IPC.calendar.remove]: { args: [calendarId: string]; result: CalendarResult };
  [IPC.stageLayouts.list]: { args: []; result: StageLayout[] };
  [IPC.stageLayouts.save]: {
    args: [layoutId: string | null, layout: Omit<StageLayout, 'id'>];
    result: StageLayoutResult;
  };
  [IPC.stageLayouts.remove]: { args: [layoutId: string]; result: StageLayoutResult };
  [IPC.stageLayouts.rename]: { args: [layoutId: string, name: string]; result: StageLayoutResult };
  [IPC.stageLayouts.restore]: {
    args: [layout: StageLayout, at: number, chosen: boolean];
    result: StageLayoutResult;
  };
  [IPC.stageLayouts.choose]: { args: [layoutId: string | null]; result: StageChoiceResult };
  [IPC.screens.get]: { args: []; result: ScreensSnapshot };
  [IPC.screens.createGroup]: { args: [name: string]; result: ScreensResult };
  [IPC.screens.renameGroup]: { args: [groupId: string, name: string]; result: ScreensResult };
  [IPC.screens.setGroupRole]: { args: [groupId: string, role: ScreenRole]; result: ScreensResult };
  [IPC.screens.setGroupLanguages]: {
    args: [groupId: string, languages: Lang[] | null];
    result: ScreensResult;
  };
  [IPC.screens.deleteGroup]: { args: [groupId: string]; result: ScreensResult };
  [IPC.screens.assignDisplay]: {
    args: [groupId: string, displayId: number, options?: CoverOptions];
    result: ScreensResult;
  };
  [IPC.screens.updateScreen]: {
    args: [screenId: string, patch: ScreenPatch, options?: CoverOptions];
    result: ScreensResult;
  };
  [IPC.screens.removeScreen]: { args: [screenId: string]; result: ScreensResult };
  [IPC.screens.widePicture]: { args: [groupId: string, overlap: number]; result: ScreensResult };
  [IPC.screens.separatePictures]: { args: [groupId: string]; result: ScreensResult };
  [IPC.screens.adjusting]: { args: [screenId: string, on: boolean]; result: ScreensResult };
  [IPC.screens.setJob]: {
    args: [displayId: number, job: DisplayJob, options?: CoverOptions];
    result: ScreensResult;
  };
  [IPC.screens.lastSaid]: { args: []; result: ScreensSaid | null };
  [IPC.screens.saidClosed]: { args: [id: number]; result: null };
  [IPC.screens.openStagePreview]: { args: []; result: null };
  [IPC.screens.identify]: { args: []; result: null };
  [IPC.screens.uncoverOperator]: { args: []; result: ScreensResult };
  [IPC.screens.tryAgain]: { args: [screenId: string]; result: { ok: true } | { ok: false; message: string } };
  [IPC.screens.pending]: { args: []; result: PendingScreens | null };
  [IPC.screens.keep]: { args: []; result: ScreensResult };
  [IPC.screens.goBack]: { args: []; result: ScreensResult };
  [IPC.screenSwitches.get]: { args: []; result: ScreenSwitches };
  [IPC.screenSwitches.turn]: { args: [which: ScreenSwitch, on: boolean]; result: ScreenSwitchResult };
  [IPC.screenSwitches.asking]: { args: [which: ScreenSwitch | null]; result: { covered: boolean } };
  [IPC.output.keepAnswer]: { args: [keep: boolean]; result: null };
  [IPC.output.switchAnswer]: { args: [yes: boolean]; result: null };
  [IPC.output.getContext]: { args: []; result: OutputContext | null };
  [IPC.output.getPointed]: { args: []; result: PointedClip | null };
  [IPC.output.report]: { args: [report: OutputReport]; result: null };
  [IPC.setup.state]: { args: []; result: SetupState };
  [IPC.setup.setSeen]: { args: []; result: null };
  [IPC.setup.welcomeSeen]: { args: []; result: null };
  [IPC.setup.identifyDisplays]: { args: []; result: { shown: number } };
  [IPC.setup.testTone]: { args: [device: AudioDevice | null]; result: { ok: boolean } };
  [IPC.setup.finish]: { args: [plan: SetupPlan, options?: CoverOptions]; result: SetupResult };
  [IPC.stream.status]: { args: []; result: StreamStatus };
  [IPC.stream.setLayout]: { args: [layout: StreamLayout]; result: StreamResult };
  [IPC.stream.watchPreview]: { args: [on: boolean]; result: null };
  [IPC.stream.profiles]: { args: []; result: StreamProfiles };
  [IPC.stream.saveProfile]: {
    args: [id: string | null, input: StreamProfileInput];
    result: StreamProfilesResult;
  };
  [IPC.stream.setInputs]: {
    args: [camera: DeviceChoice | null, sound: DeviceChoice | null];
    result: StreamResult;
  };
  [IPC.stream.removeProfile]: { args: [id: string]; result: StreamProfilesResult };
  [IPC.stream.useProfile]: { args: [id: string]; result: StreamProfilesResult };
  [IPC.stream.setKey]: { args: [id: string, key: string, place?: string]; result: StreamProfilesResult };
  [IPC.stream.removeKey]: { args: [id: string, place?: string]; result: StreamProfilesResult };
  [IPC.stream.goLive]: { args: [confirm: { confirmed: true }]; result: StreamResult };
  [IPC.stream.end]: { args: [confirm: { confirmed: true }]; result: StreamResult };
  [IPC.stream.stopWaiting]: { args: []; result: StreamResult };
  [IPC.stream.startRecording]: { args: []; result: StreamResult };
  [IPC.stream.startSoundRecording]: { args: []; result: StreamResult };
  [IPC.stream.stopRecording]: { args: []; result: StreamResult };
  [IPC.stream.pickFolder]: { args: []; result: StreamResult };
  [IPC.stream.openCompletion]: { args: [id: string]; result: StreamResult };
  [IPC.stream.dismissResume]: { args: []; result: null };
  [IPC.stream.tryAgain]: { args: []; result: StreamResult };
  [IPC.stream.videoOut]: { args: []; result: VideoOutStatus };
  [IPC.stream.setVideoOut]: { args: [settings: VideoOutSettings]; result: VideoOutResult };
  [IPC.stream.pageContext]: { args: []; result: ProgramContext | null };
  [IPC.stream.pageInputs]: { args: [inputs: ProgramInputs]; result: null };
  [IPC.stream.pageFrames]: { args: [grid: FrameGrid]; result: null };
  [IPC.stream.pageWarmUp]: { args: [word: 'whole']; result: null };
  [IPC.stream.pageTestSound]: { args: []; result: StreamTestSound | null };
  [IPC.youtube.status]: { args: []; result: YouTubeStatus };
  [IPC.youtube.setClient]: { args: [clientId: string, clientSecret: string]; result: YouTubeResult };
  [IPC.youtube.removeClient]: { args: []; result: YouTubeResult };
  [IPC.youtube.signIn]: { args: []; result: YouTubeResult };
  [IPC.youtube.cancelSignIn]: { args: []; result: YouTubeResult };
  [IPC.youtube.signOut]: { args: []; result: YouTubeResult };
  [IPC.youtube.upcoming]: { args: []; result: YouTubeListResult };
  [IPC.youtube.schedule]: { args: [input: YouTubeScheduleInput]; result: YouTubeResult };
  [IPC.youtube.useBroadcast]: { args: [profileId: string, broadcastId: string]; result: YouTubeResult };
  [IPC.youtube.endBroadcast]: { args: [profileId: string]; result: YouTubeResult };
  [IPC.videoInputs.list]: { args: []; result: VideoInputsView };
  [IPC.videoInputs.add]: { args: [fields: VideoInputFields]; result: VideoInputResult };
  [IPC.videoInputs.update]: {
    args: [id: string, fields: Partial<VideoInputFields>];
    result: VideoInputResult;
  };
  [IPC.videoInputs.remove]: { args: [id: string]; result: VideoInputResult };
  [IPC.videoInputs.choose]: { args: [id: string]; result: VideoInputResult };
  [IPC.videoInputs.access]: { args: []; result: CameraAccess };
  [IPC.videoInputs.askAccess]: { args: []; result: CameraAccess };
  [IPC.videoInputs.openSettings]: { args: []; result: null };
  [IPC.videoInputs.report]: { args: [report: VideoInputReport]; result: null };
  [IPC.videoInputs.status]: { args: []; result: VideoInputStatus };
  [IPC.videoInputs.cameras]: { args: [names: string[]]; result: null };
  [IPC.wirelessCameras.status]: { args: []; result: WirelessCamerasStatus };
  [IPC.wirelessCameras.readConfig]: { args: []; result: WirelessCameraConfigView };
  [IPC.wirelessCameras.configure]: { args: [origin: string]; result: WirelessCamerasResult };
  [IPC.wirelessCameras.setOn]: { args: [on: boolean]; result: WirelessCamerasResult };
  [IPC.wirelessCameras.forget]: { args: []; result: WirelessCamerasResult };
  [IPC.wirelessCameras.create]: { args: [name: string, fit: LiveFit]; result: WirelessCameraPairingResult };
  [IPC.wirelessCameras.pair]: { args: [inputId: string]; result: WirelessCameraPairingResult };
  [IPC.wirelessCameras.cancelPairing]: { args: [inputId: string]; result: WirelessCamerasResult };
  [IPC.wirelessCameras.disconnect]: { args: [inputId: string]; result: WirelessCamerasResult };
  [IPC.wirelessCameras.attach]: { args: [cameraId: string]; result: WirelessCameraReceiverResult };
  [IPC.wirelessCameras.signal]: { args: [sessionId: string, wire: string]; result: boolean };
  [IPC.wirelessCameras.playing]: { args: [sessionId: string, on: boolean]; result: null };
  [IPC.wirelessCameras.release]: { args: [sessionId: string]; result: null };
  [IPC.pip.place]: { args: []; result: PipPlace };
  [IPC.pip.savePlace]: { args: [place: PipPlace]; result: PipSettingsResult };
  [IPC.pip.layouts]: { args: []; result: PipLayoutsState };
  [IPC.pip.saveLayout]: { args: [layout: PipLayout]; result: PipLayoutsResult };
  [IPC.pip.removeLayout]: { args: [layoutId: string]; result: PipLayoutsResult };
  [IPC.pip.chooseLayout]: { args: [layoutId: string]; result: PipLayoutsResult };
  [IPC.pip.openLayoutEditor]: { args: [layoutId: string | null]; result: null };
  [IPC.zoom.open]: { args: []; result: null };
  [IPC.zoom.program]: { args: []; result: ZoomProgram | null };
  [IPC.accessList.view]: { args: []; result: AccessListView };
  [IPC.accessList.refresh]: { args: []; result: AccessListView };
  [IPC.accessList.add]: { args: [fields: AccessListAdd]; result: AccessListResult };
  [IPC.accessList.approve]: {
    args: [gmail: string, length: AccessLength, mode: AccessMode];
    result: AccessListResult;
  };
  [IPC.accessList.reject]: { args: [gmail: string]; result: AccessListResult };
  [IPC.accessList.revoke]: { args: [gmail: string]; result: AccessListResult };
  [IPC.accessList.regrant]: {
    args: [gmail: string, length: AccessLength, mode: AccessMode];
    result: AccessListResult;
  };
  [IPC.accessList.changeLength]: { args: [gmail: string, length: AccessLength]; result: AccessListResult };
  [IPC.accessList.changeMode]: { args: [gmail: string, mode: AccessMode]; result: AccessListResult };
  [IPC.accessList.note]: { args: [gmail: string, note: string]; result: AccessListResult };
  [IPC.accessList.exportCsv]: { args: [gmails: string[]]; result: AccessListSaved };
  [IPC.wifiJoin.read]: { args: []; result: WifiJoinResult };
  [IPC.wifiJoin.save]: { args: [details: WifiJoinDetails]; result: WifiJoinResult };
  [IPC.wifiJoin.forget]: { args: []; result: WifiJoinResult };
  [IPC.network.status]: { args: []; result: NetworkStatus };
  [IPC.network.setOn]: { args: [on: boolean]; result: NetworkResult };
  [IPC.network.setPort]: { args: [port: number]; result: NetworkResult };
  [IPC.network.startPairing]: { args: [kind: DeviceKind, name?: string]; result: NetworkResult };
  [IPC.network.cancelPairing]: { args: []; result: NetworkResult };
  [IPC.network.renameDevice]: { args: [deviceId: string, name: string]; result: NetworkResult };
  [IPC.network.revokeDevice]: { args: [deviceId: string]; result: NetworkResult };
  [IPC.chat.view]: { args: []; result: ChatOperatorView };
  [IPC.chat.send]: { args: [text: string]; result: ChatResult };
  [IPC.chat.clear]: { args: []; result: ChatResult };
  [IPC.chat.delete]: { args: [messageId: string]; result: ChatResult };
  [IPC.chat.openLogs]: { args: []; result: ChatResult };
  [IPC.chat.remove]: { args: [personId: string]; result: ChatResult };
  [IPC.chat.removeChatPhones]: { args: []; result: ChatResult };
  [IPC.chat.invite]: { args: []; result: ChatResult };
  [IPC.chat.endInvite]: { args: []; result: ChatResult };
  [IPC.nodes.status]: { args: []; result: NodesStatus };
  [IPC.nodes.startPairing]: { args: []; result: NodesResult };
  [IPC.nodes.cancelPairing]: { args: []; result: NodesResult };
  [IPC.nodes.rename]: { args: [nodeId: string, name: string]; result: NodesResult };
  [IPC.nodes.remove]: { args: [nodeId: string]; result: NodesResult };
  [IPC.nodes.newIdentity]: { args: []; result: NodesResult };
  [IPC.nodes.everything]: { args: [nodeId: string, on: boolean]; result: NodesResult };
  [IPC.nodes.setController]: { args: [nodeId: string, on: boolean]; result: NodesResult };
  [IPC.nodes.setControllerAreas]: { args: [nodeId: string, areas: ControllerArea[]]; result: NodesResult };
  [IPC.nodes.reload]: { args: [nodeId: string | null, screenId: string]; result: NodesResult };
  [IPC.nodes.identify]: { args: [nodeId: string | null, displayId: number | null]; result: null };
  [IPC.nodes.watch]: { args: [on: boolean]; result: null };
  [IPC.screens.assignNodeDisplay]: {
    args: [groupId: string, nodeId: string, displayId: number];
    result: ScreensResult;
  };
  [IPC.node.view]: { args: []; result: NodeView };
  [IPC.node.action]: { args: [request: ControllerRequest]; result: ControllerReply };
  [IPC.node.pair]: { args: [address: string, code: string]; result: NodeViewResult };
  [IPC.node.unpair]: { args: []; result: NodeViewResult };
  [IPC.node.useAsMain]: { args: []; result: { ok: boolean } };
  [IPC.node.identify]: { args: []; result: { shown: number } };
  [IPC.node.updateCheck]: { args: []; result: NodeViewResult };
  [IPC.node.updateDownload]: { args: []; result: NodeViewResult };
  [IPC.node.updateInstall]: { args: []; result: NodeViewResult };
  [IPC.node.updateShowFile]: { args: []; result: null };
}

/** main -> renderer event channels and their payloads. */
export interface EventContract {
  [IPC.tools.openCalendar]: null;
  [IPC.tools.messageChanged]: MessageTemplate;
  [IPC.tools.timerRemoved]: TimerDefinition;
  [IPC.tools.byKeyboard]: null;
  [IPC.osc.changed]: OscStatus;
  [IPC.appearance.changed]: AppearanceNow;
  [IPC.appearance.open]: { at: number };
  [IPC.engine.message]: EngineMessage;
  [IPC.library.importProgress]: ImportProgress;
  [IPC.library.readWordsProgress]: { progress: ReadWordsProgress | null };
  [IPC.library.automaticImportNotice]: AutomaticImportNotice;
  /** `ids`: the presentations a 'presentations' change names (F1, alpha.27); left out, any may have changed. */
  [IPC.library.changed]: { at: number; what: LibraryChange; ids?: string[] };
  [IPC.library.extrasChanged]: { on: boolean };
  [IPC.app.safeAreasChanged]: { on: boolean };
  [IPC.app.noGpuChanged]: { on: true };
  [IPC.app.singleKeysChanged]: { on: boolean };
  [IPC.playlists.changed]: { at: number };
  [IPC.playlists.smartChanged]: SmartPlaylistView[];
  [IPC.app.undo]: { at: number };
  [IPC.app.redo]: { at: number };
  /** `mediaId`: the notice is of a new video in Media (alpha.22), offering Show in Media. */
  [IPC.app.notice]: { text: string; mediaId?: string };
  [IPC.app.progress]: { progress: TaskProgress | null };
  [IPC.app.modeChanged]: { mode: OperatorMode };
  [IPC.backups.changed]: ScheduledBackupsView;
  [IPC.backups.open]: { at: number };
  [IPC.events.changed]: EventsOutView;
  [IPC.events.open]: { at: number };
  [IPC.flow.changed]: SabhaFlowSnapshot;
  [IPC.drop.changed]: DropFolderView;
  [IPC.drop.open]: { at: number };
  [IPC.opening.key]: { at: number };
  [IPC.opening.screens]: { at: number };
  [IPC.opening.shown]: { at: number };
  [IPC.opening.open]: { at: number };
  [IPC.videoCaptions.changed]: { mediaId: string; view: VideoCaptionChoice };
  [IPC.captions.prototypeChanged]: CaptionReview;
  [IPC.captions.changed]: CaptionsStatus;
  [IPC.captionClean.changed]: CaptionCleanCount;
  [IPC.captions.open]: { at: number };
  [IPC.modelPacks.changed]: ModelPacksStatus;
  [IPC.modelPacks.open]: { at: number };
  [IPC.updates.changed]: UpdateView;
  [IPC.music.changed]: MusicView;
  [IPC.updates.open]: { at: number };
  [IPC.links.changed]: LinkView;
  [IPC.links.open]: { at: number };
  [IPC.app.showKeys]: { at: number };
  [IPC.app.showGuides]: { at: number };
  [IPC.app.showManual]: { at: number };
  [IPC.app.helpChosen]: { on: boolean };
  [IPC.app.showReport]: { at: number };
  [IPC.app.showAbout]: { at: number };
  [IPC.report.changed]: { at: number };
  [IPC.app.showTool]: { tool: ToolsMenuItem; at: number };
  [IPC.app.simpleFeaturesChanged]: { chosen: SimpleFeature[] };
  [IPC.app.showSimpleFeatures]: { at: number };
  [IPC.screens.changed]: ScreensSnapshot;
  [IPC.stageLayouts.changed]: StageLayout[];
  [IPC.pip.layoutsChanged]: PipLayoutsState;
  [IPC.pip.editLayouts]: { layoutId: string | null };
  [IPC.midi.ask]: MidiAsk;
  [IPC.midi.changed]: MidiSettings;
  [IPC.lowerThirds.changed]: LowerThird[];
  [IPC.lowerThirds.edit]: NonNullable<StudioOpen>;
  [IPC.lowerThirds.askClose]: StudioCloseReason | null;
  [IPC.lowerThirds.live]: StudioLiveMessage;
  [IPC.slideEditor.edit]: EditSlidesOpen;
  [IPC.slideEditor.sourcePrepared]: EditSourceUpdate;
  [IPC.slideEditor.askClose]: null;
  [IPC.slideEditor.edited]: SlidesSaved;
  [IPC.slideEditor.slideMade]: SlideMade;
  [IPC.wallpapers.changed]: WallpapersView;
  [IPC.calendar.changed]: CalendarView;
  [IPC.output.context]: OutputContext;
  [IPC.output.identify]: { name: string; groupName: string; label?: string };
  [IPC.output.mediaReady]: { mediaId: string; kind?: 'repair' };
  [IPC.output.gpuRestarted]: { at: number };
  [IPC.output.pointed]: { clip: PointedClip | null };
  [IPC.output.testThrow]: Record<string, never>;
  [IPC.output.testThrowWhile]: { mediaId: string | null };
  [IPC.output.testClock]: { at: number | null };
  [IPC.audio.chosen]: { device: AudioDevice | null };
  [IPC.audio.testTone]: { deviceId: string };
  [IPC.setup.open]: { at: number };
  [IPC.audio.status]: AudioOutputStatus;
  [IPC.sound.changed]: SoundView;
  [IPC.quickBar.changed]: QuickPin[];
  [IPC.stream.changed]: StreamStatus;
  [IPC.stream.videoOutChanged]: VideoOutStatus;
  [IPC.youtube.changed]: YouTubeStatus;
  [IPC.media.conversionsChanged]: ConversionJob[];
  [IPC.media.playsHevcChanged]: boolean;
  [IPC.media.notOnScreensChanged]: NotOnScreen[];
  [IPC.media.savesChanged]: SaveJob[];
  [IPC.media.preparingTrimsChanged]: string[];
  [IPC.media.trimStatusesChanged]: TrimStatuses;
  [IPC.media.videoEditChanged]: VideoEditSnapshot;
  [IPC.media.looksChanged]: Record<string, PictureLook>;
  [IPC.stream.port]: {
    role: 'preview' | 'encoder' | 'encoder-audio' | 'recording-input' | 'sound-meter' | 'video-out';
  };
  [IPC.stream.context]: ProgramContext;
  [IPC.videoInputs.changed]: VideoInputsView;
  [IPC.videoInputs.statusChanged]: VideoInputStatus;
  [IPC.wirelessCameras.changed]: WirelessCamerasStatus;
  [IPC.wirelessCameras.receiver]: WirelessCameraReceiverEvent;
  [IPC.screenSwitches.changed]: ScreenSwitches;
  [IPC.screenSwitches.covered]: { covered: boolean };
  [IPC.screenSwitches.answered]: { yes: boolean };
  [IPC.screens.pendingChanged]: PendingScreens | null;
  [IPC.screens.said]: ScreensSaid | null;
  [IPC.output.keepQuestion]: PendingScreens | null;
  [IPC.output.switchQuestion]: { which: ScreenSwitch | null };
  [IPC.zoom.programChanged]: ZoomProgram | null;
  [IPC.accessList.changed]: AccessListView;
  [IPC.network.changed]: NetworkStatus;
  [IPC.chat.changed]: ChatOperatorView;
  [IPC.nodes.changed]: NodesStatus;
  [IPC.nodes.thumbs]: ScreenThumb[];
  [IPC.node.changed]: NodeView;
  [IPC.access.changed]: AccessView;
}

export type InvokeChannel = keyof InvokeContract;
export type EventChannel = keyof EventContract;
export type InvokeArgs<C extends InvokeChannel> = InvokeContract[C]['args'];
export type InvokeResult<C extends InvokeChannel> = InvokeContract[C]['result'];

/** Every channel name, for checks. */
export function allChannels(): string[] {
  return Object.values(IPC).flatMap((group) => Object.values(group));
}
