import type { ReworkDesign29 } from './lt-rework-tracks-29';

/** Dual aperture: Two opaque outer-edge planes fold away from a nested open rectangle. Transcribed exactly from LT-ANIMATION-REWORKS-29.json (item sha256 3ca19aa490878c9c43c104e60ccdfa7b72fe776209e6bb7cb92718c593401dc8). */
export const LT_REWORK_CORNER_CLOSE_29: ReworkDesign29 = {
  id: 'corner-close',
  reviewId: 'LT-R29-corner-close',
  sha256: '3ca19aa490878c9c43c104e60ccdfa7b72fe776209e6bb7cb92718c593401dc8',
  parts: [
    {
      id: 'p0',
      kind: 'blank-plane',
      relation: 'left-edge',
      x: 0,
      y: 0,
      width: 0.5,
      height: 1,
    },
    {
      id: 'p1',
      kind: 'blank-plane',
      relation: 'right-edge',
      x: 0.5,
      y: 0,
      width: 0.5,
      height: 1,
    },
    {
      id: 'p2',
      kind: 'open-path',
      relation: 'around-words',
      x: 0.02,
      y: 0.03,
      width: 0.96,
      height: 0.94,
    },
  ],
  in: {
    durationMs: 700,
    tracks: [
      {
        target: 'p0',
        property: 'scaleX',
        keys: [
          {
            atMs: 0,
            value: 1,
          },
          {
            atMs: 380,
            value: 0,
          },
          {
            atMs: 700,
            value: 0,
          },
        ],
      },
      {
        target: 'p1',
        property: 'scaleX',
        keys: [
          {
            atMs: 0,
            value: 1,
          },
          {
            atMs: 420,
            value: 0,
          },
          {
            atMs: 700,
            value: 0,
          },
        ],
      },
      {
        target: 'p2',
        property: 'drawProgress',
        keys: [
          {
            atMs: 0,
            value: 0,
          },
          {
            atMs: 340,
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
        target: 'p2',
        property: 'eraseProgress',
        keys: [
          {
            atMs: 0,
            value: 0,
          },
          {
            atMs: 340,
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
        property: 'opacity',
        keys: [
          {
            atMs: 180,
            value: 0.2,
          },
          {
            atMs: 420,
            value: 0,
          },
        ],
      },
      {
        target: 'p1',
        property: 'opacity',
        keys: [
          {
            atMs: 180,
            value: 0.2,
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
        target: 'shared.contour',
        property: 'pathMorph',
        keys: [
          {
            atMs: 0,
            value: 0,
          },
          {
            atMs: 340,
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
        property: 'scaleX',
        keys: [
          {
            atMs: 0,
            value: 0.5,
          },
          {
            atMs: 300,
            value: 0,
          },
          {
            atMs: 600,
            value: 0,
          },
        ],
      },
      {
        target: 'to.p1',
        property: 'scaleX',
        keys: [
          {
            atMs: 60,
            value: 0.5,
          },
          {
            atMs: 360,
            value: 0,
          },
          {
            atMs: 600,
            value: 0,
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
        target: 'p2',
        property: 'highlightProgress',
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
        target: 'p2',
        property: 'highlightOpacity',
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
