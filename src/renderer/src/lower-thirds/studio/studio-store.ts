import { create } from 'zustand';
import type {
  LowerThird,
  LowerThirdInput,
  LowerThirdLook,
  StudioCloseReason,
  StudioOpen,
} from '../../../../shared/lower-thirds/lower-thirds';
import { NEW_LOWER_THIRD } from '../../../../shared/lower-thirds/lower-thirds';
import { lowerThirdName } from '../../../../shared/lower-thirds/lower-third-words';
import type { StudioLiveMessage } from '../../../../shared/lower-thirds/studio-live';
import { nowOpen } from '../../ui/now-open';

/*
 * The Lower Thirds studio's state (Session 55, Part 16): the library's lower thirds, the one open (its id, as it is
 * being changed, and as it was saved), the tab shown, and what waits on the question about changes not saved
 * (choosing another, a new one, a template, or closing the window). The library is the main process's: every
 * change goes through the lower thirds' channels.
 */

export type StudioTab = 'words' | 'style' | 'animation' | 'background' | 'timing';

interface StudioState {
  list: LowerThird[] | null;
  /** The one open (null: a new one, not saved yet). */
  id: string | null;
  draft: LowerThirdInput;
  /** As it was saved (null: a new one). */
  saved: LowerThirdInput | null;
  saving: boolean;
  problem: string | null;
  tab: StudioTab;
  /**
   * Asked before changes are thrown away: what to do once they may be, and (the operator window closing it for the
   * practice show or Simple Mode) why.
   */
  asking: { then: () => void; why?: StudioCloseReason } | null;
  /** Just deleted, with Undo; `why` its last Undo brought nothing back. */
  deleted: { ids: string[]; name: string; why?: string } | null;
  /** Changed to play the preview again. */
  play: number;
  /**
   * Live's still behind the preview (alpha.22), while it shows Live: undefined until the first comes, null when this
   * computer has nothing to take it from.
   */
  live: StudioLiveMessage | undefined;
}

/** A lower third's three lines, blank where it has none. */
const threeLines = (lines: readonly string[]): string[] => [...lines, '', '', ''].slice(0, 3);

const fresh = (): LowerThirdInput => ({ ...NEW_LOWER_THIRD, lines: ['', '', ''] });

export const useStudio = create<StudioState>(() => ({
  list: null,
  id: null,
  draft: fresh(),
  saved: null,
  saving: false,
  problem: null,
  tab: 'words',
  asking: null,
  deleted: null,
  play: 0,
  live: undefined,
}));

/** The lower third's fields as the studio keeps them (its lines always three). */
export function inputOf(lt: LowerThird | LowerThirdInput): LowerThirdInput {
  return {
    lines: threeLines(lt.lines),
    look: lt.look,
    where: lt.where,
    animation: lt.animation,
    ...(lt.outAnimation === undefined ? {} : { outAnimation: lt.outAnimation }),
    ...(lt.seconds === undefined ? {} : { seconds: lt.seconds }),
    ...(lt.logo === undefined ? {} : { logo: lt.logo }),
  };
}

/** Changed since it was saved (a new one: once it has words). */
export function isDirty(s: Pick<StudioState, 'draft' | 'saved'>): boolean {
  if (s.saved === null) return s.draft.lines.some((l) => l.trim() !== '');
  return JSON.stringify(s.saved) !== JSON.stringify(s.draft);
}

/** Do `then` now, or once the operator has said changes not saved may go (asked first). */
export function whenFree(then: () => void): void {
  const s = useStudio.getState();
  if (isDirty(s)) useStudio.setState({ asking: { then } });
  else then();
}

/**
 * Its window was asked to close with changes not saved: by its own close (null), or by the operator window as the
 * practice show or Simple Mode begins (review 10). Ask first; answered, it closes.
 */
export function askedToClose(why: StudioCloseReason | null): void {
  useStudio.setState({
    asking: {
      then: () => {
        void window.drashti.lowerThirds.close();
      },
      ...(why === null ? {} : { why }),
    },
  });
}

/** What the question adds, and its keep button, when the operator window closes it (review 10). */
export function askWords(why: StudioCloseReason | undefined): { keepLabel?: string; note?: string } {
  if (why === 'practice')
    return {
      keepLabel: 'Stop practising',
      note: 'The practice show is starting: the studio closes, as its Show and Hide work the hall’s screens.',
    };
  if (why === 'simple')
    return { keepLabel: 'Stay in Pro Mode', note: 'Simple Mode is starting: the studio closes.' };
  return {};
}

/** Kept open: the operator window hears of it when it asked (practice stops; Pro Mode stays); a quit is over. */
function keptOpen(asking: StudioState['asking']): void {
  if (asking?.why !== undefined) void window.drashti.lowerThirds.keepOpen();
  else if (asking) void window.drashti.lowerThirds.dirty(true);
}

/** The question's Keep editing (or Stop practising, or Stay in Pro Mode). */
export function keepEditing(): void {
  const asking = useStudio.getState().asking;
  useStudio.setState({ asking: null });
  keptOpen(asking);
}

/** The question could not be loaded: kept open and said, never closed or changed without asking. */
export function couldNotAsk(): void {
  keepEditing();
  useStudio.setState({ problem: 'Your changes are not saved yet. Save them, then try again.' });
}

/** A tab's own code could not be loaded: back to Words, which is there, and said. */
export function tabNotOpened(): void {
  useStudio.setState({ tab: 'words', problem: 'This tab could not be opened. Try again.' });
}

/** The question's Save changes: saved, then on; not saved (its problem shown), kept open. */
export function saveThenGo(): void {
  const asking = useStudio.getState().asking;
  if (!asking) return;
  useStudio.setState({ asking: null });
  void save().then((kept) => {
    // Changed while it saved: asked about that too, before it goes.
    if (kept !== null && isDirty(useStudio.getState())) useStudio.setState({ asking });
    else if (kept !== null) asking.then();
    else keptOpen(asking);
  });
}

/** The question's Throw them away. */
export function throwAway(): void {
  const asking = useStudio.getState().asking;
  useStudio.setState({ asking: null });
  asking?.then();
}

/** Goes up as another is opened: a save answered since was not of the one open now. */
let loads = 0;

function load(lt: LowerThird | null): void {
  loads++;
  const draft = lt ? inputOf(lt) : fresh();
  useStudio.setState((s) => ({
    id: lt?.id ?? null,
    draft,
    saved: lt ? draft : null,
    problem: null,
    play: s.play + 1,
  }));
}

/** Open one (asked first when the one open has changes). */
export function choose(id: string): void {
  if (useStudio.getState().id === id) return;
  whenFree(() => {
    load(useStudio.getState().list?.find((l) => l.id === id) ?? null);
  });
}

/** A new one, blank or from a template (asked first when the one open has changes). */
export function makeNew(from: LowerThirdInput | null = null, accepted?: () => void): void {
  whenFree(() => {
    load(null);
    if (from) {
      useStudio.setState({ draft: inputOf(from), tab: 'words' });
    } else useStudio.setState({ tab: 'words' });
    accepted?.();
  });
}

export function change(patch: Partial<LowerThirdInput>): void {
  useStudio.setState((s) => ({ draft: { ...s.draft, ...patch } }));
}

export function changeLook(patch: Partial<LowerThirdLook>): void {
  useStudio.setState((s) => ({ draft: { ...s.draft, look: { ...s.draft.look, ...patch } } }));
}

/** Leave a field out of the lower third (its out back to the in played backwards, until hidden, or no logo). */
export function leaveOut(field: 'outAnimation' | 'seconds' | 'logo'): void {
  useStudio.setState((s) => ({
    draft: Object.fromEntries(Object.entries(s.draft).filter(([k]) => k !== field)) as LowerThirdInput,
  }));
}

export function playAgain(): void {
  useStudio.setState((s) => ({ play: s.play + 1 }));
}

/** Save what is open: its id when it was kept, else null. */
export async function save(): Promise<string | null> {
  const s = useStudio.getState();
  const load = loads;
  useStudio.setState({ saving: true });
  const result = await window.drashti.lowerThirds.save(s.id, s.draft);
  useStudio.setState({ saving: false });
  if (!result.ok) {
    useStudio.setState({ problem: result.message });
    return null;
  }
  // Another opened meanwhile stays itself: with this one's id, its next Save went over this one.
  if (load === loads) useStudio.setState({ id: result.id, saved: s.draft, problem: null });
  return result.id;
}

/** Show the one open on the screens (saved first when it has changes), or hide it when it is up. */
export async function showOrHide(up: boolean): Promise<void> {
  if (up) {
    const hidden = await window.drashti.lowerThirds.hide();
    if (!hidden.ok) useStudio.setState({ problem: hidden.message });
    return;
  }
  const s = useStudio.getState();
  const id = isDirty(s) || s.id === null ? await save() : s.id;
  if (id === null) return;
  const shown = await window.drashti.lowerThirds.show(id);
  if (!shown.ok) useStudio.setState({ problem: shown.message });
}

/** Delete the one open; Undo brings it back, and opens it again unless a new one was begun meanwhile (a look is enough). */
export async function remove(): Promise<void> {
  const { id, list, draft } = useStudio.getState();
  if (id === null) {
    load(null);
    return;
  }
  const name = lowerThirdName(list?.find((l) => l.id === id)?.lines ?? draft.lines);
  const result = await window.drashti.lowerThirds.remove([id]);
  if (!result.ok) {
    useStudio.setState({ problem: result.message });
    return;
  }
  // A double click asks twice: the second finds it gone, and Undo stays the first one's.
  if (result.ids.length === 0) return;
  load(null);
  useStudio.setState({ deleted: { ids: result.ids, name } });
}

export async function undoDelete(): Promise<void> {
  const deleted = useStudio.getState().deleted;
  if (!deleted) return;
  useStudio.setState({ deleted: null });
  const back = await window.drashti.lowerThirds.restore(deleted.ids);
  if (!back.ok) {
    // Still offered, unless another has been deleted since.
    useStudio.setState((s) => ({ deleted: s.deleted ?? { ...deleted, why: back.message } }));
    return;
  }
  // Asked for: the list this window hears of can come after the answer.
  const lt = (await window.drashti.lowerThirds.list()).find((l) => l.id === deleted.ids[0]);
  const { saved, draft } = useStudio.getState();
  if (lt && JSON.stringify(draft) === JSON.stringify(saved ?? fresh())) load(lt);
}

/** What the window was opened on (its address), or told to open while it is open. */
function opened(what: NonNullable<StudioOpen>): void {
  if ('id' in what) choose(what.id);
  else makeNew();
}

let connected = false;

/** Read the list and follow it; open what the window was opened on. */
export function connectStudio(): void {
  if (connected) return;
  connected = true;
  window.drashti.lowerThirds.onChanged((list) => {
    useStudio.setState({ list });
    const s = useStudio.getState();
    // The one open deleted elsewhere (the panel): what is here becomes a new one, kept only if saved again.
    if (s.id !== null && !list.some((l) => l.id === s.id)) useStudio.setState({ id: null, saved: null });
    // Restored by Undo: its row is back.
    const restored = s.deleted?.ids.every((id) => list.some((l) => l.id === id)) ?? false;
    if (restored) useStudio.setState({ deleted: null });
  });
  window.drashti.lowerThirds.onEdit(opened);
  window.drashti.lowerThirds.onLive((live) => {
    useStudio.setState({ live });
  });
  void window.drashti.lowerThirds.list().then((list) => {
    useStudio.setState({ list });
    const asked = new URLSearchParams(location.search).get('open');
    if (asked === 'new') makeNew();
    else if (asked) load(list.find((l) => l.id === asked) ?? null);
    useStudio.subscribe((now, before) => {
      if (now.id !== before.id) nowOpen({ open: now.id ?? 'new' });
    });
  });
}
