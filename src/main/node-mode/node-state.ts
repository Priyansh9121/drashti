import { readFileSync, rmSync } from 'node:fs';
import { basename, join } from 'node:path';
import { z } from 'zod';
import type { EngineSnapshotMessage } from '../../shared/engine/protocol';
import { ENGINE_STATE_VERSION, readsEngineVersion } from '../../shared/engine/state';
import type { NodeScreen } from '../../shared/nodes/nodes';
import { nodeScreenListSchema } from '../../shared/nodes/nodes-schema';
import { readState, readStateTwice, setAside, throughLock, writePrivateState } from '../files/state-file';
import type { PinnedMain } from './link-client';

/*
 * What a node keeps in its data folder (Session 13):
 * - node.json: the Main it follows (its pinned certificate and where to find
 *   it), its own token from pairing, and the screens it last showed;
 * - node-show.json: the last show state it had, so a node that restarts while
 *   Main cannot be reached shows the last picture again.
 * Both are written whole to a new file and moved into place, so a power cut
 * never leaves half of one. The token is the node's own key to Main: the file
 * is readable by this computer's user only.
 */

export interface NodeFile {
  main: PinnedMain;
  token: string;
  node: { id: string; name: string };
  screens: NodeScreen[];
  pairedAt: string;
}

const pinnedSchema = z.object({
  id: z.string().min(1).max(128),
  name: z.string().max(200),
  certPem: z.string().min(1).max(8000),
  fingerprint: z.string().regex(/^[0-9a-f]{64}$/u),
  addresses: z.array(z.string().min(1).max(255)).min(1).max(8),
  port: z.number().int().min(1).max(65535),
});

const fileSchema = z.object({
  main: pinnedSchema,
  token: z.string().regex(/^[A-Za-z0-9_-]{20,200}$/u),
  node: z.object({ id: z.string().min(1).max(128), name: z.string().max(200) }),
  screens: nodeScreenListSchema,
  pairedAt: z.string().max(40),
});

/** What node.json keeps of a pairing: every screen as it draws, but for the adjusting grid (x27): never kept, so a start without Main shows none. */
export function keptPairing(state: NodeFile): string {
  const kept = { ...state, screens: state.screens.map(({ grid: _grid, ...screen }) => screen) };
  return JSON.stringify(kept, null, 2);
}

const parseNodeFile = (raw: unknown): NodeFile | null => {
  const parsed = fileSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
};

export class NodeStore {
  readonly file: string;
  readonly showFile: string;

  constructor(dir: string) {
    this.file = join(dir, 'node.json');
    this.showFile = join(dir, 'node-show.json');
  }

  read(): NodeFile | null {
    const read = readState(this.file, parseNodeFile);
    return read.status === 'ok' ? read.value : null;
  }

  /**
   * The pairing at the start (Session 23): one that is there but cannot be read is not taken for
   * none (pairing again would have written over it). It is read once more after a moment, then set
   * aside with the date, and the note says so: the node starts unpaired, and is paired again.
   */
  load(o: { log: (message: string) => void; now?: Date; retryMs?: number }): {
    paired: NodeFile | null;
    note: string | null;
  } {
    const read = readStateTwice(this.file, parseNodeFile, o.retryMs);
    if (read.status === 'ok') return { paired: read.value, note: null };
    if (read.status === 'missing') return { paired: null, note: null };
    const moved = setAside(this.file, o.now);
    const kept = moved ? `kept as “${basename(moved)}”` : 'left where it is';
    o.log(`Node: node.json could not be read (${read.reason}); ${kept}. Starting unpaired`);
    return {
      paired: null,
      note: `This node’s pairing with Main could not be read, so it starts unpaired. The file was ${kept} in Drashti’s data folder. Pair it with Main again: a new code from Main’s Screens, Nodes.`,
    };
  }

  write(state: NodeFile): void {
    writePrivateState(this.file, keptPairing(state));
  }

  /**
   * Unpaired: the Main, the token, the screens and the last picture are forgotten, and with them what a write cut
   * short left beside each file (F6: it can still hold the old token).
   */
  forget(): void {
    for (const file of [this.file, this.showFile])
      for (const one of [file, `${file}.writing`])
        throughLock(() => {
          rmSync(one, { force: true });
        });
  }

  readShow(): { snapshot: EngineSnapshotMessage; offsetMs: number } | null {
    try {
      const raw = JSON.parse(readFileSync(this.showFile, 'utf8')) as {
        snapshot?: EngineSnapshotMessage;
        offsetMs?: unknown;
      };
      const s = raw.snapshot;
      // alpha.11's last picture (engine 12) is read as it is (Session 52): 13 only adds to it.
      if (s?.kind !== 'snapshot' || !readsEngineVersion(s.version) || typeof s.rev !== 'number') return null;
      return {
        snapshot: {
          ...s,
          version: ENGINE_STATE_VERSION,
          state: { ...s.state, version: ENGINE_STATE_VERSION },
        },
        offsetMs: typeof raw.offsetMs === 'number' ? raw.offsetMs : 0,
      };
    } catch {
      return null;
    }
  }

  writeShow(snapshot: EngineSnapshotMessage, offsetMs: number): void {
    // Not synced to the disk: no secret, and written up to once a second during a show, on Main's thread. A short
    // one after a power cut is read as none (readShow), as on a first start.
    writePrivateState(
      this.showFile,
      JSON.stringify({ savedAt: new Date().toISOString(), offsetMs, snapshot }),
      { flush: false },
    );
  }
}

/**
 * The pairing on disk as Main changes it (X08, motion's SHOULD-1). node.json holds the node's token, so each write
 * waits for the disk, on Main's thread, and Main sends every node its screens up to ten times a second while a
 * picture is adjusted. So screens that would not change what is kept are never written, and a change of screens is
 * written at most once a second, the last one. A pairing, Main's new name or a display's key is written at once, and
 * what waits at quit. Once unpaired, nothing that waited is written: it would bring the token back.
 */
export class PairingSaver {
  private timer: NodeJS.Timeout | null = null;
  private waiting: NodeFile | null = null;
  private kept: string | null;
  /** A write has failed and none has landed since: the log has said so once (F13). */
  private failing = false;

  constructor(
    private readonly o: {
      store: Pick<NodeStore, 'write' | 'forget'>;
      /** What is on disk now (the pairing loaded at the start), or null. */
      kept: NodeFile | null;
      warn: (line: string) => void;
      everyMs?: number;
    },
  ) {
    this.kept = o.kept ? keptPairing(o.kept) : null;
  }

  /**
   * A pairing, Main's new name or a display's key: written at once, taking the screens waiting with it. One that
   * cannot be written still throws to its caller, and waits: tried again a second later, or at quit (F12). One that is
   * what is on disk already (Main's name and addresses at each connection, mostly unchanged) is not written (F14).
   */
  now(state: NodeFile): void {
    this.drop();
    if (keptPairing(state) === this.kept) return;
    try {
      this.o.store.write(state);
    } catch (error) {
      this.waiting = state;
      this.arm();
      throw error;
    }
    this.kept = keptPairing(state);
    this.failing = false;
  }

  /** Main's screens: nothing when what is kept would not change; else the last, at most once a second. */
  screens(state: NodeFile): void {
    if (keptPairing(state) === this.kept) {
      // Unchanged, or a change undone before it was written.
      this.drop();
      return;
    }
    this.waiting = state;
    this.arm();
  }

  /** What waits, written a second from the first change (never moved later by the next: a drag cannot starve it). */
  private arm(): void {
    this.timer ??= setTimeout(() => {
      this.timer = null;
      this.flush();
    }, this.o.everyMs ?? 1000);
  }

  /**
   * What waits, written now (a second after a change, and at quit). Never throws: a failure is logged, once until a
   * write lands again (a failing disk during a drag, F13), and what it tried waits again, for the next change's write or
   * the quit's (F16).
   */
  flush(): void {
    const state = this.waiting;
    this.drop();
    if (!state) return;
    try {
      this.o.store.write(state);
      this.kept = keptPairing(state);
      this.failing = false;
    } catch (error) {
      this.waiting = state;
      if (this.failing) return;
      this.failing = true;
      const code =
        error instanceof Error && 'code' in error && typeof error.code === 'string' ? error.code : 'error';
      // What waits is Main's screens, or a pairing, name or display key now() could not write (F12): name the file.
      this.o.warn(`Node: node.json could not be written (${code})`);
    }
  }

  /** Unpaired: what waits is dropped (it would bring the token back), and the file goes. */
  forget(): void {
    this.drop();
    this.kept = null;
    this.o.store.forget();
  }

  private drop(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.waiting = null;
  }
}

/** Keep the last show state on disk, at most once a second, never in the way of a change. */
export class ShowSaver {
  private timer: NodeJS.Timeout | null = null;
  private pending: { snapshot: EngineSnapshotMessage; offsetMs: number } | null = null;

  constructor(
    private readonly store: NodeStore,
    private readonly warn: (message: string) => void,
    private readonly everyMs = 1000,
  ) {}

  update(snapshot: EngineSnapshotMessage, offsetMs: number): void {
    this.pending = { snapshot, offsetMs };
    this.timer ??= setTimeout(() => {
      this.flush();
    }, this.everyMs);
  }

  flush(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const p = this.pending;
    this.pending = null;
    if (!p) return;
    try {
      this.store.writeShow(p.snapshot, p.offsetMs);
    } catch (error) {
      this.warn(`Could not keep the last picture (${(error as Error).message})`);
    }
  }
}
