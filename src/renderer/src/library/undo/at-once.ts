import { dropRemoval, pushRemoval, type Removal, sayRemoval } from './undo';

/*
 * A change to one of the operator's own lists or settings, shown in the next frame (alpha.33; the owner, 29 Dec 2026:
 * "Update the screen before the server even answers and roll back if fails"). What Main said last is kept as it is, and
 * the changes still on their way are laid over it, in their order. So one that is refused only has to be taken off to
 * leave all as it was; a list told anew meanwhile has them laid over it again; and what Main says is what stays.
 *
 * Never for what the hall sees: what is live, a cleared screen, the stream and the recording show only what is true.
 */

export interface Answer {
  ok: boolean;
  message?: string;
  ids?: readonly string[];
  /** What its Undo says from now on, where not all of it was done as it was asked. */
  says?: string;
}
interface Refused {
  ok: false;
  message: string;
}

/** Laid over a list that has it already, it changes nothing: Main tells of a change before it answers. */
type Edit<T> = (now: T) => T;

/** After so long with no answer it is put back. Main never stood still a second on the slowest computer seen. */
export const ANSWER_MS = 15_000;
export const NO_ANSWER = 'Drashti did not answer, so this was put back. Try again.';

interface Change<R> {
  /** Main's answer, as soon as it is there. */
  answer: Promise<R | Refused>;
  /** The same, once what it changed has been read again. */
  over: Promise<R | Refused>;
}

/** What goes with a change: see `change`. */
export interface Then<T> {
  done?: Edit<T>;
  read?: () => Promise<unknown>;
  refused?: (message: string) => void;
  undo?: Removal;
}

export interface AtOnce<T> {
  /** What Main says it is now. */
  told: (truth: T) => void;
  /** What Main says of a part of it, before the whole is read again. */
  heard: (part: Edit<T>) => void;
  /** What Main is asked for, after what was asked for before it. */
  inTurn: <R>(ask: () => Promise<R>) => Promise<R>;
  /**
   * Shows `edit`, and asks Main for it. `read`: the list read again after it. `refused`: says why it was put back.
   * `undo`: its Undo, there at once; it waits its turn behind the change it takes back. `ask` is given the list as Main
   * has it by then, whatever became of the changes before it: a place among its rows is counted there. `done`: the list
   * once Main has done it, where Main's answer says more than `edit` knew.
   */
  change: <R extends Answer>(edit: Edit<T>, ask: (truth: T) => Promise<R>, then?: Then<T>) => Change<R>;
}

/** `now`: what is shown; `show`: shows this instead. */
export function atOnce<T>(now: () => T, show: (list: T) => void): AtOnce<T> {
  const over: Edit<T>[] = [];
  let truth: T;
  let last: Promise<unknown> | null = null;
  const lay = () => {
    show(over.reduce((list, edit) => edit(list), truth));
  };
  const inTurn = <R>(ask: () => Promise<R>): Promise<R> => {
    const asked = last === null ? ask() : last.then(ask);
    const ended = () => {
      if (last === turn) last = null;
    };
    const turn: Promise<unknown> = asked.then(ended, ended);
    last = turn;
    return asked;
  };
  return {
    inTurn,
    told: (told) => {
      truth = told;
      lay();
    },
    heard: (part) => {
      if (over.length === 0) truth = now();
      truth = part(truth);
      lay();
    },
    change: <R extends Answer>(
      given: Edit<T>,
      ask: (truth: T) => Promise<R>,
      { done, read, refused, undo }: Then<T> = {},
    ) => {
      // One of its own, for the same change made twice.
      const edit: Edit<T> = (list) => given(list);
      if (over.length === 0) truth = now();
      over.push(edit);
      show(edit(now()));
      let step = undo && pushRemoval(undo);
      const off = () => {
        const at = over.indexOf(edit);
        if (at < 0) return;
        over.splice(at, 1);
        lay();
      };
      const back = (message: string) => {
        off();
        if (step) dropRemoval(step);
        step = undefined;
        refused?.(message);
      };
      const late = setTimeout(() => {
        // What comes after it waits for it no longer.
        last = null;
        back(NO_ANSWER);
      }, ANSWER_MS);
      // All in its turn: the next change is asked for once what became of this one is known here.
      const answer = inTurn(async (): Promise<R | Refused> => {
        let said: R | Refused;
        try {
          said = await ask(truth);
        } catch {
          said = { ok: false, message: NO_ANSWER };
        }
        clearTimeout(late);
        const inTime = over.includes(edit);
        if (!said.ok) {
          if (inTime) back(said.message ?? NO_ANSWER);
          return said;
        }
        // Should reading it again fail, it stays as Main has it.
        if (inTime) truth = (done ?? edit)(truth);
        // Done after all, once it had been put back: the list is read again, and its Undo is there.
        else if (undo) step = pushRemoval(undo);
        // Another helper had done it already: nothing to undo.
        if (step && said.ids?.length === 0) dropRemoval(step);
        else if (step && said.says !== undefined) sayRemoval(step, said.says);
        return said;
      });
      return {
        answer,
        over: answer.then(async (said) => {
          try {
            if (said.ok) await read?.();
          } finally {
            off();
          }
          return said;
        }),
      };
    },
  };
}

/** What `all` had that is `gone`, and is not in `now`, each back after the one it followed. */
export function backIn<T extends { id: string }>(all: readonly T[], gone: ReadonlySet<string>) {
  return (now: T[]): T[] => {
    const there = new Set(now.map((i) => i.id));
    const list = [...now];
    let before: string | null = null;
    for (const row of all) {
      if (gone.has(row.id) && !there.has(row.id)) {
        list.splice(list.findIndex((i) => i.id === before) + 1, 0, row);
        there.add(row.id);
      }
      if (there.has(row.id)) before = row.id;
    }
    return list;
  };
}
