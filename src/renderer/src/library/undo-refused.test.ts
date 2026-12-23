import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RevisionResult } from '../../../shared/library';

/*
 * Undo of a kept change that main refuses to put back now (gatekeeper27 P5, the owner's O6 A): main answers why, in
 * the owner's words, and that it can be tried again. The window shows those words, says nothing as undone, and keeps
 * the step where it was, so Undo again tries it again. Placeholder names only.
 */

const FULL = 'Could not undo: this computer’s drive is full. Free some space on it, then Undo again.';
const NOT_SAVED = 'Could not undo: the change couldn’t be saved. Undo again to try once more.';

/** What main answers the next Undo of a kept change (a refusal to try again, P5), and the ids asked. */
let answer: RevisionResult | { ok: false; message: string; again: true } = { ok: true, presentationId: 'p1' };
let asked: string[] = [];
/** The slide editor's window telling this one its slides were saved (open-editor.ts listens). */
let saved: ((s: { presentationId: string; name: string; revisionId: string }) => void) | null = null;

beforeEach(() => {
  vi.resetModules();
  answer = { ok: true, presentationId: 'p1' };
  asked = [];
  saved = null;
  (globalThis as { window?: unknown }).window = {
    drashti: {
      library: {
        restoreRevision: (id: string) => {
          asked.push(id);
          return Promise.resolve(answer);
        },
        saveWords: () => Promise.resolve({ ok: true, revisionId: 'r-words' }),
      },
      slideEditor: {
        onSaved: (listener: typeof saved) => {
          saved = listener;
          return () => undefined;
        },
        onSlideMade: () => () => undefined,
      },
    },
  };
});

async function loaded() {
  const undo = await import('./undo');
  const { useMode } = await import('../operator/mode-store');
  const { useNotice } = await import('../operator/actions');
  useMode.setState({ mode: 'pro' });
  useNotice.setState({ text: null });
  return {
    ...undo,
    texts: () => undo.useUndo.getState().stack.map((s) => s.text),
    said: () => undo.useUndo.getState().said,
    notice: () => useNotice.getState().text,
    /** Undo, refused or not: false when nothing was undone. */
    tryUndo: () => undo.undoRemoval().catch(() => false),
  };
}

describe('Undo of a kept change that main refuses now says why and stays for Undo again (P5)', () => {
  it('words saved in the words editor, the drive full: the owner’s words, and Undo again puts them back', async () => {
    const u = await loaded();
    const words = await import('./words-store');
    words.useWords.setState({
      open: { mode: 'edit', presentationId: 'p2', name: 'Placeholder A' },
      name: 'Placeholder A',
      text: 'Placeholder line',
      loadedText: '',
      mode: 'all',
    });
    await words.saveWords();
    const before = u.said();
    answer = { ok: false, message: FULL, again: true };
    expect(await u.tryUndo(), 'nothing was undone').toBe(false);
    expect(u.notice()).toBe(FULL);
    expect(u.said(), 'nothing said as undone').toEqual(before);
    expect(u.texts(), 'the step stays').toEqual(['Edited the words of “Placeholder A”']);
    answer = { ok: true, presentationId: 'p2' };
    expect(await u.tryUndo()).toBe(true);
    expect(asked).toEqual(['r-words', 'r-words']);
    expect(u.said().text).toBe('Undone: Edited the words of “Placeholder A”');
  });

  it('slides saved in the editor’s window, the change not saved: the owner’s words, the step where it was', async () => {
    const u = await loaded();
    u.pushRemoval({ text: 'Removed “Placeholder first”', restore: () => Promise.resolve({ ok: true }) });
    const { connectSlideEditorSaves } = await import('../editor/open-editor');
    connectSlideEditorSaves();
    saved?.({ presentationId: 'p1', name: 'Placeholder B', revisionId: 'r-slides' });
    u.pushRemoval({ text: 'Removed “Placeholder last”', restore: () => Promise.resolve({ ok: true }) });
    const before = u.said();
    answer = { ok: false, message: NOT_SAVED, again: true };
    // The last step first, then the kept change.
    expect(await u.tryUndo()).toBe(true);
    const between = u.said();
    expect(await u.tryUndo()).toBe(false);
    expect(u.notice()).toBe(NOT_SAVED);
    expect(u.said(), 'nothing more said as undone').toEqual(between);
    expect(between).not.toEqual(before);
    expect(u.texts(), 'the step where it was').toEqual([
      'Removed “Placeholder first”',
      'Edited the slides of “Placeholder B”',
    ]);
  });

  it('control: main’s answer that nothing is left to undo still lets the step go (P8)', async () => {
    const u = await loaded();
    const { connectSlideEditorSaves } = await import('../editor/open-editor');
    connectSlideEditorSaves();
    saved?.({ presentationId: 'p1', name: 'Placeholder C', revisionId: 'r-gone' });
    answer = { ok: false, message: 'There is nothing to undo there any more.' };
    expect(await u.tryUndo()).toBe(false);
    expect(u.texts()).toEqual([]);
  });
});

/*
 * alpha.31: the same for every other Undo. Main answers a change the library refused with `again` (ipc/handle.ts): it
 * is not said as undone, the operator reads why, and the step can be pressed again once the drive has room.
 */
describe('any Undo the library refuses says why, is not called undone, and can be pressed again (alpha.31)', () => {
  const NOT_NOW = { ok: false as const, message: 'Not saved: this computer’s drive is full.', again: true };
  /** What main answers next, by the request's name ("music.restore"); without one, done. */
  let next: Record<string, unknown[]> = {};
  let calls: string[] = [];

  beforeEach(() => {
    next = {};
    calls = [];
    const group = (name: string) =>
      new Proxy(
        {},
        {
          get: (_g, method: string) => (id: unknown) => {
            const call = `${name}.${method}`;
            calls.push(`${call} ${String(id)}`);
            const done = {
              ok: true,
              ids: [id].flat(),
              view: null,
              points: { startMs: 1, endMs: 2 },
              before: {},
            };
            return Promise.resolve(next[call]?.shift() ?? done);
          },
        },
      );
    (globalThis as { window?: unknown }).window = {
      addEventListener: () => undefined,
      drashti: new Proxy({}, { get: (_d, name: string) => group(name) }),
    };
  });

  it.each([
    ['music.restore', async () => (await import('../music/music-store')).deleteMusic('m', 'Placeholder')],
    [
      'music.restoreTrack',
      async () => (await import('../music/music-store')).takeOutTrack('t', 2, 'Placeholder', 'Placeholder'),
    ],
    [
      'wallpapers.restore',
      async () => (await import('../wallpapers/wallpaper-store')).deleteWallpaper('w', 'Placeholder'),
    ],
    [
      'lowerThirds.restore',
      async () => (await import('../lower-thirds/lower-thirds-store')).deleteLowerThirds(['l']),
    ],
    ['media.setMarkers', async () => (await import('../sound/sound-store')).trimEdges('v', 'Placeholder')],
  ] as const)('%s', async (request, change) => {
    const u = await loaded();
    await change();
    const step = u.texts();
    expect(step).toHaveLength(1);
    const before = u.said();
    next = { [request]: [NOT_NOW] };
    expect(await u.undoRemoval()).toBe(false);
    expect(u.said(), 'nothing said as undone').toEqual(before);
    expect(u.notice()).toBe(NOT_NOW.message);
    expect(u.texts(), 'the step stays').toEqual(step);
    expect(await u.undoRemoval()).toBe(true);
    expect(u.said().text).toBe(`Undone: ${step.join('')}`);
    expect(u.texts()).toEqual([]);
  });

  it('refused for good (it is no longer there): said, and the step goes, so the one under it can be undone', async () => {
    const u = await loaded();
    const { deleteMusic } = await import('../music/music-store');
    await deleteMusic('a', 'Placeholder A');
    await deleteMusic('b', 'Placeholder B');
    const before = u.said();
    next = { 'music.restore': [{ ok: false, message: 'That audio playlist is no longer there.' }] };
    expect(await u.undoRemoval()).toBe(false);
    expect(u.said()).toEqual(before);
    expect(u.notice()).toBe('That audio playlist is no longer there.');
    expect(u.texts()).toEqual(['Deleted the audio playlist “Placeholder A”']);
  });

  it('several at once, refused half way: pressed again, it goes on from there and does none twice', async () => {
    const u = await loaded();
    const { deleteManyMusic } = await import('../music/music-store');
    await deleteManyMusic(['a', 'b', 'c'], ['Placeholder A', 'Placeholder B', 'Placeholder C']);
    calls = [];
    next = { 'music.restore': [{ ok: true, view: null }, NOT_NOW] };
    expect(await u.undoRemoval()).toBe(false);
    expect(await u.undoRemoval()).toBe(true);
    expect(calls).toEqual(['a', 'b', 'b', 'c'].map((id) => `music.restore ${id}`));
  });
});
