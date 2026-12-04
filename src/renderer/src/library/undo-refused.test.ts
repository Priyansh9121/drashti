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
    u.pushRemoval({ text: 'Removed “Placeholder first”', restore: () => Promise.resolve() });
    const { connectSlideEditorSaves } = await import('../editor/open-editor');
    connectSlideEditorSaves();
    saved?.({ presentationId: 'p1', name: 'Placeholder B', revisionId: 'r-slides' });
    u.pushRemoval({ text: 'Removed “Placeholder last”', restore: () => Promise.resolve() });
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

  it('revisionBack: a refusal to try again shows main’s words and refuses the restore', async () => {
    const u = await loaded();
    const { revisionBack } = await import('./undo-revision');
    const refusal: typeof answer = { ok: false, message: FULL, again: true };
    expect(() => revisionBack(refusal)).toThrow(FULL);
    expect(u.notice()).toBe(FULL);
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
