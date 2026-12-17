import type { ElectronApplication } from '@playwright/test';

/** A cue's pages as Main lists them (a25-ui3-followups.spec.ts follows them from cue time). */
export interface CuePages {
  readonly id: string;
  readonly required: readonly string[];
  readonly ready: readonly string[];
}

/**
 * Whether `now` is the same cue with every page it listed at cue time listed again, each ready (O73). A hall screen the
 * watchdog gives up on is left out and loaded again in its window (K1/F1), answering nothing until it has the cue's video
 * once more and says its first frame again (GA29m's Mac, a25-ui3-followups :1133: "required -[picture:5]", then the hall
 * page's held video "Received: undefined" through its 20 s). Pages that come meanwhile are not waited for.
 */
export function pagesBack(atCue: CuePages, now: CuePages | null | undefined): boolean {
  return (
    !!now &&
    now.id === atCue.id &&
    atCue.required.every((page) => now.required.includes(page) && now.ready.includes(page))
  );
}

/** The hall's page as Main names it: its window's webContents id (one hall screen, output.html). */
export const hallContentsId = (app: ElectronApplication): Promise<number> =>
  app.evaluate(
    ({ webContents }) =>
      webContents.getAllWebContents().find((w) => /\/output\.html(?:[?#]|$)/u.test(w.getURL()))?.id ?? -1,
  );

/**
 * The cue's videos on the hall's page and whether each is paused, read through Main's own handle of its window (O73):
 * that handle outlives a renderer the watchdog crashed and loaded again, where Playwright keeps the page crashed for
 * good, every read of it failing ("Received: undefined", as GA29m's Mac at a25-ui3-followups :1133 and this Mac with
 * the hall's page held up until the watchdog's reload). Null while the page cannot answer (no window, renderer gone).
 */
export const heldOnHall = (
  app: ElectronApplication,
  contentsId: number,
  cueId: string,
): Promise<{ count: number; paused: boolean[] } | null> =>
  app.evaluate(
    async ({ webContents }, { id, selector }) => {
      const page = webContents.fromId(id);
      if (!page || page.isDestroyed() || page.isCrashed()) return null;
      return (await page.executeJavaScript(
        `(() => { const v = [...document.querySelectorAll(${JSON.stringify(selector)})]; return { count: v.length, paused: v.map((x) => x.paused) }; })()`,
      )) as { count: number; paused: boolean[] };
    },
    { id: contentsId, selector: `video[data-cue-id="${cueId}"]` },
  );
