/** url(…) but for one that is whole already, or names a part of the page. */
const NAMED_FROM_HERE = /\burl\((["']?)(?![a-z][\w+.-]*:|#)([^"')]+)\1\)/giu;

/**
 * All of a page's style sheet in words, for a sheet of a copy's own. That one stands beside the page, whatever it is told
 * (its baseURL changes nothing, Electron 44): a picture named from the sheet's place was looked for there and not found.
 * The silk behind the glass was gone in the day's copy, and About's lamps went out as it began to close.
 */
export const wordsOf = (sheet: CSSStyleSheet): string =>
  [...sheet.cssRules]
    .map((rule) => rule.cssText)
    .join('\n')
    .replace(NAMED_FROM_HERE, (_, quote: string, path: string) => {
      const at = new URL(path, sheet.href ?? document.baseURI).href;
      return `url(${quote}${at}${quote})`;
    });
