import type { ReworkDesign29 } from './lt-rework-tracks-29';

/** Dotted edge: A chain of small abstract points switches on a stepped top-to-bottom fill. Transcribed exactly from LT-ANIMATION-REWORKS-29.json (item sha256 a1669397d1c4649de9246fa274748a056ff63a9a0950a38da0e61bc4625e8ca6). */
export const LT_REWORK_GLINT_EDGE_29: ReworkDesign29 = {
  id: 'glint-edge',
  reviewId: 'LT-R29-glint-edge',
  sha256: 'a1669397d1c4649de9246fa274748a056ff63a9a0950a38da0e61bc4625e8ca6',
  parts: [
    {
      id: 'p0',
      kind: 'dot',
      relation: 'top-edge',
      x: 0,
      y: 0,
      width: 1,
      height: 0.03,
    },
    {
      id: 'p1',
      kind: 'rect',
      relation: 'segmented-plate',
      x: 0,
      y: 0.05,
      width: 1,
      height: 0.9,
    },
    {
      id: 'p2',
      kind: 'line',
      relation: 'below-words',
      x: 0,
      y: 0.98,
      width: 1,
      height: 0.008,
    },
  ],
  in: {
    durationMs: 700,
    tracks: [
      {
        target: 'p0[*12]',
        property: 'relayProgress',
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
            atMs: 700,
            value: 1,
          },
        ],
      },
      {
        target: 'p1[*12]',
        property: 'scaleY',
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
            atMs: 300,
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
        target: 'p1[*12]',
        property: 'drainToBottom',
        keys: [
          {
            atMs: 100,
            value: 0,
          },
          {
            atMs: 320,
            value: 1,
          },
          {
            atMs: 420,
            value: 1,
          },
        ],
      },
      {
        target: 'p0[*12]',
        property: 'opacity',
        keys: [
          {
            atMs: 0,
            value: 1,
          },
          {
            atMs: 240,
            value: 0,
          },
        ],
      },
      {
        target: 'p2',
        property: 'opacity',
        keys: [
          {
            atMs: 260,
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
        target: 'shared.points',
        property: 'spacingMorph',
        keys: [
          {
            atMs: 0,
            value: 0,
          },
          {
            atMs: 240,
            value: 1,
          },
          {
            atMs: 600,
            value: 1,
          },
        ],
      },
      {
        target: 'to.p1[*12]',
        property: 'scaleY',
        keys: [
          {
            atMs: 60,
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
        target: 'p0[*12]',
        property: 'relayProgress',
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
        target: 'p0[*12]',
        property: 'maxOpacity',
        keys: [
          {
            atMs: 0,
            value: 0.12,
          },
          {
            atMs: 6000,
            value: 0.2,
          },
          {
            atMs: 12000,
            value: 0.12,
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
