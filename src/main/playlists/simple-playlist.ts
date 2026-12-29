import type { OperatorMode } from '../../shared/controls/mode';

/*
 * Simple Mode's playlist (Session 55, Part 18): the one open when Drashti switched to Simple Mode, or none (alpha.33;
 * the owner, 30 Dec 2026: "why is there a playlist which i deleted last time": until then the switch made a new one
 * each time none was open, also when somebody only looked). With none open its window has an empty place, and the first
 * thing added there makes the day's playlist, in one write (playlists:start-with, PlaylistRepo.startWith). Since Session 56 (the owner's words of 11 Nov 2026:
 * "several playlists on the left, with folders, as in Pro Mode") Simple Mode's window opens any playlist, as Pro Mode's
 * does, and is never forced back to that one: this follows the one it has open, which a phone in Simple Mode works on
 * (simple-mode-phones.ts). Which one Simple Mode opens as it comes is decided here, never by the window.
 *
 * - The window says which playlist it has open, or that it closed it (playlists:opened). At the switch to Simple Mode
 *   (the window's, the View menu's, or Simple access's at an answer) the one open in Pro Mode is adopted, or none.
 * - While Simple Mode is on, what its window opens is its playlist; what it had open stays open when Pro Mode comes
 *   back, so it is the one the next switch adopts. None open (the one it had deleted): none, until it opens another.
 * - Kept in the library's settings, so a start back in Simple Mode (after an unexpected stop, or with Simple access)
 *   has it again; none when it has gone.
 */

export interface SimplePlaylistDeps {
  /** The one kept from before (the library's setting), as read. */
  saved: unknown;
  /** Keep it for the next start ('': none). */
  save: (id: string) => void;
  /** A playlist (not a folder of playlists or a template) still in the library. */
  usable: (id: string) => boolean;
  log: (line: string) => void;
}

export class SimplePlaylist {
  /** The playlist the operator window has open now, as it last said (null: none). */
  private open: string | null = null;
  /** Simple Mode's playlist: the one its window has open (null: none open). */
  private id: string | null = null;
  /** The one kept from the run before. */
  private readonly kept: string | null;

  constructor(private readonly d: SimplePlaylistDeps) {
    this.kept = typeof d.saved === 'string' && d.saved !== '' ? d.saved : null;
  }

  /**
   * The operator window opened a playlist, or closed it (null), in this mode. In Simple Mode (Session 56) that is
   * Simple Mode's playlist now (a folder or a template is none: none open), kept for a start back in Simple Mode.
   * Whether Simple Mode's playlist changed (a phone then hears of it).
   */
  opened(id: string | null, mode: OperatorMode): boolean {
    this.open = id;
    if (mode !== 'simple') return false;
    const now = id !== null && this.d.usable(id) ? id : null;
    if (now === this.id) return false;
    this.id = now;
    if (now !== null) this.d.save(now);
    this.d.log(`Simple Mode’s playlist: ${now === null ? 'none open' : 'one its window opened'}`);
    return true;
  }

  /** Simple Mode's playlist (the one its window has open), or null with none open. */
  current(): string | null {
    return this.id;
  }

  /** At the switch to Simple Mode: the playlist open in Pro Mode, or none (nothing is made for a look). */
  adopt(): string | null {
    if (this.open !== null && this.d.usable(this.open))
      return this.use(this.open, 'the playlist open in Pro Mode');
    return this.use(null, 'none open, and none made: the first thing added there makes it');
  }

  /** At a start in Simple Mode: the one kept from before, or none when it has gone. */
  keep(): string | null {
    const before = this.id ?? this.kept;
    if (before !== null && this.d.usable(before)) return this.use(before, 'the one kept from before');
    return this.use(null, 'none open (none kept from before)');
  }

  private use(id: string | null, why: string): string | null {
    this.id = id;
    this.d.save(id ?? '');
    this.d.log(`Simple Mode’s playlist: ${why}`);
    return id;
  }
}

/** The name of the day's playlist, made with the first thing added in Simple Mode: "Sabha, 30 Oct 2026". */
export function simplePlaylistName(now: Date): string {
  const day = now.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  return `Sabha, ${day}`;
}

/**
 * Whether a playlist Drashti made at the top of the list has the name Simple Mode gave the one it made on that day
 * ("Sabha, 30 Oct 2026", or with " (2)" after it).
 */
export function namedForItsDay(name: string, made: Date): boolean {
  return name.replace(/ \(\d+\)$/u, '') === simplePlaylistName(made);
}
