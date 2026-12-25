import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { BrowserWindow, session } from 'electron';
import { packaged } from '../app/switches';
import {
  quickLookLayout,
  quickLookMayLoad,
  quickLookShow,
  quickLookWebPreferences,
} from '../import/deck/keynote/quicklook-slides';

/*
 * alpha.28: each slide of a checked Quick Look page (import/deck/keynote/quicklook.ts, quickLookPage) drawn as a PNG, in a
 * hidden window of its own: no script (its page's or Drashti's), no preload, sandboxed, drawn off screen, in a session
 * of its own that loads nothing but files of the preview's folder and is asked for no permission. The slides are laid
 * out and shown one at a time by style sheets alone; each picture is the window's own next frame.
 */

export type QuickLookSlides = { ok: true; files: string[] } | { ok: false; message: string };

/**
 * Once the window has drawn `count` frames from now (the first may be one already on its way, of the style before);
 * false when they do not come within `ms`. Electron 44's off-screen frames come empty to 'paint' here (10 Dec 2026),
 * so the picture is taken afterwards with capturePage.
 */
function framesDrawn(win: BrowserWindow, count: number, ms: number): Promise<boolean> {
  return new Promise((done) => {
    let seen = 0;
    const timer = setTimeout(() => {
      win.webContents.off('paint', painted);
      done(false);
    }, ms);
    const painted = () => {
      if (++seen < count) {
        win.webContents.invalidate();
        return;
      }
      clearTimeout(timer);
      win.webContents.off('paint', painted);
      done(true);
    };
    win.webContents.on('paint', painted);
  });
}

/**
 * Each of `slides` slides of `page` (a file in `folder`, the preview's checked folder) as a PNG of `canvas` size, into
 * `outDir` (slide-1.png …), the slides `zoom` times their own size.
 */
export function drawQuickLookSlides(
  page: string,
  folder: string,
  slides: number,
  canvas: { width: number; height: number },
  zoom: number,
  outDir: string,
  options: { signal?: AbortSignal; frameMs?: number } = {},
): Promise<QuickLookSlides> {
  const turn = queue.then(() => draw(page, folder, slides, canvas, zoom, outDir, options));
  queue = turn.catch(() => undefined);
  return turn;
}

/** The drawings, one at a time: the session's one guard names the folder of the one under way. */
let queue: Promise<unknown> = Promise.resolve();
/** The windows' own session: in memory only (no persist:), kept for the app's life. */
const PARTITION = 'quicklook';

async function draw(
  page: string,
  folder: string,
  slides: number,
  canvas: { width: number; height: number },
  zoom: number,
  outDir: string,
  options: { signal?: AbortSignal; frameMs?: number } = {},
): Promise<QuickLookSlides> {
  const own = session.fromPartition(PARTITION, { cache: false });
  own.webRequest.onBeforeRequest((details, answer) =>
    answer({ cancel: !quickLookMayLoad(details.url, folder) }),
  );
  own.setPermissionRequestHandler((_contents, _permission, answer) => answer(false));
  own.setPermissionCheckHandler(() => false);
  const win = new BrowserWindow({
    show: false,
    width: canvas.width,
    height: canvas.height,
    useContentSize: true,
    title: 'Drashti pictures',
    skipTaskbar: true,
    focusable: false,
    // The app's own rule for its windows' developer tools (ELEC1-A): none in a packaged Drashti.
    webPreferences: { ...quickLookWebPreferences(PARTITION), devTools: !packaged() },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event) => event.preventDefault());
  win.webContents.on('will-redirect', (event) => event.preventDefault());
  const frameMs = options.frameMs ?? 5000;
  try {
    win.webContents.setFrameRate(30);
    await win.loadFile(page);
    await win.webContents.insertCSS(quickLookLayout(zoom));
    const files: string[] = [];
    let shown: string | null = null;
    for (let index = 0; index < slides; index++) {
      if (options.signal?.aborted) return { ok: false, message: 'Cancelled.' };
      // The next slide shown before the last is hidden: no frame without either.
      const next = await win.webContents.insertCSS(quickLookShow(index));
      if (shown !== null) await win.webContents.removeInsertedCSS(shown);
      shown = next;
      const drawn = framesDrawn(win, 2, frameMs);
      win.webContents.invalidate();
      const image = (await drawn) ? await win.webContents.capturePage({ x: 0, y: 0, ...canvas }) : null;
      if (!image || image.isEmpty())
        return { ok: false, message: `Slide ${String(index + 1)} was not drawn.` };
      const size = image.getSize();
      const picture =
        size.width === canvas.width && size.height === canvas.height
          ? image
          : image.resize({ ...canvas, quality: 'best' });
      const file = join(outDir, `slide-${String(index + 1)}.png`);
      await writeFile(file, picture.toPNG());
      files.push(file);
    }
    return { ok: true, files };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) };
  } finally {
    // Closed, and gone, before the next: a window destroyed at once left the next one's page failing to load
    // (ERR_FAILED, Electron 44, 10 Dec 2026).
    if (!win.isDestroyed()) {
      const closed = new Promise<void>((gone) => win.once('closed', () => gone()));
      win.close();
      await closed;
    }
  }
}
