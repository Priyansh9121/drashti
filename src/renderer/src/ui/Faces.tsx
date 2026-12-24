import { useLayoutEffect, useRef, useState } from 'react';
import { REPORT_PRIVATE_ATTR } from '../../../shared/report-private';
import { ANSWERS31, MORPH31, play31 } from '../motion/answers31';
import { consoleAnswerMotion30 } from './use-console-motion30';
import './faces.css';

/*
 * Who is connected, at a glance (alpha.31; the owner's recording of 25 Dec): the first letter of three names, one over
 * the other, and how many more. Pointed at or pressed they fan out where they are, each over its name. The fan lies over
 * the page and takes no press, so nothing beside it moves or is in the way.
 */
const FEW = 3;
const FAN = 6;
/** How far apart two stand, one over the other and fanned out (faces.css has the same). */
const STEP = { shut: 18, open: 74 } as const;
const FACE = 24;

/** Its first letter, whole in any script: a second would lie under the next one. */
export function letterOf(name: string): string {
  const letters = new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(name);
  const first = [...letters].find(({ segment }) => /[\p{L}\p{N}]/u.test(segment));
  return first?.segment.toLocaleUpperCase() ?? '';
}

/** Where each comes from as the fan opens, in px from where it will stand. */
export const fanFrom = (at: number, of: number): number =>
  Math.min(at, FEW) * STEP.shut -
  at * STEP.open +
  ((of - 1) * STEP.open - (Math.min(of, FEW + 1) - 1) * STEP.shut) / 2;

function Fan({ names, over }: { names: readonly string[]; over: HTMLElement }) {
  const fan = useRef<HTMLSpanElement>(null);
  const seen = names.length > FAN ? names.slice(0, FAN - 1) : names;
  useLayoutEffect(() => {
    const node = fan.current;
    if (!node) return;
    node.showPopover();
    const at = over.getBoundingClientRect();
    const box = node.getBoundingClientRect();
    const middle = at.left + at.width / 2 - box.width / 2;
    const left = Math.max(4, Math.min(middle, window.innerWidth - box.width - 4));
    const faces = [...node.children];
    // The letters where they lay, one beside the other now, and each name under its own.
    const face = faces[0]?.getBoundingClientRect().top ?? box.top;
    const top = Math.min(
      at.top + (at.height - FACE) / 2 - (face - box.top),
      window.innerHeight - box.height - 4,
    );
    node.style.left = `${String(left)}px`;
    node.style.top = `${String(top)}px`;
    if (!consoleAnswerMotion30()) return;
    const plan = { duration: ANSWERS31.grow, easing: MORPH31 };
    play31(node, [{ opacity: 0 }, { opacity: 1 }], plan);
    faces.forEach((face, i) => {
      play31(
        face,
        [
          { transform: `translateX(${String(fanFrom(i, faces.length) + middle - left)}px)` },
          { transform: 'none' },
        ],
        plan,
      );
    });
  }, [over]);
  return (
    <span
      ref={fan}
      popover="manual"
      data-faces="fan"
      data-testid="faces-fan"
      aria-hidden="true"
      // It reaches out of the chat's own private box: a report's picture blanks its names too.
      {...{ [REPORT_PRIVATE_ATTR]: '' }}
    >
      {seen.map((name, i) => (
        <span key={`${name}${String(i)}`}>
          <span data-face="">{letterOf(name)}</span>
          <span>{name}</span>
        </span>
      ))}
      {names.length > seen.length && (
        <span>
          <span data-face="">+{names.length - seen.length}</span>
          <span>more</span>
        </span>
      )}
    </span>
  );
}

/** `what` they are, for a screen reader: "Connected". Nobody there: nothing. */
export function Faces({ names, what }: { names: readonly string[]; what: string }) {
  const key = useRef<HTMLButtonElement>(null);
  const [over, setOver] = useState<HTMLElement | null>(null);
  const shut = () => setOver(null);
  if (names.length === 0) return null;
  return (
    <>
      <button
        ref={key}
        type="button"
        aria-label={`${what}: ${names.join(', ')}`}
        data-faces="shut"
        data-testid="faces"
        onPointerEnter={(event) => {
          if (event.pointerType === 'mouse') setOver(key.current);
        }}
        onPointerLeave={shut}
        onBlur={shut}
        // A press opens it for the keyboard and a finger. With the mouse on it, it is open already.
        onClick={() => setOver(key.current)}
        onKeyDown={(event) => {
          if (event.key !== 'Escape' || !over) return;
          event.stopPropagation();
          shut();
        }}
      >
        {names.slice(0, FEW).map((name, i) => (
          <span key={`${name}${String(i)}`} data-face="">
            {letterOf(name)}
          </span>
        ))}
        {names.length > FEW && <span data-face="">+{names.length - FEW}</span>}
      </button>
      {over && <Fan names={names} over={over} />}
    </>
  );
}
