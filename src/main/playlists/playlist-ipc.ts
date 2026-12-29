import type { IpcMainInvokeEvent } from 'electron';
import { IPC } from '../../shared/bridge/ipc';
import type { RenderSlide } from '../../shared/slides/model';
import { importPathsOf } from '../../shared/library/import-schema';
import type {
  FolderPlaylistResult,
  PlaylistResult,
  SmartFromDrop,
  SmartPlaylistView,
} from '../../shared/playlists/playlists';
import { repeatSettingsSchema } from '../../shared/playlists/repeat';
import type { ContinueAt, TodayFacts } from '../../shared/calendar/today';
import {
  idListSchema,
  itemOrderSchema,
  movedToSchema,
  newItemsSchema,
  playlistIdSchema,
  playlistNameSchema,
  positionSchema,
  rowIdsSchema,
  slotSchema,
  timerCuesSchema,
  templateRequestSchema,
} from '../../shared/playlists/playlists';
import { whenEndsSchema } from '../../shared/wallpapers/wallpapers';
import type { PlaylistRepo } from '../db/playlists/playlists';
import { handle } from '../ipc/handle';
import type { StartupReads } from '../ipc/startup-reads';
import { freeName } from './folder-playlist';
import { playlistLine } from './playlist-log';
import { simplePlaylistName } from './simple-playlist';

/*
 * The playlist requests: anyone of Drashti's pages may read playlists;
 * only the operator window may change them. Every argument is checked here.
 */

export interface PlaylistIpcDeps {
  repo: PlaylistRepo;
  fromOperator: (event: IpcMainInvokeEvent) => boolean;
  /** Tell the operator window (and the engine) that playlists changed. */
  changed: () => void;
  /** The log's line for each playlist made, deleted or put back, and by whom (playlist-log.ts). */
  log?: (line: string) => void;
  /**
   * The operator opened a playlist (Session 14: it counts as this week's for nodes), or closed it (null: Session 55,
   * Part 18, for Simple Mode's one playlist).
   */
  opened: (playlistId: string | null) => void;
  /** A presentation's first slide in its order, for a playlist card (Session 26a); null when it has none. */
  firstSlide: (presentationId: string) => RenderSlide | null;
  /** The windows' start-up reads (Session 39): a failure fails the request and is logged once. */
  reads: StartupReads;
  /** Where the operator left off (alpha.28 UI pass, P8: Today's Continue, kept by main/playlists/continue-keeper.ts). */
  continueAt?: () => ContinueAt | null;
  /** Smart playlists (Session 26c, smart-folders.ts). */
  smart?: {
    /** The folder an admin chooses for a new one (a dialog), or null. */
    pickFolder(): Promise<string | null>;
    create(folder: string): Promise<{ ok: true; id: string } | { ok: false; message: string }>;
    /** Files and folders dropped (Session 56): a smart playlist from each folder; the rest given back. */
    fromDrop(paths: readonly string[]): Promise<SmartFromDrop>;
    views(): SmartPlaylistView[];
    removeMissing(playlistId: string): string[];
    itemsRestored(itemIds: readonly string[]): void;
    /** Playlists were deleted or brought back. */
    refresh(): Promise<void>;
  };
}

const ONLY_OPERATOR = 'Only the operator window can change playlists.';
const refused: Extract<PlaylistResult, { ok: false }> = { ok: false, message: ONLY_OPERATOR };
const failed = (message: string): Extract<PlaylistResult, { ok: false }> => ({ ok: false, message });

/**
 * The playlists' changes a phone makes too (Session 54, the phone as a full Drashti: network/phones/desktop-answers.ts),
 * each as the operator window's request makes it, every argument checked alike; the windows told when something
 * changed. Simple Mode's lock and the phone's own checks are the network's.
 */
export interface PlaylistChanges {
  create: (name: unknown, parentId: unknown, isFolder: unknown) => PlaylistResult;
  rename: (playlistId: unknown, name: unknown) => PlaylistResult;
  remove: (ids: unknown) => PlaylistResult;
  restore: (ids: unknown) => PlaylistResult;
  addItems: (playlistId: unknown, at: unknown, items: unknown) => PlaylistResult;
  moveItems: (playlistId: unknown, ids: unknown, to: unknown) => PlaylistResult;
  removeItems: (ids: unknown) => PlaylistResult;
  restoreItems: (ids: unknown) => PlaylistResult;
  /** A video row's When it ends (Session 55, Part 6; from a phone too since Part 9). */
  setWhenEnds: (itemId: unknown, whenEnds: unknown) => PlaylistResult;
}

export function registerPlaylistIpc({
  repo,
  fromOperator,
  changed,
  log = () => undefined,
  opened,
  firstSlide,
  smart,
  reads,
  continueAt = () => null,
}: PlaylistIpcDeps): PlaylistChanges {
  /** Tell everyone when something changed; `what`, for the log, when playlists were made, deleted or put back. */
  const tell = (result: PlaylistResult, what?: string): PlaylistResult => {
    if (!result.ok || result.ids.length === 0) return result;
    if (what !== undefined) log(playlistLine(what, result.ids));
    changed();
    return result;
  };
  /** Run a change for the operator window. */
  const change = (event: IpcMainInvokeEvent, run: () => PlaylistResult, what?: string): PlaylistResult =>
    fromOperator(event) ? tell(run(), what) : refused;

  handle(IPC.playlists.tree, () => reads.read('playlists', () => repo.tree()));
  handle(IPC.playlists.items, (_e, playlistId) => {
    const id = playlistIdSchema.safeParse(playlistId);
    return id.success ? reads.read('playlist-items', () => repo.itemsOf(id.data)) : [];
  });
  // Answered in one go, never awaited: the cards' pictures skip a card whose answer is on its way, safe only while an
  // answer read before a write is sent before that write's event (F5's NIT 2, pinned by first-slides-ipc.test.ts).
  handle(IPC.playlists.firstSlides, (_e, presentationIds) => {
    const ids = idListSchema.max(500).safeParse(presentationIds);
    if (!ids.success) return {};
    return Object.fromEntries(ids.data.map((id) => [id, firstSlide(id)]));
  });
  // Opening is not a change to the playlist: Simple Mode's counts too. Closing one says null.
  handle(IPC.playlists.opened, (e, playlistId) => {
    const id = playlistIdSchema.nullable().safeParse(playlistId);
    if (fromOperator(e) && id.success) opened(id.data);
    return null;
  });
  // Today (alpha.28 UI pass, P8): where the operator left off and the recent playlists, the operator window's alone.
  // A read only: nothing is stamped or saved to answer it.
  handle(IPC.playlists.today, (e): TodayFacts =>
    fromOperator(e) ? { continueAt: continueAt(), recent: repo.recent() } : { continueAt: null, recent: [] },
  );
  // The changes themselves, the operator window's and a phone's alike (Session 54).
  const changes: PlaylistChanges = {
    create: (name, parentId, isFolder) => {
      const n = playlistNameSchema.safeParse(name);
      const parent = playlistIdSchema.nullable().safeParse(parentId);
      if (!n.success || !parent.success || typeof isFolder !== 'boolean')
        return failed('A name needs 1 to 200 characters.');
      const id = repo.create(n.data, parent.data, isFolder);
      return id ? { ok: true, ids: [id] } : failed('That folder no longer exists.');
    },
    rename: (playlistId, name) => {
      const id = playlistIdSchema.safeParse(playlistId);
      const n = playlistNameSchema.safeParse(name);
      if (!id.success || !n.success) return failed('A name needs 1 to 200 characters.');
      return repo.rename(id.data, n.data)
        ? { ok: true, ids: [id.data] }
        : failed('That playlist no longer exists.');
    },
    // A smart playlist deleted stops following its folder; brought back, it follows it again.
    remove: (ids) => {
      const list = idListSchema.safeParse(ids);
      if (!list.success) return failed('Nothing was removed.');
      const removed = repo.remove(list.data);
      void smart?.refresh();
      return { ok: true, ids: removed };
    },
    restore: (ids) => {
      const list = idListSchema.safeParse(ids);
      if (!list.success) return failed('Nothing was restored.');
      const restored = repo.restore(list.data);
      void smart?.refresh();
      return { ok: true, ids: restored };
    },
    addItems: (playlistId, at, items) => {
      const id = playlistIdSchema.safeParse(playlistId);
      const where = positionSchema.nullable().safeParse(at);
      const list = newItemsSchema.safeParse(items);
      if (!id.success || !where.success || !list.success) return failed('Those items cannot be added.');
      // A Repeat Slides playlist takes no videos or sounds (Session 26d), and says so.
      const refusal = repo.refusal(id.data, list.data);
      if (refusal !== null) return failed(refusal);
      const added = repo.addItems(id.data, where.data, list.data);
      return added.length > 0
        ? { ok: true, ids: added }
        : failed('That playlist, or something added, no longer exists.');
    },
    moveItems: (playlistId, ids, to) => {
      const id = playlistIdSchema.safeParse(playlistId);
      const list = rowIdsSchema.safeParse(ids);
      const where = movedToSchema.safeParse(to);
      if (!id.success || !list.success || !where.success) return failed('Those items cannot be moved.');
      if (typeof where.data !== 'number' && where.data.length !== list.data.length)
        return failed('Those items cannot be moved.');
      return repo.moveItems(id.data, list.data, where.data)
        ? { ok: true, ids: list.data }
        : failed('Those items are not all in that playlist.');
    },
    removeItems: (ids) => {
      const list = rowIdsSchema.safeParse(ids);
      return list.success ? { ok: true, ids: repo.removeItems(list.data) } : failed('Nothing was removed.');
    },
    restoreItems: (ids) => {
      const list = rowIdsSchema.safeParse(ids);
      if (!list.success) return failed('Nothing was restored.');
      const restored = repo.restoreItems(list.data);
      // A smart playlist's missing items taken out and brought back: missing again.
      smart?.itemsRestored(restored);
      return { ok: true, ids: restored };
    },
    setWhenEnds: (itemId, whenEnds) => {
      const id = playlistIdSchema.safeParse(itemId);
      const w = whenEndsSchema.safeParse(whenEnds);
      if (!id.success || !w.success) return failed('That is not something a video can do when it ends.');
      return repo.setWhenEnds(id.data, w.data)
        ? { ok: true, ids: [id.data] }
        : failed('Only a video’s row says what happens when it ends.');
    },
  };
  handle(IPC.playlists.create, (e, name, parentId, isFolder) =>
    change(
      e,
      () => changes.create(name, parentId, isFolder),
      `made by the operator (a new ${isFolder === true ? 'folder' : 'playlist'})`,
    ),
  );
  handle(IPC.playlists.rename, (e, playlistId, name) => change(e, () => changes.rename(playlistId, name)));
  handle(IPC.playlists.remove, (e, ids) => change(e, () => changes.remove(ids), 'deleted by the operator'));
  handle(IPC.playlists.restore, (e, ids) =>
    change(e, () => changes.restore(ids), 'put back by the operator (Undo)'),
  );
  handle(IPC.playlists.addItems, (e, playlistId, at, items) =>
    change(e, () => changes.addItems(playlistId, at, items)),
  );
  handle(IPC.playlists.addToFolder, (e, folderId, items): FolderPlaylistResult => {
    if (!fromOperator(e)) return refused;
    const id = playlistIdSchema.safeParse(folderId);
    const list = newItemsSchema.safeParse(items);
    if (!id.success || !list.success) return failed('Those items cannot be added to the folder.');
    const there = new Set(repo.idsNow().map((n) => n.id));
    const added = repo.addToFolder(id.data, list.data);
    if (!added) return failed('That folder, or something added, no longer exists.');
    if (!there.has(added.playlistId))
      log(playlistLine('made for what the operator put in a folder', [added.playlistId]));
    if (added.ids.length > 0) changed();
    return { ok: true, ...added };
  });
  // Simple Mode with none open (alpha.33): its playlist for the day, made with the first things added there. Never
  // named as one the operator deleted (alpha.15), so it is never taken for the deleted one come back.
  handle(IPC.playlists.startWith, (e, items): FolderPlaylistResult => {
    if (!fromOperator(e)) return refused;
    const list = newItemsSchema.safeParse(items);
    if (!list.success) return failed('Those items cannot be added.');
    const made = repo.startWith(freeName(repo, simplePlaylistName(new Date()), true), list.data);
    if (!made) return failed('What was added is no longer in the library.');
    log(playlistLine('made for the first thing the operator added in Simple Mode', [made.playlistId]));
    changed();
    return { ok: true, ...made };
  });
  handle(IPC.playlists.moveItems, (e, playlistId, ids, to) =>
    change(e, () => changes.moveItems(playlistId, ids, to)),
  );
  handle(IPC.playlists.removeItems, (e, ids) => change(e, () => changes.removeItems(ids)));
  handle(IPC.playlists.restoreItems, (e, ids) => change(e, () => changes.restoreItems(ids)));
  handle(IPC.playlists.fillPlaceholder, (e, itemId, presentationId) =>
    change(e, () => {
      const item = playlistIdSchema.safeParse(itemId);
      const pid = playlistIdSchema.safeParse(presentationId);
      if (!item.success || !pid.success) return failed('That placeholder cannot be filled.');
      return repo.fillPlaceholder(item.data, pid.data)
        ? { ok: true, ids: [item.data] }
        : failed(
            'Only a placeholder can be filled, with a presentation still in the library or a loaded passage.',
          );
    }),
  );
  handle(IPC.playlists.setItemOrder, (e, itemId, order) =>
    change(e, () => {
      const item = playlistIdSchema.safeParse(itemId);
      const o = itemOrderSchema.safeParse(order);
      if (!item.success || !o.success) return failed('That order is not valid.');
      return repo.setItemOrder(item.data, o.data)
        ? { ok: true, ids: [item.data] }
        : failed('That arrangement is not part of the presentation.');
    }),
  );
  handle(IPC.playlists.renameHeader, (e, itemId, label) =>
    change(e, () => {
      const item = playlistIdSchema.safeParse(itemId);
      const n = playlistNameSchema.safeParse(label);
      if (!item.success || !n.success) return failed('A header needs 1 to 200 characters.');
      return repo.renameHeader(item.data, n.data)
        ? { ok: true, ids: [item.data] }
        : failed('That header no longer exists.');
    }),
  );

  handle(IPC.playlists.templates, () => reads.read('playlists', () => repo.tree(true)));
  handle(IPC.playlists.saveAsTemplate, (e, playlistId, request) =>
    change(
      e,
      () => {
        const id = playlistIdSchema.safeParse(playlistId);
        const r = templateRequestSchema.safeParse(request);
        if (!id.success || !r.success) return failed('A template needs a name (1 to 200 characters).');
        if (repo.isTemplate(id.data)) return failed('That is a template already.');
        const made = repo.saveAsTemplate(id.data, r.data.name, r.data.slots);
        return made ? { ok: true, ids: [made] } : failed('That playlist no longer exists.');
      },
      'made by the operator (a template)',
    ),
  );
  handle(IPC.playlists.newFromTemplate, (e, templateId, name, parentId) =>
    change(
      e,
      () => {
        const id = playlistIdSchema.safeParse(templateId);
        const n = playlistNameSchema.safeParse(name);
        const parent = playlistIdSchema.nullable().safeParse(parentId);
        if (!id.success || !n.success || !parent.success)
          return failed('A playlist needs a name (1 to 200 characters).');
        const made = repo.newFromTemplate(id.data, n.data, parent.data);
        return made ? { ok: true, ids: [made] } : failed('That template, or the folder, no longer exists.');
      },
      'made by the operator (from a template)',
    ),
  );
  handle(IPC.playlists.editSlot, (e, itemId, slot) =>
    change(e, () => {
      const id = playlistIdSchema.safeParse(itemId);
      const s = slotSchema.safeParse(slot);
      if (!id.success || !s.success) return failed('A slot needs a name (1 to 200 characters).');
      return repo.editSlot(id.data, s.data.label, s.data.category)
        ? { ok: true, ids: [id.data] }
        : failed('Only a slot can be renamed this way.');
    }),
  );
  handle(IPC.playlists.setTimers, (e, itemId, cues) =>
    change(e, () => {
      const id = playlistIdSchema.safeParse(itemId);
      const c = timerCuesSchema.safeParse(cues);
      if (!id.success || !c.success) return failed('Those timer cues cannot be set.');
      return repo.setTimers(id.data, c.data)
        ? { ok: true, ids: [id.data] }
        : failed('Only a presentation, media or passage item runs timers when it goes up.');
    }),
  );
  // When it ends (Session 55, Part 6): a video row's Wallpaper, Next item, Loop or Freeze.
  handle(IPC.playlists.setWhenEnds, (e, itemId, whenEnds) =>
    change(e, () => changes.setWhenEnds(itemId, whenEnds)),
  );
  // Duplicate (Session 55, Part 4): "<name> copy" beside it, with its rows in their order.
  handle(IPC.playlists.duplicate, (e, playlistId) =>
    change(
      e,
      () => {
        const id = playlistIdSchema.safeParse(playlistId);
        if (!id.success) return failed('That playlist no longer exists.');
        const made = repo.duplicate(id.data);
        return made
          ? { ok: true, ids: [made] }
          : failed('Only a playlist (not a folder or a template) can be duplicated.');
      },
      'made by the operator (Duplicate)',
    ),
  );
  // A slide's row dragged out of its deck (Session 55, Part 4b): an item of its own, the deck keeping the rest.
  handle(IPC.playlists.splitItem, (e, itemId, rest, alone, at) =>
    change(e, () => {
      const item = playlistIdSchema.safeParse(itemId);
      const r = itemOrderSchema.safeParse(rest);
      const a = itemOrderSchema.safeParse(alone);
      const where = positionSchema.safeParse(at);
      if (!item.success || !r.success || !a.success || !where.success)
        return failed('That slide cannot be moved.');
      const made = repo.splitItem(item.data, r.data, a.data, where.data);
      return made ? { ok: true, ids: [made] } : failed('That item, or its presentation, no longer exists.');
    }),
  );
  handle(IPC.playlists.undoSplit, (e, itemId, order, madeId) =>
    change(e, () => {
      const item = playlistIdSchema.safeParse(itemId);
      const o = itemOrderSchema.safeParse(order);
      const made = playlistIdSchema.safeParse(madeId);
      if (!item.success || !o.success || !made.success) return failed('That cannot be undone.');
      return repo.undoSplit(item.data, o.data, made.data)
        ? { ok: true, ids: [item.data, made.data] }
        : failed('Those items are no longer there.');
    }),
  );
  // ---- Repeat Slides (Session 26d) --------------------------------------------------------
  handle(IPC.playlists.createRepeat, (e, parentId) =>
    change(
      e,
      () => {
        const parent = playlistIdSchema.nullable().safeParse(parentId);
        if (!parent.success) return failed('That folder no longer exists.');
        const id = repo.createRepeat('Repeat Slides', parent.data);
        return id ? { ok: true, ids: [id] } : failed('That folder no longer exists.');
      },
      'made by the operator (Repeat Slides)',
    ),
  );
  handle(IPC.playlists.setRepeat, (e, playlistId, settings) =>
    change(e, () => {
      const id = playlistIdSchema.safeParse(playlistId);
      const s = repeatSettingsSchema.safeParse(settings);
      if (!id.success) return failed('That playlist no longer exists.');
      if (!s.success)
        return failed(
          'Each slide is up for 3 to 600 seconds, and a transition takes 0.3 to 3 seconds, never more than half of that.',
        );
      return repo.setRepeatSettings(id.data, s.data)
        ? { ok: true, ids: [id.data] }
        : failed('That Repeat Slides playlist no longer exists.');
    }),
  );
  // ---- smart playlists (Session 26c) -----------------------------------------------------
  handle(IPC.playlists.smartViews, () => smart?.views() ?? []);
  handle(IPC.playlists.createSmart, async (e) => {
    if (!fromOperator(e)) return refused;
    if (!smart) return failed('Smart playlists are not available.');
    const folder = await smart.pickFolder();
    if (folder === null) return { ok: true, ids: [] };
    const made = await smart.create(folder);
    return made.ok ? { ok: true, ids: [made.id] } : failed(made.message);
  });
  // Files and folders dropped (Session 56, the owner's item 5): a smart playlist from each folder, at once, nothing
  // asked; the rest given back, for the drop's own place (with no smart playlists here, all of them).
  handle(IPC.playlists.createSmartFrom, async (e, paths): Promise<SmartFromDrop> => {
    const list = importPathsOf(paths);
    if (!fromOperator(e) || !list.ok)
      return { made: [], files: [], problems: [list.ok ? ONLY_OPERATOR : list.message] };
    // Each one made tells the window and the engine itself (as Smart Playlist from a Folder… does).
    return smart ? smart.fromDrop(list.paths) : { made: [], files: list.paths, problems: [] };
  });
  handle(IPC.playlists.removeMissing, (e, playlistId) =>
    change(e, () => {
      const id = playlistIdSchema.safeParse(playlistId);
      if (!id.success || !smart) return failed('That playlist no longer exists.');
      return { ok: true, ids: smart.removeMissing(id.data) };
    }),
  );
  handle(IPC.playlists.addSlot, (e, playlistId, at, slot) =>
    change(e, () => {
      const id = playlistIdSchema.safeParse(playlistId);
      const where = positionSchema.nullable().safeParse(at);
      const s = slotSchema.safeParse(slot);
      if (!id.success || !where.success || !s.success)
        return failed('A slot needs a name (1 to 200 characters).');
      const made = repo.addSlot(id.data, where.data, s.data.label, s.data.category);
      return made ? { ok: true, ids: [made] } : failed('That playlist no longer exists.');
    }),
  );

  // A phone's (Session 54): the same changes, the windows and the engine told when something changed.
  const told =
    <A extends unknown[]>(run: (...args: A) => PlaylistResult, what?: string) =>
    (...args: A): PlaylistResult =>
      tell(run(...args), what);
  return {
    create: told(changes.create, 'made from a phone'),
    rename: told(changes.rename),
    remove: told(changes.remove, 'deleted from a phone'),
    restore: told(changes.restore, 'put back from a phone (Undo)'),
    addItems: told(changes.addItems),
    moveItems: told(changes.moveItems),
    removeItems: told(changes.removeItems),
    restoreItems: told(changes.restoreItems),
    setWhenEnds: told(changes.setWhenEnds),
  };
}
