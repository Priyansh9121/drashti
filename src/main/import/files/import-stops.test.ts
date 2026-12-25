import { describe, expect, it } from 'vitest';
import { ImportStops, type Taken } from './import-stops';

/*
 * A folder's files, and the one that stops the import's process (alpha.31, import-stops.ts): halved down to it; ended
 * by a Cancel; and no file blamed where the process stops whatever the file.
 */

const named = (count: number) => Array.from({ length: count }, (_, i) => `Placeholder ${String(i + 1)}.mp4`);
const everything = (names: readonly string[]) => new Map(names.map((n) => [n, { size: 1, mtimeMs: 1 }]));

function folder(names: readonly string[], answer: (part: readonly string[], asked: number) => Taken) {
  const said: string[] = [];
  const asked: (readonly string[])[] = [];
  const stops = new ImportStops((n) => said.push(...('refused' in n ? n.refused.map((r) => r.name) : [])));
  const look = () =>
    stops.take(
      names,
      everything(names),
      (part) => {
        asked.push(part);
        return Promise.resolve(answer(part, asked.length));
      },
      () => true,
    );
  return { said, asked, stops, look };
}

describe('a file that stops the import’s process', () => {
  it('is found by halving, said once, and left alone, with the others taken', async () => {
    const names = named(8);
    const bad = names[5] ?? '';
    const t = folder(names, (part) => (part.includes(bad) ? 'stopped' : 'taken'));
    expect(await t.look()).toBe(true);
    expect(t.said).toEqual([bad]);
    expect(t.stops.left()).toEqual([bad]);
    expect(t.asked.flat().filter((n) => n === names[0])).toHaveLength(2);
  });

  it('is said too where every file of a small folder stops it', async () => {
    const names = named(4);
    const t = folder(names, () => 'stopped');
    await t.look();
    expect(t.said).toEqual(names);
  });

  it('is no file at all where it stops whatever the file: few tries, none blamed, then one try a look', async () => {
    let stops = true;
    const t = folder(named(1000), () => (stops ? 'stopped' : 'taken'));
    await t.look();
    expect(t.asked.length).toBeLessThan(25);
    expect(t.said).toEqual([]);
    expect(t.stops.left()).toEqual([]);
    const before = t.asked.length;
    await t.look();
    expect(t.asked.length - before).toBe(1);
    stops = false;
    await t.look();
    expect(t.asked.at(-1)).toHaveLength(1000);
  });

  it('is no longer looked for once the operator cancels: nothing more is imported, and none blamed', async () => {
    const t = folder(named(8), (_, asked) => (asked === 1 ? 'stopped' : 'cancelled'));
    expect(await t.look()).toBe(false);
    expect(t.asked).toHaveLength(2);
    expect(t.said).toEqual([]);
  });
});
