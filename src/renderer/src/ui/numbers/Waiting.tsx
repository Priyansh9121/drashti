import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { followShow31, showSaid } from '../../motion/showpieces/show-asked';
import { Words31 } from '../movement/Answers31';
import { cx } from '../drawing/cx';
import { watching31 } from '../lists/in-sight';
import './waiting.css';

/*
 * What is waited for, drawn (alpha.31, the owner's sheet of loaders): one sign for each kind of waiting, where one ring
 * stood for all of them. Moved by ui/numbers/waiting.css alone, on the page's one clock (all signs in step), in 30 steps a second
 * at most; still out of sight, while anything is live, and with movement off, when each is still plainly its own sign.
 *
 *   short      a moment's wait, in a key or a line
 *   files      reading or copying: a ring of dashes, lit as far as it is (`done`)
 *   making     a video or a presentation being made: squares that change places
 *   joining    a phone, a camera or another computer: two dots that meet
 *   searching  dots that a light goes over
 *   long       minutes: a sand glass, its sand as far as it is (`done`)
 */
const ring = (of: number, part: (at: number) => ReactNode, count = of): ReactNode[] =>
  Array.from({ length: count }, (_, at) => (
    <g key={at} transform={`rotate(${String((at * 360) / of)} 12 12)`}>
      {part(at)}
    </g>
  ));
const DASHES = 12;
const dash = (light?: number) => <path d="M12 2.5v4" opacity={light} />;
const SAND = 'M7 3v3.2c0 .5.2 1 .6 1.4L12 12l4.4-4.4c.4-.4.6-.9.6-1.4V3Z';

export type WaitingKind = 'short' | 'files' | 'making' | 'joining' | 'searching' | 'long';
const SIGNS: Record<WaitingKind, (done?: number) => ReactNode> = {
  short: () => (
    <svg viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="9" opacity=".18" />
      {/* The light on the ring, brightest at its head and gone behind it. */}
      {ring(
        18,
        (at) => (
          <path d="M12 3a9 9 0 0 1 3.1.55" opacity={((at + 1) / 11) ** 2} />
        ),
        11,
      )}
    </svg>
  ),
  files: (done) => (
    <svg viewBox="0 0 24 24">
      {ring(DASHES, (at) =>
        dash(done === undefined ? 0.2 + 0.8 * (at / DASHES) ** 2 : at < Math.floor(done * DASHES) ? 1 : 0.2),
      )}
      {/* Where it is known how far it is, the dash that comes next is the one that moves. */}
      {done !== undefined && done < 1 && (
        <g transform={`rotate(${String((Math.floor(done * DASHES) * 360) / DASHES)} 12 12)`}>{dash()}</g>
      )}
    </svg>
  ),
  making: () =>
    [0, 1, 2].map((at) => (
      <svg key={at} viewBox="0 0 24 24">
        <rect x="1.75" y="1.75" width="8.5" height="8.5" rx="2" />
      </svg>
    )),
  joining: () =>
    [4, 20].map((x) => (
      <svg key={x} viewBox="0 0 24 24">
        <circle cx={x} cy="12" r="3.2" />
      </svg>
    )),
  searching: () =>
    [4, 12, 20].map((x) => (
      <svg key={x} viewBox="0 0 24 24">
        {[4, 12, 20].map((y) => (
          <circle key={y} cx={x} cy={y} r="2.2" />
        ))}
      </svg>
    )),
  long: () => (
    <>
      <svg viewBox="0 0 24 24">
        <path d="M5 2h14M5 22h14M7 2v4.2c0 .5.2 1 .6 1.4L12 12l-4.4 4.4c-.4.4-.6.9-.6 1.4V22M17 2v4.2c0 .5-.2 1-.6 1.4L12 12l4.4 4.4c.4.4.6.9.6 1.4V22" />
      </svg>
      {[0, 180].map((turned) => (
        <svg key={turned} viewBox="0 0 24 24">
          <path d={SAND} transform={`rotate(${String(turned)} 12 12)`} />
        </svg>
      ))}
    </>
  ),
};

/** What a wait's own words begin with, and the sign that goes with them; any other is a short one. */
const SAID: Record<string, WaitingKind> = {
  Asking: 'joining',
  Checking: 'joining',
  Connecting: 'joining',
  Pairing: 'joining',
  Reconnecting: 'joining',
  Starting: 'joining',
  Finding: 'searching',
  Looking: 'searching',
  Opening: 'files',
  Reading: 'files',
  Drawing: 'making',
  Making: 'making',
  Preparing: 'making',
};
export const waitingFor = (words: string): WaitingKind => SAID[/^\w+/u.exec(words)?.[0] ?? ''] ?? 'short';

const inSight = watching31(null);
/** Moves `sign` while it is in sight and nothing is live, from where the page's clock has every other sign. */
export function going(sign: HTMLElement): () => void {
  let seen = false;
  const say = () => {
    if (!sign.toggleAttribute('data-going', seen && !showSaid())) return;
    for (const animation of sign.getAnimations({ subtree: true })) animation.startTime = 0;
  };
  const leave = [
    followShow31(say),
    inSight(sign, (now) => {
      seen = now;
      say();
    }),
  ];
  return () => {
    for (const off of leave) off();
  };
}

/** The sign, `size` px. Decoration: the words beside it say what is waited for. `done` (0 to 1) where it is known. */
export function Waiting({
  kind = 'short',
  size = 16,
  done,
  className,
}: {
  kind?: WaitingKind;
  size?: number;
  done?: number | undefined;
  className?: string;
}) {
  const sign = useRef<HTMLSpanElement>(null);
  useEffect(() => (sign.current ? going(sign.current) : undefined), []);
  return (
    <span
      ref={sign}
      aria-hidden="true"
      data-waiting={kind}
      data-known={done === undefined ? undefined : ''}
      className={className}
      style={{ width: size, height: size, '--done': done } as CSSProperties}
    >
      {SIGNS[kind](done)}
    </span>
  );
}

/** How long a wait goes unsaid: most answers come sooner, and a word that flashes up and away is noise. */
const LONG_WAIT_MS = 500;
/** Whether the wait has gone on that long, or is `known` to be long from its start. */
export function useLongWait(known = false): boolean {
  const [long, setLong] = useState(known);
  useEffect(() => {
    if (long) return;
    const timer = setTimeout(() => {
      setLong(true);
    }, LONG_WAIT_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [long]);
  return long;
}
/** In a key: the sign of a short wait in the place of its icon (`children`), once the wait is a long one. */
export function LateWait({ size, children }: { size: number; children: ReactNode }) {
  return useLongWait() ? <Waiting size={size} /> : children;
}

/** A line that says what is waited for, after its sign. */
export function WaitWords({
  children,
  kind = waitingFor(children),
  done,
  className,
}: {
  children: string;
  kind?: WaitingKind;
  done?: number | undefined;
  className?: string;
}) {
  return (
    <span className={cx('inline-flex min-w-0 items-center gap-1.5', className)}>
      <Waiting kind={kind} size={14} done={done} />
      <Words31>{children}</Words31>
    </span>
  );
}
