import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NO_COUNTS, emptyTotals } from '../../../../shared/library/import';
import type { NewItem, PlaylistNode } from '../../../../shared/playlists/playlists';
import { undoRemoval, useUndo } from '../../library/undo/undo';
import { useMode } from '../../operator/top-bar/mode-store';
import {
  addToLibraryFolder,
  createNode,
  importIntoLibraryFolder,
  openImportDestination,
  usePlaylists,
} from './playlist-store';

const node = (id: string, isFolder: boolean): PlaylistNode => ({
  id,
  name: `Placeholder ${id}`,
  isFolder,
  kind: 'normal',
  parentId: isFolder ? null : 'folder',
  itemCount: 0,
  placeholders: 0,
  imported: false,
  template: false,
});
const addToFolder = vi.fn();
const removeItems = vi.fn();
const importFiles = vi.fn();
let release: (() => void) | null;
const made: NewItem[] = [{ kind: 'media', mediaId: 'clip' }];

beforeEach(() => {
  release = null;
  addToFolder.mockReset().mockResolvedValue({ ok: true, playlistId: 'child', ids: ['new-row'] });
  removeItems.mockReset().mockResolvedValue({ ok: true, ids: ['new-row'] });
  importFiles.mockReset().mockImplementation(
    () =>
      new Promise((resolve) => {
        release = () => resolve({ ok: true, run: { id: 'run' } });
      }),
  );
  useMode.setState({ mode: 'pro' });
  useUndo.setState({ stack: [] });
  usePlaylists.setState({
    tree: [node('folder', true), node('elsewhere', true)],
    templates: [],
    openId: null,
    selectedNodeId: 'folder',
    items: [],
    closed: ['folder'],
    problem: null,
  });
  (globalThis as { window?: unknown }).window = {
    drashti: {
      playlists: {
        create: () => Promise.resolve({ ok: true, ids: ['child'] }),
        addToFolder,
        removeItems,
        tree: () => Promise.resolve([node('folder', true), node('elsewhere', true), node('child', false)]),
        templates: () => Promise.resolve([]),
        items: () => Promise.resolve([]),
        opened: () => Promise.resolve(null),
      },
      library: {
        importPaths: importFiles,
        getImportReport: () =>
          Promise.resolve({
            id: 'run',
            status: 'done',
            paths: ['/placeholder/clip.webm'],
            totals: emptyTotals(),
            items: [
              {
                id: 'report-row',
                sourcePath: '/placeholder/clip.webm',
                format: 'media',
                outcome: 'imported',
                name: 'Placeholder clip',
                target: { kind: 'media', id: 'clip' },
                counts: NO_COUNTS,
                message: null,
                issues: [],
              },
            ],
          }),
      },
    },
  };
});

describe('a folder destination captured by drops and imports', () => {
  it.each(['pro', 'simple'] as const)(
    'opens its playlist and adds only the operation’s rows to Undo in %s',
    async (mode) => {
      useMode.setState({ mode });
      await addToLibraryFolder('folder', made);
      expect(addToFolder).toHaveBeenCalledExactlyOnceWith('folder', made);
      expect(usePlaylists.getState().openId).toBe('child');
      expect(usePlaylists.getState().closed).not.toContain('folder');
      expect(useUndo.getState().stack).toHaveLength(1);
      await undoRemoval();
      expect(removeItems).toHaveBeenCalledExactlyOnceWith(['new-row']);
    },
  );

  it('a duplicate-only delivery succeeds and makes no Undo step', async () => {
    addToFolder.mockResolvedValue({ ok: true, playlistId: 'child', ids: [] });
    await expect(addToLibraryFolder('folder', made)).resolves.toEqual([]);
    expect(useUndo.getState().stack).toEqual([]);
    expect(usePlaylists.getState().openId).toBe('child');
  });

  it('more than 500 go in a part at a time, with one Undo (alpha.31: all were refused)', async () => {
    addToFolder.mockImplementation((_folder: string, items: NewItem[]) =>
      Promise.resolve(
        items.length > 500
          ? { ok: false, message: 'Those items cannot be added to the folder.' }
          : {
              ok: true,
              playlistId: 'child',
              ids: items.map((i) => (i.kind === 'media' ? `row ${i.mediaId}` : '')),
            },
      ),
    );
    const many = Array.from({ length: 501 }, (_, n): NewItem => ({ kind: 'media', mediaId: String(n) }));
    const ids = await addToLibraryFolder('folder', many);
    expect(ids).toEqual(many.map((_, n) => `row ${String(n)}`));
    expect(useUndo.getState().stack).toHaveLength(1);
    await undoRemoval();
    expect(removeItems).toHaveBeenCalledExactlyOnceWith(ids);
  });

  it('keeps the chosen folder while the import runs and a different folder is selected', async () => {
    const pending = importIntoLibraryFolder('folder', ['/placeholder/clip.webm']);
    usePlaylists.setState({ selectedNodeId: 'elsewhere' });
    release?.();
    await pending;
    expect(addToFolder).toHaveBeenCalledExactlyOnceWith('folder', made);
    expect(usePlaylists.getState().openId).toBe('child');
  });

  it('reports a deleted destination without making an Undo step', async () => {
    addToFolder.mockResolvedValue({ ok: false, message: 'That folder no longer exists.' });
    await expect(addToLibraryFolder('folder', made)).rejects.toThrow('That folder no longer exists.');
    expect(usePlaylists.getState().problem).toBe('That folder no longer exists.');
    expect(useUndo.getState().stack).toEqual([]);
    expect(usePlaylists.getState().openId).toBeNull();
  });
});

describe('implicit import destination', () => {
  it('captures the selected folder without asking for another one', async () => {
    const destination = openImportDestination();
    expect(destination).not.toBeNull();
    usePlaylists.setState({ selectedNodeId: 'elsewhere' });
    await destination?.(made);
    expect(addToFolder).toHaveBeenCalledExactlyOnceWith('folder', made);
  });

  it('does not choose an absent or template destination', () => {
    usePlaylists.setState({ selectedNodeId: 'missing' });
    expect(openImportDestination()).toBeNull();
    usePlaylists.setState({
      selectedNodeId: 'template',
      tree: [{ ...node('template', true), template: true }],
    });
    expect(openImportDestination()).toBeNull();
  });
});

it('opens a newly created playlist immediately so a following drop has a destination', async () => {
  await createNode(false, null);
  expect(usePlaylists.getState().openId).toBe('child');
  expect(usePlaylists.getState().renaming).toBe('child');
  expect(openImportDestination()).not.toBeNull();
});

it('does not silently target an explicitly closed playlist merely because its tree row remains selected', () => {
  usePlaylists.setState({ openId: null, selectedNodeId: 'child', tree: [node('child', false)] });
  expect(openImportDestination()).toBeNull();
});
