import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useMode } from '../../operator/top-bar/mode-store';
import { type Answer, ANSWER_MS, atOnce, NO_ANSWER } from './at-once';
import { lineRemoval, undoRemoval, useUndo } from './undo';

/*
 * A change shown before Main's answer (alpha.33). Main is stood in for by a list of its own that each test lets answer
 * when it says, in the order it was asked. Placeholder letters only.
 */

let main: string[] = [];
let shown: string[] = [];
let pictures: string[] = [];
let waiting: ((refusal?: string) => void)[] = [];
let list = atOnce<string[]>(
  () => shown,
  () => undefined,
);

/** Asked of Main: `then` done to its own list as it answers, unless it refuses. */
const ask = (then: (now: string[]) => string[]) => () =>
  new Promise<Answer>((resolve) => {
    waiting.push((refusal) => {
      if (refusal === undefined) main = then(main);
      resolve(refusal === undefined ? { ok: true } : { ok: false, message: refusal });
    });
  });
const settle = async () => {
  for (let i = 0; i < 20; i += 1) await Promise.resolve();
};
const answer = async (refusal?: string) => {
  waiting.shift()?.(refusal);
  await settle();
};
const read = () => {
  list.told([...main]);
  return Promise.resolve();
};
const without = (one: string) => (now: string[]) => now.filter((x) => x !== one);
const after = (one: string, that: string) => (now: string[]) => {
  if (now.includes(one)) return now;
  const at = now.indexOf(that) + 1;
  return [...now.slice(0, at), one, ...now.slice(at)];
};
const said: string[] = [];
const refused = (why: string) => said.push(why);

/** `one` taken out, with its Undo. */
const takeOut = (one: string, before: string) => {
  const out: { answer: Promise<Answer> } = list.change(without(one), ask(without(one)), {
    read,
    refused,
    undo: {
      text: `Removed ${one}`,
      restore: () =>
        list.change(
          after(one, before),
          async (): Promise<Answer> => ((await out.answer).ok ? ask(after(one, before))() : { ok: true }),
          { read },
        ).over,
    },
  });
};
const line = () => lineRemoval(useUndo.getState(), 'pro')?.text;

beforeEach(() => {
  useMode.setState({ mode: 'pro' });
  useUndo.setState({ stack: [], line: false });
  main = ['a', 'b', 'c', 'd'];
  shown = [...main];
  pictures = [];
  waiting = [];
  said.length = 0;
  list = atOnce<string[]>(
    () => shown,
    (now) => {
      shown = now;
      pictures.push(now.join(''));
    },
  );
});

describe('a change shown at once', () => {
  it('is there before Main has answered, and stays through its answer without a flicker', async () => {
    takeOut('b', 'a');
    expect(shown.join('')).toBe('acd');
    await answer();
    expect(new Set(pictures)).toEqual(new Set(['acd']));
    expect(main.join('')).toBe('acd');
    expect(said).toEqual([]);
  });

  it('refused, goes back exactly where it was, says why, and its Undo goes', async () => {
    takeOut('d', 'c');
    await answer();
    takeOut('b', 'a');
    await answer('Placeholder reason');
    expect(shown.join('')).toBe('abc');
    expect(said).toEqual(['Placeholder reason']);
    expect(useUndo.getState().stack.map((s) => s.text)).toEqual(['Removed d']);
    // The change before it is not left there to be taken back by a press meant for this one.
    expect(line()).toBeUndefined();
  });

  it('a request that fails outright is as one refused', async () => {
    list.change(without('a'), () => Promise.reject(new Error('gone')), { refused });
    expect(shown.join('')).toBe('bcd');
    await settle();
    expect(shown.join('')).toBe('abcd');
    expect(said).toEqual([NO_ANSWER]);
  });

  it('several in a row, one of them refused, come out in their order', async () => {
    takeOut('a', '');
    takeOut('b', 'a');
    takeOut('c', 'b');
    expect(shown.join('')).toBe('d');
    // One at a time: the next is asked for once the one before it is answered.
    expect(waiting).toHaveLength(1);
    await answer();
    expect(shown.join('')).toBe('d');
    await answer('Placeholder reason');
    expect(shown.join('')).toBe('bd');
    await answer();
    expect(shown.join('')).toBe('bd');
    expect(main.join('')).toBe('bd');
    expect(useUndo.getState().stack.map((s) => s.text)).toEqual(['Removed a', 'Removed c']);
  });

  it('a list told anew meanwhile neither brings it back nor doubles it, and Main’s word is what stays', async () => {
    takeOut('b', 'a');
    // A phone put one in, before Main came to this change.
    main = ['a', 'b', 'c', 'x', 'd'];
    list.told([...main]);
    expect(shown.join('')).toBe('acxd');
    // Main tells of the change before it answers, and has the row elsewhere by then.
    main = ['x', 'a', 'c', 'd'];
    list.told([...main]);
    expect(shown.join('')).toBe('xacd');
    await answer();
    expect(shown.join('')).toBe('xacd');
    expect(pictures.filter((p) => p.includes('b'))).toEqual([]);
  });

  it('a part heard of meanwhile stays, whatever becomes of the change', async () => {
    takeOut('b', 'a');
    list.heard((now) => [...now, 'x']);
    expect(shown.join('')).toBe('acdx');
    await answer('Placeholder reason');
    expect(shown.join('')).toBe('abcdx');
    list.heard((now) => [...now, 'y']);
    expect(shown.join('')).toBe('abcdxy');
  });

  it('Main has it although it could not be read again', async () => {
    const over = list.change(without('b'), ask(without('b')), {
      read: () => Promise.reject(new Error('unread')),
    }).over;
    over.catch(() => undefined);
    await answer();
    await expect(over).rejects.toThrow('unread');
    expect(shown.join('')).toBe('acd');
  });

  it('nothing was there to change: no Undo is left for it', async () => {
    list.change(without('b'), () => Promise.resolve({ ok: true, ids: [] }), {
      undo: { text: 'Removed b', restore: () => Promise.resolve({ ok: true }) },
    });
    expect(line()).toBe('Removed b');
    await settle();
    expect(useUndo.getState().stack).toEqual([]);
  });
});

describe('Undo pressed before Main has answered', () => {
  it('shows it back at once, and Main does both in their order', async () => {
    takeOut('b', 'a');
    const undone = undoRemoval('pro');
    expect(shown.join('')).toBe('abcd');
    expect(waiting).toHaveLength(1);
    await answer();
    expect(main.join('')).toBe('acd');
    expect(shown.join('')).toBe('abcd');
    await answer();
    expect(await undone).toBe(true);
    expect(main.join('')).toBe('abcd');
    expect(shown.join('')).toBe('abcd');
    expect(pictures.slice(1).filter((p) => p !== 'abcd')).toEqual([]);
  });

  it('of one Main then refuses, asks for nothing more', async () => {
    takeOut('b', 'a');
    const undone = undoRemoval('pro');
    await answer('Placeholder reason');
    expect(await undone).toBe(true);
    expect(waiting).toHaveLength(0);
    expect(shown.join('')).toBe('abcd');
    expect(main.join('')).toBe('abcd');
    expect(said).toEqual(['Placeholder reason']);
  });

  it('refused itself, leaves it as Main has it', async () => {
    takeOut('b', 'a');
    const undone = undoRemoval('pro');
    await answer();
    await answer('Placeholder reason');
    expect(await undone).toBe(false);
    expect(shown.join('')).toBe('acd');
  });
});

describe('Main that does not answer', () => {
  it('has it put back after a while, said; done after all, it is shown as Main has it, with its Undo', async () => {
    vi.useFakeTimers();
    try {
      takeOut('b', 'a');
      vi.advanceTimersByTime(ANSWER_MS - 1);
      expect(shown.join('')).toBe('acd');
      vi.advanceTimersByTime(1);
      expect(shown.join('')).toBe('abcd');
      expect(said).toEqual([NO_ANSWER]);
      expect(useUndo.getState().stack).toEqual([]);
      // What comes after it does not wait for it.
      takeOut('d', 'c');
      expect(waiting).toHaveLength(2);
      await answer();
      expect(shown.join('')).toBe('ac');
      expect(useUndo.getState().stack.map((s) => s.text)).toEqual(['Removed d', 'Removed b']);
    } finally {
      vi.useRealTimers();
    }
  });
});
