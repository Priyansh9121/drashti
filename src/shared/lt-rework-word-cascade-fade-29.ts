import type { ReworkDesign29 } from './lt-rework-tracks-29';

/** Light relay: A single abstract light relay deposits independent word grounds. Transcribed exactly from LT-ANIMATION-REWORKS-29.json (item sha256 ab6fbb314de3f248ef7078109f4c37dfc0c50ba9918f9441fb9e137c3bce1730). */
export const LT_REWORK_WORD_CASCADE_FADE_29: ReworkDesign29 = {
  id: 'word-cascade-fade',
  reviewId: 'LT-R29-word-cascade-fade',
  sha256: 'ab6fbb314de3f248ef7078109f4c37dfc0c50ba9918f9441fb9e137c3bce1730',
  parts: [
    {
      id: 'p0',
      kind: 'round-rect',
      relation: 'per-word',
      x: 0,
      y: 0.05,
      width: 1,
      height: 0.46,
    },
    {
      id: 'p1',
      kind: 'dot',
      relation: 'below-words',
      x: 0,
      y: 0.54,
      width: 0.012,
      height: 0.012,
    },
    {
      id: 'p2',
      kind: 'open-path',
      relation: 'word-boundaries',
      x: 0,
      y: 0.55,
      width: 1,
      height: 0.1,
    },
  ],
  in: {
    durationMs: 700,
    tracks: [
      {
        target: 'p0[*word]',
        property: 'depositProgress',
        keys: [
          {
            atMs: 0,
            value: 0,
          },
          {
            atMs: 500,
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
        property: 'wordBoundaryProgress',
        keys: [
          {
            atMs: 0,
            value: 0,
          },
          {
            atMs: 500,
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
        property: 'drawProgress',
        keys: [
          {
            atMs: 80,
            value: 0,
          },
          {
            atMs: 480,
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
        target: 'p0[*word]',
        property: 'mergeToRibbon',
        keys: [
          {
            atMs: 0,
            value: 0,
          },
          {
            atMs: 300,
            value: 1,
          },
          {
            atMs: 420,
            value: 1,
          },
        ],
      },
      {
        target: 'p2',
        property: 'opacity',
        keys: [
          {
            atMs: 120,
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
        target: 'shared.relay',
        property: 'boundaryMapMorph',
        keys: [
          {
            atMs: 0,
            value: 0,
          },
          {
            atMs: 360,
            value: 1,
          },
          {
            atMs: 600,
            value: 1,
          },
        ],
      },
      {
        target: 'to.p0[*word]',
        property: 'depositProgress',
        keys: [
          {
            atMs: 80,
            value: 0,
          },
          {
            atMs: 460,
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
        target: 'p1',
        property: 'wordBoundaryProgress',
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
        target: 'p1',
        property: 'opacity',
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
