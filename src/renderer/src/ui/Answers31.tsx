import { useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';
import './answers31.css';
import { channels31, drawTick31, ownAnswer31, sameButForNumbers31, swapWords31 } from '../motion/answers31';
import { groundsUnder31, workColours31, workingWords31 } from '../motion/work-light31';
import { CircleCheck } from './icons';
import { useConsoleMotion30 } from './use-console-motion30';

/** What changes the look of a window, and so the ground its words stand on. */
const LOOK = ['class', 'style', 'data-theme', 'data-appearance', 'data-window-look'];

/** The two colours of the light on a box of words that say work is running, for as long as they do. */
export function useWorkLight31(box: RefObject<HTMLElement | null>, words: string, saysSo = false): boolean {
  const enabled = useConsoleMotion30();
  const working = enabled && (saysSo || workingWords31(words));
  useLayoutEffect(() => {
    const node = box.current;
    if (!working || !node) return;
    const clear = () => {
      node.style.removeProperty('--work-base31');
      node.style.removeProperty('--work-band31');
    };
    const measure = () => {
      clear();
      const [r, g, b] = channels31(getComputedStyle(node).color, node.ownerDocument);
      const colours = workColours31([r, g, b], groundsUnder31(node));
      if (!colours) return;
      node.style.setProperty('--work-base31', colours.base);
      node.style.setProperty('--work-band31', colours.band);
    };
    measure();
    const look = new MutationObserver(measure);
    look.observe(node.ownerDocument.documentElement, { attributes: true, attributeFilter: LOOK });
    return () => {
      look.disconnect();
      clear();
    };
  }, [box, working]);
  return working;
}
/** The light itself, over the words (ui/answers31.css). */
export function WorkLight31({ words }: { words: string }) {
  return (
    <span aria-hidden="true" data-work-light31="">
      <i data-words={words} />
    </span>
  );
}

/**
 * Words that change in place (motion/answers31.ts): the old lift out as the new rise in, and a band of light crosses
 * them while they say that work is running ("Importing…"; `working` for a word that says so in a longer line). As text to
 * everything that reads the page, and still text.
 */
export function Words31({ children, working: saysSo = false }: { children: string; working?: boolean }) {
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
    <span ref={box} data-words31="" data-working31={working ? '' : undefined}>
      <span>{children}</span>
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
    <span ref={host} aria-hidden="true" data-answer-tick31="" className="inline-flex">
      <CircleCheck size={size} aria-hidden="true" />
    </span>
  );
}
