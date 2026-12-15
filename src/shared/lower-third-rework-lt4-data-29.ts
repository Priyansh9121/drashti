import type { ReworkItem29 } from './lower-third-rework-lt4-types-29';

/** Authored data copied exactly from LT-ANIMATION-REWORKS-29.json (pinned sha f3513cf1...). Times in ms; keys are [atMs, value]. */

export const REWORK_LT4_ITEMS_29: readonly ReworkItem29[] = [
  {
    id: 'swap-cross',
    sha256: '823e4007d919990ac529a74bafb31ac10aa8c0bd6c9ff349e18d3f510476e518',
    parts: [
      { id: 'p0', kind: 'line', relation: 'above-words', x: 0.04, y: 0.02, width: 0.92, height: 0.008 },
      { id: 'p1', kind: 'line', relation: 'name-connectors', x: 0.16, y: 0.06, width: 0.4, height: 0.08 },
      { id: 'p2', kind: 'blank-plane', relation: 'name-ground', x: 0, y: 0.18, width: 0.8, height: 0.36 },
      { id: 'p3', kind: 'blank-plane', relation: 'role-ground', x: 0.2, y: 0.68, width: 0.8, height: 0.24 },
    ],
    readableByMs: 560,
    phases: {
      in: {
        durationMs: 700,
        tracks: [
          {
            target: 'p0',
            property: 'scaleX',
            keys: [
              [0, 0],
              [180, 1],
              [700, 1],
            ],
          },
          {
            target: 'p2',
            property: 'rotateZdeg',
            keys: [
              [80, -2],
              [240, 0.6],
              [420, 0],
              [700, 0],
            ],
          },
          {
            target: 'p3',
            property: 'rotateZdeg',
            keys: [
              [140, 2],
              [300, -0.5],
              [460, 0],
              [700, 0],
            ],
          },
          {
            target: 'name',
            property: 'opacity',
            keys: [
              [0, 0],
              [240, 0],
              [500, 1],
            ],
          },
          {
            target: 'role',
            property: 'opacity',
            keys: [
              [0, 0],
              [300, 0],
              [560, 1],
            ],
          },
        ],
      },
      out: {
        durationMs: 420,
        tracks: [
          {
            target: 'p1',
            property: 'scaleY',
            keys: [
              [0, 1],
              [180, 0],
              [420, 0],
            ],
          },
          {
            target: 'p2+p3',
            property: 'scaleY',
            keys: [
              [100, 1],
              [320, 0.03],
              [420, 0],
            ],
          },
          {
            target: 'p0',
            property: 'opacity',
            keys: [
              [240, 1],
              [420, 0],
            ],
          },
          {
            target: 'name',
            property: 'opacity',
            keys: [
              [0, 1],
              [140, 0],
              [420, 0],
            ],
          },
          {
            target: 'role',
            property: 'opacity',
            keys: [
              [0, 1],
              [160, 0],
              [420, 0],
            ],
          },
        ],
      },
      takeover: {
        durationMs: 600,
        tracks: [
          {
            target: 'shared.rail',
            property: 'boundsMorph',
            keys: [
              [0, 0],
              [220, 1],
              [600, 1],
            ],
          },
          {
            target: 'to.p1',
            property: 'connectorMorph',
            keys: [
              [0, 0],
              [320, 1],
              [600, 1],
            ],
          },
          {
            target: 'to.p2+p3',
            property: 'rotateZdeg',
            keys: [
              [100, 1.2],
              [380, 0],
              [600, 0],
            ],
          },
          {
            target: 'from.words',
            property: 'opacity',
            keys: [
              [0, 1],
              [300, 1],
              [600, 0],
            ],
          },
          {
            target: 'to.words',
            property: 'opacity',
            keys: [
              [0, 0],
              [300, 0],
              [560, 1],
            ],
          },
        ],
      },
      loop: {
        durationMs: 12000,
        tracks: [
          {
            target: 'p0',
            property: 'highlightProgress',
            keys: [
              [0, 0],
              [6000, 1],
              [12000, 0],
            ],
          },
          {
            target: 'p0',
            property: 'opacity',
            keys: [
              [0, 0.8],
              [6000, 1],
              [12000, 0.8],
            ],
          },
        ],
      },
    },
    calm: { inMs: 250, outMs: 180, handoverMs: 250, maxOrnamentOpacity: 0.1, loopPeriodMs: 24000 },
    reduced: { construct: false, loop: false, handover: 'cut' },
  },
  {
    id: 'plate-shutter',
    sha256: 'a8d030955d5ee7e8cedcc65a1c15d58515b2133f6d5c23b539b423a59a1358ff',
    parts: [
      { id: 'p0', kind: 'blank-plane', relation: 'on-plate', x: 0, y: 0.04, width: 1, height: 0.92 },
      { id: 'p1', kind: 'line', relation: 'top-edge', x: 0, y: 0.04, width: 1, height: 0.01 },
      { id: 'p2', kind: 'rect', relation: 'background-depth', x: 0, y: 0.04, width: 1, height: 0.035 },
    ],
    readableByMs: 560,
    phases: {
      in: {
        durationMs: 700,
        tracks: [
          {
            target: 'p0',
            property: 'rotateXdeg',
            keys: [
              [0, -65],
              [400, 0],
              [700, 0],
            ],
          },
          {
            target: 'p1',
            property: 'opacity',
            keys: [
              [0, 0],
              [180, 1],
              [700, 1],
            ],
          },
          {
            target: 'p2',
            property: 'opacity',
            keys: [
              [0, 0.4],
              [420, 0.08],
              [700, 0.08],
            ],
          },
          {
            target: 'name',
            property: 'opacity',
            keys: [
              [0, 0],
              [240, 0],
              [500, 1],
            ],
          },
          {
            target: 'role',
            property: 'opacity',
            keys: [
              [0, 0],
              [300, 0],
              [560, 1],
            ],
          },
        ],
      },
      out: {
        durationMs: 420,
        tracks: [
          {
            target: 'p0',
            property: 'scaleY',
            keys: [
              [120, 1],
              [320, 0.03],
              [420, 0],
            ],
          },
          {
            target: 'p1',
            property: 'segmentErase',
            keys: [
              [100, 0],
              [420, 1],
            ],
          },
          {
            target: 'name',
            property: 'opacity',
            keys: [
              [0, 1],
              [140, 0],
              [420, 0],
            ],
          },
          {
            target: 'role',
            property: 'opacity',
            keys: [
              [0, 1],
              [160, 0],
              [420, 0],
            ],
          },
        ],
      },
      takeover: {
        durationMs: 600,
        tracks: [
          {
            target: 'shared.seam',
            property: 'boundsMorph',
            keys: [
              [0, 0],
              [260, 1],
              [600, 1],
            ],
          },
          {
            target: 'to.p0',
            property: 'rotateXdeg',
            keys: [
              [0, -30],
              [340, 0],
              [600, 0],
            ],
          },
          {
            target: 'from.words',
            property: 'opacity',
            keys: [
              [0, 1],
              [300, 1],
              [600, 0],
            ],
          },
          {
            target: 'to.words',
            property: 'opacity',
            keys: [
              [0, 0],
              [300, 0],
              [560, 1],
            ],
          },
        ],
      },
      loop: {
        durationMs: 12000,
        tracks: [
          {
            target: 'p1',
            property: 'highlightProgress',
            keys: [
              [0, 0],
              [6000, 1],
              [12000, 0],
            ],
          },
          {
            target: 'p1',
            property: 'opacity',
            keys: [
              [0, 0.1],
              [6000, 0.2],
              [12000, 0.1],
            ],
          },
        ],
      },
    },
    calm: { inMs: 250, outMs: 180, handoverMs: 250, maxOrnamentOpacity: 0.1, loopPeriodMs: 24000 },
    reduced: { construct: false, loop: false, handover: 'cut' },
  },
  {
    id: 'plate-slant',
    sha256: 'e82f527d127513b5317c49fc96341bcf78fedb20f6e7d62c398bb775806a011c',
    parts: [
      { id: 'p0', kind: 'polygon', relation: 'upper-facet', x: 0, y: 0, width: 0.58, height: 0.62 },
      { id: 'p1', kind: 'polygon', relation: 'lower-facet', x: 0.18, y: 0.42, width: 0.82, height: 0.58 },
      { id: 'p2', kind: 'polygon', relation: 'right-facet', x: 0.55, y: 0.02, width: 0.45, height: 0.94 },
      { id: 'p3', kind: 'open-path', relation: 'offset-joint', x: 0.16, y: 0.18, width: 0.58, height: 0.68 },
    ],
    readableByMs: 560,
    phases: {
      in: {
        durationMs: 700,
        tracks: [
          {
            target: 'p0',
            property: 'facetProgress',
            keys: [
              [0, 0],
              [260, 1],
              [700, 1],
            ],
          },
          {
            target: 'p1',
            property: 'facetProgress',
            keys: [
              [60, 0],
              [340, 1],
              [700, 1],
            ],
          },
          {
            target: 'p2',
            property: 'facetProgress',
            keys: [
              [120, 0],
              [420, 1],
              [700, 1],
            ],
          },
          {
            target: 'p3',
            property: 'drawProgress',
            keys: [
              [180, 0],
              [480, 1],
              [700, 1],
            ],
          },
          {
            target: 'name',
            property: 'opacity',
            keys: [
              [0, 0],
              [240, 0],
              [500, 1],
            ],
          },
          {
            target: 'role',
            property: 'opacity',
            keys: [
              [0, 0],
              [300, 0],
              [560, 1],
            ],
          },
        ],
      },
      out: {
        durationMs: 420,
        tracks: [
          {
            target: 'p3',
            property: 'unzipProgress',
            keys: [
              [0, 0],
              [240, 1],
              [420, 1],
            ],
          },
          {
            target: 'p0+p1+p2',
            property: 'flattenToEdges',
            keys: [
              [100, 0],
              [420, 1],
            ],
          },
          {
            target: 'name',
            property: 'opacity',
            keys: [
              [0, 1],
              [140, 0],
              [420, 0],
            ],
          },
          {
            target: 'role',
            property: 'opacity',
            keys: [
              [0, 1],
              [160, 0],
              [420, 0],
            ],
          },
        ],
      },
      takeover: {
        durationMs: 600,
        tracks: [
          {
            target: 'shared.junction',
            property: 'polygonMorph',
            keys: [
              [0, 0],
              [360, 1],
              [600, 1],
            ],
          },
          {
            target: 'to.p3',
            property: 'drawProgress',
            keys: [
              [80, 0],
              [440, 1],
              [600, 1],
            ],
          },
          {
            target: 'from.words',
            property: 'opacity',
            keys: [
              [0, 1],
              [300, 1],
              [600, 0],
            ],
          },
          {
            target: 'to.words',
            property: 'opacity',
            keys: [
              [0, 0],
              [300, 0],
              [560, 1],
            ],
          },
        ],
      },
      loop: {
        durationMs: 12000,
        tracks: [
          {
            target: 'p3',
            property: 'dashProgress',
            keys: [
              [0, 0],
              [6000, 1],
              [12000, 0],
            ],
          },
          {
            target: 'p3',
            property: 'opacity',
            keys: [
              [0, 0.1],
              [6000, 0.18],
              [12000, 0.1],
            ],
          },
        ],
      },
    },
    calm: { inMs: 250, outMs: 180, handoverMs: 250, maxOrnamentOpacity: 0.1, loopPeriodMs: 24000 },
    reduced: { construct: false, loop: false, handover: 'cut' },
  },
  {
    id: 'plate-drop',
    sha256: 'b855709015cd765c0f8ea1cbc350945f8e67d931164755d6fd284807381df837',
    parts: [
      { id: 'p0', kind: 'line', relation: 'diagonal-tension', x: 0.76, y: 0, width: 0.2, height: 0.22 },
      { id: 'p1', kind: 'blank-plane', relation: 'on-plate', x: 0, y: 0.14, width: 1, height: 0.82 },
      { id: 'p2', kind: 'line', relation: 'lower-stop', x: 0, y: 0.97, width: 1, height: 0.008 },
    ],
    readableByMs: 560,
    phases: {
      in: {
        durationMs: 700,
        tracks: [
          {
            target: 'p0',
            property: 'drawProgress',
            keys: [
              [0, 0],
              [160, 1],
              [700, 0],
            ],
          },
          {
            target: 'p1',
            property: 'translateYpx',
            keys: [
              [0, -16],
              [400, 0],
              [700, 0],
            ],
          },
          {
            target: 'p1',
            property: 'rotateZdeg',
            keys: [
              [0, 3],
              [360, 0],
              [700, 0],
            ],
          },
          {
            target: 'p2',
            property: 'scaleX',
            keys: [
              [200, 0],
              [460, 1],
              [700, 1],
            ],
          },
          {
            target: 'name',
            property: 'opacity',
            keys: [
              [0, 0],
              [240, 0],
              [500, 1],
            ],
          },
          {
            target: 'role',
            property: 'opacity',
            keys: [
              [0, 0],
              [300, 0],
              [560, 1],
            ],
          },
        ],
      },
      out: {
        durationMs: 420,
        tracks: [
          {
            target: 'p2',
            property: 'translateYpx',
            keys: [
              [0, 0],
              [260, 12],
              [420, 12],
            ],
          },
          {
            target: 'p0',
            property: 'scaleY',
            keys: [
              [80, 1],
              [320, 0],
              [420, 0],
            ],
          },
          {
            target: 'p1',
            property: 'opacity',
            keys: [
              [140, 1],
              [420, 0],
            ],
          },
          {
            target: 'name',
            property: 'opacity',
            keys: [
              [0, 1],
              [140, 0],
              [420, 0],
            ],
          },
          {
            target: 'role',
            property: 'opacity',
            keys: [
              [0, 1],
              [160, 0],
              [420, 0],
            ],
          },
        ],
      },
      takeover: {
        durationMs: 600,
        tracks: [
          {
            target: 'shared.anchor',
            property: 'pointMorph',
            keys: [
              [0, 0],
              [260, 1],
              [600, 1],
            ],
          },
          {
            target: 'to.p1',
            property: 'rotateZdeg',
            keys: [
              [0, 1.5],
              [340, 0],
              [600, 0],
            ],
          },
          {
            target: 'to.p2',
            property: 'scaleX',
            keys: [
              [160, 0],
              [420, 1],
              [600, 1],
            ],
          },
          {
            target: 'from.words',
            property: 'opacity',
            keys: [
              [0, 1],
              [300, 1],
              [600, 0],
            ],
          },
          {
            target: 'to.words',
            property: 'opacity',
            keys: [
              [0, 0],
              [300, 0],
              [560, 1],
            ],
          },
        ],
      },
      loop: {
        durationMs: 12000,
        tracks: [
          {
            target: 'p0',
            property: 'pointProgress',
            keys: [
              [0, 0],
              [6000, 1],
              [12000, 0],
            ],
          },
          {
            target: 'p0',
            property: 'pointOpacity',
            keys: [
              [0, 0.08],
              [6000, 0.18],
              [12000, 0.08],
            ],
          },
        ],
      },
    },
    calm: { inMs: 250, outMs: 180, handoverMs: 250, maxOrnamentOpacity: 0.1, loopPeriodMs: 24000 },
    reduced: { construct: false, loop: false, handover: 'cut' },
  },
];
