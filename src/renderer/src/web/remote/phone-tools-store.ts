import { create } from 'zustand';
import type { PresentationDoc } from '../../../../shared/library/library';
import type { PlaylistItemInfo } from '../../../../shared/playlists/playlists';
import { api } from '../device';
import { failedForNow, ReadAgain } from '../read-again';
import { groupDocId } from '../../playlists/rows/rows';

/*
 * What Parts 4–8 gave the operator window that a phone shows too (Session 55, Part 9): the presentations its playlist's
 * rows come from (read as the window reads them, again when Drashti says they changed) and which of them are folded
 * (remembered on this phone). The wallpapers, the quick bar's pins, the row menu, Rename…, the Picture editor and Undo
 * went with the phone's tools in alpha.23 (QA23-PHONE-1).
 */

interface PhoneTools {
  /** Each presentation's slides by its id (null: it could not be read). */
  docs: Map<string, PresentationDoc | null>;
  /** The playlist items whose slides are folded under their names, remembered on this phone. */
  folded: string[];
}

const FOLDED_KEY = 'drashti.remote.folded';
/** The most remembered: the oldest go first. */
const FOLDED_KEEP = 500;

function foldedBefore(): string[] {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(FOLDED_KEY) ?? '[]');
    return Array.isArray(kept) ? kept.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export const usePhoneTools = create<PhoneTools>(() => ({
  docs: new Map(),
  folded: foldedBefore(),
}));

/** Fold an item's slides under its name, or open them again (remembered on this phone). */
export function toggleFolded(itemId: string): void {
  const { folded } = usePhoneTools.getState();
  const next = folded.includes(itemId)
    ? folded.filter((id) => id !== itemId)
    : [...folded, itemId].slice(-FOLDED_KEEP);
  usePhoneTools.setState({ folded: next });
  try {
    localStorage.setItem(FOLDED_KEY, JSON.stringify(next));
  } catch {
    // Kept for this visit only.
  }
}

// ---- the presentations the rows come from -------------------------------------------------------------------------

/** Being read, or to be read (`queue`, in the rows' order). */
const asked = new Set<string>();
let queue: string[] = [];
let reading = 0;
/** Not had for now ("could not be read now"), each to be asked for again. */
const lost = new Map<string, ReadAgain>();

/*
 * A long playlist's presentations, a few at a time (alpha.31): all asked for at once, those past the 66th were refused for
 * good (server.ts: a phone may ask 20 a second, 40 at once), and this phone's own Next waited behind them. So two at once,
 * and never more of them than leaves its presses and pictures room.
 */
const AT_ONCE = 2;
const MOST = { reads: 20, inMs: 1250 };
/** When the newest of them began. */
let began: number[] = [];
let pause: ReturnType<typeof setTimeout> | undefined;

/**
 * Whether the rows' presentations may be read now: remote-store.ts gives its own (this connection's hall heard, and it
 * says Pro Mode), so a Playlist still mounted on an old hall never asks Simple Mode for one (a23-review-phoneui LOW-1).
 */
let docsMay: () => boolean = () => true;

export function gateDocs(may: () => boolean): void {
  docsMay = may;
}

/** How many times the rows' presentations were let go: an answer to a read from before is dropped (LOW-5). */
let generation = 0;
/** The same for each presentation let go alone (QA24-PHONE-C: a library change that names it). */
const ownGeneration = new Map<string, number>();

async function readDoc(id: string): Promise<void> {
  const from = generation;
  const fromOwn = ownGeneration.get(id) ?? 0;
  const r = await api<{ presentation: PresentationDoc }>(`/api/v1/presentations/${encodeURIComponent(id)}`);
  // Let go meanwhile (a library change, a new connection): this answer may be of the old presentation.
  if (from !== generation || fromOwn !== (ownGeneration.get(id) ?? 0)) return;
  asked.delete(id);
  usePhoneTools.setState((s) => {
    const docs = new Map(s.docs);
    docs.set(id, r.ok ? r.presentation : null);
    return { docs };
  });
  if (!failedForNow(r)) {
    lost.delete(id);
    return;
  }
  const again = lost.get(id) ?? new ReadAgain();
  lost.set(id, again);
  again.after(r, () => {
    ask([id]);
  });
}

/** Not to be asked for again: let go. */
function forgetLost(id: string): void {
  lost.get(id)?.stop();
  lost.delete(id);
}

function ask(ids: Iterable<string>): void {
  for (const id of ids) {
    if (asked.has(id)) continue;
    asked.add(id);
    queue.push(id);
  }
  readNext();
}

function readNext(): void {
  clearTimeout(pause);
  // Not to be read now (a new connection, Simple Mode): every row is let go before they may be, and asks again.
  if (!docsMay()) queue = [];
  while (reading < AT_ONCE) {
    const wait = (began.at(-MOST.reads) ?? -Infinity) + MOST.inMs - performance.now();
    if (wait > 0) {
      pause = setTimeout(readNext, wait);
      return;
    }
    const id = queue.shift();
    if (id === undefined) return;
    began = [...began.slice(1 - MOST.reads), performance.now()];
    reading += 1;
    void readDoc(id).finally(() => {
      reading -= 1;
      readNext();
    });
  }
}

/** The presentation (or Shastra passage) a row comes from, or null: none, or it is gone. */
function docIdOf(item: PlaylistItemInfo | undefined): string | null {
  if (item?.kind !== 'presentation' && item?.kind !== 'shastra') return null;
  return item.kind === 'presentation' && item.presentationName === null ? null : groupDocId(item);
}

/** A row the person opened: its presentation before the others still to be read. */
export function readFirst(item: PlaylistItemInfo | undefined): void {
  const id = docIdOf(item);
  if (id !== null && queue.includes(id)) queue = [id, ...queue.filter((other) => other !== id)];
}

/** The presentations (and Shastra passages) a playlist's rows come from, each read once until they change. */
export function readDocsFor(items: readonly PlaylistItemInfo[] | null): void {
  if (!items || !docsMay()) return;
  const { docs } = usePhoneTools.getState();
  ask(
    items.flatMap((item) => {
      const id = docIdOf(item);
      return id === null || docs.has(id) ? [] : [id];
    }),
  );
}

/**
 * The rows' presentations let go, to be read again as the rows show (remote-store.ts: a library change, a connection):
 * all of them, or only those `ids` names (QA24-PHONE-C: a library change that names what changed, so the Playlist
 * reads again only those, never every PowerPoint and PDF row).
 */
export function forgetDocs(ids?: readonly string[]): void {
  if (ids === undefined) {
    generation += 1;
    asked.clear();
    queue = [];
    for (const id of lost.keys()) forgetLost(id);
    usePhoneTools.setState({ docs: new Map() });
    return;
  }
  const { docs } = usePhoneTools.getState();
  const gone = ids.filter((id) => docs.has(id) || asked.has(id));
  if (gone.length === 0) return;
  const kept = new Map(docs);
  for (const id of gone) {
    ownGeneration.set(id, (ownGeneration.get(id) ?? 0) + 1);
    asked.delete(id);
    forgetLost(id);
    kept.delete(id);
  }
  queue = queue.filter((id) => asked.has(id));
  usePhoneTools.setState({ docs: kept });
}
