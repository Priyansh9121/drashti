import { afterEach, describe, expect, it } from 'vitest';
import { TOOLS_MENU } from '../../../../shared/help/setup-tools';
import { useReady } from './ready-store';
import { openTool } from '../start/SetupTools';

/*
 * Ready? in the menu bar's Tools menu (alpha.27, the owner's review of 8 Dec, item 10: "remove Ready? from the
 * header"): the checks stay, one menu item away, opening the same window and checking at once, as the button did.
 */

afterEach(() => {
  useReady.setState({ open: false, busy: false, report: null, failed: false });
});

describe('Ready? from the Tools menu', () => {
  it('is the Tools menu’s last item, in its own words', () => {
    expect(TOOLS_MENU.at(-1)).toEqual({ id: 'ready', label: 'Ready? Check Before the Sabha…' });
  });

  it('opens Ready? and checks at once, as its top-bar button did', () => {
    expect(useReady.getState().open).toBe(false);
    openTool('ready');
    expect(useReady.getState().open).toBe(true);
    expect(useReady.getState().busy || useReady.getState().failed).toBe(true);
  });
});
