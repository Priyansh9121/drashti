import { create } from 'zustand';
import type { TaskProgress } from '../../../shared/help/app-info';
import type { CommandResult, EngineCommand } from '../../../shared/engine/commands';
import type { LiveCursor, PlaylistCursor } from '../../../shared/engine/state';
import { getCurrentEngineState } from '../engine/engine-store';
import { seen, within } from '../engine/in-turn';
import { requestRemoval } from '../library/import/import-store';
import { undoRemoval } from '../library/undo/undo';
import { openLibrary, selectPresentation, useLibrary } from '../library/list/library-store';
import { playOrder } from '../../../shared/playlists/order';
import type { OperatorAction } from '../../../shared/controls/keymap';
import { SIMPLE_IDLE } from '../../../shared/controls/keymap';
import { videoCueReady } from '../../../shared/video-and-sound/video-cue';
import { usePractice } from '../practice/practice-store';
import { useMode } from './top-bar/mode-store';
import { showKeysSheet } from './keys/keys-sheet-store';
import { answered, useNotice } from './notices/notice-store';
// logo-store uses dispatch from here; both only call each other when an action runs.
import { toggleSwitch, turnOnIfOff } from './top-bar/screen-switches-store';

export { useNotice };

/** A long task's progress (a backup copying the media), or null. */
export const useTaskProgress = create<{ progress: TaskProgress | null }>(() => ({ progress: null }));

/** Every command sent from this window, settled once answered and seen in its copy of the state. */
let sent: Promise<void> = Promise.resolve();

let toolCommandSender: ((command: EngineCommand) => Promise<CommandResult>) | null = null;

/** Installed only by the separate tool renderer; its commands use its own scoped Main channel. */
export function setToolCommandSender(sender: (command: EngineCommand) => Promise<CommandResult>): void {
  toolCommandSender = sender;
}

type OpenView = Pick<ReturnType<typeof useLibrary.getState>, 'selectedId' | 'doc' | 'item'>;
/** Something asked to go live: a playlist's row, or a presentation. */
type Asked = Pick<LiveCursor, 'presentationId' | 'playlist'>;

/**
 * The last go this window sent, until it is answered: what it asked for, and what the middle showed as it was sent. A
 * click on another row opens it at once, before the engine has it live, and for that moment Up next holds what it
 * showed (next-puts.ts), never flashing the row's first slide.
 */
export const useGoing31 = create<{ going: { asked: Asked; open: OpenView } | null }>(() => ({ going: null }));

function askedOf(command: EngineCommand): Asked | null {
  if (command.type === 'goLive')
    return { presentationId: command.presentationId, playlist: command.playlist ?? null };
  if (command.type === 'playItem')
    return { presentationId: null, playlist: { playlistId: command.playlistId, itemId: command.itemId } };
  return null;
}

/** Is this what is live: the playlist's row, or with none the presentation, whatever it plays from? */
export function isUp31(live: LiveCursor | null | undefined, asked: Asked): boolean {
  return asked.playlist
    ? live?.playlist?.playlistId === asked.playlist.playlistId &&
        live.playlist.itemId === asked.playlist.itemId
    : asked.presentationId !== null && live?.presentationId === asked.presentationId;
}

export function dispatch(command: EngineCommand): Promise<void> {
  // The strip's pointer/Enter handlers use this path too. Even a retained control cannot change the hall's cue
  // during practice; ordinary and automatic cue controls outside practice keep the engine's existing rules.
  if (usePractice.getState().on && (command.type === 'goVideoCue' || command.type === 'cancelVideoCue'))
    return Promise.resolve();
  const asked = askedOf(command);
  const { selectedId, doc, item } = useLibrary.getState();
  const going = asked && { asked, open: { selectedId, doc, item } };
  if (going) useGoing31.setState({ going });
  const done = (async () => {
    try {
      const result = await (toolCommandSender
        ? toolCommandSender(command)
        : window.drashti.engine.dispatch(command));
      answered(result);
      if (result.ok) await seen(result.rev);
    } finally {
      if (going && useGoing31.getState().going === going) useGoing31.setState({ going: null });
    }
  })();
  sent = Promise.allSettled([sent, done]).then(() => undefined);
  return done;
}

/*
 * Keys and buttons take effect in turn, each once this window has seen what
 * the ones before it did (a click on a slide too). What Next does depends on
 * what is live: pressed twice quickly at the start of a playlist item, the
 * second press must see the item live and go on, not start it again. A step
 * that never ends (the main process gone) holds the keys up two seconds at
 * most.
 */
let turn: Promise<void> = Promise.resolve();

function inTurn(run: () => Promise<void>): Promise<void> {
  const mine = turn.then(() => within(sent, 1500)).then(run);
  turn = within(
    mine.catch(() => undefined),
    2000,
  );
  return mine;
}

/** A step of the show taken in turn with the keys and buttons (Session 55, Part 8: a quick bar's pin put up). */
export function runInTurn(run: () => Promise<void>): Promise<void> {
  return inTurn(run);
}

/**
 * Go live at a position in an order (an arrangement, or null for every slide
 * in order), from a playlist item when one is given, so Next carries on into
 * the next item.
 */
export function goLive(
  presentationId: string,
  slideIndex: number,
  arrangementId: string | null,
  playlist: PlaylistCursor | null = null,
  /** The slide meant there: it goes up though another helper has just changed the order (alpha.31). */
  slideId?: string,
): Promise<void> {
  return dispatch({ type: 'goLive', presentationId, slideIndex, slideId, arrangementId, playlist });
}

/** Start a playlist item: a presentation at its first slide, or a picture, video or sound. */
export function playItem(playlistId: string, itemId: string): Promise<void> {
  return dispatch({ type: 'playItem', playlistId, itemId });
}

/** Choose the order a presentation plays in; the slide grid follows it. */
export async function chooseArrangement(presentationId: string, arrangementId: string | null): Promise<void> {
  const result = await window.drashti.library.setArrangement(presentationId, arrangementId);
  answered(result);
  if (result.ok && useLibrary.getState().selectedId === presentationId)
    await selectPresentation(presentationId);
}

/**
 * What a shortcut or button does. The arrow keys work on what the slide grid
 * shows: a playlist item or a presentation. If it is not live yet, Next
 * starts it (a presentation at its first slide); once it is live, Next and
 * Previous go along it, and on into the next or previous playlist item.
 */
/**
 * What Next starts while neither the open playlist row nor the open presentation is live (perform's 'next'): the row
 * when it plays (a picture, video or sound item, a video input's (Session 51), or a presentation that is there), or
 * else, with no row open, the presentation open in the middle when it has slides; null where Next starts nothing (a
 * heading, a placeholder, a passage, an empty presentation). Up next says "Next starts what is open" only then
 * (NextBack.tsx: the LIVE column audit's L7, the UI pass review's #10).
 */
export function nextStarts({ selectedId, doc, item }: OpenView): 'item' | 'presentation' | null {
  if (item)
    return item.kind === 'media' ||
      item.kind === 'input' ||
      (item.kind === 'presentation' && item.presentationName !== null)
      ? 'item'
      : null;
  return selectedId !== null && doc?.id === selectedId && doc.groups.some((g) => g.slides.length > 0)
    ? 'presentation'
    : null;
}

/**
 * What Next starts now: what is open in the middle (nextStarts), unless that is what is live, which Next goes along; null
 * where it goes on from what is live, or does nothing. Up next asks the same (next-puts.ts), so that what it shows is
 * what Next puts up.
 */
export function nextOpens(
  live: LiveCursor | null | undefined,
  open: OpenView,
): ReturnType<typeof nextStarts> {
  const { item, selectedId } = open;
  const playlist = item && { playlistId: item.playlistId, itemId: item.id };
  return isUp31(live, { presentationId: selectedId, playlist }) ? null : nextStarts(open);
}

/**
 * The presentation chosen in the middle, not live, whose slides are not here yet (or could not be read: the library's
 * `unreadId`). Next starts nothing then: until alpha.31 it moved the show that was up on instead, in the hall.
 */
export function nextWaits31(
  live: LiveCursor | null | undefined,
  { selectedId, doc, item }: OpenView,
): boolean {
  if (item || selectedId === null || doc?.id === selectedId) return false;
  return !isUp31(live, { presentationId: selectedId, playlist: null });
}

/** What a key opens in the operator window: Screens, and the keys sheet. */
interface OperatorUi {
  openScreens: () => void;
  showKeys: () => void;
}

export function runAction(action: OperatorAction, ui: OperatorUi): Promise<void> {
  return inTurn(() => perform(action, ui));
}

async function perform(action: OperatorAction, ui: OperatorUi): Promise<void> {
  // The quick bar's keys (Session 55, Part 8) are its own (quick-bar-store.ts), and so are the playlists' column's
  // (left-fold.ts) and the tools' panel's (tool-panel-store.ts): Pro Mode's window sends them there.
  if (action === 'quickBar' || action === 'foldPlaylists' || action === 'allTools') return;
  if (action === 'goVideoCue') {
    // Recheck in this action's turn: a queued key never starts a stale cue or the hall's cue during practice.
    if (useMode.getState().mode !== 'pro' || usePractice.getState().on) return;
    const cue = getCurrentEngineState()?.videoCue;
    if (!cue || cue.automatic || !videoCueReady(cue)) return;
    return dispatch({ type: 'goVideoCue', cueId: cue.id });
  }
  const live = getCurrentEngineState()?.live;
  const { selectedId, doc, item } = useLibrary.getState();
  const somethingLive = live?.presentationId != null || live?.playlist != null;
  const itemIsLive =
    item !== null && live?.playlist?.playlistId === item.playlistId && live.playlist.itemId === item.id;
  const selectedIsLive = item === null && live?.presentationId != null && live.presentationId === selectedId;
  switch (action) {
    case 'next': {
      // What is live is not known yet (the window just opened, or its state unread): nothing is started over it (a33).
      if (!live) return;
      const starts = nextOpens(live, { selectedId, doc, item });
      if (starts === 'item' && item) return playItem(item.playlistId, item.id);
      if (starts === 'presentation' && doc)
        return goLive(doc.id, 0, playOrder(doc, doc.selectedArrangementId).arrangementId);
      if (nextWaits31(live, { selectedId, doc, item })) {
        const { presentations, unreadId } = useLibrary.getState();
        const name = presentations.find((p) => p.id === selectedId)?.name;
        const what = name === undefined ? 'this presentation' : `“${name}”`;
        const text =
          unreadId === selectedId
            ? `Drashti couldn’t open ${what}, so Next did nothing. Choose what goes up next.`
            : `Still opening ${what}. Press Next again in a moment.`;
        useNotice.setState({ text });
        return;
      }
      if (somethingLive) return dispatch({ type: 'next' });
      return;
    }
    case 'previous':
      if (itemIsLive || selectedIsLive || (!item && !selectedId && somethingLive))
        return dispatch({ type: 'previous' });
      return;
    case 'nextItem':
      return dispatch({ type: 'nextItem' });
    case 'previousItem':
      return dispatch({ type: 'previousItem' });
    case 'clearAll':
      return dispatch({ type: 'clearAll' });
    case 'clearSlide':
      return dispatch({ type: 'clearLayer', layer: 'slide' });
    case 'clearBackground':
      return dispatch({ type: 'clearLayer', layer: 'background' });
    case 'clearMessages':
      return dispatch({ type: 'clearLayer', layer: 'messages' });
    case 'clearAudio':
      return dispatch({ type: 'clearLayer', layer: 'audio' });
    case 'toggleBlackout':
      return dispatch({ type: 'toggleBlackout' });
    // The chosen wallpaper instead of the picture, and back (Session 55, Part 13: the Logo's place).
    case 'toggleWallpaper':
      return dispatch({ type: 'toggleWallpaper' });
    // This computer's audience screens (key and fill too) or its stage screens off and on (Session 50): off asks
    // first while they show something.
    case 'toggleAudience':
    case 'toggleStage': {
      const problem = await toggleSwitch(action === 'toggleAudience' ? 'audience' : 'stage');
      if (problem) useNotice.setState({ text: problem });
      return;
    }
    // Oops (Session 55): what was up before the last change, one step a press.
    case 'oops':
      return dispatch({ type: 'oops' });
    // Esc does nothing when nothing is repeating.
    case 'stopRepeat':
      if (getCurrentEngineState()?.repeat) return dispatch({ type: 'stopRepeat' });
      return;
    case 'openScreens':
      ui.openScreens();
      return;
    case 'uncoverControls':
      await window.drashti.screens.uncoverOperator();
      return;
    case 'removeSelected':
      await requestRemoval();
      return;
    // The playlist item that has the keyboard moves itself (PlaylistPanel).
    case 'moveItemUp':
    case 'moveItemDown':
      return;
    case 'findInLibrary': {
      // The library opens as a sheet (Session 44), which puts the keyboard in its search box as it opens.
      const box = document.getElementById('library-search');
      if (box instanceof HTMLInputElement) {
        box.focus();
        box.select();
      } else openLibrary();
      return;
    }
    case 'undo':
      await undoRemoval();
      return;
    case 'showKeys':
      ui.showKeys();
      return;
  }
}

/**
 * What a key does in Simple Mode. The arrow keys run the open playlist:
 * Next starts it when nothing is live; Back undoes the last Next exactly.
 * Undo puts back what Clear all took down. Nothing that changes the library,
 * the screens or the sound has a key here.
 */
/** Back (undo the last Next exactly, else Previous), in turn with the keys: a MIDI pad's Back in Pro Mode. */
export function runBack(): Promise<void> {
  return inTurn(() => dispatch({ type: 'back' }));
}

/**
 * Simple Mode's Undo (Edit › Undo, its key): what Clear all took down while Put it back is offered (right after it),
 * else the last step made in Simple Mode (a row deleted, renamed or dragged in its playlist).
 * Pro Mode's history stays available when the operator returns there.
 */
export async function undoSimple(): Promise<void> {
  if (getCurrentEngineState()?.canPutBack === true) return dispatch({ type: 'putBack' });
  await undoRemoval('simple');
}

export function runSimpleAction(action: OperatorAction, start: () => Promise<void>): Promise<void> {
  return inTurn(() => performSimple(action, start));
}

async function performSimple(action: OperatorAction, start: () => Promise<void>): Promise<void> {
  const state = getCurrentEngineState();
  const live = state?.live;
  // Next plays what is cued (the arti), else goes on, else starts the playlist.
  const somethingLive = live?.presentationId != null || live?.playlist != null || state?.cue != null;
  switch (action) {
    case 'next':
      // As in Pro Mode: what is live not known yet, nothing is started over it (a33).
      if (!live) return;
      return somethingLive ? dispatch({ type: 'next' }) : start();
    case 'previous':
      return dispatch({ type: 'back' });
    case 'undo':
      return undoSimple();
    // Audience and Stage (Session 50): Simple Mode turns them on, never off.
    case 'toggleAudience':
    case 'toggleStage': {
      const problem = await turnOnIfOff(action === 'toggleAudience' ? 'audience' : 'stage');
      if (problem) useNotice.setState({ text: problem });
      return;
    }
    // Simple Mode's own keys sheet (a25 item 3, alpha.24): the keys that act here.
    case 'showKeys':
      showKeysSheet();
      return;
    default:
      // Screens, Search and a list's keys: Simple Mode changes no screen setup and no library (SIMPLE_IDLE, which its
      // keys sheet leaves out).
      if (SIMPLE_IDLE.includes(action)) return;
      return perform(action, { openScreens: () => undefined, showKeys: () => undefined });
  }
}
