import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * Undo of a kept change that the library refuses (pairsafe27 PS7, reviewer27's MUST-1): main keeps the change's copies
 * when it cannot put them back (a full drive, the library busy past its wait), so the window must keep the step too.
 * The step stays where it was on the list, nothing is said as undone, and Undo again tries it again; a step not marked
 * so goes, as before; a step whose restore answers (main said it is used up) goes, and never comes back. Placeholder
 * names only.
 */

beforeEach(() => {
  vi.resetModules();
});

async function undoList() {
  const undo = await import('./undo');
  const { useMode } = await import('../operator/mode-store');
  useMode.setState({ mode: 'pro' });
  const texts = () => undo.useUndo.getState().stack.map((s) => s.text);
  const said = () => undo.useUndo.getState().said;
  /** A step whose restore is refused (rejects) the first `refusals` times, then puts it back; its tries counted. */
  const step = (text: string, o: { again?: boolean; refusals?: number } = {}) => {
    let tries = 0;
    undo.pushRemoval({
      text,
      ...(o.again === undefined ? {} : { again: o.again }),
      restore: () => {
        tries += 1;
        return tries <= (o.refusals ?? 0)
          ? Promise.reject(Object.assign(new Error('database or disk is full'), { code: 'SQLITE_FULL' }))
          : Promise.resolve();
      },
    });
    return { tries: () => tries };
  };
  return { ...undo, texts, said, step };
}

describe('Undo of a kept change that the library refuses (pairsafe27 PS7)', () => {
  it('stays last on the list, says nothing, and Undo again tries it again (never the change before it)', async () => {
    const { step, texts, said, undoRemoval } = await undoList();
    const before = step('Edited the words of “Placeholder A”', { again: true });
    const refused = step('Edited the words of “Placeholder B”', { again: true, refusals: 1 });
    const saidBefore = said();
    await expect(undoRemoval()).rejects.toThrow('database or disk is full');
    expect(texts()).toEqual(['Edited the words of “Placeholder A”', 'Edited the words of “Placeholder B”']);
    expect(said(), 'nothing said as undone for the refused try').toEqual(saidBefore);
    expect(await undoRemoval()).toBe(true);
    expect(refused.tries()).toBe(2);
    expect(before.tries(), 'the change before it is not undone').toBe(0);
    expect(said().text).toBe('Undone: Edited the words of “Placeholder B”');
    expect(texts()).toEqual(['Edited the words of “Placeholder A”']);
  });

  it('goes back where it was when another change comes while it is tried', async () => {
    const undo = await undoList();
    undo.step('Edited the words of “Placeholder A”', { again: true });
    let refuse: (error: Error) => void = () => undefined;
    undo.pushRemoval({
      text: 'Edited the words of “Placeholder B”',
      again: true,
      restore: () =>
        new Promise<void>((_resolve, reject) => {
          refuse = reject;
        }),
    });
    const trying = undo.undoRemoval();
    undo.step('Removed “Placeholder C”');
    refuse(new Error('database is locked'));
    await expect(trying).rejects.toThrow('database is locked');
    expect(undo.texts()).toEqual([
      'Edited the words of “Placeholder A”',
      'Edited the words of “Placeholder B”',
      'Removed “Placeholder C”',
    ]);
  });

  it('a step not marked to be tried again goes when its restore fails, as before', async () => {
    const { step, texts, undoRemoval } = await undoList();
    step('Removed “Placeholder A”');
    const gone = step('Removed “Placeholder B”', { refusals: 1 });
    await expect(undoRemoval()).rejects.toThrow('database or disk is full');
    expect(texts()).toEqual(['Removed “Placeholder A”']);
    expect(gone.tries()).toBe(1);
  });

  it('a marked step whose restore answers (main: nothing to undo there any more) goes, and is never put back', async () => {
    const { step, texts, undoRemoval } = await undoList();
    const answered = step('Edited the words of “Placeholder A”', { again: true });
    expect(await undoRemoval()).toBe(true);
    expect(texts()).toEqual([]);
    expect(await undoRemoval()).toBe(false);
    expect(answered.tries()).toBe(1);
  });
});

/** The renderer's source files (.ts, .tsx), tests left out. */
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/u.test(name) && !/\.test\.tsx?$/u.test(name) ? [path] : [];
  });
}

describe('the steps that Undo a kept change (pairsafe27 PS7)', () => {
  it('every one is marked to be tried again: words, slides, a timer slide', () => {
    const marked: string[] = [];
    for (const file of sources(join(__dirname, '..'))) {
      const text = readFileSync(file, 'utf8');
      for (
        let at = text.indexOf('restoreRevision(');
        at !== -1;
        at = text.indexOf('restoreRevision(', at + 1)
      ) {
        const step = text.lastIndexOf('pushRemoval({', at);
        expect(step, `${file}: Undo of a kept change outside a step`).toBeGreaterThan(-1);
        expect(text.slice(step, at), `${file}: its step is not marked to be tried again`).toContain(
          'again: true',
        );
        marked.push(file.slice(file.lastIndexOf('src')));
      }
    }
    expect(marked.map((f) => f.split(/[/\\]/u).at(-1)).sort()).toEqual([
      'NewTimerSlide.tsx',
      'open-editor.ts',
      'words-store.ts',
    ]);
  });
});
