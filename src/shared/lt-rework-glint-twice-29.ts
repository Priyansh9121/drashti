import type { ReworkDesign29 } from './lt-rework-tracks-29';

/** Orbital sheen: A cropped ellipse turns a soft reflection around one offset corner. Transcribed exactly from LT-ANIMATION-REWORKS-29.json (item sha256 66d396c48714f5e62db1448def6c120132ecbaf2744e8b8ea4d7aabca22c759a). */
export const LT_REWORK_GLINT_TWICE_29: ReworkDesign29 = {
  id: 'glint-twice',
  reviewId: 'LT-R29-glint-twice',
  sha256: '66d396c48714f5e62db1448def6c120132ecbaf2744e8b8ea4d7aabca22c759a',
  parts: [
    {
      id: 'p0',
      kind: 'ellipse-crop',
      relation: 'lower-right-corner',
      x: 0.64,
      y: 0.42,
      width: 0.36,
      height: 0.58,
    },
    {
      id: 'p1',
      kind: 'round-rect',
      relation: 'on-plate',
      x: 0,
      y: 0.04,
      width: 1,
      height: 0.92,
    },
    {
      id: 'p2',
      kind: 'line',
      relation: 'top-edge',
      x: 0.55,
      y: 0.02,
      width: 0.42,
      height: 0.008,
    },
  ],
  in: {
    durationMs: 700,
    tracks: [
      {
        target: 'p0',
        property: 'arcProgress',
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
            atMs: 0,
            value: 0,
          },
          {
            atMs: 280,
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
        property: 'scaleX',
        keys: [
          {
            atMs: 160,
            value: 0,
          },
          {
            atMs: 440,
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
        target: 'p0',
        property: 'radiusScale',
        keys: [
          {
            atMs: 0,
            value: 1,
          },
          {
            atMs: 280,
            value: 0.05,
          },
          {
            atMs: 420,
            value: 0,
          },
        ],
      },
      {
        target: 'p2',
        property: 'eraseProgress',
        keys: [
          {
            atMs: 100,
            value: 0,
          },
          {
            atMs: 420,
            value: 1,
          },
        ],
      },
      {
        target: 'p1',
        property: 'opacity',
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
        target: 'shared.ellipse',
        property: 'centreMorph',
        keys: [
          {
            atMs: 0,
            value: 0,
          },
          {
            atMs: 320,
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
        property: 'arcProgress',
        keys: [
          {
            atMs: 100,
            value: 0,
          },
          {
            atMs: 440,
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
        property: 'arcProgress',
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
        property: 'opacity',
        keys: [
          {
            atMs: 0,
            value: 0.08,
          },
          {
            atMs: 6000,
            value: 0.18,
          },
          {
            atMs: 12000,
            value: 0.08,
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
