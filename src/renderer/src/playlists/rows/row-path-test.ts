import { rowPath, type RowPath, setRowPath } from './SlideRow';

/*
 * Tests only (alpha.27, the first mount of a long kirtan's rows: tests/e2e/playlists/row-mount-ab.spec.ts): a test has the
 * operator window draw slide rows as today ('kept') or as alpha.25 did ('plain'), and back, in one window, so both
 * are timed on the same computer at the same time. Main adds this query only under DRASHTI_TEST_ROW_PATH, never when
 * packaged (main/windows/renderer.ts). Without it nothing is put in and the rows are today's.
 */

/**
 * Where a test leaves the path for the page it loads again (sessionStorage outlives a reload): that page draws even
 * its first rows in it, so a fresh window's first mount is timed on both paths alike (the spec's fresh-window phase).
 */
export const FIRST_PATH_KEY = 'drashtiTestRowPathFirst';

/** The rows drawn from now on, by the path a test names (checked: a page script's call is not typed); the path now. */
export function chooseRowPath(path: unknown): RowPath {
  if (path !== 'kept' && path !== 'plain') throw new Error(`No such row path: ${String(path)}`);
  setRowPath(path);
  return rowPath();
}

/** `drashtiTestRowPath` put in for the test, when the page was loaded for it (rowPathTest=1). */
export function installRowPathTestIfAsked(): void {
  if (new URLSearchParams(location.search).get('rowPathTest') !== '1') return;
  Object.assign(globalThis, { drashtiTestRowPath: chooseRowPath });
  // Before the first draw. A value it does not know leaves today's row (the spec then finds the wrong rows mounted).
  const first = sessionStorage.getItem(FIRST_PATH_KEY);
  if (first === 'kept' || first === 'plain') setRowPath(first);
}
