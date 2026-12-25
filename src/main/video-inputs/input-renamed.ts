import type { InputCarried } from '../db/show/input-renames';

/*
 * A video input renamed (Session 52): the library's playlist items and slides that named it take its new name in one
 * write (`carry`), and only that write can refuse the rename. What it returns runs once the library has the new name,
 * the rename standing whatever happens there: those slides are read again from now on (first, so what comes next
 * reads them whatever fails after), the slides' copies kept for Undo name it so too, and the operator's library, the
 * phones and the nodes hear those presentations changed. Moved here from index.ts so it is tested apart
 * (input-renamed.test.ts).
 */

export interface InputRenamedDeps {
  /**
   * The library's one write (db/show/input-renames.ts carryInputName): it throws to refuse the rename. `kept` (the list of
   * inputs written with the new name, pairsafe27 SHOULD-1) runs last inside it.
   */
  carry(from: string, to: string, kept?: () => void): InputCarried;
  slides: { invalidate(presentationId: string): void };
  revisions: { carryInput(from: string, to: string): void };
  /** A library change: the presentations it names, or any may have changed when left out. */
  changed(ids?: readonly string[]): void;
  log(line: string): void;
}

export function whenInputRenamed(
  deps: InputRenamedDeps,
): (from: string, to: string, kept?: () => void) => () => void {
  return (from, to, kept) => {
    const carried = deps.carry(from, to, kept);
    return () => {
      for (const id of carried.presentations) deps.slides.invalidate(id);
      deps.revisions.carryInput(from, to);
      // Those whose slides took the new name, by name (F6's rider, alpha.27): no other presentation changed.
      if (carried.presentations.length > 0) deps.changed(carried.presentations);
      if (carried.items.length + carried.cues.length > 0)
        deps.log(
          `A renamed video input’s new name went to ${String(carried.items.length)} playlist item(s) and ${String(carried.cues.length)} slide background(s)`,
        );
    };
  };
}
