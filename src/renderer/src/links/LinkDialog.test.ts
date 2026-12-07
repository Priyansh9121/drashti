import { Children, isValidElement, type ReactElement, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LinkDownloadOptions, LinkView } from '../../../shared/links';
import { usePlaylists } from '../playlists/playlist-store';
import { LinkDialog } from './LinkDialog';
import { useLinks } from './link-store';

// Run the actual dialog's hooks and event closures without a DOM. Field/Dialog children stay as
// React elements, so the controls and options inspected here are the ones the operator uses.
const hooks = vi.hoisted(() => {
  const slots: unknown[] = [];
  let at = 0;
  return {
    reset: () => {
      slots.length = 0;
      at = 0;
    },
    render: () => {
      at = 0;
    },
    useState: (initial: unknown) => {
      const index = at++;
      if (!(index in slots)) slots[index] = initial;
      return [
        slots[index],
        (value: unknown) => {
          slots[index] = value;
        },
      ];
    },
  };
});
vi.mock('react', async (original) => ({
  ...(await original<typeof import('react')>()),
  useState: hooks.useState,
  useCallback: (callback: unknown) => callback,
  useEffect: () => undefined,
  useDebugValue: () => undefined,
  useSyncExternalStore: (_subscribe: unknown, getSnapshot: () => unknown) => getSnapshot(),
}));
vi.mock('zustand', async (original) => {
  const actual = await original<typeof import('zustand')>();
  return {
    ...actual,
    create: (initialize: Parameters<typeof actual.create>[0]) => {
      const store = actual.create(initialize);
      return Object.assign((select: (state: unknown) => unknown) => select(store.getState()), store);
    },
  };
});

type Element = ReactElement<Record<string, unknown>>;
const URL = 'https://www.youtube.com/watch?v=AAAAAAAAAAA';
const VIEW: LinkView = {
  phase: 'looked',
  kind: 'youtube',
  link: URL,
  look: {
    shape: 'video',
    name: 'Placeholder video',
    size: null,
    video: {
      title: 'Placeholder video',
      duration: 60,
      soundBytes: 1_000_000,
      heights: [
        { height: 1080, bytes: 10_000_000 },
        { height: 720, bytes: 5_000_000 },
      ],
    },
  },
  folder: '/placeholder',
  suggestedName: 'Placeholder video',
  progress: null,
  waitingFor: null,
  message: null,
  saved: null,
  notTaken: [],
  fitted: [],
  maxHeight: 1080,
  runId: null,
  choice: null,
  playlist: null,
  waiting: [],
  waitingAdded: null,
  lastPlaylist: null,
};
const starts: { audio: boolean; intoPlaylist: boolean; options?: LinkDownloadOptions }[] = [];

function render(): Element {
  hooks.render();
  const outer = LinkDialog();
  if (!outer || typeof outer.type !== 'function') throw new Error('No link window');
  return (outer.type as (props: unknown) => Element)(outer.props);
}

function find(tree: ReactNode, predicate: (element: Element) => boolean): Element | undefined {
  if (!isValidElement(tree)) return undefined;
  const element = tree as Element;
  if (predicate(element)) return element;
  for (const child of Children.toArray(element.props['children'] as ReactNode)) {
    const found = find(child, predicate);
    if (found) return found;
  }
  return undefined;
}

function control(tree: ReactNode, id: string): Element {
  const found = find(tree, (element) => element.props['data-testid'] === id);
  if (!found) throw new Error(`Missing control ${id}`);
  return found;
}
function change(tree: ReactNode, id: string, value: string): Element {
  const onChange = control(tree, id).props['onChange'] as (event: { target: { value: string } }) => void;
  onChange({ target: { value } });
  return render();
}
const values = (element: Element) =>
  Children.toArray(element.props['children'] as ReactNode)
    .filter(isValidElement)
    .map((child) => (child.props as Record<string, unknown>)['value']);

beforeEach(() => {
  hooks.reset();
  starts.length = 0;
  usePlaylists.setState({ openId: null, tree: [] });
  useLinks.setState({ open: true, audio: null, view: VIEW, request: null, problem: null });
  (globalThis as { window?: unknown }).window = {
    drashti: {
      links: {
        view: () => Promise.resolve(VIEW),
        onChanged: () => () => undefined,
        onOpen: () => () => undefined,
        reset: () => Promise.resolve({ ok: true, view: VIEW }),
        start: (_url: string, audio: boolean, intoPlaylist: boolean, options?: LinkDownloadOptions) => {
          starts.push({ audio, intoPlaylist, options });
          return Promise.resolve({ ok: true, view: { ...VIEW, phase: 'looking' } });
        },
      },
    },
  };
});

describe('From a Link format controls', () => {
  it('offers MP4 by default and MP3 audio with matching extension, quality and submitted request', async () => {
    let tree = change(render(), 'link-text', URL);
    expect(control(tree, 'link-format').props['value']).toBe('mp4');
    expect(values(control(tree, 'link-format'))).toEqual(['mp4', 'mp3']);
    expect(control(tree, 'link-quality').props['value']).toBe('1080');
    tree = change(tree, 'link-format', 'mp3');
    expect(control(tree, 'link-quality').props['value']).toBe('0');
    expect(values(control(tree, 'link-quality'))).toEqual(['0', '192', '128']);
    expect(
      find(tree, (element) => element.type === 'span' && element.props['children'] === '.mp3'),
    ).toBeDefined();
    tree = change(tree, 'link-quality', '128');
    const form = find(tree, (element) => element.type === 'form');
    expect(form).toBeDefined();
    (form?.props['onSubmit'] as (event: { preventDefault: () => void }) => void)({
      preventDefault: () => undefined,
    });
    await expect
      .poll(() => starts)
      .toEqual([
        {
          audio: true,
          intoPlaylist: false,
          options: { name: 'Placeholder video', captions: true, quality: 128 },
        },
      ]);
  });

  it('resets incompatible quality when switching formats, without changing the typed name', () => {
    let tree = change(render(), 'link-text', URL);
    tree = change(tree, 'link-name', 'My placeholder sound');
    tree = change(tree, 'link-quality', '720');
    tree = change(tree, 'link-format', 'mp3');
    expect(control(tree, 'link-quality').props['value']).toBe('0');
    tree = change(tree, 'link-quality', '192');
    tree = change(tree, 'link-format', 'mp4');
    expect(control(tree, 'link-quality').props['value']).toBe('1080');
    expect(control(tree, 'link-name').props['value']).toBe('My placeholder sound');
    expect(
      find(tree, (element) => element.type === 'span' && element.props['children'] === '.mp4'),
    ).toBeDefined();
  });

  it('keeps Audio MP3-only and Dropbox’s original type without a conversion selector', () => {
    useLinks.setState({ audio: { playlistId: 'audio-placeholder' } });
    let tree = change(render(), 'link-text', URL);
    expect(tree.props['title']).toBe('Import YouTube sound (MP3)');
    expect(find(tree, (element) => element.props['data-testid'] === 'link-format')).toBeUndefined();
    expect(control(tree, 'link-quality').props['value']).toBe('0');
    expect(
      find(tree, (element) => element.type === 'span' && element.props['children'] === '.mp3'),
    ).toBeDefined();
    const dropbox = 'https://www.dropbox.com/s/placeholder/clip.mp4?dl=1';
    useLinks.setState({
      audio: null,
      view: { ...VIEW, kind: 'dropbox', link: dropbox, look: { shape: 'file', name: 'clip.mp4', size: 100 } },
    });
    tree = change(tree, 'link-text', dropbox);
    expect(find(tree, (element) => element.props['data-testid'] === 'link-format')).toBeUndefined();
    expect(find(tree, (element) => element.props['data-testid'] === 'link-quality')).toBeUndefined();
    expect(
      find(tree, (element) => element.type === 'span' && element.props['children'] === '.mp4'),
    ).toBeDefined();
  });
});
