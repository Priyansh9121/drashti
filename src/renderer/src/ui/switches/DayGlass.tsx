import { useId, useLayoutEffect } from 'react';
import large from '../../assets/day/glass-large.webp';
import small from '../../assets/day/glass.webp';
import { CELLS, SHEET } from './day-sheet';

/*
 * The drawing of the sun switch: a pill of glass, a knob of thicker glass in it, and the signs of the four stops
 * (day-look.ts says how each part stands). The glass, and whatever has a soft edge, is one still picture (day-sheet.ts):
 * nothing here asks for a gradient, a blur or a filter. At rest it is only what is seen; the other stops' parts come as a
 * hand comes near.
 */

/** The four stops, in the day's order. */
const STOPS = [0, 1, 2, 3] as const;
type Stop = (typeof STOPS)[number];
const isStop = (stop: number): stop is Stop => stop >= 0;

/** In the same frame as everything round it: a picture of this size may else come one later. (React's types lack it.) */
const AT_ONCE = { decoding: 'sync' };

/** One part of the picture, filling its box; one of the sign's lies about the middle of the sign, in the sign's measure. */
function Piece({ of, sheet, part }: { of: keyof typeof CELLS; sheet: string; part?: string }) {
  const [x, y, wide, high, measure] = CELLS[of];
  const middle = measure && { x: -measure / 2, y: -measure / 2, width: measure, height: measure };
  return (
    <svg data-day-part={part} viewBox={[x, y, wide, high].join(' ')} {...middle}>
      <image href={sheet} width={SHEET[0]} height={SHEET[1]} {...AT_ONCE} />
    </svg>
  );
}

const RAYS = [0, 45, 90, 135, 180, 225, 270, 315];

/** The rays of a sun, from one ring round its middle to another. */
const Rays = ({ from, to }: { from: number; to: number }) => (
  <path
    d={RAYS.map((turn) => {
      const [x, y] = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)];
      return `M${(x * from).toFixed(2)} ${(y * from).toFixed(2)}L${(x * to).toFixed(2)} ${(y * to).toFixed(2)}`;
    }).join('')}
  />
);

/** The knob's sign: what of it is seen at a stop, or all of it; how each part stands is day-look.ts's. */
function Sign({ id, stop, whole, sheet }: { id: string; stop: number; whole: boolean; sheet: string }) {
  const own = (part: string) => `url(#${id}${part})`;
  const at = (...stops: number[]) => whole || stops.includes(stop);
  return (
    <svg data-day-sign="" viewBox="-30 -30 60 60">
      <defs>
        {at(0, 1, 2) && (
          <clipPath id={`${id}above`}>
            <rect data-day-part="sky" x={-30} y={-65.5} width={60} height={69.5} />
          </clipPath>
        )}
        {at(2, 3) && (
          <mask id={`${id}dark`} maskUnits="userSpaceOnUse" x={-30} y={-30} width={60} height={60}>
            <rect x={-30} y={-30} width={60} height={60} fill="#fff" />
            <circle data-day-part="bite" r={1} fill="#000" />
          </mask>
        )}
      </defs>
      {at(2) && (
        <g data-day-part="glow">
          <Piece of="halo" sheet={sheet} />
        </g>
      )}
      {at(0, 1, 2) && (
        <g clipPath={own('above')}>
          <g data-day-part="sun">
            <g strokeWidth={2.2} strokeLinecap="round">
              {at(0, 1) && (
                <g data-day-part="rays" stroke="#15110f">
                  <Rays from={11.6} to={15.2} />
                </g>
              )}
              {whole && (
                <g data-day-part="lit" stroke="#fff0c9">
                  <Rays from={11.6} to={15.2} />
                </g>
              )}
            </g>
            <g data-day-part="disc">
              <Piece of="disc" sheet={sheet} />
            </g>
          </g>
        </g>
      )}
      {at(0) && (
        <path data-day-part="line" d="M-17 6.3H17" stroke="#15110f" strokeWidth={2.2} strokeLinecap="round" />
      )}
      {at(2, 3) && <circle data-day-part="moon" r={14.1} fill="#fffdf8" mask={own('dark')} />}
      {at(2) && (
        <g data-day-part="ring">
          <Piece of="ring" sheet={sheet} />
        </g>
      )}
      {whole && (
        <g transform="translate(13.1 -6.4)">
          <g data-day-part="spark">
            <Piece of="spark" sheet={sheet} />
          </g>
        </g>
      )}
    </svg>
  );
}

/** The four signs in outline, each at its own stop, for as long as the knob is somewhere else. */
const FAR = [
  <>
    <path d="M-6.6 5.5A6.6 6.6 0 0 1 6.6 5.5M-14 5.5H14" />
    <path d="M0 -5.6V-8.6M-7.9 -2.4L-10 -4.5M7.9 -2.4L10 -4.5" />
  </>,
  <>
    <circle r={5} />
    <Rays from={8.8} to={11.4} />
  </>,
  <>
    <circle r={9.4} />
    <path d="M-6.8 -6.5A9.4 9.4 0 0 0 6.5 6.8Z" fill="currentColor" />
  </>,
  <path d="M-2.2 -9.6A9.6 9.6 0 1 0 9.7 1.9A8.6 8.6 0 0 1 -2.2 -9.6Z" />,
];

/**
 * The switch, drawn: at rest at that stop (none with another colour), or whole, to go to any. Its buttons lie over it
 * (DaySwitch.tsx). `paint` puts every part in its place, before what has just come is seen.
 */
export function DayGlass({
  stop: rest,
  dark,
  whole,
  size,
  paint,
}: {
  stop: number;
  dark: boolean;
  whole: boolean;
  size: 'small' | 'large';
  paint: () => void;
}) {
  const id = useId().replace(/[^\w-]/gu, '');
  const sheet = size === 'large' ? large : small;
  const pill = rest < 0 ? (dark ? 3 : 1) : rest;
  useLayoutEffect(paint, [rest, dark, whole]);
  return (
    <span data-day-glass="" aria-hidden="true">
      {STOPS.map(
        (stop) =>
          (whole || stop === pill) && (
            <Piece key={stop} of={`glass${stop}`} part={`glass${String(stop)}`} sheet={sheet} />
          ),
      )}
      <span data-day-part="far">
        {FAR.map((sign, stop) =>
          whole || stop !== rest ? (
            <svg key={stop} data-day-part={`far${String(stop)}`} data-day-far={stop} viewBox="-30 -30 60 60">
              <g
                fill="none"
                stroke="currentColor"
                strokeWidth={1.7}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                {sign}
              </g>
            </svg>
          ) : null,
        )}
      </span>
      <span data-day-part="bead" />
      <span data-day-part="knob">
        <span data-day-cast="" />
        {STOPS.map(
          (stop) =>
            (whole || stop === rest) && (
              <Piece key={stop} of={`face${stop}`} part={`face${String(stop)}`} sheet={sheet} />
            ),
        )}
        {(whole || rest >= 0) && <Sign id={id} stop={rest} whole={whole} sheet={sheet} />}
      </span>
    </span>
  );
}

/** The knob alone, as a round key (the top bar where the pill has no room); with no stop, the bead of the colour shown. */
export function DayKey({ stop, dark }: { stop: number; dark: boolean }) {
  const id = useId().replace(/[^\w-]/gu, '');
  return (
    <span data-day-glass="" data-day-round="" aria-hidden="true">
      <Piece of={isStop(stop) ? `round${stop}` : dark ? 'round3' : 'round1'} sheet={small} />
      {stop < 0 ? <span data-day-part="bead" /> : <Sign id={id} stop={stop} whole={false} sheet={small} />}
    </span>
  );
}
