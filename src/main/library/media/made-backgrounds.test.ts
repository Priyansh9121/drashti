import { EventEmitter } from 'node:events';
import { beforeEach, expect, it, vi } from 'vitest';
import { IPC } from '../../../shared/bridge/ipc';
import { ipcChannelAllowed, PAGE_METHODS, type IpcPage } from '../../../shared/bridge/ipc-policy';
import type { KeptPicture } from './library-pictures';
import { registerMadeBackgrounds } from './made-backgrounds';

const handlers = vi.hoisted(() => new Map<string, (...args: unknown[]) => unknown>());
vi.mock('../../ipc/handle', () => ({
  handle: (channel: string, run: (...args: unknown[]) => unknown) => {
    handlers.set(channel, run);
  },
}));

const jpeg = (size = 200) => {
  const bytes = new Uint8Array(size);
  bytes.set([0xff, 0xd8, 0xff]);
  return bytes;
};
const made = { kind: 'felt', colours: 'red', jpeg: jpeg() };
const keep = vi.fn((_jpeg: Uint8Array, _fileName: string, _signal: AbortSignal) =>
  Promise.resolve<KeptPicture>({ ok: true, mediaId: 'media-1' }),
);
/** The operator window for a wallpaper; the editor's for its own presentation. */
let allowed = (page: unknown, presentationId: string | null) =>
  presentationId === null ? page === pages.operator : page === pages.editor && presentationId === 'deck';
const pages = { operator: new EventEmitter(), editor: new EventEmitter(), output: new EventEmitter() };
const ask = (page: keyof typeof pages, ...args: unknown[]) =>
  handlers.get(IPC.library.keepBackground)?.({ sender: pages[page] }, ...args);

beforeEach(() => {
  keep.mockClear();
  registerMadeBackgrounds({ allowed: (e, id) => allowed(e.sender, id), keep });
});

it('keeps a painted one under a name of its own list, for a wallpaper or the editor’s slides', async () => {
  await expect(ask('operator', made, null)).resolves.toEqual({ ok: true, mediaId: 'media-1' });
  await expect(ask('editor', made, 'deck')).resolves.toEqual({ ok: true, mediaId: 'media-1' });
  expect(keep.mock.calls.map(([, name]) => name)).toEqual(['Felt, Warm red.jpg', 'Felt, Warm red.jpg']);
});

it('refuses another window, another presentation and a place that is no name', async () => {
  for (const [event, place] of [
    ['editor', null],
    ['operator', 'deck'],
    ['editor', 'another deck'],
    ['output', null],
    ['operator', undefined],
    ['operator', { toString: () => 'deck' }],
  ] as const)
    await expect(ask(event, made, place)).resolves.toMatchObject({ ok: false });
  expect(keep).not.toHaveBeenCalled();
});

it('refuses what is not one of the list, or no JPEG, or too large, or says more than asked', async () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  for (const wrong of [
    undefined,
    'felt',
    { ...made, kind: '../../felt' },
    { ...made, kind: 'toString' },
    { ...made, colours: 'pink' },
    { ...made, jpeg: png },
    { ...made, jpeg: new Uint8Array(0) },
    { ...made, jpeg: [0xff, 0xd8, 0xff] },
    { ...made, jpeg: jpeg(40_000_001) },
    { ...made, name: 'x.exe' },
  ])
    await expect(ask('operator', wrong, null)).resolves.toMatchObject({ ok: false });
  expect(keep).not.toHaveBeenCalled();
});

it('says the import’s own reason when it kept nothing, and gives nothing to a window let go meanwhile', async () => {
  const full = {
    ok: false,
    message: 'Not enough free space on the drive to copy Felt, Warm red.jpg (4 MB).',
  } as const;
  keep.mockResolvedValueOnce(full);
  await expect(ask('operator', made, null)).resolves.toEqual(full);
  const before = allowed;
  keep.mockImplementationOnce(() => {
    allowed = () => false;
    return Promise.resolve({ ok: true, mediaId: 'media-1' });
  });
  await expect(ask('editor', made, 'deck')).resolves.toMatchObject({ ok: false });
  allowed = before;
});

it('lets go of what this page is having kept when it no longer wants it or is closed, and of no other’s', async () => {
  const signals: AbortSignal[] = [];
  const ends: (() => void)[] = [];
  const slow = (_jpeg: Uint8Array, _name: string, signal: AbortSignal) => {
    signals.push(signal);
    return new Promise<KeptPicture>((resolve) => {
      ends.push(() => {
        resolve({ ok: !signal.aborted, mediaId: 'media-1', message: 'It was not kept.' });
      });
    });
  };
  keep.mockImplementationOnce(slow).mockImplementationOnce(slow);
  const [wall, slide] = [ask('operator', made, null), ask('editor', made, 'deck')];
  await expect(ask('operator', null, null)).resolves.toEqual({ ok: true, mediaId: null });
  expect(signals.map((s) => s.aborted)).toEqual([true, false]);
  pages.editor.emit('destroyed');
  expect(signals.map((s) => s.aborted)).toEqual([true, true]);
  for (const end of ends) end();
  await expect(wall).resolves.toMatchObject({ ok: false });
  await expect(slide).resolves.toMatchObject({ ok: false });
  expect(pages.editor.listenerCount('destroyed')).toBe(0);
  // With nothing on its way there is nothing to let go of.
  await expect(ask('editor', null, 'deck')).resolves.toEqual({ ok: true, mediaId: null });
});

it('is asked by the operator window and the slide editor, by no other page', () => {
  for (const page of Object.keys(PAGE_METHODS) as IpcPage[])
    expect(ipcChannelAllowed(page, IPC.library.keepBackground), page).toBe(
      page === 'index' || page === 'slide-editor',
    );
});
