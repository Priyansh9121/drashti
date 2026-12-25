import type { EngineCommand } from '../../../shared/engine/commands';
import type { PipLayer, PipPlace, PipSource } from '../../../shared/engine/state';
import type { MediaSummary } from '../../../shared/playlists/playlists';
import type { VideoInput } from '../../../shared/video-and-sound/video-inputs';
import { boxLine, PANEL_KINDS, type PanelKind } from '../operator/pip/pip-panel';
import { pipName } from '../render/pip-box/pip';

/*
 * Picture in Picture's own window (alpha.28 P8; the owner, 10 Dec 2026: "a simpler window. not on right side, only on
 * top, i click and a new window opens, simple way to go live in picture in picture and go off live"), worked out as
 * pure functions: the state line at its top, what is chosen to go in the box, and its two big buttons, Go live in
 * Picture in Picture and Go off. PipWindow.tsx draws them.
 *
 * The rule is the panel's (operator/pip/pip-panel.ts): WHAT is in the box waits for the big button (Go live, or Put this in
 * instead while a box is up), so a stray click on a choice never changes the hall; WHERE and HOW BIG move a box that is
 * up at once, and with none up are where the next one goes.
 *
 * P10 (the layouts) plugs in here: showCommand sends the chosen layout's id, and the window's layout slot
 * (PipLayoutSlot.tsx) shows the layouts, with the corners and sizes for the classic box alone.
 */

/** What can go in the box, as the engine's showPip takes it. */
export type PipChoice = Extract<EngineCommand, { type: 'showPip' }>['source'];

/**
 * The kind last put in the box this run, as the main process tells this window in its page's address when it opens it
 * (`?last=`, main/windows/operator-tool-windows.ts; the panel kept it in the operator window, pipux10): the window starts
 * on it, as the panel did. Anything else: none.
 */
export function lastKindFrom(search: string): PanelKind | null {
  const last = new URLSearchParams(search).get('last');
  return PANEL_KINDS.find((k) => k.id === last)?.id ?? null;
}

/** Whether the keyboard asked for this window, as its page's address says it (`?by=keyboard`). */
export const byKeyboardFrom = (search: string): boolean =>
  new URLSearchParams(search).get('by') === 'keyboard';

/** The words of the window (shared with nothing: its own). */
export const WINDOW_WORDS = {
  off: 'Nothing small on the screens',
  goLive: 'Go live in Picture in Picture',
  instead: 'Put this in instead',
  isLive: 'Live in Picture in Picture',
  goOff: 'Go off',
  swap: 'Swap big and small',
  more: 'Border and motion…',
  slot: 'Layout',
  editLayouts: 'Edit layouts…',
  noEditor: 'Your own layouts come with the layout editor.',
  where: 'Where and how big',
  preview: 'How the audience screen will look',
} as const;

/** The state line: LIVE and what is in the box, where and how big; or OFF and that nothing is. */
export function stateLine(
  box: PipLayer | null,
  name: string,
): { live: boolean; chip: 'LIVE' | 'OFF'; words: string } {
  if (box === null) return { live: false, chip: 'OFF', words: WINDOW_WORDS.off };
  return { live: true, chip: 'LIVE', words: boxLine(name, box.place, box.swapped) };
}

/** What the box holds, in words: a picture's or video's own name from Media where the list has it. */
export function boxName(source: PipSource, media: readonly MediaSummary[] | null): string {
  if (source.kind === 'media') return media?.find((m) => m.id === source.mediaId)?.name ?? pipName(source);
  return pipName(source);
}

/** Media's pictures and videos that can go in the box: there, and playable. */
export function boxMedia(media: readonly MediaSummary[] | null): MediaSummary[] | null {
  return (
    media?.filter((m) => (m.kind === 'image' || m.kind === 'video') && !m.missing && m.unplayable === null) ??
    null
  );
}

/**
 * The one chosen: the kind picked (or the box's own, or what the window starts on), and which of it: the one picked,
 * else the box's own, else the chosen camera (the main window's), else the first. Null: nothing of that kind to put in.
 */
export function chosenSource(
  kind: PanelKind | null,
  o: {
    inputs: readonly VideoInput[] | null;
    chosenInput: string | null;
    media: readonly MediaSummary[] | null;
    inputId: string | null;
    mediaId: string | null;
    box: PipSource | null;
  },
): PipChoice | null {
  if (kind === 'slides') return { kind: 'slides' };
  if (kind === 'input') {
    const inBox = o.box?.kind === 'input' ? o.box.inputId : null;
    const input =
      [o.inputId, inBox, o.chosenInput].map((id) => o.inputs?.find((i) => i.id === id)).find(Boolean) ??
      o.inputs?.[0];
    return input ? { kind: 'input', inputId: input.id } : null;
  }
  if (kind === 'media') {
    const inBox = o.box?.kind === 'media' ? o.box.mediaId : null;
    const picture =
      [o.mediaId, inBox].map((id) => o.media?.find((m) => m.id === id)).find(Boolean) ?? o.media?.[0];
    return picture ? { kind: 'media', mediaId: picture.id } : null;
  }
  return null;
}

/** Whether the box up holds what is chosen. */
export function sameSource(box: PipSource, chosen: PipChoice): boolean {
  if (chosen.kind === 'slides') return box.kind === 'slides';
  if (chosen.kind === 'input') return box.kind === 'input' && box.inputId === chosen.inputId;
  return box.kind === 'media' && box.mediaId === chosen.mediaId;
}

/** The big left button: its words, whether it does anything now, and the line under it (null: none). */
export interface GoLive {
  words: (typeof WINDOW_WORDS)['goLive' | 'instead' | 'isLive'];
  /** It puts the chosen one up (or in instead). */
  enabled: boolean;
  /** Up already with what is chosen: "Live in Picture in Picture", in the live colour, pressing it does nothing. */
  live: boolean;
  line: string | null;
}

/**
 * The big button and its line. `ready`: the show's state has come (until then nothing can be put up). Counts: how
 * many cameras, and pictures or videos, there are to choose from (null: still looking). `simple`: in Simple Mode, whose
 * window has no Media and no Library: with none to choose, its line says where there one comes from.
 */
export function goLive(o: {
  ready: boolean;
  box: PipLayer | null;
  kind: PanelKind | null;
  choice: PipChoice | null;
  inputs: number | null;
  media: number | null;
  simple?: boolean;
}): GoLive {
  const up = o.box !== null;
  if (o.box !== null && o.choice !== null && sameSource(o.box.source, o.choice))
    return { words: WINDOW_WORDS.isLive, enabled: false, live: true, line: null };
  const words = up ? WINDOW_WORDS.instead : WINDOW_WORDS.goLive;
  const why = (line: string): GoLive => ({ words, enabled: false, live: false, line });
  if (!o.ready) return why('Waiting for the show…');
  if (o.kind === null) return why('Choose what to show small first.');
  if (o.kind === 'input' && o.inputs === null) return why('Looking for cameras…');
  if (o.kind === 'input' && o.inputs === 0)
    return why(
      o.simple
        ? 'No camera yet: one is added in Pro Mode. Or choose a picture or video.'
        : 'No camera yet: add one in Drashti’s main window (Media, Video inputs), or choose a picture or video.',
    );
  if (o.kind === 'media' && o.media === null) return why('Looking for pictures and videos…');
  if (o.kind === 'media' && o.media === 0)
    return why(
      o.simple
        ? 'No pictures or videos yet: add some to the playlist first.'
        : 'No pictures or videos yet: import some in the Library first.',
    );
  if (o.choice === null) return why('Choose what to show small first.');
  return up
    ? {
        words,
        enabled: true,
        live: false,
        line: 'What is on the screens stays until you press Put this in instead.',
      }
    : { words, enabled: true, live: false, line: 'Nothing reaches the screens until you press Go live.' };
}

/**
 * The command that puts the chosen one up where the window says, in the layout it shows chosen (P10's engine
 * `layoutId`; Slides big is the classic box at `place`), so every way the window goes live sends it, even while the
 * window's choice is still on its way to the library.
 */
export function showCommand(
  choice: PipChoice,
  place: PipPlace,
  layoutId: string,
): Extract<EngineCommand, { type: 'showPip' }> {
  return { type: 'showPip', source: choice, place, layoutId };
}
