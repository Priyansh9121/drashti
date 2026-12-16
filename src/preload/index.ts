import { contextBridge, ipcRenderer, type IpcRendererEvent, webUtils } from 'electron';
import type { DrashtiBridge } from '../shared/bridge';
import type { EventChannel, EventContract, InvokeArgs, InvokeChannel, InvokeResult } from '../shared/ipc';
import type { AppearanceNow } from '../shared/appearance/appearances';
import { drawAppearance, type AppearanceRoot } from '../shared/appearance/draw';
import { IPC } from '../shared/ipc';
import { summariesOf } from '../shared/library';
import { bandSweeps } from './band-sweep';
import { refuseCapturesAsDevices } from './capture-guard';
import { bridgeFor, pageOf } from './page-groups';
import { EngineViewStamp } from './engine-seen';
import { markOpeningStart, type OpeningStartRoot } from './opening-start';
import { markPerformanceMode } from './performance-mode';
import { performanceModeFrom } from '../shared/capability-profile';

/** Typed ipcRenderer.invoke over the shared contract. */
function invoke<C extends InvokeChannel>(channel: C, ...args: InvokeArgs<C>): Promise<InvokeResult<C>> {
  return ipcRenderer.invoke(channel, ...args) as Promise<InvokeResult<C>>;
}

/** Typed listener for a main -> renderer event; returns an unsubscribe function. */
function on<C extends EventChannel>(channel: C, listener: (payload: EventContract[C]) => void): () => void {
  const handler = (_event: IpcRendererEvent, payload: EventContract[C]) => {
    listener(payload);
  };
  ipcRenderer.on(channel, handler);
  return () => {
    ipcRenderer.removeListener(channel, handler);
  };
}

// Ports for the stream's preview and encoder go on to the page itself: MessagePorts cannot cross the
// context bridge, so they are posted into the page's own world (only this preload posts these).
// (The preload is type-checked without the DOM's types: the page's window is reached through globalThis.)
const pageWindow = globalThis as unknown as {
  postMessage(message: unknown, targetOrigin: string, transfer: readonly unknown[]): void;
};
// And live captions' (Session 55, Part 10): the sound input's own sound goes back on it.
// And video out's (x30): the page's frames to other software.
ipcRenderer.on(
  IPC.stream.port,
  (
    event,
    payload: { role: 'preview' | 'encoder' | 'encoder-audio' | 'speech' | 'video-out' | 'sound-meter' },
  ) => {
    pageWindow.postMessage({ drashtiStreamPort: payload.role }, '*', event.ports);
  },
);

const engineSeen = new EngineViewStamp();

const bridge: DrashtiBridge = {
  app: {
    getInfo: () => invoke(IPC.app.getInfo),
    renderError: (report) => invoke(IPC.app.renderError, report),
    windowStarted: (marks) => invoke(IPC.app.windowStarted, marks),
    onUndo: (listener) =>
      on(IPC.app.undo, () => {
        listener();
      }),
    onRedo: (listener) =>
      on(IPC.app.redo, () => {
        listener();
      }),
    onNotice: (listener) =>
      on(IPC.app.notice, ({ text, mediaId }) => {
        listener(text, mediaId);
      }),
    recovery: () => invoke(IPC.app.recovery),
    dismissRecovery: () => invoke(IPC.app.dismissRecovery),
    startNotice: () => invoke(IPC.app.startNotice),
    simpleFirstRun: () => invoke(IPC.app.simpleFirstRun),
    simpleFirstRunSeen: () => invoke(IPC.app.simpleFirstRunSeen),
    safeAreas: () => invoke(IPC.app.safeAreas),
    onSafeAreasChanged: (listener) =>
      on(IPC.app.safeAreasChanged, ({ on: shown }) => {
        listener(shown);
      }),
    noGpu: () => invoke(IPC.app.noGpu),
    onNoGpu: (listener) =>
      on(IPC.app.noGpuChanged, () => {
        listener();
      }),
    singleKeys: () => invoke(IPC.app.singleKeys),
    setSingleKeys: (keys) => invoke(IPC.app.setSingleKeys, keys),
    onSingleKeysChanged: (listener) =>
      on(IPC.app.singleKeysChanged, ({ on: keys }) => {
        listener(keys);
      }),
    onProgress: (listener) =>
      on(IPC.app.progress, ({ progress }) => {
        listener(progress);
      }),
    getMode: () => invoke(IPC.app.getMode),
    setMode: (mode) => invoke(IPC.app.setMode, mode),
    onModeChanged: (listener) =>
      on(IPC.app.modeChanged, ({ mode }) => {
        listener(mode);
      }),
    simplePlaylist: () => invoke(IPC.app.simplePlaylist),
    onShowKeys: (listener) =>
      on(IPC.app.showKeys, () => {
        listener();
      }),
    onShowGuides: (listener) =>
      on(IPC.app.showGuides, () => {
        listener();
      }),
    onShowManual: (listener) =>
      on(IPC.app.showManual, () => {
        listener();
      }),
    help: (shown) => invoke(IPC.app.help, shown),
    onHelpChosen: (listener) =>
      on(IPC.app.helpChosen, ({ on: shown }) => {
        listener(shown);
      }),
    onShowReport: (listener) =>
      on(IPC.app.showReport, () => {
        listener();
      }),
    onShowAbout: (listener) =>
      on(IPC.app.showAbout, () => {
        listener();
      }),
    onShowTool: (listener) =>
      on(IPC.app.showTool, ({ tool }) => {
        listener(tool);
      }),
    simpleFeatures: () => invoke(IPC.app.simpleFeatures),
    setSimpleFeature: (feature, on) => invoke(IPC.app.setSimpleFeature, feature, on),
    onSimpleFeaturesChanged: (listener) =>
      on(IPC.app.simpleFeaturesChanged, ({ chosen }) => {
        listener(chosen);
      }),
    onShowSimpleFeatures: (listener) =>
      on(IPC.app.showSimpleFeatures, () => {
        listener();
      }),
  },
  guides: {
    list: () => invoke(IPC.guides.list),
    read: (id) => invoke(IPC.guides.read, id),
  },
  manual: {
    read: () => invoke(IPC.manual.read),
    print: () => invoke(IPC.manual.print),
    pdf: () => invoke(IPC.manual.pdf),
  },
  report: {
    open: () => invoke(IPC.report.open),
    close: () => invoke(IPC.report.close),
    prepare: (draft) => invoke(IPC.report.prepare, draft),
    discard: (id) => invoke(IPC.report.discard, id),
    send: (id) => invoke(IPC.report.send, id),
    list: () => invoke(IPC.report.list),
    forget: (id) => invoke(IPC.report.forget, id),
    copy: (id) => invoke(IPC.report.copy, id),
    showFile: (id, name) => invoke(IPC.report.showFile, id, name),
    onChanged: (listener) =>
      on(IPC.report.changed, () => {
        listener();
      }),
  },
  backups: {
    view: () => invoke(IPC.backups.view),
    save: (schedule) => invoke(IPC.backups.save, schedule),
    pickFolder: () => invoke(IPC.backups.pickFolder),
    runNow: () => invoke(IPC.backups.runNow),
    dismiss: () => invoke(IPC.backups.dismiss),
    onChanged: (listener) => on(IPC.backups.changed, listener),
    onOpen: (listener) =>
      on(IPC.backups.open, () => {
        listener();
      }),
  },
  events: {
    view: () => invoke(IPC.events.view),
    add: (url, allowInternet) => invoke(IPC.events.add, url, allowInternet),
    update: (id, patch) => invoke(IPC.events.update, id, patch),
    remove: (id) => invoke(IPC.events.remove, id),
    rotate: (id) => invoke(IPC.events.rotate, id),
    test: (id) => invoke(IPC.events.test, id),
    copySecret: (secret) => invoke(IPC.events.copySecret, secret),
    onChanged: (listener) => on(IPC.events.changed, listener),
    onOpen: (listener) =>
      on(IPC.events.open, () => {
        listener();
      }),
  },
  flow: {
    get: () => invoke(IPC.flow.get),
    choose: (file) => invoke(IPC.flow.choose, file),
    remove: () => invoke(IPC.flow.remove),
    setNow: (flowId, now) => invoke(IPC.flow.setNow, flowId, now),
    edit: (flowId, edit) => invoke(IPC.flow.edit, flowId, edit),
    page: (flowId, page) => invoke(IPC.flow.page, flowId, page),
    onChanged: (listener) => on(IPC.flow.changed, listener),
  },
  drop: {
    view: () => invoke(IPC.drop.view),
    pickFolder: () => invoke(IPC.drop.pickFolder),
    setOn: (on) => invoke(IPC.drop.setOn, on),
    importAnyway: (name) => invoke(IPC.drop.importAnyway, name),
    onChanged: (listener) => on(IPC.drop.changed, listener),
    onOpen: (listener) =>
      on(IPC.drop.open, () => {
        listener();
      }),
  },
  opening: {
    atStart: () => invoke(IPC.opening.atStart),
    sound: (sha256) => invoke(IPC.opening.sound, sha256),
    ended: (how, figures) => invoke(IPC.opening.ended, how, figures),
    onEnd: (listener) =>
      on(IPC.opening.key, () => {
        listener();
      }),
    onScreens: (listener) =>
      on(IPC.opening.screens, () => {
        listener();
      }),
    onShown: (listener) =>
      on(IPC.opening.shown, () => {
        listener();
      }),
    view: () => invoke(IPC.opening.view),
    setOn: (on) => invoke(IPC.opening.setOn, on),
    setChoice: (choice) => invoke(IPC.opening.setChoice, choice),
    loadPack: () => invoke(IPC.opening.loadPack),
    removeSound: () => invoke(IPC.opening.removeSound),
    saveCopy: (mediaId, bytes) => invoke(IPC.opening.saveCopy, mediaId, bytes),
    onOpen: (listener) =>
      on(IPC.opening.open, () => {
        listener();
      }),
  },
  captionWords: {
    view: () => invoke(IPC.captionWords.view),
    set: (words) => invoke(IPC.captionWords.set, words),
    importFile: () => invoke(IPC.captionWords.import),
    exportFile: () => invoke(IPC.captionWords.export),
    setHints: (language, on) => invoke(IPC.captionWords.setHints, language, on),
  },
  captionClean: {
    view: () => invoke(IPC.captionClean.view),
    set: (words) => invoke(IPC.captionClean.set, words),
    importFile: () => invoke(IPC.captionClean.import),
    exportFile: () => invoke(IPC.captionClean.export),
    onChanged: (listener) => on(IPC.captionClean.changed, listener),
  },
  videoCaptions: {
    view: (mediaId) => invoke(IPC.videoCaptions.view, mediaId),
    select: (mediaId, trackId) => invoke(IPC.videoCaptions.select, mediaId, trackId),
    add: (mediaId) => invoke(IPC.videoCaptions.add, mediaId),
    onChanged: (listener) => on(IPC.videoCaptions.changed, listener),
  },
  captions: {
    prototypeView: () => invoke(IPC.captions.prototypeView),
    setPrototypeOn: (on) => invoke(IPC.captions.setPrototypeOn, on),
    advancePrototype: () => invoke(IPC.captions.advancePrototype),
    restartPrototype: () => invoke(IPC.captions.restartPrototype),
    correctPrototype: (correction) => invoke(IPC.captions.correctPrototype, correction),
    dismissPrototype: (identity) => invoke(IPC.captions.dismissPrototype, identity),
    onPrototypeChanged: (listener) => on(IPC.captions.prototypeChanged, listener),
    view: () => invoke(IPC.captions.view),
    setOn: (value) => invoke(IPC.captions.setOn, value),
    setModel: (model) => invoke(IPC.captions.setModel, model),
    setSettings: (settings) => invoke(IPC.captions.setSettings, settings),
    retry: () => invoke(IPC.captions.retry),
    setLanguageModel: (language, id) => invoke(IPC.captions.setLanguageModel, language, id),
    checkLanguageModel: (language) => invoke(IPC.captions.checkLanguageModel, language),
    setTiming: (timing) => invoke(IPC.captions.setTiming, timing),
    onChanged: (listener) => on(IPC.captions.changed, listener),
    onOpen: (listener) =>
      on(IPC.captions.open, () => {
        listener();
      }),
  },
  modelPacks: {
    view: () => invoke(IPC.modelPacks.view),
    import: (kind) => invoke(IPC.modelPacks.import, kind),
    cancel: () => invoke(IPC.modelPacks.cancel),
    remove: (packId) => invoke(IPC.modelPacks.remove, packId),
    licence: (packId, file) => invoke(IPC.modelPacks.licence, packId, file),
    onChanged: (listener) => on(IPC.modelPacks.changed, listener),
    onOpen: (listener) =>
      on(IPC.modelPacks.open, () => {
        listener();
      }),
  },
  music: {
    view: () => invoke(IPC.music.view),
    create: (name) => invoke(IPC.music.create, name),
    rename: (playlistId, name) => invoke(IPC.music.rename, playlistId, name),
    remove: (playlistId) => invoke(IPC.music.remove, playlistId),
    setOptions: (playlistId, options) => invoke(IPC.music.setOptions, playlistId, options),
    addTracks: (playlistId, mediaIds, at) => invoke(IPC.music.addTracks, playlistId, mediaIds, at),
    moveTrack: (trackId, to) => invoke(IPC.music.moveTrack, trackId, to),
    removeTrack: (trackId) => invoke(IPC.music.removeTrack, trackId),
    restore: (playlistId) => invoke(IPC.music.restore, playlistId),
    restoreTrack: (trackId, at) => invoke(IPC.music.restoreTrack, trackId, at),
    play: (playlistId, trackIndex) => invoke(IPC.music.play, playlistId, trackIndex),
    onChanged: (listener) => on(IPC.music.changed, listener),
  },
  updates: {
    view: () => invoke(IPC.updates.view),
    check: () => invoke(IPC.updates.check),
    download: () => invoke(IPC.updates.download),
    cancel: () => invoke(IPC.updates.cancel),
    setInstallOnQuit: (on) => invoke(IPC.updates.setInstallOnQuit, on),
    setAutoCheck: (on) => invoke(IPC.updates.setAutoCheck, on),
    showFile: () => invoke(IPC.updates.showFile),
    onChanged: (listener) => on(IPC.updates.changed, listener),
    onOpen: (listener) =>
      on(IPC.updates.open, () => {
        listener();
      }),
  },
  links: {
    view: () => invoke(IPC.links.view),
    start: (text, audio, intoOpenPlaylist, options) =>
      invoke(IPC.links.start, text, audio, intoOpenPlaylist, options),
    look: (kind, link) => invoke(IPC.links.look, kind, link),
    pickFolder: (target) => invoke(IPC.links.pickFolder, target),
    download: (choice) => invoke(IPC.links.download, choice ?? null),
    stop: () => invoke(IPC.links.stop),
    reset: () => invoke(IPC.links.reset),
    addWaiting: () => invoke(IPC.links.addWaiting),
    showSaved: (runId) => invoke(IPC.links.showSaved, runId),
    setMaxHeight: (height) => invoke(IPC.links.setMaxHeight, height),
    setPlaylist: (playlistId) => invoke(IPC.links.setPlaylist, playlistId),
    onChanged: (listener) => on(IPC.links.changed, listener),
    onOpen: (listener) =>
      on(IPC.links.open, () => {
        listener();
      }),
  },
  files: {
    pathFor: (file) => webUtils.getPathForFile(file),
  },
  engine: {
    videoCueReady: (cueId, kind, ready) => invoke(IPC.engine.videoCueReady, cueId, kind, ready),
    onMessage: (listener) =>
      on(IPC.engine.message, (message) => {
        engineSeen.remember(message, true);
        listener(message);
      }),
    subscribe: async () => {
      const message = await invoke(IPC.engine.subscribe);
      engineSeen.remember(message);
      return message;
    },
    snapshot: async () => {
      const message = await invoke(IPC.engine.snapshot);
      engineSeen.remember(message);
      return message;
    },
    dispatch: (command) => invoke(IPC.engine.command, command, engineSeen.current),
    pointAt: (target) => invoke(IPC.engine.pointAt, target),
  },
  library: {
    listPresentations: async () => summariesOf(await invoke(IPC.library.listPresentations)),
    listMedia: () => invoke(IPC.library.listMedia),
    search: (query) => invoke(IPC.library.search, query),
    words: (presentationId) => invoke(IPC.library.words, presentationId),
    saveWords: (presentationId, text) => invoke(IPC.library.saveWords, presentationId, text),
    newFromWords: (name, text) => invoke(IPC.library.newFromWords, name, text),
    readWordsChoose: () => invoke(IPC.library.readWordsChoose),
    readWords: (fromPage, toPage) => invoke(IPC.library.readWords, fromPage, toPage),
    stopReadingWords: () => invoke(IPC.library.stopReadingWords),
    onReadWordsProgress: (listener) => on(IPC.library.readWordsProgress, listener),
    newQrSlide: (text, options) => invoke(IPC.library.newQrSlide, text, options),
    qrChoices: () => invoke(IPC.library.qrChoices),
    pickQrLogo: () => invoke(IPC.library.pickQrLogo),
    keepQrLogo: (name, png) => invoke(IPC.library.keepQrLogo, name, png),
    setQrChoices: (change) => invoke(IPC.library.setQrChoices, change),
    downloadQr: (text, options) => invoke(IPC.library.downloadQr, text, options),
    restoreRevision: (revisionId) => invoke(IPC.library.restoreRevision, revisionId),
    legacyPresentations: () => invoke(IPC.library.legacyPresentations),
    getPresentation: (id) => invoke(IPC.library.getPresentation, id),
    slidesForEdit: (presentationId, source) => invoke(IPC.library.slidesForEdit, presentationId, source),
    linkPdfPage: (presentationId, doc, stamp, slideId, pictureId, preparedId) =>
      invoke(IPC.library.linkPdfPage, presentationId, doc, stamp, slideId, pictureId, preparedId),
    pdfPageSources: () => invoke(IPC.library.pdfPageSources),
    insertPdfPages: (presentationId, stamp, sourceId) =>
      invoke(IPC.library.insertPdfPages, presentationId, stamp, sourceId),
    insertPdfFile: (presentationId, stamp) => invoke(IPC.library.insertPdfFile, presentationId, stamp),
    cancelPdfInsertion: (presentationId, stamp) =>
      invoke(IPC.library.cancelPdfInsertion, presentationId, stamp),
    exportPdf: (presentationId, doc, stamp, pages) =>
      invoke(IPC.library.exportPdf, presentationId, doc, stamp, pages),
    printWords: (presentationId) => invoke(IPC.library.printWords, presentationId),
    saveWordsPdf: (presentationId) => invoke(IPC.library.saveWordsPdf, presentationId),
    extractPdfPages: (presentationId, doc, stamp, pages) =>
      invoke(IPC.library.extractPdfPages, presentationId, doc, stamp, pages),
    showExtractedPdf: (id, visible) => invoke(IPC.library.showExtractedPdf, id, visible),
    showExtractedPdfCopy: (id, visible) => invoke(IPC.library.showExtractedPdfCopy, id, visible),
    pdfWorkAllowed: () => invoke(IPC.library.pdfWorkAllowed),
    saveSlides: (presentationId, doc, stamp, force = false) =>
      invoke(IPC.library.saveSlides, presentationId, doc, stamp, force),
    getDefaultTransition: () => invoke(IPC.library.getDefaultTransition),
    extras: () => invoke(IPC.library.extras),
    setExtras: (on) => invoke(IPC.library.setExtras, on),
    onExtrasChanged: (listener) =>
      on(IPC.library.extrasChanged, ({ on: shown }) => {
        listener(shown);
      }),
    setDefaultTransition: (transition) => invoke(IPC.library.setDefaultTransition, transition),
    onChanged: (listener) =>
      on(IPC.library.changed, ({ what, ids }) => {
        listener(what, ids);
      }),
    importPaths: (paths, options) => invoke(IPC.library.importPaths, paths, options),
    cancelImport: (runId) => invoke(IPC.library.cancelImport, runId),
    onImportProgress: (listener) => on(IPC.library.importProgress, listener),
    onAutomaticImportNotice: (listener) => on(IPC.library.automaticImportNotice, listener),
    takeAutomaticImportNotices: () => invoke(IPC.library.takeAutomaticImportNotices),
    listImportRuns: () => invoke(IPC.library.listImportRuns),
    getImportReport: (runId) => invoke(IPC.library.getImportReport, runId),
    pickImportPaths: (kind) => invoke(IPC.library.pickImportPaths, kind),
    relinkMedia: (mediaIds) => invoke(IPC.library.relinkMedia, mediaIds),
    setArrangement: (presentationId, arrangementId) =>
      invoke(IPC.library.setArrangement, presentationId, arrangementId),
    removePresentations: (ids) => invoke(IPC.library.removePresentations, ids),
    restorePresentations: (ids) => invoke(IPC.library.restorePresentations, ids),
    presentationUsage: (ids) => invoke(IPC.library.presentationUsage, ids),
    renamePresentation: (id, name) => invoke(IPC.library.renamePresentation, id, name),
    revealPresentation: (id) => invoke(IPC.library.revealPresentation, id),
  },
  kirtans: {
    exportBundle: (request) => invoke(IPC.kirtans.exportBundle, request),
    tracks: (presentationId) => invoke(IPC.kirtans.tracks, presentationId),
    saveTracks: (presentationId, edits) => invoke(IPC.kirtans.saveTracks, presentationId, edits),
    setDetails: (presentationId, details) => invoke(IPC.kirtans.setDetails, presentationId, details),
    makeTransliteration: (presentationId, style, manual) =>
      invoke(IPC.kirtans.makeTransliteration, presentationId, style, manual),
    getTranslitStyle: () => invoke(IPC.kirtans.getTranslitStyle),
    categories: () => invoke(IPC.kirtans.categories),
    addCategory: (name) => invoke(IPC.kirtans.addCategory, name),
    setTranslitStyle: (style) => invoke(IPC.kirtans.setTranslitStyle, style),
  },
  playlists: {
    tree: () => invoke(IPC.playlists.tree),
    items: (playlistId) => invoke(IPC.playlists.items, playlistId),
    firstSlides: (presentationIds) => invoke(IPC.playlists.firstSlides, presentationIds),
    today: () => invoke(IPC.playlists.today),
    opened: (playlistId) => invoke(IPC.playlists.opened, playlistId),
    create: (name, parentId, isFolder) => invoke(IPC.playlists.create, name, parentId, isFolder),
    rename: (playlistId, name) => invoke(IPC.playlists.rename, playlistId, name),
    remove: (ids) => invoke(IPC.playlists.remove, ids),
    restore: (ids) => invoke(IPC.playlists.restore, ids),
    addItems: (playlistId, at, items) => invoke(IPC.playlists.addItems, playlistId, at, items),
    addToFolder: (folderId, items) => invoke(IPC.playlists.addToFolder, folderId, items),
    moveItems: (playlistId, ids, to) => invoke(IPC.playlists.moveItems, playlistId, ids, to),
    removeItems: (ids) => invoke(IPC.playlists.removeItems, ids),
    restoreItems: (ids) => invoke(IPC.playlists.restoreItems, ids),
    fillPlaceholder: (itemId, presentationId) =>
      invoke(IPC.playlists.fillPlaceholder, itemId, presentationId),
    setItemOrder: (itemId, order) => invoke(IPC.playlists.setItemOrder, itemId, order),
    renameHeader: (itemId, label) => invoke(IPC.playlists.renameHeader, itemId, label),
    templates: () => invoke(IPC.playlists.templates),
    saveAsTemplate: (playlistId, request) => invoke(IPC.playlists.saveAsTemplate, playlistId, request),
    newFromTemplate: (templateId, name, parentId) =>
      invoke(IPC.playlists.newFromTemplate, templateId, name, parentId),
    addSlot: (playlistId, at, slot) => invoke(IPC.playlists.addSlot, playlistId, at, slot),
    editSlot: (itemId, slot) => invoke(IPC.playlists.editSlot, itemId, slot),
    setTimers: (itemId, cues) => invoke(IPC.playlists.setTimers, itemId, cues),
    setWhenEnds: (itemId, whenEnds) => invoke(IPC.playlists.setWhenEnds, itemId, whenEnds),
    setPlayOptions: (playlistId, options) => invoke(IPC.playlists.setPlayOptions, playlistId, options),
    importM3u: (audio, targetId) => invoke(IPC.playlists.importM3u, audio, targetId),
    exportM3u: (playlistId, audio) => invoke(IPC.playlists.exportM3u, playlistId, audio),
    copyRunningOrder: (playlistId) => invoke(IPC.playlists.copyRunningOrder, playlistId),
    printRunningOrder: (playlistId) => invoke(IPC.playlists.printRunningOrder, playlistId),
    saveRunningOrderPdf: (playlistId) => invoke(IPC.playlists.saveRunningOrderPdf, playlistId),

    duplicate: (playlistId) => invoke(IPC.playlists.duplicate, playlistId),
    splitItem: (itemId, rest, alone, at) => invoke(IPC.playlists.splitItem, itemId, rest, alone, at),
    undoSplit: (itemId, order, madeId) => invoke(IPC.playlists.undoSplit, itemId, order, madeId),
    smartViews: () => invoke(IPC.playlists.smartViews),
    createSmart: () => invoke(IPC.playlists.createSmart),
    createSmartFrom: (paths) => invoke(IPC.playlists.createSmartFrom, paths),
    removeMissing: (playlistId) => invoke(IPC.playlists.removeMissing, playlistId),
    createRepeat: (parentId) => invoke(IPC.playlists.createRepeat, parentId),
    setRepeat: (playlistId, settings) => invoke(IPC.playlists.setRepeat, playlistId, settings),
    share: (playlistId, on) => invoke(IPC.playlists.share, playlistId, on),
    onChanged: (listener) =>
      on(IPC.playlists.changed, () => {
        listener();
      }),
    onSmartChanged: (listener) => on(IPC.playlists.smartChanged, listener),
  },
  appearance: {
    view: () => invoke(IPC.appearance.view),
    choose: (choice) => invoke(IPC.appearance.choose, choice),
    make: (fields) => invoke(IPC.appearance.make, fields),
    remove: (id) => invoke(IPC.appearance.remove, id),
    setMotion: (motion) => invoke(IPC.appearance.setMotion, motion),
    setLayout: (layout) => invoke(IPC.appearance.setLayout, layout),
    setMoving: (on) => invoke(IPC.appearance.setMoving, on),
    setFavourite: (id, on) => invoke(IPC.appearance.setFavourite, id, on),
    onOpen: (listener) =>
      on(IPC.appearance.open, () => {
        listener();
      }),
    onChanged: (listener) =>
      on(IPC.appearance.changed, () => {
        listener();
      }),
  },
  tools: {
    onCalendar: (listener) => on(IPC.tools.openCalendar, () => listener()),
    onMessageChanged: (listener) => on(IPC.tools.messageChanged, listener),
    open: (kind, edit) => invoke(IPC.tools.open, kind, edit),
    command: (command) => invoke(IPC.tools.command, command, engineSeen.current),
    close: () => invoke(IPC.tools.close),
  },
  messages: {
    list: () => invoke(IPC.messages.list),
    create: (template) => invoke(IPC.messages.create, template),
    update: (templateId, template) => invoke(IPC.messages.update, templateId, template),
    remove: (templateId) => invoke(IPC.messages.remove, templateId),
    restore: (template) => invoke(IPC.messages.restore, template),
  },
  timers: {
    create: (fields) => invoke(IPC.timers.create, fields),
    update: (timerId, fields) => invoke(IPC.timers.update, timerId, fields),
    remove: (timerId) => invoke(IPC.timers.remove, timerId),
    startCountdown: (time) => invoke(IPC.timers.startCountdown, time),
  },
  media: {
    proxyStatus: (id, retry = false) => invoke(IPC.media.proxyStatus, id, retry),
    stopProxy: (id) => invoke(IPC.media.stopProxy, id),
    clipExport: (request) => invoke(IPC.media.clipExport, request),
    clipExports: () => invoke(IPC.media.clipExports),
    stopClipExport: (id) => invoke(IPC.media.stopClipExport, id),
    showClipExport: (id) => invoke(IPC.media.showClipExport, id),
    combineVideos: (request) => invoke(IPC.media.combineVideos, request),
    combineList: () => invoke(IPC.media.combineList),
    stopCombine: (id) => invoke(IPC.media.stopCombine, id),
    videoAnalysis: (mediaId, audioStream = 0, retry = false) =>
      invoke(IPC.media.videoAnalysis, mediaId, audioStream, retry),
    saveStill: (mediaId, jpeg) => invoke(IPC.media.saveStill, mediaId, jpeg),
    convert: (mediaIds) => invoke(IPC.media.convert, mediaIds),
    retryConversion: (jobId) => invoke(IPC.media.retryConversion, jobId),
    cancelLinkConversion: (jobId) => invoke(IPC.media.cancelLinkConversion, jobId),
    cancelConversion: (jobId) => invoke(IPC.media.cancelConversion, jobId),
    conversions: () => invoke(IPC.media.conversions),
    onConversions: (listener) => on(IPC.media.conversionsChanged, listener),
    playsHevc: () => invoke(IPC.media.playsHevc),
    onPlaysHevc: (listener) => on(IPC.media.playsHevcChanged, listener),
    undoConversion: (conversionId) => invoke(IPC.media.undoConversion, conversionId),
    keyframe: (mediaId, startMs) => invoke(IPC.media.keyframe, mediaId, startMs),
    saveTrim: (request) => invoke(IPC.media.saveTrim, request),
    rowTrim: (itemId) => invoke(IPC.media.rowTrim, itemId),
    applyRowTrim: (itemId, request) => invoke(IPC.media.applyRowTrim, itemId, request),
    resetRowTrim: (itemId, mediaId) => invoke(IPC.media.resetRowTrim, itemId, mediaId),
    stopRowTrim: (itemId, mediaId) => invoke(IPC.media.stopRowTrim, itemId, mediaId),
    undoRowTrim: (itemId, undoId) => invoke(IPC.media.undoRowTrim, itemId, undoId),
    preparingTrims: () => invoke(IPC.media.preparingTrims),
    onPreparingTrims: (listener) => on(IPC.media.preparingTrimsChanged, listener),
    trimStatuses: () => invoke(IPC.media.trimStatuses),
    onTrimStatuses: (listener) => on(IPC.media.trimStatusesChanged, listener),
    exportFile: (mediaId) => invoke(IPC.media.exportFile, mediaId),
    saves: () => invoke(IPC.media.saves),
    onSaves: (listener) => on(IPC.media.savesChanged, listener),
    stopSave: (jobId) => invoke(IPC.media.stopSave, jobId),
    showSave: (jobId) => invoke(IPC.media.showSave, jobId),
    look: (mediaId) => invoke(IPC.media.look, mediaId),
    looks: () => invoke(IPC.media.looks),
    setLook: (mediaId, look) => invoke(IPC.media.setLook, mediaId, look),
    keepLiveZoom: () => invoke(IPC.media.keepLiveZoom),
    photo: (mediaId) => invoke(IPC.media.photo, mediaId),
    savePicture: (mediaId, name, onSlide) =>
      onSlide === undefined
        ? invoke(IPC.media.savePicture, mediaId, name)
        : invoke(IPC.media.savePicture, mediaId, name, onSlide),
    onLooks: (listener) => on(IPC.media.looksChanged, listener),
    usage: (mediaIds) => invoke(IPC.media.usage, mediaIds),
    remove: (mediaIds) => invoke(IPC.media.remove, mediaIds),
    restore: (mediaIds) => invoke(IPC.media.restore, mediaIds),
    rename: (mediaId, name) => invoke(IPC.media.rename, mediaId, name),
    reveal: (mediaId) => invoke(IPC.media.reveal, mediaId),
    reportLength: (mediaId, durationMs) => invoke(IPC.media.reportLength, mediaId, durationMs),
    noPicture: (mediaId, startedAt) => invoke(IPC.media.noPicture, mediaId, startedAt),
    cannotPlay: (mediaId, startedAt, code, words) =>
      invoke(IPC.media.cannotPlay, mediaId, startedAt, code, words),
    served: (mediaId) => invoke(IPC.media.served, mediaId),
    notOnScreens: () => invoke(IPC.media.notOnScreens),
    playsHere: (mediaId, startedAt) => invoke(IPC.media.playsHere, mediaId, startedAt),
    starting: (mediaId, startedAt) => invoke(IPC.media.noFrameYet, mediaId, startedAt),
    onNotOnScreens: (listener) => on(IPC.media.notOnScreensChanged, listener),
    markers: (mediaId) => invoke(IPC.media.markers, mediaId),
    details: (mediaId) => invoke(IPC.media.details, mediaId),
    copyDetails: (text) => invoke(IPC.media.copyDetails, text),
    resumePoint: (mediaId) => invoke(IPC.media.resumePoint, mediaId),
    snapshot: (playing) => invoke(IPC.media.snapshot, playing),
    videoEdit: (mediaId) => invoke(IPC.media.videoEdit, mediaId),
    setVideoEdit: (request) => invoke(IPC.media.setVideoEdit, request),
    onVideoEdit: (listener) => on(IPC.media.videoEditChanged, listener),
    playback: (mediaId) => invoke(IPC.media.playback, mediaId),
    setPlayback: (mediaId, settings) => invoke(IPC.media.setPlayback, mediaId, settings),
    setMarkers: (mediaId, markers) => invoke(IPC.media.setMarkers, mediaId, markers),
  },
  sound: {
    view: () => invoke(IPC.sound.view),
    file: (mediaId) => invoke(IPC.sound.file, mediaId),
    setStepsAside: (on) => invoke(IPC.sound.setStepsAside, on),
    setLevel: (kind, level) => invoke(IPC.sound.setLevel, kind, level),
    setMuted: (kind, muted) => invoke(IPC.sound.setMuted, kind, muted),
    setEven: (mediaId, on) => invoke(IPC.sound.setEven, mediaId, on),
    trimEdges: (mediaId) => invoke(IPC.sound.trimEdges, mediaId),
    onChanged: (listener) => on(IPC.sound.changed, listener),
  },
  audio: {
    getOutput: () => invoke(IPC.audio.getOutput),
    setOutput: (device) => invoke(IPC.audio.setOutput, device),
    onStatus: (listener) => on(IPC.audio.status, listener),
    reportDevices: (devices, state) => invoke(IPC.audio.reportDevices, devices, state),
    onChosen: (listener) =>
      on(IPC.audio.chosen, (payload) => {
        listener(payload.device);
      }),
    onTestTone: (listener) =>
      on(IPC.audio.testTone, (payload) => {
        listener(payload.deviceId);
      }),
    tryAgain: () => invoke(IPC.audio.tryAgain),
  },
  wifiJoin: {
    read: () => invoke(IPC.wifiJoin.read),
    save: (details) => invoke(IPC.wifiJoin.save, details),
    forget: () => invoke(IPC.wifiJoin.forget),
  },
  network: {
    status: () => invoke(IPC.network.status),
    onChanged: (listener) => on(IPC.network.changed, listener),
    setOn: (on) => invoke(IPC.network.setOn, on),
    setPort: (port) => invoke(IPC.network.setPort, port),
    startPairing: (kind, name) => invoke(IPC.network.startPairing, kind, name),
    cancelPairing: () => invoke(IPC.network.cancelPairing),
    renameDevice: (deviceId, name) => invoke(IPC.network.renameDevice, deviceId, name),
    revokeDevice: (deviceId) => invoke(IPC.network.revokeDevice, deviceId),
    setAddFiles: (on) => invoke(IPC.network.setAddFiles, on),
  },
  nodes: {
    status: () => invoke(IPC.nodes.status),
    onChanged: (listener) => on(IPC.nodes.changed, listener),
    onThumbs: (listener) => on(IPC.nodes.thumbs, listener),
    startPairing: () => invoke(IPC.nodes.startPairing),
    cancelPairing: () => invoke(IPC.nodes.cancelPairing),
    rename: (nodeId, name) => invoke(IPC.nodes.rename, nodeId, name),
    remove: (nodeId) => invoke(IPC.nodes.remove, nodeId),
    newIdentity: () => invoke(IPC.nodes.newIdentity),
    everything: (nodeId, on) => invoke(IPC.nodes.everything, nodeId, on),
    setController: (nodeId, on) => invoke(IPC.nodes.setController, nodeId, on),
    setControllerAreas: (nodeId, areas) => invoke(IPC.nodes.setControllerAreas, nodeId, areas),
    reload: (nodeId, screenId) => invoke(IPC.nodes.reload, nodeId, screenId),
    identify: (nodeId, displayId) => invoke(IPC.nodes.identify, nodeId, displayId),
    watch: (watching) => invoke(IPC.nodes.watch, watching),
  },
  node: {
    view: () => invoke(IPC.node.view),
    action: (request) => invoke(IPC.node.action, request),
    onChanged: (listener) => on(IPC.node.changed, listener),
    pair: (address, code) => invoke(IPC.node.pair, address, code),
    unpair: () => invoke(IPC.node.unpair),
    useAsMain: () => invoke(IPC.node.useAsMain),
    identify: () => invoke(IPC.node.identify),
    updateCheck: () => invoke(IPC.node.updateCheck),
    updateDownload: () => invoke(IPC.node.updateDownload),
    updateInstall: () => invoke(IPC.node.updateInstall),
    updateShowFile: () => invoke(IPC.node.updateShowFile),
  },
  chat: {
    view: () => invoke(IPC.chat.view),
    onChanged: (listener) => on(IPC.chat.changed, listener),
    send: (text) => invoke(IPC.chat.send, text),
    delete: (messageId) => invoke(IPC.chat.delete, messageId),
    openLogs: () => invoke(IPC.chat.openLogs),
    clear: () => invoke(IPC.chat.clear),
    remove: (personId) => invoke(IPC.chat.remove, personId),
    removeChatPhones: () => invoke(IPC.chat.removeChatPhones),
    invite: () => invoke(IPC.chat.invite),
    endInvite: () => invoke(IPC.chat.endInvite),
  },
  stream: {
    status: () => invoke(IPC.stream.status),
    onChanged: (listener) => on(IPC.stream.changed, listener),
    setLayout: (layout) => invoke(IPC.stream.setLayout, layout),
    watchPreview: (watch) => invoke(IPC.stream.watchPreview, watch),
    profiles: () => invoke(IPC.stream.profiles),
    saveProfile: (id, input) => invoke(IPC.stream.saveProfile, id, input),
    setInputs: (camera, sound) => invoke(IPC.stream.setInputs, camera, sound),
    removeProfile: (id) => invoke(IPC.stream.removeProfile, id),
    useProfile: (id) => invoke(IPC.stream.useProfile, id),
    setKey: (id, key, place) => invoke(IPC.stream.setKey, id, key, place),
    removeKey: (id, place) => invoke(IPC.stream.removeKey, id, place),
    goLive: (confirm) => invoke(IPC.stream.goLive, confirm),
    end: (confirm) => invoke(IPC.stream.end, confirm),
    stopWaiting: () => invoke(IPC.stream.stopWaiting),
    startRecording: () => invoke(IPC.stream.startRecording),
    startSoundRecording: () => invoke(IPC.stream.startSoundRecording),
    stopRecording: () => invoke(IPC.stream.stopRecording),
    pickFolder: () => invoke(IPC.stream.pickFolder),
    dismissResume: () => invoke(IPC.stream.dismissResume),
    tryAgain: () => invoke(IPC.stream.tryAgain),
    videoOut: () => invoke(IPC.stream.videoOut),
    setVideoOut: (settings) => invoke(IPC.stream.setVideoOut, settings),
    onVideoOut: (listener) => on(IPC.stream.videoOutChanged, listener),
    page: {
      context: () => invoke(IPC.stream.pageContext),
      onContext: (listener) => on(IPC.stream.context, listener),
      reportInputs: (inputs) => invoke(IPC.stream.pageInputs, inputs),
      reportFrames: (grid) => invoke(IPC.stream.pageFrames, grid),
      reportWarmUp: (word) => invoke(IPC.stream.pageWarmUp, word),
      testSound: () => invoke(IPC.stream.pageTestSound),
    },
  },
  youtube: {
    status: () => invoke(IPC.youtube.status),
    onChanged: (listener) => on(IPC.youtube.changed, listener),
    setClient: (clientId, clientSecret) => invoke(IPC.youtube.setClient, clientId, clientSecret),
    removeClient: () => invoke(IPC.youtube.removeClient),
    signIn: () => invoke(IPC.youtube.signIn),
    cancelSignIn: () => invoke(IPC.youtube.cancelSignIn),
    signOut: () => invoke(IPC.youtube.signOut),
    upcoming: () => invoke(IPC.youtube.upcoming),
    schedule: (input) => invoke(IPC.youtube.schedule, input),
    useBroadcast: (profileId, broadcastId) => invoke(IPC.youtube.useBroadcast, profileId, broadcastId),
    endBroadcast: (profileId) => invoke(IPC.youtube.endBroadcast, profileId),
  },
  videoInputs: {
    list: () => invoke(IPC.videoInputs.list),
    onChanged: (listener) => on(IPC.videoInputs.changed, listener),
    add: (fields) => invoke(IPC.videoInputs.add, fields),
    update: (id, fields) => invoke(IPC.videoInputs.update, id, fields),
    remove: (id) => invoke(IPC.videoInputs.remove, id),
    choose: (id) => invoke(IPC.videoInputs.choose, id),
    access: () => invoke(IPC.videoInputs.access),
    askAccess: () => invoke(IPC.videoInputs.askAccess),
    openSettings: () => invoke(IPC.videoInputs.openSettings),
    report: (report) => invoke(IPC.videoInputs.report, report),
    status: () => invoke(IPC.videoInputs.status),
    onStatus: (listener) => on(IPC.videoInputs.statusChanged, listener),
    cameras: (names) => invoke(IPC.videoInputs.cameras, names),
  },
  wirelessCameras: {
    status: () => invoke(IPC.wirelessCameras.status),
    onChanged: (listener) => on(IPC.wirelessCameras.changed, listener),
    readConfig: () => invoke(IPC.wirelessCameras.readConfig),
    configure: (origin) => invoke(IPC.wirelessCameras.configure, origin),
    setOn: (on) => invoke(IPC.wirelessCameras.setOn, on),
    forget: () => invoke(IPC.wirelessCameras.forget),
    create: (name, fit) => invoke(IPC.wirelessCameras.create, name, fit),
    pair: (id) => invoke(IPC.wirelessCameras.pair, id),
    cancelPairing: (id) => invoke(IPC.wirelessCameras.cancelPairing, id),
    disconnect: (id) => invoke(IPC.wirelessCameras.disconnect, id),
    attach: (id) => invoke(IPC.wirelessCameras.attach, id),
    signal: (id, wire) => invoke(IPC.wirelessCameras.signal, id, wire),
    playing: (id, on) => invoke(IPC.wirelessCameras.playing, id, on),
    release: (id) => invoke(IPC.wirelessCameras.release, id),
    onReceiver: (listener) => on(IPC.wirelessCameras.receiver, listener),
  },
  pip: {
    place: () => invoke(IPC.pip.place),
    savePlace: (place) => invoke(IPC.pip.savePlace, place),
    layouts: () => invoke(IPC.pip.layouts),
    saveLayout: (layout) => invoke(IPC.pip.saveLayout, layout),
    removeLayout: (layoutId) => invoke(IPC.pip.removeLayout, layoutId),
    chooseLayout: (layoutId) => invoke(IPC.pip.chooseLayout, layoutId),
    openLayoutEditor: (layoutId) => invoke(IPC.pip.openLayoutEditor, layoutId),
    onLayoutsChanged: (listener) => on(IPC.pip.layoutsChanged, listener),
    onEditLayouts: (listener) => on(IPC.pip.editLayouts, listener),
  },
  zoom: {
    open: () => invoke(IPC.zoom.open),
    program: () => invoke(IPC.zoom.program),
    onProgram: (listener) => on(IPC.zoom.programChanged, listener),
  },
  accessList: {
    view: () => invoke(IPC.accessList.view),
    refresh: () => invoke(IPC.accessList.refresh),
    add: (fields) => invoke(IPC.accessList.add, fields),
    approve: (gmail, length, mode) => invoke(IPC.accessList.approve, gmail, length, mode),
    reject: (gmail) => invoke(IPC.accessList.reject, gmail),
    revoke: (gmail) => invoke(IPC.accessList.revoke, gmail),
    regrant: (gmail, length, mode) => invoke(IPC.accessList.regrant, gmail, length, mode),
    changeLength: (gmail, length) => invoke(IPC.accessList.changeLength, gmail, length),
    changeMode: (gmail, mode) => invoke(IPC.accessList.changeMode, gmail, mode),
    note: (gmail, note) => invoke(IPC.accessList.note, gmail, note),
    exportCsv: (gmails) => invoke(IPC.accessList.exportCsv, gmails),
    onChanged: (listener) => on(IPC.accessList.changed, listener),
  },
  setup: {
    state: () => invoke(IPC.setup.state),
    setSeen: () => invoke(IPC.setup.setSeen),
    welcomeSeen: () => invoke(IPC.setup.welcomeSeen),
    identifyDisplays: () => invoke(IPC.setup.identifyDisplays),
    testTone: (device) => invoke(IPC.setup.testTone, device),
    finish: (plan, options) => invoke(IPC.setup.finish, plan, options),
    onOpen: (listener) =>
      on(IPC.setup.open, () => {
        listener();
      }),
  },
  wallpapers: {
    view: () => invoke(IPC.wallpapers.view),
    onChanged: (listener) => on(IPC.wallpapers.changed, listener),
    sortFiles: (paths) => invoke(IPC.wallpapers.sortFiles, paths),
    pickFiles: () => invoke(IPC.wallpapers.pickFiles),
    add: (mediaIds, into) => invoke(IPC.wallpapers.add, mediaIds, into),
    rename: (id, name) => invoke(IPC.wallpapers.rename, id, name),
    setPictures: (id, mediaIds) => invoke(IPC.wallpapers.setPictures, id, mediaIds),
    setTiming: (id, timing) => invoke(IPC.wallpapers.setTiming, id, timing),
    remove: (id) => invoke(IPC.wallpapers.remove, id),
    restore: (id) => invoke(IPC.wallpapers.restore, id),
    choose: (id) => invoke(IPC.wallpapers.choose, id),
    quotePicture: (into, quoteId, png) => invoke(IPC.wallpapers.quotePicture, into, quoteId, png),
  },
  lowerThirds: {
    list: () => invoke(IPC.lowerThirds.list),
    onChanged: (listener) => on(IPC.lowerThirds.changed, listener),
    save: (id, input) => invoke(IPC.lowerThirds.save, id, input),
    remove: (ids) => invoke(IPC.lowerThirds.remove, ids),
    restore: (ids) => invoke(IPC.lowerThirds.restore, ids),
    studio: (open) => invoke(IPC.lowerThirds.studio, open),
    closeStudio: (why) => invoke(IPC.lowerThirds.closeStudio, why),
    show: (id) => invoke(IPC.lowerThirds.show, id),
    hide: () => invoke(IPC.lowerThirds.hide),
    onEdit: (listener) => on(IPC.lowerThirds.edit, listener),
    dirty: (dirty) => invoke(IPC.lowerThirds.dirty, dirty),
    close: () => invoke(IPC.lowerThirds.close),
    onAskClose: (listener) =>
      on(IPC.lowerThirds.askClose, (why) => {
        listener(why === 'practice' || why === 'simple' ? why : null);
      }),
    keepOpen: () => invoke(IPC.lowerThirds.keepOpen),
    watchLive: (on) => invoke(IPC.lowerThirds.watchLive, on),
    onLive: (listener) => on(IPC.lowerThirds.live, listener),
    pickLogo: () => invoke(IPC.lowerThirds.pickLogo),
  },
  slideEditor: {
    open: (presentationId, slideId) => invoke(IPC.slideEditor.open, presentationId, slideId),
    onEdit: (listener) => on(IPC.slideEditor.edit, listener),
    onSourcePrepared: (listener) => on(IPC.slideEditor.sourcePrepared, listener),
    dirty: (dirty) => invoke(IPC.slideEditor.dirty, dirty),
    close: () => invoke(IPC.slideEditor.close),
    onAskClose: (listener) =>
      on(IPC.slideEditor.askClose, () => {
        listener();
      }),
    onSaved: (listener) => on(IPC.slideEditor.edited, listener),
    copy: (copied) => invoke(IPC.slideEditor.copy, copied),
    copied: () => invoke(IPC.slideEditor.copied),
    addPicture: (presentationId, path) => invoke(IPC.slideEditor.addPicture, presentationId, path),
    fontFamilies: () => invoke(IPC.slideEditor.fontFamilies),
    showKey: (key) => invoke(IPC.slideEditor.showKey, key),
    makeSlide: (request) => invoke(IPC.slideEditor.makeSlide, request),
    slidePlace: () => invoke(IPC.slideEditor.slidePlace),
    onSlideMade: (listener) => on(IPC.slideEditor.slideMade, listener),
    translationStatus: (from, to) => invoke(IPC.slideEditor.translationStatus, from, to),
    translationDraft: (request) => invoke(IPC.slideEditor.translationDraft, request),
    translationCancel: () => invoke(IPC.slideEditor.translationCancel),
    streamStatus: () => invoke(IPC.stream.status),
    onStreamChanged: (listener) => on(IPC.stream.changed, listener),
  },
  osc: {
    status: () => invoke(IPC.osc.status),
    configure: (settings) => invoke(IPC.osc.configure, settings),
    onChanged: (listener) => on(IPC.osc.changed, listener),
  },
  midi: {
    get: () => invoke(IPC.midi.get),
    set: (settings) => invoke(IPC.midi.set, settings),
    report: (seen) => invoke(IPC.midi.report, seen),
    onAsk: (listener) => on(IPC.midi.ask, listener),
    onChanged: (listener) => on(IPC.midi.changed, listener),
  },
  calendar: {
    view: () => invoke(IPC.calendar.view),
    onChanged: (listener) => on(IPC.calendar.changed, listener),
    remove: (calendarId) => invoke(IPC.calendar.remove, calendarId),
  },
  shastra: {
    list: () => invoke(IPC.shastra.list),
    tree: (textId) => invoke(IPC.shastra.tree, textId),
    resolve: (reference) => invoke(IPC.shastra.resolve, reference),
    search: (query) => invoke(IPC.shastra.search, query),
    passage: (passageId) => invoke(IPC.shastra.passage, passageId),
    itemPassage: (itemId) => invoke(IPC.shastra.itemPassage, itemId),
    remove: (textId) => invoke(IPC.shastra.remove, textId),
  },
  stageLayouts: {
    list: () => invoke(IPC.stageLayouts.list),
    onChanged: (listener) => on(IPC.stageLayouts.changed, listener),
    save: (layoutId, layout) => invoke(IPC.stageLayouts.save, layoutId, layout),
    remove: (layoutId) => invoke(IPC.stageLayouts.remove, layoutId),
    rename: (layoutId, name) => invoke(IPC.stageLayouts.rename, layoutId, name),
    restore: (layout, at, chosen) => invoke(IPC.stageLayouts.restore, layout, at, chosen),
    choose: (layoutId) => invoke(IPC.stageLayouts.choose, layoutId),
  },
  screens: {
    get: () => invoke(IPC.screens.get),
    onChanged: (listener) => on(IPC.screens.changed, listener),
    createGroup: (name) => invoke(IPC.screens.createGroup, name),
    renameGroup: (groupId, name) => invoke(IPC.screens.renameGroup, groupId, name),
    setGroupRole: (groupId, role) => invoke(IPC.screens.setGroupRole, groupId, role),
    setGroupLanguages: (groupId, languages) => invoke(IPC.screens.setGroupLanguages, groupId, languages),
    deleteGroup: (groupId) => invoke(IPC.screens.deleteGroup, groupId),
    assignDisplay: (groupId, displayId, options) =>
      invoke(IPC.screens.assignDisplay, groupId, displayId, options),
    updateScreen: (screenId, patch, options) => invoke(IPC.screens.updateScreen, screenId, patch, options),
    widePicture: (groupId, overlap) => invoke(IPC.screens.widePicture, groupId, overlap),
    separatePictures: (groupId) => invoke(IPC.screens.separatePictures, groupId),
    adjusting: (screenId, on) => invoke(IPC.screens.adjusting, screenId, on),
    setJob: (displayId, job, options) => invoke(IPC.screens.setJob, displayId, job, options),
    lastSaid: () => invoke(IPC.screens.lastSaid),
    saidClosed: (id) => invoke(IPC.screens.saidClosed, id),
    openStagePreview: () => invoke(IPC.screens.openStagePreview),
    onSaid: (listener) => on(IPC.screens.said, listener),
    removeScreen: (screenId) => invoke(IPC.screens.removeScreen, screenId),
    assignNodeDisplay: (groupId, nodeId, displayId) =>
      invoke(IPC.screens.assignNodeDisplay, groupId, nodeId, displayId),
    identify: () => invoke(IPC.screens.identify),
    uncoverOperator: () => invoke(IPC.screens.uncoverOperator),
    tryAgain: (screenId) => invoke(IPC.screens.tryAgain, screenId),
    pending: () => invoke(IPC.screens.pending),
    onPending: (listener) => on(IPC.screens.pendingChanged, listener),
    keep: () => invoke(IPC.screens.keep),
    goBack: () => invoke(IPC.screens.goBack),
  },
  screenSwitches: {
    get: () => invoke(IPC.screenSwitches.get),
    onChanged: (listener) => on(IPC.screenSwitches.changed, listener),
    turn: (which, isOn) => invoke(IPC.screenSwitches.turn, which, isOn),
    asking: (which) => invoke(IPC.screenSwitches.asking, which),
    onCovered: (listener) =>
      on(IPC.screenSwitches.covered, ({ covered }) => {
        listener(covered);
      }),
    onAnswered: (listener) =>
      on(IPC.screenSwitches.answered, ({ yes }) => {
        listener(yes);
      }),
  },
  output: {
    getContext: () => invoke(IPC.output.getContext),
    onContext: (listener) => on(IPC.output.context, listener),
    onIdentify: (listener) => on(IPC.output.identify, listener),
    report: (report) => invoke(IPC.output.report, report),
    onMediaReady: (listener) =>
      on(IPC.output.mediaReady, ({ mediaId, kind }) => {
        if (kind === undefined) listener(mediaId);
        else listener(mediaId, kind);
      }),
    onGpuRestarted: (listener) =>
      on(IPC.output.gpuRestarted, () => {
        listener();
      }),
    getPointed: () => invoke(IPC.output.getPointed),
    onPointed: (listener) =>
      on(IPC.output.pointed, ({ clip }) => {
        listener(clip);
      }),
    onTestThrow: (listener) =>
      on(IPC.output.testThrow, () => {
        listener();
      }),
    onTestThrowWhile: (listener) =>
      on(IPC.output.testThrowWhile, ({ mediaId }) => {
        listener(mediaId);
      }),
    onTestClock: (listener) =>
      on(IPC.output.testClock, ({ at }) => {
        listener(at);
      }),
    onKeepQuestion: (listener) => on(IPC.output.keepQuestion, listener),
    keepAnswer: (keep) => invoke(IPC.output.keepAnswer, keep),
    onSwitchQuestion: (listener) =>
      on(IPC.output.switchQuestion, ({ which }) => {
        listener(which);
      }),
    switchAnswer: (yes) => invoke(IPC.output.switchAnswer, yes),
  },
  pdfExport: {
    capture: (id, index) => invoke(IPC.pdfExport.capture, id, index),
    job: () => invoke(IPC.pdfExport.job),
    print: (id, index) => invoke(IPC.pdfExport.print, id, index),
    normalized: (id, index, pages) => invoke(IPC.pdfExport.normalized, id, index, pages),
    done: (done) => invoke(IPC.pdfExport.done, done),
    asset: (kind, name) => invoke(IPC.pdfExport.asset, kind, name),
  },
  pictures: {
    job: () => invoke(IPC.pictures.job),
    page: (page) => invoke(IPC.pictures.page, page),
    done: (done) => invoke(IPC.pictures.done, done),
    asset: (kind, name) => invoke(IPC.pictures.asset, kind, name),
  },
  displayCopies: {
    next: () => invoke(IPC.displayCopies.next),
    made: (key, bytes) => invoke(IPC.displayCopies.made, key, bytes),
  },
  sharpen: {
    next: () => invoke(IPC.sharpen.next),
    made: (key, bytes) => invoke(IPC.sharpen.made, key, bytes),
  },
  access: {
    view: () => invoke(IPC.access.view),
    onChanged: (listener) => on(IPC.access.changed, listener),
    request: (gmail, name) => invoke(IPC.access.request, gmail, name),
    status: () => invoke(IPC.access.status),
    redeem: (gmail, token) => invoke(IPC.access.redeem, gmail, token),
    retry: () => invoke(IPC.access.retry),
    quit: () => invoke(IPC.access.quit),
  },
  ready: {
    check: (openPlaylistId) => invoke(IPC.ready.check, openPlaylistId),
  },
  quickBar: {
    view: () => invoke(IPC.quickBar.view),
    set: (pins) => invoke(IPC.quickBar.set, pins),
    onChanged: (listener) => on(IPC.quickBar.changed, listener),
  },
};

// Each page gets only its own groups of the bridge (Sessions 31–36, ARCH-7; page-groups.ts), known by its address.
const here = (globalThis as { location?: { href: string } }).location?.href ?? '';
contextBridge.exposeInMainWorld('drashti', bridgeFor(bridge, pageOf(here)));
// The stream's pages, its picture and its sound, are never given a screen, a window, a tab or the computer's sound
// asked as a device (S28, capture-guard.ts): the guard is set in each page's own world before its scripts run.
if (pageOf(here) === 'stream' || pageOf(here) === 'stream-sound')
  contextBridge.executeInMainWorld({ func: refuseCapturesAsDevices });

/*
 * Drashti's own windows draw in their appearance from the start (Sessions 39–40): asked for at once, and set on
 * <html> the moment the page's parser makes it (a preload runs before there is one), before anything is drawn,
 * so no frame shows another colour; then every change, at once. The audience screens, the stream's page and
 * the stage display never take one (body.output keeps its own colours).
 */
const OWN_WINDOWS: readonly (string | null)[] = [
  'index',
  'gallery',
  'node',
  'lock',
  'access-list',
  // The Lower Thirds studio (Session 55, Part 16).
  'lower-thirds',
  'tools',
  // The slide editor's window (Session 55, Part 17a).
  'slide-editor',
  // Picture in Picture's own window (alpha.28 P8).
  'pip',
];
/** The page's document and MutationObserver, as far as this needs them (the preload has no DOM types). */
const dom = globalThis as unknown as {
  document: {
    documentElement: AppearanceRoot | null;
    getAnimations(): {
      transitionProperty?: string;
      animationName?: string;
      playState?: string;
      pending?: boolean;
      currentTime?: unknown;
      cancel(): void;
    }[];
  };
  MutationObserver: new (seen: () => void) => {
    observe(target: unknown, options: { childList: boolean }): void;
    disconnect(): void;
  };
};
// How Main tells this page to draw (alpha.29, sc-plow; performance-mode.ts): every page's <html>, the moment it is made.
// Nothing at all where Main gave no word (a page it did not make, a test).
const performanceArgv = typeof process === 'undefined' ? [] : process.argv;
if (performanceModeFrom(performanceArgv) !== null) {
  const mark = () => {
    const root = dom.document.documentElement;
    if (root) markPerformanceMode(root, performanceArgv);
    return root !== null;
  };
  if (!mark()) {
    const made = new dom.MutationObserver(() => {
      if (mark()) made.disconnect();
    });
    made.observe(dom.document, { childList: true });
  }
}
// The opening's warm first frame (alpha.28, opening-start.ts): the operator window's <html>, the moment it is made.
if (pageOf(here) === 'index') {
  // A sandboxed preload's own `process` (its wrapper's), whose argv carries the window's additionalArguments.
  const argv = typeof process === 'undefined' ? [] : process.argv;
  const mark = () => {
    const root = dom.document.documentElement;
    if (root) markOpeningStart(root as unknown as OpeningStartRoot, argv);
    return root !== null;
  };
  if (!mark()) {
    const made = new dom.MutationObserver(() => {
      if (mark()) made.disconnect();
    });
    made.observe(dom.document, { childList: true });
  }
}
if (OWN_WINDOWS.includes(pageOf(here))) {
  let now: AppearanceNow | null = null;
  try {
    now = ipcRenderer.sendSync(IPC.appearance.now) as AppearanceNow | null;
  } catch {
    // Unanswered: the page draws in app.css's own tokens (Black's) until the next change.
  }
  const draw = (next: AppearanceNow) => {
    const root = dom.document.documentElement;
    if (root) drawAppearance(root, next);
  };
  if (now) {
    const first = now;
    if (dom.document.documentElement) draw(first);
    else {
      const made = new dom.MutationObserver(() => {
        if (!dom.document.documentElement) return;
        made.disconnect();
        draw(first);
      });
      made.observe(dom.document, { childList: true });
    }
  }
  // Appearance changes never capture the document or defer their draw. Only the existing decorative band sweep
  // needs the show-quiet guard; it changes no words and uses no snapshot.
  let showChangedAt = 0;
  ipcRenderer.on(IPC.engine.message, () => {
    showChangedAt = Date.now();
  });
  let drawn = now;
  ipcRenderer.on(IPC.appearance.changed, (_event, next: AppearanceNow) => {
    const sweep = bandSweeps({
      looksOtherwise:
        drawn !== null && (drawn.id !== next.id || drawn.base !== next.base || drawn.depth !== next.depth),
      motion: next.motion,
      chip: next.chip,
      quiet: Date.now() - showChangedAt > 800,
      reduced:
        (globalThis as unknown as { matchMedia?: (q: string) => { matches: boolean } }).matchMedia?.(
          '(prefers-reduced-motion: reduce)',
        ).matches === true,
    });
    drawn = next;
    draw(next);
    // The band sweep's turn goes with the new look, before the flush below: the page restyles once per change. Written
    // after it, it restyled the whole operator page a second time (53–58 ms on the dev Mac; the D-02 freeze, 16 Dec).
    // The loop below leaves the sweep's CSS animations alone: it ends transitions and seeks only live-surface-drift.
    if (sweep) {
      const root = dom.document.documentElement;
      if (root) root.dataset['bandSweep'] = root.dataset['bandSweep'] === 'a' ? 'b' : 'a';
    }
    // getAnimations flushes styles, not pixels. End CSS transitions in this same task so old word colours never
    // interpolate over a newly drawn palette. Script effects (the live Help '?') and decorative loops stay separate.
    for (const animation of dom.document.getAnimations()) {
      if (typeof animation.transitionProperty === 'string') animation.cancel();
      // Hidden (alpha.27 P1): a live surface's CSS pause waits for a drawn frame, and a natively hidden window may
      // draw none. A seek to its own time completes a pending pause at once (Web Animations, set the current time), so
      // each clock holds from the hide. Show plays them on as before: a seek leaves animation-play-state in charge.
      else if (
        next.windowVisible === false &&
        animation.animationName === 'live-surface-drift' &&
        animation.playState === 'paused' &&
        animation.pending === true
      ) {
        const at = animation.currentTime;
        // A seek Web Animations refuses (a TypeError: an unresolved time where one is resolved) ends that seek alone:
        // that clock's pause commits at its next drawn frame, as before P1, and every other clock, the transitions
        // and the band sweep go on (U16, the hardening note on bbee4a848).
        try {
          animation.currentTime = at;
        } catch {
          // Nothing more to do for that clock.
        }
      }
    }
  });
}
