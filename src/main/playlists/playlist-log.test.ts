import { describe, expect, it } from 'vitest';
import { playlistLine, playlistsAtStart } from './playlist-log';

/* What the log says of playlists (alpha.33): which and by whom, by the first part of the id, never a name. */

const id = (n: number) => `${String(n).padStart(8, '0')}-aaaa-4aaa-8aaa-aaaaaaaaaaaa`;

describe('playlists in the log', () => {
  it('says what was done, by whom, and to which', () => {
    expect(playlistLine('deleted by the operator', [id(1), id(2)])).toBe(
      'Playlists: deleted by the operator: 00000001, 00000002',
    );
  });

  it('counts what a long line leaves out', () => {
    const many = Array.from({ length: 32 }, (_, n) => id(n));
    expect(playlistLine('put back by the operator', many)).toMatch(/00000029 and 2 more$/u);
  });

  it('says what is there as Drashti starts, never a name', () => {
    expect(playlistsAtStart([])).toBe('Playlists at the start: none');
    const tree = [
      { id: id(1), isFolder: true, name: 'Placeholder folder' },
      { id: id(2), isFolder: false, name: 'Placeholder Sunday' },
    ];
    expect(playlistsAtStart(tree)).toBe('Playlists at the start: 1 and 1 folder(s): 00000001, 00000002');
  });
});
