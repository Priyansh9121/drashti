import type { Page } from '@playwright/test';
import { slideLines } from '../../../../src/shared/words/tracks';
import type { PageGlobals } from '../helpers';

/** Each slide that plays, with its lines by language: read from the slides, as the slide editor opens them. */
export async function wordsByLanguage(win: Page, presentationId: string) {
  const groups = await win.evaluate(async (id) => {
    const opened = await (globalThis as PageGlobals).drashti.library.slidesForEdit(id);
    if (!opened.ok) throw new Error(opened.message);
    return opened.doc.groups;
  }, presentationId);
  return groups.flatMap((g) =>
    g.slides
      .filter((s) => s.enabled)
      .map((s) => ({ lines: slideLines(s.elements).lines, groupName: g.name, label: s.label })),
  );
}
