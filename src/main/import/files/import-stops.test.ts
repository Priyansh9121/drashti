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
    expect(new Set(t.asked.slice(before + 1).flat()).size, 'all of them, once one came in').toBe(1000);
  });

  it('is no file at all, and so tried ever more seldom once each had its turn, until another file lies there (alpha.32)', async () => {
    const names = named(5);
    const t = folder(names, (part) =>
      part.includes('Placeholder good.mp4') && part.length === 1 ? 'taken' : 'stopped',
    );
    await t.look();
    const before = t.asked.length;
    for (let looks = 0; looks < 5; looks++) await t.look();
    expect(t.asked.slice(before).flat(), 'each in its turn, a look each').toEqual(names);
    // An hour of looks, one every 4 s.
    for (let looks = 0; looks < 900; looks++) await t.look();
    expect(t.asked.length - before).toBeLessThan(5 + 25);
    names.push('Placeholder good.mp4');
    const seldom = t.asked.length;
    for (let looks = 0; looks < 6; looks++) await t.look();
    expect(t.asked.slice(seldom).flat()).toContain('Placeholder good.mp4');
  });

  it('is each of many beside each other: the good ones after them come in, in the same look', async () => {
    const names = named(10);
    const bad = names.slice(0, 5);
    const t = folder(names, (part) => (part.some((n) => bad.includes(n)) ? 'stopped' : 'taken'));
    await t.look();
    expect(t.said).toEqual(bad);
    expect(t.stops.left()).toEqual(bad);
    const good = t.asked.filter((part) => !part.some((n) => bad.includes(n))).flat();
    expect(good.sort(), 'each once').toEqual(names.slice(5).sort());
  });

  it('is found too where the last file is another such one: a good one’s turn comes at a later look', async () => {
    const names = named(12);
    const bad = [...names.slice(0, 5), ...names.slice(-1)];
    const t = folder(names, (part) => (part.some((n) => bad.includes(n)) ? 'stopped' : 'taken'));
    await t.look();
    expect(t.said).toEqual([]);
    for (let looks = 0; looks < 6; looks++) await t.look();
    expect(t.said).toEqual(bad);
    const good = t.asked.filter((part) => !part.some((n) => bad.includes(n))).flat();
    expect(good.sort(), 'each once').toEqual(names.slice(5, -1).sort());
  });

  it('is no longer looked for once the operator cancels: nothing more is imported, and none blamed', async () => {
    const t = folder(named(8), (_, asked) => (asked === 1 ? 'stopped' : 'cancelled'));
    expect(await t.look()).toBe(false);
    expect(t.asked).toHaveLength(2);
    expect(t.said).toEqual([]);
  });
});
