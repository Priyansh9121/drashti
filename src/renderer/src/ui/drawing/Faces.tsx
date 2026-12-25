import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { REPORT_PRIVATE_ATTR } from '../../../../shared/help/report-private';
import { ANSWERS31, MORPH31, play31 } from '../../motion/answers/answers';
import { consoleAnswerMotion30 } from '../buttons/use-console-motion';
import './faces.css';

/*
 * Who is connected, at a glance (alpha.31; the owner's recording of 25 Dec): the first letter of three names, one over
 * the other, and how many more. Pointed at or pressed they fan out above it, each over its name. The fan lies over the
 * page and takes no press, so nothing moves or is in the way.
 */
const FEW = 3;
const FAN = 5;
/** How wide a place in the fan is, and at least; and what its own edge takes. */
const PLACE = { wide: 74, least: 54, edge: 14 } as const;
/** How far the fan stands off its row, and off the window's edge. */
const AIR = 8;

/** Its first letter, whole in any script: a second would lie under the next one. */
export function letterOf(name: string): string {
  const letters = new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(name);
  const first = [...letters].find(({ segment }) => /[\p{L}\p{N}]/u.test(segment));
  return first?.segment.toLocaleUpperCase() ?? '';
}

/** How many names stand in the fan in this much room, and how wide each: what is left over is its last, "+N". */
export function fanOf(names: number, room: number): { seen: number; wide: number } {
  const places = Math.max(2, Math.floor((room - PLACE.edge) / PLACE.least));
  const seen = names <= Math.min(FAN, places) ? names : Math.min(FAN, places - 1);
  const all = names > seen ? seen + 1 : seen;
  return { seen, wide: Math.min(PLACE.wide, Math.floor((room - PLACE.edge) / all)) };
}

interface Over {
  key: HTMLElement;
  /** Its panel's sides, as far as they are in the window. */
  left: number;
  right: number;
}

function Fan({ names, over: { key, left, right } }: { names: readonly string[]; over: Over }) {
  const fan = useRef<HTMLSpanElement>(null);
  const { seen, wide } = fanOf(names.length, right - left);
  useLayoutEffect(() => {
    const node = fan.current;
    if (!node) return;
    node.showPopover();
    const at = key.getBoundingClientRect();
    const box = node.getBoundingClientRect();
    const middle = at.left + at.width / 2 - box.width / 2;
    const above = at.top - box.height - AIR;
    node.style.left = `${String(Math.max(left, Math.min(middle, right - box.width)))}px`;
    node.style.top = `${String(above < AIR ? at.bottom + AIR : above)}px`;
    if (!consoleAnswerMotion30()) return;
    const plan = { duration: ANSWERS31.grow, easing: MORPH31 };
    play31(node, [{ opacity: 0 }, { opacity: 1, offset: 0.5 }, { opacity: 1 }], plan);
    // Each from where it lies in the row; those not seen there from its last.
    const lay = [...key.children].map((face) => face.getBoundingClientRect());
    node.querySelectorAll('[data-face]').forEach((face, i) => {
      const from = lay[Math.min(i, lay.length - 1)];
      const to = face.getBoundingClientRect();
      if (!from) return;
      const by = `${String(from.left - to.left)}px, ${String(from.top - to.top)}px`;
      play31(face, [{ transform: `translate(${by})` }, { transform: 'none' }], plan);
      // Its name once the letters have passed.
      const name = face.nextElementSibling;
      if (name) play31(name, [{ opacity: 0 }, { opacity: 0, offset: 0.4 }, { opacity: 1 }], plan);
    });
  }, [key, left, right]);
  return (
    <span
      ref={fan}
      popover="manual"
      data-faces="fan"
      data-testid="faces-fan"
      aria-hidden="true"
      style={{ '--face-place': `${String(wide)}px` } as CSSProperties}
      // It reaches out of the chat's own private box: a report's picture blanks its names too.
      {...{ [REPORT_PRIVATE_ATTR]: '' }}
    >
      {names.slice(0, seen).map((name, i) => (
        <span key={`${name}${String(i)}`}>
          <span data-face="">{letterOf(name)}</span>
          <span>{name}</span>
        </span>
      ))}
      {names.length > seen && (
        <span>
          <span data-face="">+{names.length - seen}</span>
          <span>more</span>
        </span>
      )}
    </span>
  );
}

/** `what` they are, for a screen reader: "Connected". Nobody there: nothing. */
export function Faces({ names, what }: { names: readonly string[]; what: string }) {
  const key = useRef<HTMLButtonElement>(null);
  const [over, setOver] = useState<Over | null>(null);
  const open = () => {
    const at = key.current;
    if (!at) return;
    const panel = (at.closest('section') ?? document.body).getBoundingClientRect();
    setOver({
      key: at,
      left: Math.max(AIR, panel.left),
      right: Math.min(window.innerWidth - AIR, panel.right),
    });
  };
  const shut = () => setOver(null);
  useEffect(() => {
    if (!over) return;
    // Pointed at only, Esc puts it away and still does what else it does (Stop Repeat); on its key it is Esc's own.
    const esc = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (document.activeElement === over.key) event.stopPropagation();
      setOver(null);
    };
    window.addEventListener('keydown', esc, true);
    return () => window.removeEventListener('keydown', esc, true);
  }, [over]);
  if (names.length === 0) return null;
  return (
    <>
      <button
        ref={key}
        type="button"
        aria-label={`${what}: ${names.join(', ')}`}
        data-faces="shut"
        data-open={over ? '' : undefined}
        data-testid="faces"
        onPointerEnter={(event) => {
          if (event.pointerType === 'mouse') open();
        }}
        onPointerLeave={shut}
        onBlur={shut}
        // A press opens it for the keyboard and a finger. With the mouse on it, it is open already.
        onClick={open}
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
