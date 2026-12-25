import { useLayoutEffect, useRef, type ComponentPropsWithoutRef, type RefObject } from 'react';
import { MORPH31, play31 } from '../../motion/answers/answers';
import { comeIn31, paintParts31 } from '../../motion/cards/cascade';
import { CONSOLE_OUT30 } from '../../motion/console/console-motion';
import { POUR31, type Folding31 } from '../../motion/showpieces/pour';
import { flourish31 } from '../../motion/showpieces/showpiece';
import { backgroundOf, clipInside, seenOf } from './fold';
import { ChevronLeft } from '../drawing/icons';
import { leave } from '../movement/motion';
import { Tooltip } from './Tooltip';
import './inner-pages.css';

/*
 * A page inside a side panel (alpha.31, the owner's film of a glass side panel, 25 Dec): a row that opens a list of its
 * own sends the list it is in off to the left, and the new one comes in from the right, row after row; the round key
 * above it (InnerBack) brings the first back the other way. The new page is there, and takes the keyboard and every
 * press, from its first frame: only what is drawn on its rows moves. While anything is live, and by key, the one stands
 * in the other's place at once.
 */
export const INNER_PAGE = {
  /** What comes: its first rows, so many ms apart, from so many px away; all of it in 240 ms. */
  rows: 6,
  step: 16,
  ms: 160,
  from: 24,
  /** What goes: so much of its width, in %, and it is gone. */
  goes: 30,
} as const;

/** The page that has gone, until the one after it has come. */
interface Gone {
  readonly page: string;
  readonly depth: number;
  /** The keyboard was in it. */
  readonly held: boolean;
  copy: { node: HTMLElement; gone: () => void } | null;
}

interface PageProps extends ComponentPropsWithoutRef<'section'> {
  /** Which page is shown, and how many levels in. A row that opens one says which: `data-inner-row`. */
  page: string;
  depth: number;
}
export function InnerPages(props: PageProps) {
  const lastRef = useRef<Gone | null>(null);
  return <Page key={props.page} {...props} lastRef={lastRef} />;
}

function Page({ page, depth, lastRef, ...section }: PageProps & { lastRef: RefObject<Gone | null> }) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const from = lastRef.current;
    lastRef.current = null;
    if (from && from.page !== page) comesIn(node, depth > from.depth, from);
    return () => {
      const goes: Gone = { page, depth, held: node.contains(document.activeElement), copy: null };
      lastRef.current = goes;
      goesOut(node, (copy, gone) => {
        goes.copy = { node: copy, gone };
        // The whole panel went with it: nothing comes in its place, so nothing of it stays.
        queueMicrotask(() => {
          if (lastRef.current === goes) gone();
        });
      });
    };
  }, [page, depth, lastRef]);
  return <section ref={ref} {...section} />;
}

function goesOut(node: HTMLElement, folds: Folding31): void {
  if (!flourish31() || node.querySelectorAll('*').length > POUR31.most) return;
  const { left, top, width, height } = seenOf(node);
  if (width === 0 || height === 0) return;
  const clip = clipInside(
    { left, top, right: left + width, bottom: top + height },
    { width: innerWidth, height: innerHeight },
  );
  leave(node, 'fold', { clip, background: backgroundOf(node) }, undefined, folds);
}

function comesIn(node: HTMLElement, deeper: boolean, from: Gone): void {
  // The keyboard goes with the pages: to the way back, and then to the row that opened what it comes back from.
  if (from.held)
    node
      .querySelector<HTMLElement>(
        deeper ? '[data-inner-back]' : `[data-inner-row="${CSS.escape(from.page)}"]`,
      )
      ?.focus({ preventScroll: true });
  const way = deeper ? 1 : -1;
  if (from.copy) {
    const { node: copy, gone } = from.copy;
    play31(
      copy,
      [
        { transform: 'translateX(0%)', opacity: 1 },
        // Its words are gone before the new ones are read in their place.
        { opacity: 0, offset: 0.6 },
        { transform: `translateX(${String(-way * INNER_PAGE.goes)}%)`, opacity: 0 },
      ],
      { duration: INNER_PAGE.ms, easing: MORPH31, fill: 'forwards' },
      gone,
    );
  }
  if (!flourish31()) return;
  const translate = `${String(way * INNER_PAGE.from)}px 0`;
  [...node.querySelectorAll('[data-inner-head], li')].slice(0, INNER_PAGE.rows).forEach((row, i) => {
    for (const part of paintParts31(row))
      comeIn31(part, { opacity: 0, translate }, i * INNER_PAGE.step, INNER_PAGE.ms, CONSOLE_OUT30);
  });
}

/** The way back from a page inside a panel: a small round key before its title. */
export function InnerBack({
  label,
  testId,
  onClick,
}: {
  label: string;
  testId?: string;
  onClick: () => void;
}) {
  return (
    <Tooltip content={label} describes={false}>
      <button type="button" className="inner-back" data-inner-back="" data-testid={testId} onClick={onClick}>
        <ChevronLeft size={15} aria-hidden="true" />
        <span className="sr-only">{label}</span>
      </button>
    </Tooltip>
  );
}
