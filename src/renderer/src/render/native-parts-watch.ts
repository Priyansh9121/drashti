/** A part's style without what a change itself paints on it every frame. */
const withoutPaint = (style: string) =>
  style
    .split(';')
    .map((declaration) => declaration.trim())
    .filter(
      (declaration) =>
        declaration &&
        !/^(?:opacity|transform|transform-origin|clip-path|mask|z-index)\s*:/u.test(declaration),
    )
    .join(';');

/**
 * Tells a transition's binding when the slides' own words and pictures are laid out anew: the host resized, a part
 * changed (never the change's own paint of it), or a font arrived. Answers how to stop.
 */
export function watchNativeParts(
  host: HTMLElement,
  parts: readonly HTMLElement[],
  changed: () => void,
): () => void {
  const fonts = host.ownerDocument.fonts;
  const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(changed);
  resize?.observe(host);
  const mutations =
    typeof MutationObserver === 'undefined'
      ? null
      : new MutationObserver((records) => {
          if (
            records.some(
              (record) =>
                record.type !== 'attributes' ||
                record.attributeName !== 'style' ||
                withoutPaint(record.oldValue ?? '') !==
                  withoutPaint((record.target as Element).getAttribute('style') ?? ''),
            )
          )
            changed();
        });
  for (const part of parts)
    mutations?.observe(part, {
      childList: true,
      characterData: true,
      subtree: true,
      attributes: true,
      attributeOldValue: true,
      attributeFilter: ['style', 'class', 'data-fit'],
    });
  fonts.addEventListener('loadingdone', changed);
  return () => {
    resize?.disconnect();
    mutations?.disconnect();
    fonts.removeEventListener('loadingdone', changed);
  };
}
