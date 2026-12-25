/*
 * Whether the show is on, as the small movements ask it (alpha.31: showpiece.ts, WordReveal.tsx, and what stops one that
 * plays). It imports nothing: ui/ brings it into every window, and a window's page gets only those groups of the bridge
 * that its own code reaches (preload/page-groups.ts), so the lock screen must not reach the show's engine by a list's rows.
 *
 * A window that has the engine tells it as it starts: the operator window by engine/show-on.ts, which knows the stream
 * too, the others by engine/show-up.ts. In a window that never did, the show counts as on, and nothing plays.
 */
const looks = new Set<() => void>();
let ask: (() => boolean) | null = null;

/** Says how to ask (`on`), and has `follow` call back at every change of the show. Once, as a window starts. */
export function tellShow31(on: () => boolean, follow: (changed: () => void) => void): void {
  ask = on;
  follow(() => {
    for (const look of [...looks]) look();
  });
}

/** Whether the show is on, now. */
export const showAsked31 = (): boolean => ask?.() ?? true;
/** The same for what may move in a window that never told: the phones' pages, the lock screen (ui/numbers/Waiting.tsx). */
export const showSaid = (): boolean => ask?.() ?? false;

/** Calls `look` at every change of the show, also where the window says how to ask only later. Returns the end of it. */
export function followShow31(look: () => void): () => void {
  looks.add(look);
  return () => {
    looks.delete(look);
  };
}
