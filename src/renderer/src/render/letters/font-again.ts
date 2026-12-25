import { familyKey } from '../../../../shared/words/font-families';

/*
 * A font that did not come is asked for again while its page stands (alpha.31): a tablet whose Wi-Fi was gone for a
 * moment as its page opened. A browser never asks again by itself, and the words stood in another font for the whole
 * sabha. One request at a time, after 2, 10 and 30 s and then each minute; what has come is put in together, never
 * while a slide changes, as the page's words are laid out again.
 */

/** How long after each failure it is asked for again; a later piece of a page's code too (later-piece.ts). */
export const AGAIN_MS = [2000, 10_000, 30_000] as const;
const THEN_EVERY_MS = 60_000;
/** While a slide changes, looked at again this soon. */
const CHANGING_MS = 500;

export const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    // eslint-disable-next-line no-restricted-syntax -- when a font that is not there is asked for: it decides no frame
    setTimeout(resolve, ms);
  });

/** A face that failed, made anew from its own rule: the browser loads a failed one never again. null: it has no rule. */
function anew(face: FontFace): FontFace | null {
  for (const sheet of document.styleSheets)
    for (const rule of sheet.cssRules) {
      if (!(rule instanceof CSSFontFaceRule)) continue;
      const says = (name: string): string => rule.style.getPropertyValue(name);
      const range = says('unicode-range');
      if (
        familyKey(says('font-family')) !== familyKey(face.family) ||
        says('font-weight') !== face.weight ||
        says('font-style') !== face.style ||
        (range !== '' && range !== face.unicodeRange)
      )
        continue;
      // Its first file (woff2, which every browser here reads), from the sheet's own place: asked for two, Safari's
      // engine neither came nor failed once the first had failed.
      const file = /url\("?([^")]+)"?\)/u.exec(says('src'))?.[1];
      if (file === undefined) return null;
      return new FontFace(
        face.family.replace(/^["']|["']$/gu, ''),
        `url("${new URL(file, sheet.href ?? document.baseURI).href}")`,
        {
          weight: face.weight,
          style: face.style,
          unicodeRange: face.unicodeRange,
          display: face.display,
        },
      );
    }
  return null;
}

/** Those another has taken the place of, or that no rule of this page's makes: not asked for again. */
const done = new WeakSet<FontFace>();
const missing = (): FontFace[] =>
  Array.from(document.fonts).filter((face) => face.status === 'error' && !done.has(face));

async function askAgain(): Promise<void> {
  for (let time = 0; missing().length > 0; time++) {
    await wait(AGAIN_MS[time] ?? THEN_EVERY_MS);
    const come: FontFace[] = [];
    for (const face of missing()) {
      const fresh = anew(face);
      try {
        await fresh?.load();
      } catch {
        continue;
      }
      done.add(face);
      if (fresh) come.push(fresh);
    }
    if (come.length === 0) continue;
    while (document.querySelector('[data-transition]') !== null) await wait(CHANGING_MS);
    for (const fresh of come) document.fonts.add(fresh);
    // Loaded before they were added, so the browser says nothing of them: what fitted its words fits them again.
    document.fonts.dispatchEvent(new Event('loadingdone'));
  }
}

let asking = false;
/**
 * Asks again for the fonts that did not come, until all of them have: whoever finds one missing calls it, however often.
 * Each that comes is told as the browser tells it, by `loadingdone` on document.fonts.
 */
export function askAgainForFonts(): void {
  if (asking) return;
  asking = true;
  void askAgain().finally(() => {
    asking = false;
  });
}

/** Asks by itself from now on, for any face that fails; where the browser says so, which Safari's engine does not. */
export function askAgainOnFailure(): void {
  document.fonts.addEventListener('loadingerror', askAgainForFonts);
}
