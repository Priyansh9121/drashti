import type { Db } from '../base/database';

/*
 * For tests only: what a piece of work asks of the library. Every statement of better-sqlite3's shares one prototype,
 * so one watched there is seen whoever prepared it, and when.
 */

export interface Asked {
  /** Statements run, and how many times the one run most was (the same words; other ids). */
  statements: number;
  most: number;
  mostOf: string;
  ms: number;
  /** Times and ms by the statement's words, the most ms first. */
  by: [sql: string, times: number, ms: number][];
}

const HOW = ['run', 'get', 'all', 'iterate'] as const;
type Statement = Record<(typeof HOW)[number], (this: { source: string }, ...args: unknown[]) => unknown>;

/** Runs `work` and tells what it asked, with its answer. */
export function countStatements<T>(db: Db, work: () => T): { answer: T; asked: Asked } {
  const all = Object.getPrototypeOf(db.prepare('SELECT 1')) as Statement;
  const real = HOW.map((how) => all[how]);
  const by = new Map<string, [times: number, ms: number]>();
  HOW.forEach((how, i) => {
    all[how] = function (...args) {
      const from = performance.now();
      try {
        return real[i]?.apply(this, args);
      } finally {
        const one = by.get(this.source) ?? [0, 0];
        by.set(this.source, [one[0] + 1, one[1] + performance.now() - from]);
      }
    };
  });
  try {
    const answer = work();
    const said = [...by].map(([sql, [times, ms]]): [string, number, number] => [
      sql.replace(/\s+/gu, ' ').trim(),
      times,
      ms,
    ]);
    const most = said.reduce((a, b) => (b[1] > a[1] ? b : a), ['', 0, 0]);
    return {
      answer,
      asked: {
        statements: said.reduce((sum, [, times]) => sum + times, 0),
        most: most[1],
        mostOf: most[0],
        ms: said.reduce((sum, [, , ms]) => sum + ms, 0),
        by: said.sort((a, b) => b[2] - a[2]),
      },
    };
  } finally {
    HOW.forEach((how, i) => {
      const was = real[i];
      if (was) all[how] = was;
    });
  }
}

/** How SQLite goes about a statement, a line each: "SEARCH … USING INDEX …", "SCAN …". */
export const planOf = (db: Db, sql: string): string[] =>
  (
    db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...(sql.match(/\?/gu) ?? []).map(() => 'x')) as {
      detail: string;
    }[]
  ).map(({ detail }) => detail);
