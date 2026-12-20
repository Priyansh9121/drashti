import { columnFitScale30 } from '../../../shared/lower-third-column-fit-30';
import {
  requestedPlateWidth30,
  textFitScale30,
  textFootprint30,
  type TextExtent30,
} from '../../../shared/lower-third-text-fit-30';
export interface IntrinsicFitOptions30 {
  fontFamily?: string;
  fontWeight?: number;
  sizeScale: number;
  align: 'left' | 'centre' | 'right';
  onGrow?: (requests: Readonly<Record<string, number>>, limits: Readonly<Record<string, number>>) => void;
}
/** Offset/client dimensions are intrinsic layout pixels, unaffected by the scene's current 3D/keyframe projection. */
function viewportOf(leaf: HTMLElement, root: HTMLElement): TextExtent30 {
  const explicit = leaf.closest<HTMLElement>('[data-lt-fit-viewport]');
  let width = Infinity,
    height = Infinity;
  let child = leaf;
  for (
    let parent = explicit === leaf ? null : leaf.parentElement;
    parent && parent !== root;
    child = parent, parent = parent.parentElement
  ) {
    const css = getComputedStyle(parent),
      childCss = getComputedStyle(child);
    const px = (s: string) => Number.parseFloat(s) || 0;
    const horizontal = px(css.paddingLeft) + px(css.paddingRight);
    const vertical = px(css.paddingTop) + px(css.paddingBottom);
    // An absolute text run with a left inset and no right inset reserves the same authored room at its far end.
    const left = childCss.position === 'absolute' ? Math.max(0, px(childCss.left) - px(css.paddingLeft)) : 0;
    const right =
      childCss.position === 'absolute' && child.style.right !== '' && child.style.right !== 'auto'
        ? Math.max(0, px(childCss.right) - px(css.paddingRight))
        : left;
    const top = childCss.position === 'absolute' ? Math.max(0, px(childCss.top) - px(css.paddingTop)) : 0;
    const bottom =
      childCss.position === 'absolute' && child.style.bottom !== '' && child.style.bottom !== 'auto'
        ? Math.max(0, px(childCss.bottom) - px(css.paddingBottom))
        : top;
    if (parent.clientWidth > 0)
      width = Math.min(width, Math.max(1, parent.clientWidth - horizontal - left - right));
    if (parent.clientHeight > 0)
      height = Math.min(height, Math.max(1, parent.clientHeight - vertical - top - bottom));
    if (parent === explicit || parent.hasAttribute('data-lt30-face')) break;
  }
  if (explicit) {
    const css = getComputedStyle(explicit);
    width = Math.min(
      width,
      explicit.clientWidth - (parseFloat(css.paddingLeft) || 0) - (parseFloat(css.paddingRight) || 0),
    );
    height = Math.min(
      height,
      explicit.clientHeight - (parseFloat(css.paddingTop) || 0) - (parseFloat(css.paddingBottom) || 0),
    );
  }
  return {
    width: Number.isFinite(width) ? width : root.clientWidth,
    height: Number.isFinite(height) ? height : root.clientHeight,
  };
}
/** Fit once per committed geometry/font set. No measurements or canvas work happen in animation ticks. */
export function fitIntrinsicLowerThird30(root: HTMLElement, options: IntrinsicFitOptions30): () => void {
  const restored = new Map<HTMLElement, string>();
  const save = (node: HTMLElement) => {
    if (!restored.has(node)) restored.set(node, node.style.cssText);
  };
  const candidates: HTMLElement[] = [];
  for (const node of root.querySelectorAll<HTMLElement>('div,span')) {
    if (
      node.closest('[data-lt-reading-plane],[data-lt30-user-logo],[data-lt-fit-mode="slice"]') ||
      !node.textContent.trim()
    )
      continue;
    if (candidates.some((outer) => outer.contains(node))) continue;
    const scaleGroup = node.getAttribute('data-lt-fit-mode') === 'scale';
    if (!scaleGroup && node.children.length && ![...node.children].every((c) => c.tagName === 'SPAN'))
      continue;
    candidates.push(node);
    save(node);
    node.style.whiteSpace = 'pre';
    if (options.fontFamily) {
      node.style.fontFamily = options.fontFamily;
      node.style.fontWeight = String(options.fontWeight);
    }
    const css = getComputedStyle(node);
    if (options.sizeScale !== 1) node.style.fontSize = `${parseFloat(css.fontSize) * options.sizeScale}px`;
    if (options.align !== 'left') {
      node.style.textAlign = options.align === 'centre' ? 'center' : 'right';
      node.style.width = '100%';
    }
  }
  const context = root.ownerDocument.createElement('canvas').getContext('2d');
  if (!context)
    return () => {
      for (const [n, css] of restored) n.style.cssText = css;
    };
  const cache = new Map<string, TextExtent30>();
  const measured = candidates.map((node) => {
    const css = getComputedStyle(node);
    const font = `${css.fontStyle} ${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
    const parentCss = node.parentElement ? getComputedStyle(node.parentElement) : css;
    const centred =
      css.textAlign === 'center' ||
      (parentCss.justifyContent === 'center' && parentCss.flexDirection !== 'column') ||
      (parentCss.alignItems === 'center' && parentCss.flexDirection === 'column');
    const text = node.textContent;
    const key = JSON.stringify([
      font,
      text,
      css.letterSpacing,
      css.textTransform,
      centred,
      node.getAttribute('data-lt-fit-mode'),
    ]);
    let ink = cache.get(key);
    if (!ink) {
      context.font = font;
      const spacing = parseFloat(css.letterSpacing) || 0;
      const parts = text.split('\n').map((line) => {
        const transformed =
          css.textTransform === 'uppercase'
            ? line.toLocaleUpperCase()
            : css.textTransform === 'lowercase'
              ? line.toLocaleLowerCase()
              : line;
        const segments =
          node.getAttribute('data-lt-fit-mode') === 'scale' &&
          node.children.length &&
          [...node.children].every((child) => child.tagName === 'SPAN')
            ? [...node.children].map((child) =>
                context.measureText(
                  css.textTransform === 'uppercase'
                    ? child.textContent.toLocaleUpperCase()
                    : child.textContent,
                ),
              )
            : [context.measureText(transformed)];
        // Inline-block graphemes have no inter-span ligature/kerning. Preserve their authored advances as a run.
        const m = segments.reduce(
          (run, part, index) => ({
            width: run.width + part.width,
            actualBoundingBoxLeft: index === 0 ? part.actualBoundingBoxLeft : run.actualBoundingBoxLeft,
            actualBoundingBoxRight: Math.max(
              run.actualBoundingBoxRight,
              run.width + part.actualBoundingBoxRight,
            ),
            actualBoundingBoxAscent: Math.max(run.actualBoundingBoxAscent, part.actualBoundingBoxAscent),
            actualBoundingBoxDescent: Math.max(run.actualBoundingBoxDescent, part.actualBoundingBoxDescent),
          }),
          {
            width: 0,
            actualBoundingBoxLeft: 0,
            actualBoundingBoxRight: 0,
            actualBoundingBoxAscent: 0,
            actualBoundingBoxDescent: 0,
          },
        );
        const gaps = Math.max(
          0,
          [...new Intl.Segmenter('gu', { granularity: 'grapheme' }).segment(transformed)].length - 1,
        );
        // CSS reserves the trailing letter-spacing advance too, even though it contains no ink.
        const advance = m.width + (gaps + 1) * spacing;
        const footprint = textFootprint30(
          {
            advance,
            left: m.actualBoundingBoxLeft,
            right: m.actualBoundingBoxRight + gaps * spacing,
            ascent: m.actualBoundingBoxAscent,
            descent: m.actualBoundingBoxDescent,
          },
          centred ? 'centre' : 'left',
        );
        return {
          width: footprint.width,
          height: Math.max(footprint.height, parseFloat(css.lineHeight) || parseFloat(css.fontSize) * 1.15),
        };
      });
      ink = {
        width: Math.max(0, ...parts.map((p) => p.width)),
        height: parts.reduce((sum, p) => sum + p.height, 0),
      };
      cache.set(key, ink);
    }
    const box = viewportOf(node, root);
    const group = node.closest('[data-lt-fit-group]')?.getAttribute('data-lt-fit-group');
    return {
      node,
      css,
      ink,
      box,
      group,
      ratio: textFitScale30({ ...box, width: Math.max(1, box.width - 2) }, [ink]),
    };
  });
  const requests: Record<string, number> = {};
  const limits: Record<string, number> = {};
  if (options.onGrow) {
    for (const m of measured) {
      const plate = m.node.closest<HTMLElement>('[data-lt-fit-plate]');
      const key = plate?.getAttribute('data-lt-fit-plate');
      if (!plate || !key) continue;
      const current = Number(plate.getAttribute('data-lt-fit-width'));
      const max = Number(plate.getAttribute('data-lt-fit-max'));
      // Sub-pixel clientWidth rounding is handled by the final font inset, not by rebuilding a plate.
      if (m.ink.width <= m.box.width + 1) continue;
      const width = requestedPlateWidth30(current, max, m.ink.width, m.box.width, root.clientWidth / 100);
      limits[key] = max;
      if (width > current + 0.01) requests[key] = Math.max(requests[key] ?? 0, width);
    }
    if (Object.keys(requests).length) {
      options.onGrow(requests, limits);
      return () => {
        for (const [node, css] of restored) node.style.cssText = css;
      };
    }
  }
  const groups = new Map<string, number>();
  for (const m of measured) if (m.group) groups.set(m.group, Math.min(groups.get(m.group) ?? 1, m.ratio));
  for (const m of measured) {
    const ratio = m.group ? (groups.get(m.group) ?? m.ratio) : m.ratio;
    if (ratio >= 1) continue;
    if (m.node.getAttribute('data-lt-fit-mode') === 'scale') {
      // Scale the entire glyph run: its authored ring vectors and inline advances stay in the same coordinate system.
      m.node.style.scale = String(ratio);
      m.node.style.transformOrigin = 'left center';
    } else m.node.style.fontSize = `${parseFloat(m.css.fontSize) * ratio}px`;
  }
  // Width fitting precedes whole-column height fitting; row margins count toward the same available box.
  for (const group of root.querySelectorAll<HTMLElement>('div')) {
    if (group.closest('[data-lt-reading-plane],[data-lt30-user-logo],[data-lt-fit-mode="slice"]')) continue;
    const css = getComputedStyle(group);
    if (css.display !== 'flex' || css.flexDirection !== 'column' || group.clientHeight <= 0) continue;
    const rows = [...group.children].filter(
      (row): row is HTMLElement => row instanceof HTMLElement && Boolean(row.textContent.trim()),
    );
    if (rows.length < 2) continue;
    const height =
      group.clientHeight - (parseFloat(css.paddingTop) || 0) - (parseFloat(css.paddingBottom) || 0);
    const entries = rows.map((row) => ({ row, css: getComputedStyle(row) }));
    const total = entries.reduce(
      (sum, { row, css }) =>
        sum +
        Math.max(row.offsetHeight, row.scrollHeight) +
        (parseFloat(css.marginTop) || 0) +
        (parseFloat(css.marginBottom) || 0),
      0,
    );
    const ratio = columnFitScale30(height, [total], []);
    if (ratio >= 1) continue;
    entries.forEach(({ row, css }) => {
      save(row);
      row.style.fontSize = `${parseFloat(css.fontSize) * ratio}px`;
      row.style.marginTop = `${(parseFloat(css.marginTop) || 0) * ratio}px`;
      row.style.marginBottom = `${(parseFloat(css.marginBottom) || 0) * ratio}px`;
    });
  }
  return () => {
    for (const [node, css] of restored) node.style.cssText = css;
  };
}
