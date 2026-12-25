import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { end31, play31 } from '../../motion/answers/answers';
import { CONSOLE_GLIDE30, CONSOLE_LINEAR30, CONSOLE_OUT30 } from '../../motion/console/console-motion';
import { flourish31 } from '../../motion/showpieces/showpiece';
import './ready-slip.css';

/*
 * What Ready? found, printed (alpha.31; the owner's recording of 25 Dec, the receipt): a paper slip comes out of its
 * slot line after line, torn off at its end, and when nothing needs a look the stamp comes down on it. The page holds and
 * reads all of it from the first moment, and a press meanwhile puts it where it belongs. With anything live, by key or
 * with less motion it is there at once.
 */
export const SLIP = { line: 80, most: 720, stamp: 190 } as const;
/** How much of a line's time the paper moves; the rest it stands, as a printer's does. */
const FEEDS = 0.7;

/**
 * How far of its length the paper is still in the slot, at each part of the time: a feed and a rest for each line. `ends`:
 * where each line ends, in px from the top; the last comes out first.
 */
export function feedsOf(ends: readonly number[], long: number): { offset: number; inside: number }[] {
  const out = [0, ...ends.map((end) => long - end).filter((left) => left > 0), long].sort((a, b) => a - b);
  const steps = out.length - 1;
  return out.slice(1).flatMap((there, i) => [
    { offset: i / steps, inside: long - (out[i] ?? 0) },
    { offset: (i + FEEDS) / steps, inside: long - there },
  ]);
}

function print(paper: HTMLElement): Animation[] {
  const { top, height } = paper.getBoundingClientRect();
  const ends = [...paper.querySelectorAll('[data-slip-line]')].map(
    (line) => line.getBoundingClientRect().bottom - top,
  );
  const duration = Math.min(SLIP.most, SLIP.line * ends.length);
  const stamp = paper.querySelector('[data-slip-stamp]');
  const feeds = [...feedsOf(ends, height), { offset: 1, inside: 0 }];
  return [
    play31(
      paper,
      feeds.map(({ offset, inside }) => ({
        offset,
        transform: `translateY(${(-inside).toFixed(1)}px)`,
        easing: CONSOLE_OUT30,
      })),
      { duration, easing: CONSOLE_LINEAR30, fill: 'backwards' },
    ),
    ...(stamp
      ? [
          play31(
            stamp,
            [
              { opacity: 0, scale: '1.9' },
              { opacity: 1, scale: '1' },
            ],
            { duration: SLIP.stamp, delay: duration + 60, easing: CONSOLE_GLIDE30, fill: 'backwards' },
          ),
        ]
      : []),
  ];
}

/** `at`: when it was checked; each check prints a slip of its own. `good` of `all` lines need nothing. */
export function ReadySlip({
  at,
  good,
  all,
  children,
}: {
  at: number;
  good: number;
  all: number;
  children: ReactNode;
}) {
  const paper = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = paper.current;
    if (!node || !flourish31()) return;
    const going = print(node);
    const there = () => going.forEach(end31);
    node.addEventListener('pointerdown', there, true);
    return () => {
      node.removeEventListener('pointerdown', there, true);
      there();
    };
  }, [at]);
  return (
    <div data-slip="">
      <p data-slip-printer="" data-ready={good === all ? '' : undefined}>
        <span data-testid="ready-count">{`${String(good)} of ${String(all)} ready`}</span>
        <span data-testid="ready-at">
          {`Checked at ${new Date(at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`}
        </span>
      </p>
      <div data-slip-under="">
        <div ref={paper} data-slip-paper="">
          {children}
          {good === all && (
            <p data-slip-foot="" data-slip-line="" aria-hidden="true">
              <span data-slip-stamp="" data-testid="ready-stamp">
                Ready
              </span>
            </p>
          )}
          {/* Where it is torn off. */}
          <svg data-slip-torn="" aria-hidden="true" width="100%" height="8">
            <defs>
              {/* A pixel into the paper, and more air than it needs: no seam where a screen's pixels fall between. */}
              <pattern id="slip-torn" y="-4" width="9" height="20" patternUnits="userSpaceOnUse">
                <path stroke="none" d="M0 0V5L4.5 10.2L9 5V0Z" />
                <path fill="none" d="M0 5L4.5 10.2L9 5" />
              </pattern>
            </defs>
            <rect width="100%" height="8" fill="url(#slip-torn)" stroke="none" />
          </svg>
        </div>
      </div>
    </div>
  );
}
