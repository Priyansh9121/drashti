import { useId, useLayoutEffect } from 'react';

/*
 * The drawing of the sun switch: a pill of glass, a knob of thicker glass in it, and the signs of the four stops
 * (day-look.ts says how each part stands). One drawing at every size, in hundredths of the pill's height;
 * no blur and no filter: soft edges are gradients and lines laid over one another, painted once. At rest it is only what
 * is seen; the other stops' parts come as a hand comes near.
 */

/** The pill is this wide, the knob 108 by 88 and 6 in from the edge. */
const WIDE = 410;

type Stops = readonly (readonly [at: number, colour: string, opacity?: number])[];

function Fade({
  id,
  stops,
  round = false,
  ...line
}: {
  id: string;
  stops: Stops;
  round?: boolean;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  cx?: number;
  cy?: number;
  r?: number;
}) {
  const Tag = round ? 'radialGradient' : 'linearGradient';
  return (
    <Tag id={id} {...line}>
      {stops.map(([at, colour, opacity = 1]) => (
        <stop key={at} offset={at} stopColor={colour} stopOpacity={opacity} />
      ))}
    </Tag>
  );
}

/** One of the four glasses, as pill and as knob. */
interface Glass {
  /** The pill's ground from left to right, and the soft light that lies in it. */
  ground: Stops;
  pool: readonly [colour: string, opacity: number, cx: number, cy: number, r: number];
  /** Its edge, from the upper left to the lower right. */
  edge: Stops;
  /** The knob from top to foot; the dark that runs round inside its edge, and the edge itself. */
  face: Stops;
  round: Stops;
  rim: Stops;
  /** The light that comes through the knob, from its lower right. */
  through: readonly [colour: string, opacity: number];
}

const GLASS: readonly Glass[] = [
  {
    ground: [
      [0, '#eeb35f'],
      [0.3, '#f5cf92'],
      [0.62, '#f3e0c0'],
      [1, '#e6d6bf'],
    ],
    pool: ['#ffe9bd', 0.85, 0.16, 1.1, 0.42],
    edge: [
      [0, '#fff8e6'],
      [0.4, '#b98a45', 0.75],
      [0.7, '#a77c40', 0.6],
      [1, '#fff6e2'],
    ],
    face: [
      [0, '#c98f45'],
      [0.5, '#dcab62'],
      [1, '#f4d29a'],
    ],
    round: [
      [0, '#8d5a1d'],
      [0.6, '#94601f'],
      [1, '#b9803a'],
    ],
    rim: [
      [0.06, '#ffffff'],
      [0.24, '#fff6e0'],
      [0.42, '#9a6a2c', 0.7],
      [0.66, '#8d6026', 0.5],
      [0.86, '#fffbef'],
      [1, '#fff3d8'],
    ],
    through: ['#fff3d6', 0.42],
  },
  {
    ground: [
      [0, '#aaa29d'],
      [0.24, '#b9b1ac'],
      [0.5, '#d6cfcc'],
      [0.72, '#c4bcb7'],
      [1, '#d5c8bd'],
    ],
    pool: ['#f1ece9', 0.8, 0.52, 0, 0.3],
    edge: [
      [0, '#ffffff'],
      [0.36, '#8c8580', 0.8],
      [0.66, '#8c8580', 0.7],
      [1, '#fffaf4'],
    ],
    face: [
      [0, '#857d7a'],
      [0.5, '#958d89'],
      [1, '#b9ada4'],
    ],
    round: [
      [0, '#57504d'],
      [0.6, '#514946'],
      [1, '#7a6e66'],
    ],
    rim: [
      [0.06, '#ffffff'],
      [0.24, '#fbf7f4'],
      [0.42, '#6b625d', 0.75],
      [0.66, '#5f5753', 0.5],
      [0.86, '#fffdf8'],
      [1, '#f4e6d8'],
    ],
    through: ['#f3ebe4', 0.3],
  },
  {
    ground: [
      [0, '#120b07'],
      [0.45, '#22140b'],
      [0.8, '#3d220f'],
      [1, '#5d3312'],
    ],
    pool: ['#a75f1c', 0.5, 0.86, 1.15, 0.4],
    edge: [
      [0, '#f4d5a4', 0.9],
      [0.4, '#7a4c20', 0.8],
      [0.7, '#a7672a', 0.8],
      [1, '#ffd08a'],
    ],
    face: [
      [0, '#3b2211'],
      [0.5, '#271509'],
      [1, '#4f2c10'],
    ],
    round: [
      [0, '#0f0805'],
      [0.6, '#120a06'],
      [1, '#7d4515'],
    ],
    rim: [
      [0.06, '#ffe9c4'],
      [0.24, '#e2a65c'],
      [0.42, '#8a5a2a', 0.75],
      [0.66, '#7d4a1c', 0.7],
      [0.86, '#ffd48a'],
      [1, '#f0a03e'],
    ],
    through: ['#f0a445', 0.5],
  },
  {
    ground: [
      [0, '#5b504b'],
      [0.2, '#352e2b'],
      [0.42, '#171413'],
      [0.7, '#1a1716'],
      [1, '#2a2422'],
    ],
    pool: ['#6d5f58', 0.55, 0.5, -0.12, 0.3],
    edge: [
      [0, '#fdf8f4', 0.95],
      [0.35, '#d9cfca', 0.85],
      [0.65, '#8a7f7c', 0.75],
      [1, '#eadfd8', 0.9],
    ],
    face: [
      [0, '#4a4441'],
      [0.45, '#2c2826'],
      [1, '#211d1c'],
    ],
    round: [
      [0, '#6f6763', 0.55],
      [0.5, '#1a1716', 0.6],
      [1, '#5c5049', 0.6],
    ],
    rim: [
      [0.06, '#ffffff'],
      [0.24, '#efe7e2'],
      [0.42, '#8a7f7c', 0.7],
      [0.66, '#80746f', 0.6],
      [0.86, '#fffaf4'],
      [1, '#e8cdb8'],
    ],
    through: ['#d6bba6', 0.66],
  },
];

/** A line drawn round inside an edge, `far` in from it. */
const Inside = ({
  wide,
  high,
  far,
  ...paint
}: {
  wide: number;
  high: number;
  far: number;
  stroke: string;
  strokeWidth: number;
  opacity?: number;
}) => (
  <rect
    x={far}
    y={far}
    width={wide - 2 * far}
    height={high - 2 * far}
    rx={high / 2 - far}
    fill="none"
    {...paint}
  />
);

/** The knob's own glass at one stop: its face, the dark that runs round inside its edge, the light through it, its rim. */
function KnobGlass({ stop, wide, id }: { stop: number; wide: number; id: string }) {
  const glass = GLASS[stop];
  if (!glass) return null;
  const own = (part: string) => `${id}k${String(stop)}${part}`;
  const paint = (part: string) => `url(#${own(part)})`;
  const [through, much] = glass.through;
  /** Where light falls through the glass: a leaf of it from the foot to the right, with an edge as plain as a lens draws. */
  const leaf = (left: number, up: number) =>
    `M${String(wide * left)} 88C${String(wide * (left + 0.14))} ${String(up + 25)} ${String(wide * 0.74)} ${String(up + 9)} ${String(wide)} ${String(up)}V88Z`;
  return (
    <>
      <defs>
        <Fade id={own('face')} stops={glass.face} x1={0.42} y1={0} x2={0.58} y2={1} />
        <Fade id={own('round')} stops={glass.round} x1={0.6} y1={0} x2={0.4} y2={1} />
        <Fade id={own('rim')} stops={glass.rim} x1={0.08} y1={0.05} x2={0.92} y2={0.95} />
        <Fade
          id={own('top')}
          stops={[
            [0, '#ffffff', 0.34],
            [0.6, '#ffffff', 0.08],
            [1, '#ffffff', 0],
          ]}
          round
          cx={0.22}
          cy={0.06}
          r={0.6}
        />
        <Fade
          id={own('leaf')}
          stops={[
            [0, through, much * 0.25],
            [0.55, through, much * 0.7],
            [1, through, much],
          ]}
          x1={0}
          y1={0.4}
          x2={1}
          y2={0.8}
        />
        <Fade
          id={own('inner')}
          stops={[
            [0, '#ffffff', 0.5],
            [0.3, '#ffffff', 0.12],
            [0.62, through, 0.1],
            [0.9, through, 0.75],
          ]}
          x1={0.1}
          y1={0.05}
          x2={0.9}
          y2={0.95}
        />
        <clipPath id={own('shape')}>
          <rect width={wide} height={88} rx={44} />
        </clipPath>
      </defs>
      <rect width={wide} height={88} rx={44} fill={paint('face')} />
      <g clipPath={paint('shape')}>
        <rect width={wide} height={88} fill={paint('top')} />
        <path d={leaf(0.3, 38)} fill={paint('leaf')} opacity={0.6} />
        <path d={leaf(0.5, 55)} fill={paint('leaf')} opacity={0.5} />
      </g>
      {/* The rolled edge: lines of growing width, each from the edge inwards, are a shade deepest at the edge; then its
          inner line of light. */}
      {[1, 2, 3, 4, 5].map((deep) => (
        <Inside
          key={deep}
          wide={wide}
          high={88}
          far={0.8 + deep * 0.7}
          stroke={paint('round')}
          strokeWidth={deep * 1.4}
          opacity={0.22}
        />
      ))}
      <Inside wide={wide} high={88} far={8.2} stroke={paint('inner')} strokeWidth={0.9} opacity={0.8} />
      <Inside wide={wide} high={88} far={0.65} stroke={paint('rim')} strokeWidth={1.3} />
    </>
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
function Sign({ id, stop, whole }: { id: string; stop: number; whole: boolean }) {
  const own = (part: string) => `url(#${id}${part})`;
  const at = (...stops: number[]) => whole || stops.includes(stop);
  return (
    <svg data-day-sign="" viewBox="-30 -30 60 60">
      <defs>
        {at(2) && (
          <>
            <Fade
              id={`${id}ringlight`}
              stops={[
                [0, '#fffdf2'],
                [0.45, '#ffe7b4'],
                [1, '#f0b266'],
              ]}
              x1={0.9}
              y1={0.15}
              x2={0.15}
              y2={0.9}
            />
            <Fade
              id={`${id}halo`}
              stops={[
                [0.46, '#ffdf9c', 0],
                [0.51, '#ffe2a4', 0.6],
                [0.6, '#ffcf87', 0.22],
                [0.8, '#ffcf87', 0.06],
                [1, '#ffcf87', 0],
              ]}
              round
            />
          </>
        )}
        {whole && (
          <Fade
            id={`${id}bead`}
            stops={[
              [0, '#fffdf4'],
              [0.18, '#fff3cf', 0.95],
              [0.45, '#ffe2a0', 0.4],
              [1, '#ffd88a', 0],
            ]}
            round
          />
        )}
        {at(0, 1, 2) && (
          <>
            <Fade
              id={`${id}ink`}
              stops={[
                [0, '#3a322e'],
                [0.5, '#15110f'],
                [1, '#0c0908'],
              ]}
              round
              cx={0.7}
              cy={0.32}
              r={0.8}
            />
            <clipPath id={`${id}above`}>
              <rect data-day-part="sky" x={-30} y={-65.5} width={60} height={69.5} />
            </clipPath>
          </>
        )}
        {at(2, 3) && (
          <mask id={`${id}dark`} maskUnits="userSpaceOnUse" x={-30} y={-30} width={60} height={60}>
            <rect x={-30} y={-30} width={60} height={60} fill="#fff" />
            <circle data-day-part="bite" r={1} fill="#000" />
          </mask>
        )}
      </defs>
      {at(2) && <circle data-day-part="glow" r={29} fill={own('halo')} />}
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
            <circle data-day-part="disc" r={14.7} fill={own('ink')} />
          </g>
        </g>
      )}
      {at(0) && (
        <path data-day-part="line" d="M-17 6.3H17" stroke="#15110f" strokeWidth={2.2} strokeLinecap="round" />
      )}
      {at(2, 3) && <circle data-day-part="moon" r={14.1} fill="#fffdf8" mask={own('dark')} />}
      {at(2) && (
        <circle data-day-part="ring" r={14.6} fill="none" stroke={own('ringlight')} strokeWidth={1.2} />
      )}
      {whole && (
        <g transform="translate(13.1 -6.4)">
          <circle data-day-part="spark" r={8} fill={own('bead')} />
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
  paint,
}: {
  stop: number;
  dark: boolean;
  whole: boolean;
  paint: () => void;
}) {
  const id = useId().replace(/[^\w-]/gu, '');
  const pill = rest < 0 ? (dark ? 3 : 1) : rest;
  useLayoutEffect(paint, [rest, dark, whole]);
  return (
    <span data-day-glass="" aria-hidden="true">
      {GLASS.map((glass, stop) => {
        if (!whole && stop !== pill) return null;
        const own = (part: string) => `${id}g${String(stop)}${part}`;
        const [pool, much, cx, cy, r] = glass.pool;
        return (
          <svg key={stop} data-day-part={`glass${String(stop)}`} viewBox={`0 0 ${String(WIDE)} 100`}>
            <defs>
              <Fade id={own('ground')} stops={glass.ground} x1={0} y1={0.2} x2={1} y2={0.8} />
              <Fade id={own('edge')} stops={glass.edge} x1={0.02} y1={0} x2={0.98} y2={1} />
              <radialGradient
                id={own('pool')}
                gradientUnits="userSpaceOnUse"
                cx={0}
                cy={0}
                r={1}
                gradientTransform={`translate(${String(cx * WIDE)} ${String(cy * 100)}) scale(${String(r * WIDE)} ${String(r * WIDE * 0.62)})`}
              >
                <stop offset={0} stopColor={pool} stopOpacity={much} />
                <stop offset={1} stopColor={pool} stopOpacity={0} />
              </radialGradient>
            </defs>
            <rect width={WIDE} height={100} rx={50} fill={`url(#${own('ground')})`} />
            <rect width={WIDE} height={100} rx={50} fill={`url(#${own('pool')})`} />
            {[1, 2, 3].map((deep) => (
              <Inside
                key={deep}
                wide={WIDE}
                high={100}
                far={0.8 + deep * 0.8}
                stroke="#1a0f08"
                strokeWidth={deep * 1.6}
                opacity={0.09}
              />
            ))}
            <Inside wide={WIDE} high={100} far={0.6} stroke={`url(#${own('edge')})`} strokeWidth={1.2} />
          </svg>
        );
      })}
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
        {GLASS.map((_, stop) =>
          whole || stop === rest ? (
            <svg key={stop} data-day-part={`face${String(stop)}`} viewBox="0 0 108 88">
              <KnobGlass stop={stop} wide={108} id={id} />
            </svg>
          ) : null,
        )}
        {(whole || rest >= 0) && <Sign id={id} stop={rest} whole={whole} />}
      </span>
    </span>
  );
}

/** The knob alone, as a round key (the top bar where the pill has no room); with no stop, the bead of the colour shown. */
export function DayKey({ stop, dark }: { stop: number; dark: boolean }) {
  const id = useId().replace(/[^\w-]/gu, '');
  return (
    <span data-day-glass="" data-day-round="" aria-hidden="true">
      <svg viewBox="0 0 88 88">
        <KnobGlass stop={stop < 0 ? (dark ? 3 : 1) : stop} wide={88} id={id} />
      </svg>
      {stop < 0 ? <span data-day-part="bead" /> : <Sign id={id} stop={stop} whole={false} />}
    </span>
  );
}
