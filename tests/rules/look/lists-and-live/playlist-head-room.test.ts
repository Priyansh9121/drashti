import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * The open playlist's header, one row at the smallest window (playlist-head.spec.ts :117, read from the source as
 * middle-look.test.ts reads it): in Pro at 1024 × 645 with a side column at its most the middle is at its 400 px floor,
 * and since the slot after the playlists keeps 4 px (option 2, 75cd460cf4) the header's icon, its name at its 6rem floor
 * and its eight buttons filled it to the pixel. Its ? takes the compact room, 20 px, its target still 24 (WhatIsThis.tsx,
 * as the Sabha flow's), so the row keeps 4 px to spare and its name the 100 px it had (the lead's ruling of 16 Dec: no
 * fold, no ellipsis; zero to spare is too fragile for Windows and Gujarati).
 */

const RENDERER = join(__dirname, '../../../../src/renderer/src');
const read = (path: string): string => readFileSync(join(RENDERER, path), 'utf8');

describe('the open playlist’s header (playlist-head.spec.ts :117)', () => {
  it('holds its ?’s compact room, 20 px, so its one row keeps 4 px to spare at 1024 × 645', () => {
    expect(read('playlists/panel/OpenPlaylist.tsx')).toContain(
      "useWhatIsThis('playlist', { keepRoom: true, compact: true })",
    );
  });

  it('keeps Simple’s 6rem name floor with wrapping, Pro’s 5rem floor, and its buttons as approved', () => {
    const source = read('playlists/panel/OpenPlaylist.tsx');
    expect(source).toContain("'flex-1 font-display text-base font-bold'");
    // A2: Simple's long title gets a second line instead of being cut beside the actions.
    expect(source).toContain("simple ? 'min-w-24 [overflow-wrap:anywhere]' : 'min-w-20 truncate'");
    expect(source).toContain(
      'className="@container/playlist-head flex shrink-0 flex-wrap items-center gap-1.5 border-b border-line py-2 pl-3"',
    );
  });
});
