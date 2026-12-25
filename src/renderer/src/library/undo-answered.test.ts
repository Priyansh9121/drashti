import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RevisionResult } from '../../../shared/library';

/*
 * Undo of a kept change that main answers with nothing put back (gatekeeper27 P8): main says "There is nothing to undo
 * there any more." (its copies used up) or "That presentation is no longer in the library." The window must not say
 * "Undone: …" for it: the step goes, main's sentence is shown, and Undo says nothing as undone. Placeholder names only.
 */

const NOTHING = 'There is nothing to undo there any more.';

/** What main answers the next Undo of a kept change, and the ids asked. */
let answer: RevisionResult = { ok: true, presentationId: 'p1' };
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
  };
}

describe('Undo of a kept change that main answers with nothing put back (P8)', () => {
  it('a step whose restore says nothing was undone goes, is said as nothing, and is never tried again', async () => {
    const u = await loaded();
    let tries = 0;
    u.pushRemoval({
      text: 'Edited the words of “Placeholder A”',
      again: true,
      restore: () => {
        tries += 1;
        return Promise.resolve({ ok: false });
      },
    });
    const before = u.said();
    expect(await u.undoRemoval(), 'nothing was undone').toBe(false);
    expect(u.said(), 'nothing said as undone').toEqual(before);
    expect(u.texts()).toEqual([]);
    expect(await u.undoRemoval()).toBe(false);
    expect(tries).toBe(1);
  });

  it('slides saved in the editor’s window: main’s sentence shown, nothing said as undone', async () => {
    const u = await loaded();
    const { connectSlideEditorSaves } = await import('../editor/open-editor');
    connectSlideEditorSaves();
    saved?.({ presentationId: 'p1', name: 'Placeholder B', revisionId: 'r-slides' });
    expect(u.texts()).toEqual(['Edited the slides of “Placeholder B”']);
    const before = u.said();
    answer = { ok: false, message: NOTHING };
    expect(await u.undoRemoval()).toBe(false);
    expect(asked).toEqual(['r-slides']);
    expect(u.notice(), 'main’s own sentence').toBe(NOTHING);
    expect(u.said(), 'nothing said as undone').toEqual(before);
    expect(u.texts()).toEqual([]);
  });

  it('words saved in the words editor: main’s sentence shown, nothing said as undone', async () => {
    const u = await loaded();
    const words = await import('./words-store');
    words.useWords.setState({
      open: { mode: 'edit', presentationId: 'p2', name: 'Placeholder C' },
      name: 'Placeholder C',
      text: 'Placeholder line',
      loadedText: '',
      mode: 'all',
    });
    await words.saveWords();
    expect(u.texts()).toEqual(['Edited the words of “Placeholder C”']);
    const before = u.said();
    answer = { ok: false, message: 'That presentation is no longer in the library.' };
    expect(await u.undoRemoval()).toBe(false);
    expect(asked).toEqual(['r-words']);
    expect(u.notice()).toBe('That presentation is no longer in the library.');
    expect(u.said(), 'nothing said as undone').toEqual(before);
  });

  it('control: main puts it back, and Undo says so', async () => {
    const u = await loaded();
    const { connectSlideEditorSaves } = await import('../editor/open-editor');
    connectSlideEditorSaves();
    saved?.({ presentationId: 'p1', name: 'Placeholder D', revisionId: 'r-back' });
    expect(await u.undoRemoval()).toBe(true);
    expect(u.said().text).toBe('Undone: Edited the slides of “Placeholder D”');
    expect(u.notice()).toBeNull();
  });
});

describe('every Undo of a kept change reads main’s answer (P8)', () => {
  it('words, slides, a timer slide and how slides come in each give it on to Undo', () => {
    const files = import.meta.glob<string>(
      ['../**/*.ts', '../**/*.tsx', '!../**/*.test.ts', '!../**/*.test.tsx'],
      {
        query: '?raw',
        import: 'default',
        eager: true,
      },
    );
    const reading: string[] = [];
    for (const [file, text] of Object.entries(files))
      for (
        let at = text.indexOf('restoreRevision(');
        at !== -1;
        at = text.indexOf('restoreRevision(', at + 1)
      ) {
        expect(
          text.slice(Math.max(0, at - 60), text.indexOf('},', at)),
          `${file}: main’s answer to an Undo of a kept change is not read`,
        ).toMatch(
          /const back = await window\.drashti\.library\.restoreRevision\([^;]+;[^;]+;\s+return back;\s+$/u,
        );
        reading.push(file.split(/[/\\]/u).at(-1) ?? file);
      }
    expect(reading.sort()).toEqual([
      'NewTimerSlide.tsx',
      'SlideChangesInLibrary.tsx',
      'open-editor.ts',
      'words-store.ts',
    ]);
  });
});
