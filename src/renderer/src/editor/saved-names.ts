import type { EditDoc, EditSlide } from '../../../shared/slide-edit';

/*
 * What is made in the editor gets its lasting id in the library, as it is saved. To go on after a Save with the same
 * slides, their Undo and the caret where it was, the ids here become the library's.
 */

interface Named {
  id: string;
}

const partsOf = (doc: EditDoc): Named[] =>
  [...doc.groups.flatMap((g) => [g, ...g.slides]), ...(doc.master ? [doc.master] : [])].flatMap(
    (part): Named[] => ('elements' in part ? [part, ...part.elements, ...part.cues] : [part]),
  );

/** What was put on a slide: a PDF page's own words have ids of their own, and can come in later. */
const put = (slide?: EditSlide) => (slide?.elements ?? []).filter((element) => element.ofPage !== 'object');

/** The library's id for each part that was new in the slides saved, by its place in them as they are read again. */
export function newNames(saved: EditDoc, read: EditDoc): ReadonlyMap<string, string> {
  const names = new Map<string, string>();
  const known = new Set(partsOf(read).map((part) => part.id));
  const pair = (these: readonly Named[], those: readonly Named[] = []) => {
    if (these.length === those.length)
      these.forEach(({ id }, i) => {
        const to = those[i]?.id;
        if (to !== undefined && !known.has(id)) names.set(id, to);
      });
  };
  const slides = (these: readonly EditSlide[], those: readonly EditSlide[] = []) => {
    pair(these, those);
    these.forEach((slide, i) => {
      pair(put(slide), put(those[i]));
      pair(slide.cues, those[i]?.cues);
    });
  };
  pair(saved.groups, read.groups);
  saved.groups.forEach((group, i) => slides(group.slides, read.groups[i]?.slides));
  if (saved.master && read.master) slides([saved.master], [read.master]);
  return names;
}

/** The slides with those ids in them; what has none of them is the very same as before, so it is not drawn again. */
export function renamed(doc: EditDoc, names: ReadonlyMap<string, string>): EditDoc {
  if (names.size === 0) return doc;
  const one = <T extends Named>(part: T): T => {
    const id = names.get(part.id);
    return id === undefined ? part : { ...part, id };
  };
  const all = <T extends Named>(parts: T[], change: (part: T) => T = one): T[] => {
    const next = parts.map(change);
    return next.some((part, i) => part !== parts[i]) ? next : parts;
  };
  const slide = (was: EditSlide): EditSlide => {
    const elements = all(was.elements);
    const cues = all(was.cues);
    const now = one(was);
    return elements === was.elements && cues === was.cues ? now : { ...now, elements, cues };
  };
  const groups = all(doc.groups, (group) => {
    const slides = all(group.slides, slide);
    const now = one(group);
    return slides === group.slides ? now : { ...now, slides };
  });
  const master = doc.master && slide(doc.master);
  return groups === doc.groups && master === doc.master
    ? doc
    : { ...doc, groups, ...(master === undefined ? {} : { master }) };
}
