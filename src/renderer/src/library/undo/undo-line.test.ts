import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OperatorMode } from '../../../../shared/controls/mode';

/*
 * The Undo line at the left column's foot (QA23-UNDOLINE-1, the owner: "if i deleted something, it should not keep
 * saying deleted "" under wallpapers for more than a minute. it just doesnt go away"; alpha.27, the owner's review of
 * 8 Dec, item 7: "the put back under wallpaper should be there for some time, not for so long"): it goes by itself 10 s
 * after the last change, and a new change has 10 s of its own; its time stands still while the pointer or the keyboard
 * is on it, and goes on (at least 2 s more) once both have left. Until then its Undo brings the change back as before;
 * after it has gone, Edit > Undo and its key (Cmd/Ctrl+Z) still do, for the last 50 changes, as before: its going
 * undoes nothing and deletes nothing. The clock is held here (the timers and performance.now). Placeholder names only.
 */

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date', 'performance'] });
});

afterEach(() => {
  vi.useRealTimers();
});

async function undoLine() {
  const undo = await import('./undo');
  const { useMode } = await import('../../operator/top-bar/mode-store');
  useMode.setState({ mode: 'pro' });
  /** What the line says now, or null with no line. */
  const line = (mode: OperatorMode = 'pro') => undo.lineRemoval(undo.useUndo.getState(), mode)?.text ?? null;
  const brought: string[] = [];
  const remove = (name: string) => {
    undo.pushRemoval({
      text: `Deleted the wallpaper “${name}”`,
      restore: () => {
        brought.push(name);
        return Promise.resolve({ ok: true });
      },
    });
  };
  return { ...undo, line, brought, remove };
}

describe('the Undo line', () => {
  // The count is the window's own (`detail`): 2 and more only within the system's double-click time, 1 for a new press.
  it('a double click on its Undo takes back the last change only; every press of its own takes back one more', async () => {
    const { line, remove, brought, pressLineUndo } = await undoLine();
    const press = async (...counts: number[]) => {
      for (const detail of counts) pressLineUndo({ detail });
      await vi.advanceTimersByTimeAsync(0);
      return [...brought];
    };
    for (const name of ['first', 'second', 'third', 'fourth']) remove(`Placeholder ${name}`);
    expect(await press(1, 2, 3), 'a double click, and one more in the same run').toEqual([
      'Placeholder fourth',
    ]);
    expect(line()).toBe('Deleted the wallpaper “Placeholder third”');
    expect(await press(1), 'a separate press').toHaveLength(2);
    expect(await press(1), 'and another, however soon').toHaveLength(3);
    expect(await press(0), 'Enter or Space, a click with no count').toEqual([
      'Placeholder fourth',
      'Placeholder third',
      'Placeholder second',
      'Placeholder first',
    ]);
  });

  it('lasts 10 s: there at 9 s and gone by 10 s; Edit > Undo still brings the change back after it has gone', async () => {
    const { line, remove, brought, undoRemoval, useUndo, LINE_MS } = await undoLine();
    expect(LINE_MS).toBe(10_000);
    remove('Placeholder darshan blue');
    expect(line()).toBe('Deleted the wallpaper “Placeholder darshan blue”');
    vi.advanceTimersByTime(9_000);
    expect(line()).toBe('Deleted the wallpaper “Placeholder darshan blue”');
    vi.advanceTimersByTime(1_000);
    expect(line()).toBeNull();
    // The change is still there to undo (Edit > Undo, Cmd/Ctrl+Z): the line going takes nothing out of it.
    expect(useUndo.getState().stack.map((s) => s.text)).toEqual([
      'Deleted the wallpaper “Placeholder darshan blue”',
    ]);
    expect(await undoRemoval()).toBe(true);
    expect(brought).toEqual(['Placeholder darshan blue']);
    expect(line()).toBeNull();
  });

  it('keeps its Undo working until then, the line then saying the change before it', async () => {
    const { line, remove, brought, undoRemoval, useUndo } = await undoLine();
    remove('Placeholder darshan green');
    remove('Placeholder darshan blue');
    vi.advanceTimersByTime(9_000);
    expect(line()).toBe('Deleted the wallpaper “Placeholder darshan blue”');
    expect(await undoRemoval()).toBe(true);
    expect(brought).toEqual(['Placeholder darshan blue']);
    // The change before it, with its Undo, till the 10 s of the last change are up.
    expect(line()).toBe('Deleted the wallpaper “Placeholder darshan green”');
    vi.advanceTimersByTime(999);
    expect(line()).toBe('Deleted the wallpaper “Placeholder darshan green”');
    vi.advanceTimersByTime(1);
    expect(line()).toBeNull();
    expect(useUndo.getState().stack).toHaveLength(1);
  });

  it('has 10 s again from a second change', async () => {
    const { line, remove, brought, undoRemoval } = await undoLine();
    remove('Placeholder darshan green');
    vi.advanceTimersByTime(6_000);
    remove('Placeholder darshan blue');
    // 15 s after the first change, 9 s after the second: there, saying the second.
    vi.advanceTimersByTime(9_000);
    expect(line()).toBe('Deleted the wallpaper “Placeholder darshan blue”');
    vi.advanceTimersByTime(1_000);
    expect(line()).toBeNull();
    // A change after the line has gone has its own 10 s.
    remove('Placeholder sunrise');
    expect(line()).toBe('Deleted the wallpaper “Placeholder sunrise”');
    vi.advanceTimersByTime(9_999);
    expect(line()).toBe('Deleted the wallpaper “Placeholder sunrise”');
    vi.advanceTimersByTime(1);
    expect(line()).toBeNull();
    // Every change is still there to undo, last first.
    expect(await undoRemoval()).toBe(true);
    expect(await undoRemoval()).toBe(true);
    expect(await undoRemoval()).toBe(true);
    expect(brought).toEqual(['Placeholder sunrise', 'Placeholder darshan blue', 'Placeholder darshan green']);
    expect(await undoRemoval()).toBe(false);
  });

  it('in Simple Mode, says only Simple Mode’s changes, for the same 10 s', async () => {
    const { line, pushRemoval } = await undoLine();
    const { useMode } = await import('../../operator/top-bar/mode-store');
    useMode.setState({ mode: 'simple' });
    pushRemoval({ text: 'Moved “Placeholder row” up', restore: () => Promise.resolve({ ok: true }) });
    useMode.setState({ mode: 'pro' });
    pushRemoval({
      text: 'Deleted playlist “Placeholder Pro playlist”',
      restore: () => Promise.resolve({ ok: true }),
    });
    expect(line('simple')).toBe('Moved “Placeholder row” up');
    expect(line('pro')).toBe('Deleted playlist “Placeholder Pro playlist”');
    vi.advanceTimersByTime(10_000);
    expect(line('simple')).toBeNull();
    expect(line('pro')).toBeNull();
  });

  it('on a test’s held clock (DRASHTI_TEST_UNDO_LINE only), goes when the test moves it on 10 s, not before', async () => {
    const { line, remove, holdLineClock } = await undoLine();
    const later = holdLineClock();
    remove('Placeholder darshan blue');
    // This computer's time going on does nothing while the clock is held.
    vi.advanceTimersByTime(120_000);
    expect(line()).toBe('Deleted the wallpaper “Placeholder darshan blue”');
    later(9_000);
    expect(line()).toBe('Deleted the wallpaper “Placeholder darshan blue”');
    later(1_000);
    expect(line()).toBeNull();
    remove('Placeholder darshan green');
    later(9_999);
    expect(line()).toBe('Deleted the wallpaper “Placeholder darshan green”');
    later(1);
    expect(line()).toBeNull();
  });

  it('stands still while the pointer is on it, and goes on, at least 2 s more, once it has left', async () => {
    const { line, remove, holdLine, useUndo } = await undoLine();
    remove('Placeholder darshan blue');
    vi.advanceTimersByTime(4_000);
    holdLine('pointer', true);
    // A long rest on it: still there, its time standing still.
    vi.advanceTimersByTime(120_000);
    expect(line()).toBe('Deleted the wallpaper “Placeholder darshan blue”');
    holdLine('pointer', false);
    // The 6 s it had left, from when the pointer left.
    vi.advanceTimersByTime(5_999);
    expect(line()).toBe('Deleted the wallpaper “Placeholder darshan blue”');
    vi.advanceTimersByTime(1);
    expect(line()).toBeNull();
    // Going undid nothing: the change is still there for Edit > Undo.
    expect(useUndo.getState().stack).toHaveLength(1);

    // Left with almost nothing to go, it still stays 2 s, so it never vanishes as the pointer leaves it.
    remove('Placeholder darshan green');
    vi.advanceTimersByTime(9_900);
    holdLine('pointer', true);
    vi.advanceTimersByTime(30_000);
    holdLine('pointer', false);
    vi.advanceTimersByTime(1_999);
    expect(line()).toBe('Deleted the wallpaper “Placeholder darshan green”');
    vi.advanceTimersByTime(1);
    expect(line()).toBeNull();
  });

  it('stands still while the keyboard is on it too, and while either is, a new change has its 10 s from when both leave', async () => {
    const { line, remove, holdLine } = await undoLine();
    remove('Placeholder darshan blue');
    holdLine('keyboard', true);
    holdLine('pointer', true);
    vi.advanceTimersByTime(60_000);
    holdLine('pointer', false);
    // The keyboard is still on it.
    vi.advanceTimersByTime(60_000);
    expect(line()).toBe('Deleted the wallpaper “Placeholder darshan blue”');
    remove('Placeholder darshan green');
    vi.advanceTimersByTime(60_000);
    expect(line()).toBe('Deleted the wallpaper “Placeholder darshan green”');
    holdLine('keyboard', false);
    vi.advanceTimersByTime(9_999);
    expect(line()).toBe('Deleted the wallpaper “Placeholder darshan green”');
    vi.advanceTimersByTime(1);
    expect(line()).toBeNull();
    // Letting go twice, or of what never held it, changes nothing.
    holdLine('keyboard', false);
    holdLine('pointer', false);
    remove('Placeholder sunrise');
    vi.advanceTimersByTime(10_000);
    expect(line()).toBeNull();
  });

  it('held on a test’s held clock, waits for the test’s clock from when it is let go', async () => {
    const { line, remove, holdLine, holdLineClock } = await undoLine();
    const later = holdLineClock();
    remove('Placeholder darshan blue');
    later(3_000);
    holdLine('pointer', true);
    later(60_000);
    expect(line()).toBe('Deleted the wallpaper “Placeholder darshan blue”');
    holdLine('pointer', false);
    later(6_999);
    expect(line()).toBe('Deleted the wallpaper “Placeholder darshan blue”');
    later(1);
    expect(line()).toBeNull();
  });
});
