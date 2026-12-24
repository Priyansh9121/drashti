import { pageOf } from '../../shared/bridge-page';
import type { AppearanceNow } from '../../shared/appearance/appearances';
import type { AppearanceService, AppearanceWindow } from './appearance-service';

/** Eclipse Night, on every computer: behind the access page's card it is space (renderer access/LockCard.tsx). */
export const ACCESS_PAGE_COLOUR = 's83';
/** A colour by its form, and nothing else: no other words from a settings file reach the page that lets people in. */
const COLOUR = /^#[0-9a-f]{6}$/iu;

/**
 * What a page of Drashti's own is told to draw in: the appearance chosen. The access page alone keeps to its own, and hears
 * the window colour Drashti opens in, which its sky ends on (--world-opens-in; not said where it is no plain colour or
 * cannot be read: near-black then, access/world/). The same page with words of what is done to the library (`doing`,
 * createOpeningWindow) is as every other.
 */
export function coloursFor(
  appearance: Pick<AppearanceService, 'nowFor' | 'background'>,
  win: AppearanceWindow | null,
  url: string,
): AppearanceNow {
  if (pageOf(url) !== 'lock' || new URL(url).searchParams.has('doing')) return appearance.nowFor(win);
  const now = appearance.nowFor(win, ACCESS_PAGE_COLOUR);
  let opensIn: unknown;
  try {
    opensIn = appearance.background();
  } catch {
    // The colour chosen cannot be read: the access page stands all the same.
  }
  return typeof opensIn === 'string' && COLOUR.test(opensIn)
    ? { ...now, vars: { ...now.vars, '--world-opens-in': opensIn } }
    : now;
}
