import { app, type BrowserWindow } from 'electron';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { assignIpcPage } from '../security/ipc-authority';
import { packaged, sw } from '../app/switches';
import type { BridgePage } from '../../shared/bridge/bridge-page';

/** The pages a window shows: the one list in shared/bridge/bridge-page.ts (U24), not a list of its own. */
export type RendererPage = BridgePage;

export const rendererDir = (): string => join(__dirname, '../renderer');
export const devServerUrl = (): string | undefined =>
  packaged() ? undefined : process.env['ELECTRON_RENDERER_URL'];

/** Tests only: pages keep the GPU's warm-up drawn, to be looked at (Session 27). Never when packaged. */
const holdWarmUp = (): boolean => !packaged() && sw('DRASHTI_TEST_HOLD_WARM_UP') === '1';
/** Tests only: pages draw the show at once, as translated (Session 55: the opening's test of screens drawn). */
const skipWarmUp = (): boolean => !packaged() && sw('DRASHTI_TEST_SKIP_WARM_UP') === '1';
/**
 * Tests only: Chromium's word on how it draws is held back until a test gives it (Session 57, index.ts), and pages
 * keep their warm-up drawn till then, as a slow computer's still runs: an output told then it draws without a
 * graphics chip ends its warm-up there (warm-up.spec.ts).
 */
const gpuSaidLate = (): boolean => !packaged() && sw('DRASHTI_TEST_GPU_SAID') === 'late';
/** Tests only: the audience screens and the operator window keep the motion probe's record (Session 57, item 6). */
const motionProbe = (): boolean => !packaged() && sw('DRASHTI_TEST_MOTION_PROBE') === '1';
/** Tests only: the operator window's Undo line has its minute moved on by the test (QA23-UNDOLINE-1). */
const undoLineTest = (): boolean => !packaged() && sw('DRASHTI_TEST_UNDO_LINE') === '1';
/**
 * Tests only: Put it back's 10 s after Clear all on a clock the test moves on (alpha.27, item 7;
 * operator/keys/put-back-offer-test.ts), so no test races its end. The e2e tests' default.
 */
const putBackHeld = (): boolean => !packaged() && sw('DRASHTI_TEST_PUT_BACK') === 'held';
/**
 * Tests only: the operator window can draw its slide rows as alpha.25 did, for a test to time both rows' first mount
 * in one window (alpha.27, tests/e2e/playlists/row-mount-ab.spec.ts; playlists/rows/row-path-test.ts).
 */
const rowPathTest = (): boolean => !packaged() && sw('DRASHTI_TEST_ROW_PATH') === '1';
/** Tests only: the stream's page keeps the light of each frame it gives the encoder (Session 58, h-black2). */
const streamProbe = (): boolean => !packaged() && sw('DRASHTI_TEST_STREAM_PROBE') === '1';
/**
 * Tests only: the GPU warm-up's scene with this key fails as it draws part-way, on every page that warms up, as a bug
 * in any scene would (Session 57, warm-up.spec.ts). Never when packaged.
 */
const warmUpFails = (): string | undefined => (packaged() ? undefined : sw('DRASHTI_TEST_WARM_UP_FAILS'));

/**
 * Run translated (an Intel build under Rosetta on an Apple-silicon Mac, x64 under Windows' emulation): pages
 * draw the show at once, without warming their GPU up (Session 27). There the warm-up's drawing kept a screen
 * busy for seconds at a time (the release's Intel check under Rosetta reloaded its output again and again).
 */
const translated = (): boolean => app.runningUnderARM64Translation;

/**
 * Whether pages draw the show at once, never warming up (translated, or the test switch; a held warm-up's test modes
 * still warm): an output's warm-up then takes no turn among the others (O47, sc-review-2), as it never says an end.
 */
export const pagesSkipWarmUp = (): boolean =>
  !holdWarmUp() && !gpuSaidLate() && (translated() || skipWarmUp());

/** Load one of our HTML pages into a window, from Vite in dev or from disk. */
export function loadPage(
  win: BrowserWindow,
  page: RendererPage,
  given: Record<string, string> = {},
): Promise<void> {
  const warm = holdWarmUp()
    ? { ...given, warmUp: 'hold' }
    : gpuSaidLate()
      ? { ...given, warmUp: 'hold-till-told' }
      : translated() || skipWarmUp()
        ? { ...given, warmUp: 'skip' }
        : given;
  const moved = motionProbe() ? { ...warm, motionProbe: '1' } : warm;
  const probed = streamProbe() ? { ...moved, streamProbe: '1' } : moved;
  const fails = warmUpFails();
  const warmed = fails ? { ...probed, warmUpFails: fails } : probed;
  // X15 / MS-2: only these two control windows can install the fit-report test script. Never packaged.
  const fitted =
    !packaged() && sw('DRASHTI_TEST_FIT_FAILURES') === '1' && (page === 'index' || page === 'slide-editor')
      ? { ...warmed, fitFailureTest: '1' }
      : warmed;
  // QA23-UNDOLINE-1: the operator window's Undo line on a clock the test moves on (library/undo/undo-line-test.ts).
  // Never packaged.
  const lined = undoLineTest() && page === 'index' ? { ...fitted, undoLineTest: '1' } : fitted;
  // Put it back's offer on a held clock (put-back-offer-test.ts). Never packaged.
  const undone = putBackHeld() && page === 'index' ? { ...lined, putBackTest: 'held' } : lined;
  // The first-mount A/B's row switch (row-path-test.ts). Never packaged.
  const query = rowPathTest() && page === 'index' ? { ...undone, rowPathTest: '1' } : undone;
  const dev = devServerUrl();
  if (dev) {
    const url = new URL(`${page}.html`, dev.endsWith('/') ? dev : dev + '/');
    for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
    assignIpcPage(win.webContents, page, url.toString());
    return win.loadURL(url.toString());
  }
  const file = join(rendererDir(), `${page}.html`);
  assignIpcPage(win.webContents, page, pathToFileURL(file).href);
  return win.loadFile(file, { query });
}
