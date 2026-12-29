import { describe, expect, it } from 'vitest';
import {
  namedForItsDay,
  SimplePlaylist,
  type SimplePlaylistDeps,
  simplePlaylistName,
} from './simple-playlist';

/*
 * Simple Mode's playlist (Session 55, Part 18): the one open when Drashti switched to Simple Mode, or none (alpha.33: a
 * look at Simple Mode makes nothing). Kept in the library's settings, so a start back in Simple Mode (after a stop, or
 * with Simple access) has it again. The library is stood in for by the ids it has.
 */

function make(o: { saved?: unknown; playlists?: string[] } = {}) {
  const playlists = new Set<string>(o.playlists ?? []);
  const saved: string[] = [];
  const deps: SimplePlaylistDeps = {
    saved: o.saved,
    save: (id) => saved.push(id),
    usable: (id) => playlists.has(id),
    log: () => undefined,
  };
  return { p: new SimplePlaylist(deps), saved, playlists };
}

describe('Simple Mode’s one playlist', () => {
  it('is the playlist open in Pro Mode’s window when Drashti switched to Simple Mode', () => {
    const { p, saved } = make({
      playlists: ['A', 'B'],
    });
    p.opened('A', 'pro');
    p.opened('B', 'pro');
    expect(p.adopt()).toBe('B');
    expect(p.current()).toBe('B');
    expect(saved).toEqual(['B']);
  });

  it('is none when none was open (never opened, or closed), however often Simple Mode comes, and none is kept', () => {
    const { p, saved, playlists } = make({ saved: 'A', playlists: ['A'] });
    for (let n = 0; n < 3; n++) expect(p.adopt()).toBeNull();
    p.opened('A', 'pro');
    p.opened(null, 'pro');
    expect(p.adopt()).toBeNull();
    expect(p.current()).toBeNull();
    expect(saved).toEqual(['', '', '', '']);
    expect([...playlists]).toEqual(['A']);
  });

  it('never a playlist since deleted, a folder or a template (none is usable): none', () => {
    const { p } = make({ playlists: ['A'] });
    p.opened('gone', 'pro');
    expect(p.adopt()).toBeNull();
  });

  it('follows what Simple Mode’s window opens (Session 56): any playlist, never forced back to the one it came with, kept for a start back in Simple Mode', () => {
    const { p, saved } = make({
      playlists: ['A', 'B'],
    });
    p.opened('A', 'pro');
    expect(p.adopt()).toBe('A');
    expect(p.opened('B', 'simple')).toBe(true);
    expect(p.current()).toBe('B');
    expect(saved).toEqual(['A', 'B']);
    // Opened again: nothing changes, nothing more kept.
    expect(p.opened('B', 'simple')).toBe(false);
    expect(saved).toEqual(['A', 'B']);
  });

  it('none open once Simple Mode’s window closes it (its open playlist deleted), and never a folder or a template it says it opened', () => {
    const { p, saved } = make({ playlists: ['A'] });
    p.opened('A', 'pro');
    p.adopt();
    expect(p.opened(null, 'simple')).toBe(true);
    expect(p.current()).toBeNull();
    // A folder of playlists or a template is no playlist (none is usable here): none open, nothing kept.
    p.opened('A', 'simple');
    expect(p.opened('a-folder', 'simple')).toBe(true);
    expect(p.current()).toBeNull();
    expect(saved).toEqual(['A', 'A']);
  });

  it('what Pro Mode’s window opens changes nothing in Simple Mode until the next switch; what Simple Mode had open is what Pro Mode has open after it', () => {
    const { p } = make({
      playlists: ['A', 'B', 'C'],
    });
    p.opened('A', 'pro');
    expect(p.adopt()).toBe('A');
    expect(p.opened('C', 'pro')).toBe(false);
    expect(p.current()).toBe('A');
    // Simple Mode opened B and left it open: back in Pro Mode it is still open there, so the next switch takes it.
    p.opened('B', 'simple');
    expect(p.adopt()).toBe('B');
  });

  it('at a start in Simple Mode: the one kept from before, or none when it is gone or none was kept', () => {
    expect(make({ saved: 'S', playlists: ['S'] }).p.keep()).toBe('S');
    for (const saved of ['S', '', undefined, 42]) {
      const { p, saved: kept } = make({ saved, playlists: ['A'] });
      expect(p.keep()).toBeNull();
      expect(kept).toEqual(['']);
    }
  });

  it('none until Simple Mode first needs one', () => {
    expect(make({ saved: 'S', playlists: ['S'] }).p.current()).toBeNull();
  });

  it('a new one is named for its day, never with “Simple Mode” in it (a button of that name is in Pro Mode’s header)', () => {
    expect(simplePlaylistName(new Date(2026, 9, 30, 19, 30))).toBe('Sabha, 30 Oct 2026');
    expect(simplePlaylistName(new Date(2027, 0, 3))).toBe('Sabha, 3 Jan 2027');
  });

  it('knows the name it gave one it made that day, and no other day’s or person’s', () => {
    const made = new Date(2026, 9, 30, 23, 59);
    for (const name of ['Sabha, 30 Oct 2026', 'Sabha, 30 Oct 2026 (12)'])
      expect(namedForItsDay(name, made), name).toBe(true);
    for (const name of ['Sabha, 31 Oct 2026', 'Sabha, 30 Oct 2026 evening', 'Sabha', '(2)'])
      expect(namedForItsDay(name, made), name).toBe(false);
  });
});
