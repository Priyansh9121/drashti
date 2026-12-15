/*
 * D-02, the band's sweep as the Layout or the appearance changes (operator-bindings.ts): one start per change.
 *
 * One Layout change writes the attributes the sweep listens for more than once. The preload draws the new look on
 * <html> (data-arrangement, and in Lively data-band-sweep's next turn, in one batch), the arrangement grid takes the
 * same Layout a commit later (its own data-arrangement), and every draw writes data-arrangement again, changed or not.
 * Each write started the sweep again, replacing the one before: sc-opmo saw three starts in Bold (at 0, 3 and 122 ms)
 * and two in Calm for one change, and only the last ran to its end. So a change is a new look drawn on <html> (its
 * Layout, appearance, base, the window's look or the preload's sweep turn), counted at every write whether a sweep
 * follows or not, and a block is swept once for each change: a block the change had not reached yet (a new one, or one
 * that was hidden) is swept as it comes, and a draw that changes nothing sweeps nothing.
 */

/** The look a sweep belongs to, as <html>'s own attributes say it (its dataset). */
export function bandSweepLook(data: Readonly<Record<string, string | undefined>>): string {
  return [data['arrangement'], data['appearance'], data['base'], data['windowLook'], data['bandSweep']]
    .map((part) => part ?? '')
    .join('|');
}

/**
 * The changes of look since `drawnFirst` (the look when the binding began), and the change each host was last swept
 * for: `drawn` at every write, `due` while a host has not been swept for the latest change, `swept` once it has, and
 * `passed` where no sweep may start for it (Off or Reduced, or a change the keyboard made): a later draw that changes
 * nothing then starts none for it either.
 */
export function sweepOncePerChange<Host extends object>(
  drawnFirst: string,
): {
  drawn: (look: string) => void;
  due: (host: Host) => boolean;
  swept: (host: Host) => void;
  passed: () => void;
} {
  let look = drawnFirst;
  let change = 0;
  let settled = 0;
  const last = new WeakMap<Host, number>();
  return {
    drawn: (now) => {
      if (now === look) return;
      look = now;
      change++;
    },
    due: (host) => change > settled && last.get(host) !== change,
    swept: (host) => {
      last.set(host, change);
    },
    passed: () => {
      settled = change;
    },
  };
}
