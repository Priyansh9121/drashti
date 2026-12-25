import { LOWER_THIRD_FONT_CHOICES } from '../lower-thirds/templates/lower-third-fonts';

/*
 * Font families as CSS font-family lists name them and as loaded faces do (R03, alpha.27), apart from render/letters/fonts.ts and
 * its DOM: the Node side's test of the operator window's own list (tests/rules/look/colours-and-movement/window-font.test.ts) reads that list as the
 * renderer reads its lists, not with a copy of its own (r03-refits N2). render/letters/fonts.ts exports them as before.
 */

/** A family as a font-family list names it and as a loaded face (FontFace.family) does: unquoted, in lower case. */
export function familyKey(name: string): string {
  return name
    .trim()
    .replace(/^["']|["']$/gu, '')
    .trim()
    .toLowerCase();
}

/** The families named in CSS font-family lists (fontFamilyFor's), each as familyKey gives it. */
export function familiesIn(lists: readonly string[]): ReadonlySet<string> {
  const families = new Set<string>();
  for (const list of lists)
    for (const name of list.split(',')) {
      const key = familyKey(name);
      if (key !== '') families.add(key);
    }
  return families;
}

/**
 * The Lower Thirds studio's own families (its choices bundled as 'studio': render/letters/studio-fonts.ts loads every face of
 * them in each of Drashti's windows once it has drawn), each as familyKey gives it. None is a bundled Noto Sans family.
 */
export const STUDIO_FAMILIES: ReadonlySet<string> = new Set(
  LOWER_THIRD_FONT_CHOICES.filter((choice) => choice.bundled === 'studio').flatMap((choice) =>
    choice.families.map(familyKey),
  ),
);
