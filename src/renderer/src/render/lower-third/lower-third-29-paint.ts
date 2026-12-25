import type { AnimationFrame } from '../../../../shared/lower-thirds/designs/lower-third-animations';
import type { ReviewedUnitContext } from '../../../../shared/lower-thirds/lower-third-frame';
import { contrastRatio } from '../../../../shared/words/contrast';
import { paintLowerThirdPose } from './lower-third-paint';
export { createReviewedOrnamentHost } from './lower-third-ornament';

interface WordTarget {
  inner: HTMLElement;
  mask: HTMLElement;
  index: number;
}
export interface ReviewedPaintTargets {
  words: WordTarget[];
  contexts: ReadonlyMap<HTMLElement, ReviewedUnitContext>;
  accent: HTMLElement | null;
  flare: HTMLElement | null;
  caret: HTMLElement | null;
}

/** Keep native words where they pass on the new role bar; adjust only their displayed ink where necessary. */
export function reviewedRoleInk(text: string, accent: string): string {
  if (contrastRatio(text, accent) >= 4.5) return text;
  return contrastRatio('#000000', accent) >= contrastRatio('#ffffff', accent) ? '#000000' : '#ffffff';
}

/** Read geometry once at commit; a frame only writes paint properties to the retained faces. */
export function readReviewedPaintTargets(band: HTMLElement): ReviewedPaintTargets | null {
  if (!band.closest('[data-lt-reviewed]')) return null;
  const contexts = new Map<HTMLElement, ReviewedUnitContext>();
  const words = Array.from(band.querySelectorAll<HTMLElement>('[data-lt-reviewed-words]'), (inner) => {
    const index = Number(inner.dataset['ltReviewedWords']);
    const mask = inner.parentElement ?? inner;
    const units = Array.from(inner.querySelectorAll<HTMLElement>('[data-lt-unit]'));
    units.forEach((unit, i) => contexts.set(unit, { line: index, index: i, count: units.length }));
    return { inner, mask, index };
  });
  const name = words[0]?.mask.closest<HTMLElement>('[data-lt-line]');
  if (name) {
    let top = 0;
    let left = 0;
    let part: HTMLElement | null = name;
    while (part && part !== band) {
      top += part.offsetTop;
      left += part.offsetLeft;
      part = part.offsetParent instanceof HTMLElement ? part.offsetParent : null;
    }
    band.style.setProperty('--lt29-line-y', `${String(Math.round(top + name.offsetHeight))}px`);
    band.style.setProperty('--lt29-content-left', `${String(Math.round(left))}px`);
    band.style.setProperty(
      '--lt29-content-right',
      `${String(Math.round(Math.max(0, band.clientWidth - left - name.offsetWidth)))}px`,
    );
  }
  return {
    words,
    contexts,
    accent: band.querySelector('[data-lt-reviewed-accent]'),
    flare: band.querySelector('[data-lt-reviewed-flare]'),
    caret: band.querySelector('[data-lt-reviewed-caret]'),
  };
}

/** Clips stay on padded wrappers, so Gujarati and Devanagari vowel signs move with their own text face. */
export function paintReviewedWords(targets: ReviewedPaintTargets, frame: AnimationFrame): void {
  const reviewed = frame.reviewed;
  if (!reviewed) return;
  for (const { inner, mask, index } of targets.words) {
    const pose = reviewed.words(index);
    paintLowerThirdPose(inner.style, pose, false);
    if (mask.style.clipPath !== pose.clip) mask.style.clipPath = pose.clip;
  }
  // Only what changed is written (sc-pout): a data attribute written, even to the same value, is a change the page's
  // styles are checked against.
  for (const [element, pose] of [
    [targets.accent, reviewed.parts.accent],
    [targets.flare, reviewed.parts.flare],
  ] as const) {
    if (!element) continue;
    const kind = pose?.kind ?? '';
    if (element.dataset['lt29Kind'] !== kind) element.dataset['lt29Kind'] = kind;
    if (pose?.kind?.startsWith('glint')) {
      const glint = `${String(pose.xp ?? pose.yp ?? 0)}%`;
      if (element.style.getPropertyValue('--lt29-glint') !== glint)
        element.style.setProperty('--lt29-glint', glint);
    }
  }
  if (targets.caret) {
    const caret = reviewed.parts.caret;
    const opacity = String(caret?.op ?? 0);
    const transform = `translateX(${String(caret?.left ?? 0)}%)`;
    if (targets.caret.style.opacity !== opacity) targets.caret.style.opacity = opacity;
    if (targets.caret.style.transform !== transform) targets.caret.style.transform = transform;
  }
}
