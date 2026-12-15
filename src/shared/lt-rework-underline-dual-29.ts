import type { ReworkDesign29 } from './lt-rework-tracks-29';

/** Continuous meander: One open curved stroke passes two abstract points and settles as a baseline. Transcribed exactly from LT-ANIMATION-REWORKS-29.json (item sha256 aef91463f386650d327b25010f8555c20379cac5f0d0cbbfd447dcfc999153f7). */
export const LT_REWORK_UNDERLINE_DUAL_29: ReworkDesign29 = {
  id: 'underline-dual',
  reviewId: 'LT-R29-underline-dual',
  sha256: 'aef91463f386650d327b25010f8555c20379cac5f0d0cbbfd447dcfc999153f7',
  parts: [
    {
      id: 'p0',
      kind: 'open-path',
      relation: 'below-words',
      x: 0.02,
      y: 0.7,
      width: 0.96,
      height: 0.18,
    },
    {
      id: 'p1',
      kind: 'dot',
      relation: 'below-words',
      x: 0.3,
      y: 0.78,
      width: 0.01,
      height: 0.01,
    },
    {
      id: 'p2',
      kind: 'dot',
      relation: 'below-words',
      x: 0.66,
      y: 0.78,
      width: 0.01,
      height: 0.01,
    },
  ],
  in: {
    durationMs: 700,
    tracks: [
      {
        target: 'p0',
        property: 'drawProgress',
        keys: [
          {
            atMs: 0,
            value: 0,
          },
          {
            atMs: 460,
            value: 1,
          },
          {
            atMs: 700,
            value: 1,
          },
        ],
      },
      {
        target: 'p1',
        property: 'opacity',
        keys: [
          {
            atMs: 100,
            value: 0,
          },
          {
            atMs: 260,
            value: 1,
          },
          {
            atMs: 700,
            value: 1,
          },
        ],
      },
      {
        target: 'p2',
        property: 'opacity',
        keys: [
          {
            atMs: 220,
            value: 0,
          },
          {
            atMs: 380,
            value: 1,
          },
          {
            atMs: 700,
            value: 1,
          },
        ],
      },
      {
        target: 'name',
        property: 'opacity',
        keys: [
          {
            atMs: 0,
            value: 0,
          },
          {
            atMs: 240,
            value: 0,
          },
          {
            atMs: 500,
            value: 1,
          },
        ],
      },
      {
        target: 'role',
        property: 'opacity',
        keys: [
          {
            atMs: 0,
            value: 0,
          },
          {
            atMs: 300,
            value: 0,
          },
          {
            atMs: 560,
            value: 1,
          },
        ],
      },
    ],
  },
  out: {
    durationMs: 420,
    tracks: [
      {
        target: 'p1',
        property: 'opacity',
        keys: [
          {
            atMs: 0,
            value: 1,
          },
          {
            atMs: 160,
            value: 0,
          },
        ],
      },
      {
        target: 'p2',
        property: 'opacity',
        keys: [
          {
            atMs: 0,
            value: 1,
          },
          {
            atMs: 180,
            value: 0,
          },
        ],
      },
      {
        target: 'p0',
        property: 'curveFlatten',
        keys: [
          {
            atMs: 80,
            value: 0,
          },
          {
            atMs: 240,
            value: 1,
          },
          {
            atMs: 420,
            value: 1,
          },
        ],
      },
      {
        target: 'p0',
        property: 'scaleX',
        keys: [
          {
            atMs: 180,
            value: 1,
          },
          {
            atMs: 420,
            value: 0,
          },
        ],
      },
      {
        target: 'name',
        property: 'opacity',
        keys: [
          {
            atMs: 0,
            value: 1,
          },
          {
            atMs: 140,
            value: 0,
          },
          {
            atMs: 420,
            value: 0,
          },
        ],
      },
      {
        target: 'role',
        property: 'opacity',
        keys: [
          {
            atMs: 0,
            value: 1,
          },
          {
            atMs: 160,
            value: 0,
          },
          {
            atMs: 420,
            value: 0,
          },
        ],
      },
    ],
  },
  takeover: {
    durationMs: 600,
    tracks: [
      {
        target: 'shared.path',
        property: 'pathMorph',
        keys: [
          {
            atMs: 0,
            value: 0,
          },
          {
            atMs: 400,
            value: 1,
          },
          {
            atMs: 600,
            value: 1,
          },
        ],
      },
      {
        target: 'to.p0',
        property: 'dashProgress',
        keys: [
          {
            atMs: 0,
            value: 0,
          },
          {
            atMs: 480,
            value: 1,
          },
          {
            atMs: 600,
            value: 1,
          },
        ],
      },
      {
        target: 'from.words',
        property: 'opacity',
        keys: [
          {
            atMs: 0,
            value: 1,
          },
          {
            atMs: 300,
            value: 1,
          },
          {
            atMs: 600,
            value: 0,
          },
        ],
      },
      {
        target: 'to.words',
        property: 'opacity',
        keys: [
          {
            atMs: 0,
            value: 0,
          },
          {
            atMs: 300,
            value: 0,
          },
          {
            atMs: 560,
            value: 1,
          },
        ],
      },
    ],
  },
  loop: {
    durationMs: 12000,
    tracks: [
      {
        target: 'p0',
        property: 'dashProgress',
        keys: [
          {
            atMs: 0,
            value: 0,
          },
          {
            atMs: 6000,
            value: 1,
          },
          {
            atMs: 12000,
            value: 0,
          },
        ],
      },
      {
        target: 'p0',
        property: 'dashOpacity',
        keys: [
          {
            atMs: 0,
            value: 0.1,
          },
          {
            atMs: 6000,
            value: 0.2,
          },
          {
            atMs: 12000,
            value: 0.1,
          },
        ],
      },
    ],
  },
  calm: {
    handoverMs: 250,
    inMs: 250,
    outMs: 180,
    maxOrnamentOpacity: 0.1,
    loopPeriodMs: 24000,
  },
  reduced: {
    construct: false,
    loop: false,
    handover: 'cut',
  },
} as const;
