import type { EditDoc, EditSlide, SlidesNow } from './slide-edit';

/*
 * What is made in the editor gets its lasting id in the library, as it is saved. To go on after a Save with the same
 * slides, their Undo and the caret where it was, the ids here become the library's: in the window, and in what Main
 * keeps of the pages it read for it.
 */

interface Named {
  id: string;
}

/** All of a list changed so; the very same list when nothing in it is. */
const all = <T>(parts: T[], change: (part: T) => T): T[] => {
  const next = parts.map(change);
  return next.some((part, i) => part !== parts[i]) ? next : parts;
};

/**
 * The slides as they are after a save: the library's ids in them for what was new, and the pages of a file that are
 * Drashti's own from now on. What has none of it is the very same as before, so it is not drawn again; and a slide of
 * two documents is one slide in both, as the same document is one, so what is not changed since is known by it.
 */
export function asSaved({ ids, own }: Pick<SlidesNow, 'ids' | 'own'>): (doc: EditDoc) => EditDoc {
  const names = new Map(ids);
  const pages = new Map(own.map((page) => [page.id, page]));
  const one = <T extends Named>(part: T): T => {
    const id = names.get(part.id);
    return id === undefined ? part : { ...part, id };
  };
  const done = new Map<EditSlide, EditSlide>();
  const slide = (was: EditSlide): EditSlide => {
    const before = done.get(was);
    if (before) return before;
    const elements = all(was.elements, one);
    const cues = all(was.cues, one);
    const picture = was.pagePicture && one(was.pagePicture);
    let now = one(was);
    if (elements !== was.elements || cues !== was.cues || picture !== was.pagePicture)
      now = { ...now, elements, cues, ...(picture ? { pagePicture: picture } : {}) };
    if (now.documentPage) {
      const page = pages.get(now.id);
      const { deck, ...rest } = now;
      if (page && !(now.documentPage.edited && page.deck === undefined && deck === undefined))
        now = {
          ...rest,
          documentPage: { ...now.documentPage, edited: true },
          ...(page.deck ? { deck: page.deck } : {}),
        };
      // The page it was made of: itself once it is stored; a copy that was not saved still names the one it came from.
      const made = names.has(was.id) ? now.id : names.get(now.sourceOccurrenceId ?? '');
      if (made && made !== now.sourceOccurrenceId) now = { ...now, sourceOccurrenceId: made };
    }
    done.set(was, now);
    return now;
  };
  const docs = new Map<EditDoc, EditDoc>();
  return (doc) => {
    const known = docs.get(doc);
    if (known) return known;
    const groups = all(doc.groups, (group) => {
      const slides = all(group.slides, slide);
      const now = one(group);
      return slides === group.slides ? now : { ...now, slides };
    });
    const master = doc.master && slide(doc.master);
    const now =
      groups === doc.groups && master === doc.master
        ? doc
        : { ...doc, groups, ...(master === undefined ? {} : { master }) };
    docs.set(doc, now);
    return now;
  };
}
