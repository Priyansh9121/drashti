import { create } from 'zustand';
import { closeLibrary, useLibraryTab } from '../../../library/list/library-store';
import { dismissProblem, usePlaylists } from '../../../playlists/panel/playlist-store';
import { setFlowPanelOpen, useFlowPanel } from '../../../sabha-flow/flow-store';
import { readPersisted, writePersisted } from '../../../ui/panels/persist';

/*
 * The playlists' column folds to a slim rail (alpha.31, the owner's film of a glass side panel, 25 Dec), and stays so on
 * this computer. What needs the whole column opens it: the Library, Sabha flow, a name being typed in the list, something
 * the list has to say, a drag held over the rail. The Library, Sabha flow and a drag give it back as they are over; for
 * the others it stays open until it is folded by hand, since a press on a slide ends a name, and the slides may never
 * move under a press.
 */
const KEY = 'layout.left-folded';

interface LeftFold {
  /** Folded by hand, remembered. */
  readonly folded: boolean;
  /** Open all the same, for what needs it. */
  readonly lent: boolean;
}
export const useLeftFold = create<LeftFold>(() => ({
  folded: readPersisted(KEY, false, (v): v is boolean => typeof v === 'boolean'),
  lent: false,
}));

const isFolded = ({ folded, lent }: LeftFold): boolean => folded && !lent;
/** The column is drawn as its rail. */
export const useLeftFolded = (): boolean => useLeftFold(isFolded);

/** The list has to be seen: a name is being typed in it, or it has something to say. */
const speaks = ({ renaming, renameIn, tree, problem }: ReturnType<typeof usePlaylists.getState>): boolean =>
  problem !== null || (renaming !== null && renameIn === 'tree' && tree.some((node) => node.id === renaming));

function lend(): void {
  if (isFolded(useLeftFold.getState())) useLeftFold.setState({ lent: true });
}
function giveBack(): void {
  const needed =
    useLibraryTab.getState().open || useFlowPanel.getState().open || speaks(usePlaylists.getState());
  if (useLeftFold.getState().lent && !needed) useLeftFold.setState({ lent: false });
}

export function toggleLeftColumn(): void {
  const folded = !isFolded(useLeftFold.getState());
  if (folded) {
    if (useLibraryTab.getState().open) closeLibrary();
    if (useFlowPanel.getState().open) setFlowPanelOpen(false);
    if (usePlaylists.getState().problem !== null) dismissProblem();
  }
  useLeftFold.setState({ folded, lent: false });
  writePersisted(KEY, folded);
}

const spaceTurned = (now: { open: boolean }, before: { open: boolean }): void => {
  if (now.open && !before.open) lend();
  else if (before.open && !now.open) giveBack();
};
/** Hears what needs the column while Pro Mode's window is up. */
export function connectLeftFold(): () => void {
  // Left open as the window was closed, Sabha flow is open again at the start.
  if (useFlowPanel.getState().open) lend();
  const stops = [
    useLibraryTab.subscribe(spaceTurned),
    useFlowPanel.subscribe(spaceTurned),
    usePlaylists.subscribe((now, before) => {
      if (speaks(now) && !speaks(before)) lend();
    }),
  ];
  return () => stops.forEach((stop) => stop());
}

/** The keyboard back to what opened the Library or Sabha flow, as it closes: its key in the column, or in the rail. */
export function backToSpaceKey(space: 'library' | 'flow'): void {
  const key = space === 'library' ? 'library-button' : 'sabha-flow-button';
  const keys = document.querySelectorAll<HTMLElement>(
    `[data-testid="left-rail-${space}"], [data-testid="${key}"]`,
  );
  // The column's own is there still while the rail is seen, but takes no keyboard.
  for (const one of keys) one.focus();
}

/** How long something is held over the rail before the column opens for it: passing over it opens nothing. */
const HELD_MS = 450;
const ENDS = ['drop', 'dragend', 'dragleave'] as const;
/** For a drag that has come over the rail; what it returns ends the wait, as the drag leaves the rail. */
export function openForDrag(): () => void {
  const wait = setTimeout(() => {
    lend();
    const over = (event: Event) => {
      // Out of one thing and into another of the window's own is no end of it.
      if (event.type === 'dragleave' && (event as DragEvent).relatedTarget !== null) return;
      for (const type of ENDS) window.removeEventListener(type, over, true);
      // What the drop itself opens comes first.
      setTimeout(giveBack, 0);
    };
    for (const type of ENDS) window.addEventListener(type, over, true);
  }, HELD_MS);
  return () => clearTimeout(wait);
}
