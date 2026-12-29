import { expect, it } from 'vitest';
import { oneATurn } from './one-a-turn';

const turn = () => new Promise<void>((done) => setImmediate(done));

it('reads the first at once and the others one a turn, in their order, with what else comes heard between', async () => {
  const inTurn = oneATurn();
  const seen: string[] = [];
  const read = (id: string) =>
    inTurn(() => {
      seen.push(id);
      return `slides of ${id}`;
    });
  expect(read('A')).toBe('slides of A');
  const others = ['B', 'C', 'D'].map(read);
  expect(seen).toEqual(['A']);
  await turn();
  seen.push('Next');
  expect(await Promise.all(others.map(async (one) => one))).toEqual([
    'slides of B',
    'slides of C',
    'slides of D',
  ]);
  expect(seen).toEqual(['A', 'B', 'Next', 'C', 'D']);
  // Nothing waits any more: at once again.
  await turn();
  expect(read('E')).toBe('slides of E');
});

it('one that cannot be read fails alone', async () => {
  const inTurn = oneATurn();
  const gone = () => {
    throw new Error('Placeholder: gone');
  };
  expect(() => inTurn(gone)).toThrow('gone');
  const [bad, good] = [inTurn(gone), inTurn(() => 'read')];
  await expect(bad).rejects.toThrow('gone');
  expect(await good).toBe('read');
});
