import { useLayoutEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import './answers31.css';
import { showQuiet } from '../../engine/show-quiet';
import { drawTick31, ownAnswer31, sameButForNumbers31, swapWords31 } from '../../motion/answers/answers';
import { lightWords31, workingWords31 } from '../../motion/answers/work-light';
import { CircleCheck } from '../drawing/icons';
import { useConsoleMotion30 } from '../buttons/use-console-motion';
import { ownNames } from '../own-names';

/** What changes the look of a window, and so the ground its words stand on. */
const LOOK = ['class', 'style', 'data-theme', 'data-appearance', 'data-window-look'];

/**
 * The two colours of the light on a box of words that say work is running, for as long as they do. `saysSo` where the
 * words alone cannot tell: work that only waits its turn has the same ones.
 */
export function useWorkLight31(
  box: RefObject<HTMLElement | null>,
  words: string,
  saysSo = workingWords31(words),
): boolean {
  const working = useConsoleMotion30() && saysSo;
  useLayoutEffect(() => {
    const node = box.current;
    if (!working || !node) return;
    lightWords31(node);
    const look = new MutationObserver(() => lightWords31(node));
    look.observe(node.ownerDocument.documentElement, { attributes: true, attributeFilter: LOOK });
    return () => {
      look.disconnect();
      node.style.removeProperty('--work-base');
      node.style.removeProperty('--work-band');
    };
  }, [box, working]);
  return working;
}
/**
 * The light itself, over the words (ui/movement/answers31.css). None for work that is said right after the show changed: nothing
 * starts to move then (engine/show-quiet.ts). The words stand as they do once it has passed.
 */
export function WorkLight31({ words }: { words: string }) {
  const [moves] = useState(showQuiet);
  if (!moves) return null;
  return (
    <span aria-hidden="true" data-work-light="">
      <i data-words={words} />
    </span>
  );
}

/**
 * Words that change in place (motion/answers/answers.ts): the old lift out as the new rise in, and a band of light crosses
 * them while they say that work is running ("Importing…"; `working` for a word that says so in a longer line, or for work
 * that only waits). As text to everything that reads the page, and still text.
 */
export function Words31({ children, working: saysSo }: { children: string; working?: boolean }) {
  const box = useRef<HTMLSpanElement>(null);
  const said = useRef(children);
  const working = useWorkLight31(box, children, saysSo);
  useLayoutEffect(() => {
    const was = said.current;
    said.current = children;
    const node = box.current;
    if (!node || was === children || sameButForNumbers31(was, children)) return;
    const words = node.firstElementChild;
    if (words instanceof HTMLElement && ownAnswer31(node.closest('button') ?? node)) swapWords31(words, was);
  }, [children]);
  return (
    <span ref={box} data-words31="" data-working={working ? '' : undefined}>
      <span>{ownNames(children)}</span>
      {working && <WorkLight31 words={children} />}
    </span>
  );
}

/** Work ended well: a tick draws itself inside a ring that closes, once, as it comes. */
export function SuccessTick31({ size }: { size: number }) {
  const host = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    drawTick31(host.current?.querySelector('svg'));
  }, []);
  return (
    <span ref={host} aria-hidden="true" data-answer-tick="" className="inline-flex">
      <CircleCheck size={size} aria-hidden="true" />
    </span>
  );
}
