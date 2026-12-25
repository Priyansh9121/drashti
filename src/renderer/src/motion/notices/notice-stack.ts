import { countHidden31, fitInTool31, useNoticePlace, wantedWhole } from '../../operator/notices/notice-place';
import { keepsOrder31 } from './notice-order';
import { followShow31 } from '../showpieces/show-asked';
import { flourish31 } from '../showpieces/showpiece';
import './notice-stack.css';

/*
 * Notices that stand at once lie as a stack of cards (alpha.31, the owner's twenty, the seventeenth): the newest whole
 * in front, an edge of one or two behind it above, and "2 more" on them. Pointed at, or with the keyboard in them, they
 * fan out so that each can be read and pressed; one who has them read out reaches every one, folded or not. In a place
 * too low for the front one and "2 more" they are never folded.
 *
 * Here is only which is in front, how many wait, and whether the cards may travel. Where they lie, folded and open, is
 * the sheet's (notice-stack.css). The stacking is information, so it is there live and with Moving off, in one step.
 */

/** What passes by. The status cards under them say what is so now, and stand whole. */
const PASSING =
  "[data-testid='import-notice'], [data-testid='operator-notice'], [data-testid='stream-completion30']";

/**
 * Notices that came together, oldest first: they are drawn newest first, and one that waits for the operator (Try again,
 * Find…) goes in front of one that only tells.
 */
export function comeInOrder31<T>(news: readonly T[], waits: (one: T) => boolean): T[] {
  const oldest = [...news].reverse();
  return [...oldest.filter((one) => !waits(one)), ...oldest.filter(waits)];
}
export const moreWords31 = (waiting: number): string => `${waiting.toLocaleString('en')} more`;

/** Keeps the area's notices in order. `tell` hears how many stand behind the front one. Returns the end of it. */
export function stackNotices31(area: HTMLElement, tell: (waiting: number) => void): () => void {
  const came = new WeakMap<Element, number>();
  let first = 0;
  let last = 0;
  // Asked as something happens to them, never remembered (showpiece.ts).
  const mayMove = () => area.toggleAttribute('data-moves31', flourish31());
  /** An import that comes into sight as one over it is dismissed was there all along: it goes to the back. */
  const wasThere = (card: HTMLElement) => {
    const over = card.previousElementSibling;
    return over !== null && came.has(over) && over.getAttribute('data-testid') === card.dataset['testid'];
  };
  /** How far each lies from the front one while they are open: folded, there is no way between them to measure. */
  const measure = () => {
    const front = area.querySelector<HTMLElement>("[data-stand='front']");
    for (const card of area.querySelectorAll<HTMLElement>("[data-stand='behind']")) {
      const way = front ? front.offsetTop - card.offsetTop : 0;
      if (way > 0) card.style.setProperty('--way31', `${String(way)}px`);
    }
  };
  /** Whether the place is too low for the folded stack: the same answer open and folded, so it never flips. */
  const tooLow = () => {
    const { place } = useNoticePlace.getState();
    if (!place || place !== area.parentElement) return false;
    // Pro Mode's place is given its height here too, by what stands in it.
    if ('inTool' in place.dataset) return !fitInTool31(place);
    // Both are rounded to whole pixels.
    return wantedWhole(place) > place.clientHeight + 1;
  };
  const fit = () => {
    const low = tooLow();
    area.toggleAttribute('data-low', low && area.hasAttribute('data-stack'));
    count();
  };
  /** How many cards of Pro Mode's place are out of sight (operator/notices/NoticeMore.tsx says so). */
  const count = () => {
    const { place } = useNoticePlace.getState();
    if (place && place === area.parentElement && 'inTool' in place.dataset) countHidden31(place);
  };
  const settle = () => {
    const cards = [...area.querySelectorAll<HTMLElement>(PASSING)];
    for (const card of cards) if (!came.has(card) && wasThere(card)) came.set(card, --first);
    const news = cards.filter((card) => !came.has(card));
    for (const card of comeInOrder31(news, (one) => 'waits' in one.dataset)) came.set(card, ++last);
    mayMove();
    area.toggleAttribute('data-stack', cards.length > 1);
    cards.sort((a, b) => (came.get(b) ?? 0) - (came.get(a) ?? 0));
    cards.forEach((card, behind) => {
      card.dataset['stand'] = behind === 0 ? 'front' : 'behind';
      if (behind > 0) card.style.setProperty('--nth', String(behind));
      // The front one, and one alone, has nothing of this in its own style.
      else for (const name of ['--nth', '--way31']) card.style.removeProperty(name);
    });
    // After Simple Mode's column has given the place its new height for these (it hears of them first): asked at the old
    // one, a notice taller than the last opened the whole stack for a third of a second.
    queueMicrotask(() => {
      fit();
      measure();
    });
    const undrawn = area.querySelector<HTMLElement>('[data-more]')?.dataset['more'];
    tell(Math.max(0, cards.length - 1) + Number(undrawn ?? 0));
  };
  const comings = new MutationObserver(settle);
  comings.observe(area, { childList: true, subtree: true });
  const leave = keepsOrder31(area, settle);
  const unfollow = followShow31(mayMove);
  const holder = area.parentElement;
  holder?.addEventListener('pointerenter', mayMove);
  holder?.addEventListener('scroll', count, { passive: true });
  const room = new ResizeObserver(fit);
  for (const box of [area, holder, holder?.parentElement]) if (box) room.observe(box);
  area.addEventListener('animationstart', measure);
  settle();
  return () => {
    comings.disconnect();
    leave();
    unfollow();
    room.disconnect();
    holder?.removeEventListener('pointerenter', mayMove);
    holder?.removeEventListener('scroll', count);
    useNoticePlace.setState({ hidden: 0 });
    area.removeEventListener('animationstart', measure);
  };
}
