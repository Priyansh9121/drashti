import { useLayoutEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { createPortal } from 'react-dom';
import { answering31, play31 } from '../../motion/answers/answers';
import { CONSOLE_MOTION30, CONSOLE_OUT30 } from '../../motion/console/console-motion';
import { showAsked31 } from '../../motion/showpieces/show-asked';
import { flourish31 } from '../../motion/showpieces/showpiece';
import { chunk31 } from '../../ui/chunk';
import { type Box31, from31 } from '../../ui/lists/follow-light';
import { type PointedRow, type PointedRules, usePointedRow } from '../../ui/lists/pointed-row';
import type { TopCardId } from './TopCard';
import './top-cards.css';

/*
 * The one glass card under the top bar's keys (alpha.31, the owner: "also the right side features and the top features …
 * the hover looks super premium", 25 Dec): rest the mouse on Stream, Phones, Picture in Picture, Screens, Audience or
 * Stage, and it says how that stands now (TopCard.tsx); on to the next key, and the same card goes there and takes its
 * shape. A press of a key does what it always did, at once, card or no card.
 *
 * It stands over the middle and nowhere else, so never over LIVE, Up next, Back, Next, Oops or Black-out: the keys stand
 * to the right of the middle in a small window, and there a line of light along the bar's lower edge goes from the card
 * to its key. It lets every press through to what lies under it, goes as the pointer leaves the keys, and never comes
 * while something is dragged. By keyboard each key has its few words as it always had (Tooltip.tsx), and the card never
 * comes. While something is live it comes later and only fades.
 */
const body = chunk31(() => import('./TopCard'));
const TopCard = body.part((m) => m.TopCard);
/** Without its code there is no card, and nothing else is missing. */
const noCode = () => undefined;

/** As wide as what is on it, to a point. */
const WIDEST = 304;
/** Free of the bar, and of the middle's edges. */
const FREE = 8;
const REST = { quiet: 400, live: 600 } as const;
const FADE = { duration: CONSOLE_MOTION30.hover, easing: CONSOLE_OUT30 } as const;
const MOVE = { duration: CONSOLE_MOTION30.handoff, easing: CONSOLE_OUT30 } as const;

/** What draws the card, and where each part stood as the pointer went on. */
const PARTS = ['.top-card-pane', '.top-card-tie'] as const;
type Stood = readonly (Box31 | undefined)[];
let stood: Stood | null = null;
const partsOf = (card: HTMLElement): readonly (HTMLElement | null)[] =>
  PARTS.map((part) => card.querySelector<HTMLElement>(part));

const CARDS: PointedRules = {
  rows: '[data-card]',
  rest: () => (showAsked31() ? REST.live : REST.quiet),
  byKey: false,
  stay: false,
  leaves: (card, next) => {
    stood = card && next ? partsOf(card).map((part) => part?.getBoundingClientRect()) : null;
  },
};

/** Where the card of a key stands, and its line of light, for a card `width` wide. */
export function cardPlace(
  key: Box31,
  middle: Box31,
  width: number,
): { left: number; tie: { left: number; width: number } } {
  const right = middle.left + middle.width - FREE - width;
  const left = Math.round(
    Math.max(middle.left + FREE, Math.min(key.left + key.width / 2 - width / 2, right)),
  );
  const from = Math.min(key.left, left + 12);
  const to = Math.max(key.left + key.width, left + width - 12);
  return { left, tie: { left: from - left, width: to - from } };
}
const px = (n: number) => `${String(n)}px`;

export function TopCards({ keys, platform }: { keys: RefObject<HTMLElement | null>; platform: string }) {
  const card = useRef<HTMLDivElement>(null);
  const pointed = usePointedRow(keys, card, CARDS);
  // As it goes it is there a moment longer, fading; what it was of is kept for that.
  const [last, setLast] = useState<PointedRow | null>(null);
  if (pointed && pointed !== last) setLast(pointed);
  const code = body.useCode(pointed !== null, noCode);
  const of = pointed ?? (last && answering31() ? last : null);
  const id = of?.row.dataset['card'] as TopCardId | undefined;
  const goes = of !== null && pointed === null;

  const bar = of?.row.closest('[data-header]')?.getBoundingClientRect();
  const middle = of && document.querySelector("[data-arrangement-slot='middle']")?.getBoundingClientRect();

  useLayoutEffect(() => {
    const node = card.current;
    const room = document.querySelector("[data-arrangement-slot='middle']");
    if (!node || !of || !room) return;
    const [pane, tie] = partsOf(node);
    const place = cardPlace(
      of.row.getBoundingClientRect(),
      room.getBoundingClientRect(),
      node.getBoundingClientRect().width,
    );
    node.style.left = px(place.left);
    if (tie) Object.assign(tie.style, { left: px(place.tie.left), width: px(place.tie.width) });
    const was = stood;
    stood = null;
    if (!answering31()) return;
    if (goes) {
      play31(node, [{ opacity: 1 }, { opacity: 0 }], { ...FADE, fill: 'forwards' }, () => {
        setLast(null);
      });
      return;
    }
    const moves = flourish31();
    if (!was) {
      const [from, to] = moves
        ? [
            { opacity: 0, transform: 'translateY(-8px) scale(0.97)' },
            { opacity: 1, transform: 'none' },
          ]
        : [{ opacity: 0 }, { opacity: 1 }];
      play31(node, [from, to], FADE);
      return;
    }
    if (moves)
      [pane, tie].forEach((part, i) => {
        const [here, there] = [part?.getBoundingClientRect(), was[i]];
        if (part && here && there)
          play31(part, [{ transform: from31(there, here) }, { transform: 'none' }], MOVE);
      });
    const words = node.querySelector('.top-card-words');
    // They wait for the pane to be under them.
    if (words)
      play31(words, [{ opacity: 0 }, { opacity: 1 }], {
        ...FADE,
        delay: moves ? 70 : 0,
        fill: 'backwards',
      });
  }, [of, id, goes, code]);

  if (!of?.row.isConnected || !id || !code || !bar || !middle) return null;
  return createPortal(
    <div
      ref={card}
      role={goes ? undefined : 'tooltip'}
      aria-hidden={goes || undefined}
      data-testid={goes ? undefined : 'top-card'}
      data-opened-by="pointer"
      // Its way in is its own: none of the plain tips'.
      data-tooltip-instant30=""
      className="top-card text-fg"
      style={{
        top: bar.bottom + FREE,
        maxWidth: Math.min(WIDEST, middle.width - 2 * FREE),
      }}
    >
      <i className="top-card-tie" />
      <i className="top-card-pane" />
      <div key={id} className="top-card-words">
        <TopCard id={id} platform={platform} />
      </div>
    </div>,
    document.body,
  );
}
