import { isValidElement } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import type { AccessView } from '../../../shared/access/access';
import { endWindow, freshWindow } from '../help/fresh-window';

/*
 * The access line in the top bar (AccessOfflineNotice): a view the main process tells again (a sleep, a stop that
 * moved) keeps the line drawn, so a tooltip open or coming on it under a resting pointer stays (access-stop:544 on
 * Windows; until alpha.29 the line was drawn anew for each view, key={left}). React keeps a drawn part where the element
 * in its place is of the same type with the same key: here the same line, with no key, for every view.
 */

const warning = (stopsInMs: number): AccessView => ({ phase: 'warning', stopsInMs }) as unknown as AccessView;

async function line() {
  freshWindow('pro', false);
  return import('./AccessOfflineNotice');
}

afterEach(() => {
  endWindow();
});

describe('the access line across the views the main process tells', () => {
  it('a view told again keeps the line: the same part, with no key, whatever it says is left', async () => {
    const { offlineLineFor } = await line();
    const first = offlineLineFor(warning(540_000), 1_000);
    const again = offlineLineFor(warning(529_000), 12_000);
    expect(isValidElement(first) && isValidElement(again)).toBe(true);
    expect(again?.type).toBe(first?.type);
    expect([first?.key, again?.key]).toEqual([null, null]);
    expect(again?.props).toEqual({ stopsInMs: 529_000, toldAt: 12_000 });
  });

  it('draws none while the list answers', async () => {
    const { offlineLineFor } = await line();
    expect(offlineLineFor(null, 0)).toBeNull();
    expect(offlineLineFor({ phase: 'in', stopsInMs: null } as unknown as AccessView, 0)).toBeNull();
  });

  it('counts down from when each view was told, never past it, nor below none', async () => {
    const { offlineLeftMs } = await line();
    expect(offlineLeftMs(540_000, 1_000, 16_000)).toBe(525_000);
    // Told after the line's last tick: what it says, until the next.
    expect(offlineLeftMs(529_000, 12_000, 1_000)).toBe(529_000);
    expect(offlineLeftMs(1_000, 0, 5_000)).toBe(0);
  });
});
