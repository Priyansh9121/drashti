import { describe, expect, it } from 'vitest';
import type { PlaylistNode } from '../../../../shared/playlists/playlists';
import { rowsOfTree } from './playlist-rows';

const node = (id: string, parentId: string | null = null, isFolder = false) =>
  ({ id, name: id, parentId, isFolder }) as PlaylistNode;
const tree = [
  node('top'),
  node('A', null, true),
  node('A1', 'A'),
  node('B', 'A', true),
  node('B1', 'B'),
  node('B2', 'B'),
  node('A2', 'A'),
  node('C', null, true),
  node('D', 'C', true),
  node('D1', 'D'),
  node('end'),
];
const lines = (closed: string[]) =>
  rowsOfTree(tree, closed).map(({ node: { id }, lines: of }) => [id, ...of].join(' '));

describe('the rows of the playlists’ tree', () => {
  it('leaves out what is in a shut folder, however deep', () => {
    expect(rowsOfTree(tree, ['A']).map((row) => [row.node.id, row.depth])).toEqual([
      ['top', 0],
      ['A', 0],
      ['C', 0],
      ['D', 1],
      ['D1', 2],
      ['end', 0],
    ]);
  });

  it('knows for each folder a row is in whether its line goes on below', () => {
    expect(lines([])).toEqual([
      'top',
      'A',
      'A1 true',
      'B true',
      // A's line passes beside what is in B: A2 is still to come.
      'B1 true true',
      'B2 true false',
      'A2 false',
      'C',
      'D false',
      // C has no more: beside what is in D no line of it.
      'D1 false false',
      'end',
    ]);
    // With B shut its rows are gone, and A's line goes from B to A2.
    expect(lines(['B', 'C'])).toEqual(['top', 'A', 'A1 true', 'B true', 'A2 false', 'C', 'end']);
  });
});
