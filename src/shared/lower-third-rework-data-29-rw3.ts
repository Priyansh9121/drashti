// GENERATED VERBATIM from LT-ANIMATION-REWORKS-29.json (sha256 f3513cf1fffcd9b2c9cd6841e363c8a6493425b7fc32be1c37641aa95727cfcb); do not hand-edit values.
import type { ReworkDesign29 } from './lower-third-rework-types-29-rw3';

export const REWORK_DESIGNS_RW3_29: readonly ReworkDesign29[] = [
  {
    id: 'word-cascade-settle',
    tier: 'pro',
    sha256: '07f29dfcd0875714c45c758e9a2a56ec3974439d31652a3ae37fe5d9c3841dba',
    parts: [
      { id: 'p0', kind: 'line', relation: 'above-words', x: 0, y: 0.02, width: 1, height: 0.008 },
      { id: 'p1', kind: 'line', relation: 'per-word', x: 0, y: 0.06, width: 1, height: 0.22 },
      { id: 'p2', kind: 'round-rect', relation: 'per-word', x: 0, y: 0.3, width: 1, height: 0.4 },
    ],
    maxTravelPx1080: 24,
    readableByMs: 560,
    calm: {
      handover: 'crossfade',
      handoverMs: 250,
      inMs: 250,
      outMs: 180,
      maxOrnamentOpacity: 0.1,
      loopPeriodMs: 24000,
      wordTracks: [],
    },
    reduced: { construct: false, loop: false, handover: 'cut' },
    in: {
      durationMs: 700,
      mechanism: 'overhead rule draws, connectors extend, word cells settle',
      tracks: [
        {
          target: 'p0',
          property: 'scaleX',
          keyframes: [
            [0, 0],
            [180, 1],
            [700, 1],
          ],
        },
        {
          target: 'p1[*word]',
          property: 'scaleY',
          keyframes: [
            [80, 0],
            [340, 1],
            [700, 1],
          ],
        },
        {
          target: 'p2[*word]',
          property: 'translateYpx',
          keyframes: [
            [80, -12],
            [480, 0],
            [700, 0],
          ],
        },
        {
          target: 'name',
          property: 'opacity',
          keyframes: [
            [0, 0],
            [240, 0],
            [500, 1],
          ],
        },
        {
          target: 'role',
          property: 'opacity',
          keyframes: [
            [0, 0],
            [300, 0],
            [560, 1],
          ],
        },
      ],
    },
    out: {
      durationMs: 420,
      mechanism: 'connectors detach into short dashes while cell grounds fade',
      tracks: [
        {
          target: 'p1[*word]',
          property: 'dashDetach',
          keyframes: [
            [0, 0],
            [260, 1],
            [420, 1],
          ],
        },
        {
          target: 'p2[*word]',
          property: 'opacity',
          keyframes: [
            [140, 1],
            [420, 0],
          ],
        },
        {
          target: 'p0',
          property: 'opacity',
          keyframes: [
            [220, 1],
            [420, 0],
          ],
        },
        {
          target: 'name',
          property: 'opacity',
          keyframes: [
            [0, 1],
            [140, 0],
            [420, 0],
          ],
        },
        {
          target: 'role',
          property: 'opacity',
          keyframes: [
            [0, 1],
            [160, 0],
            [420, 0],
          ],
        },
      ],
    },
    takeover: {
      durationMs: 600,
      mechanism: 'connector endpoints remap to incoming word centres before static-word crossfade',
      tracks: [
        {
          target: 'shared.connectors',
          property: 'endpointMorph',
          keyframes: [
            [0, 0],
            [360, 1],
            [600, 1],
          ],
        },
        {
          target: 'to.p2[*word]',
          property: 'opacity',
          keyframes: [
            [80, 0],
            [320, 1],
            [600, 1],
          ],
        },
        {
          target: 'from.words',
          property: 'opacity',
          keyframes: [
            [0, 1],
            [300, 1],
            [600, 0],
          ],
        },
        {
          target: 'to.words',
          property: 'opacity',
          keyframes: [
            [0, 0],
            [300, 0],
            [560, 1],
          ],
        },
      ],
    },
    loop: {
      durationMs: 12000,
      mechanism: 'short reflected segments run along the overhead rule and connectors',
      tracks: [
        {
          target: 'p0+p1',
          property: 'contourHighlight',
          keyframes: [
            [0, 0],
            [6000, 1],
            [12000, 0],
          ],
        },
        {
          target: 'p0+p1',
          property: 'opacity',
          keyframes: [
            [0, 0.1],
            [6000, 0.18],
            [12000, 0.1],
          ],
        },
      ],
    },
  },
  {
    id: 'letter-drop',
    tier: 'pro',
    sha256: '3f194a1aa1fb49bb7ae7c253474acaf59f9c20de7d758db6ab9a79acbf142298',
    parts: [
      { id: 'p0', kind: 'dot', relation: 'per-grapheme', x: 0, y: 0.2, width: 1, height: 0.02 },
      { id: 'p1', kind: 'round-rect', relation: 'per-grapheme', x: 0, y: 0.08, width: 1, height: 0.46 },
      { id: 'p2', kind: 'line', relation: 'role-ground', x: 0, y: 0.75, width: 1, height: 0.008 },
    ],
    maxTravelPx1080: 24,
    readableByMs: 560,
    calm: {
      handover: 'crossfade',
      handoverMs: 250,
      inMs: 250,
      outMs: 180,
      maxOrnamentOpacity: 0.1,
      loopPeriodMs: 24000,
      wordTracks: [],
    },
    reduced: { construct: false, loop: false, handover: 'cut' },
    in: {
      durationMs: 700,
      mechanism: 'dot cells expand into rectangular cluster grounds',
      tracks: [
        {
          target: 'p0[*grapheme]',
          property: 'opacity',
          keyframes: [
            [0, 0],
            [180, 1],
            [500, 0],
          ],
        },
        {
          target: 'p1[*grapheme]',
          property: 'dotToCell',
          keyframes: [
            [80, 0],
            [500, 1],
            [700, 1],
          ],
        },
        {
          target: 'p2',
          property: 'drawProgress',
          keyframes: [
            [260, 0],
            [500, 1],
            [700, 1],
          ],
        },
        {
          target: 'name',
          property: 'opacity',
          keyframes: [
            [0, 0],
            [240, 0],
            [500, 1],
          ],
        },
        {
          target: 'role',
          property: 'opacity',
          keyframes: [
            [0, 0],
            [300, 0],
            [560, 1],
          ],
        },
      ],
    },
    out: {
      durationMs: 420,
      mechanism: 'cluster grounds round back into small resting discs that fade together',
      tracks: [
        {
          target: 'p1[*grapheme]',
          property: 'cellToDot',
          keyframes: [
            [40, 0],
            [280, 1],
            [420, 1],
          ],
        },
        {
          target: 'p0[*grapheme]',
          property: 'opacity',
          keyframes: [
            [160, 1],
            [420, 0],
          ],
        },
        {
          target: 'name',
          property: 'opacity',
          keyframes: [
            [0, 1],
            [140, 0],
            [420, 0],
          ],
        },
        {
          target: 'role',
          property: 'opacity',
          keyframes: [
            [0, 1],
            [160, 0],
            [420, 0],
          ],
        },
      ],
    },
    takeover: {
      durationMs: 600,
      mechanism: 'cell contours match the two complete grapheme runs without moving either run',
      tracks: [
        {
          target: 'shared.cells',
          property: 'graphemeContourMorph',
          keyframes: [
            [0, 0],
            [360, 1],
            [600, 1],
          ],
        },
        {
          target: 'to.p1[*grapheme]',
          property: 'opacity',
          keyframes: [
            [40, 0],
            [300, 1],
            [600, 1],
          ],
        },
        {
          target: 'from.words',
          property: 'opacity',
          keyframes: [
            [0, 1],
            [300, 1],
            [600, 0],
          ],
        },
        {
          target: 'to.words',
          property: 'opacity',
          keyframes: [
            [0, 0],
            [300, 0],
            [560, 1],
          ],
        },
      ],
    },
    loop: {
      durationMs: 12000,
      mechanism: 'a soft highlight passes along the outer cell edges',
      tracks: [
        {
          target: 'p1[*grapheme].edge',
          property: 'relayProgress',
          keyframes: [
            [0, 0],
            [6000, 1],
            [12000, 0],
          ],
        },
        {
          target: 'p1[*grapheme].edge',
          property: 'opacity',
          keyframes: [
            [0, 0.08],
            [6000, 0.18],
            [12000, 0.08],
          ],
        },
      ],
    },
  },
  {
    id: 'type-both',
    tier: 'pro',
    sha256: '061edbd2647c9b6140a6996af7d02c3de0d9143e8810cb8413d5e555a438b942',
    parts: [
      { id: 'p0', kind: 'rect', relation: 'name-ground', x: 0, y: 0.06, width: 0.92, height: 0.4 },
      { id: 'p1', kind: 'rect', relation: 'role-ground', x: 0.08, y: 0.62, width: 0.92, height: 0.25 },
      { id: 'p2', kind: 'rect', relation: 'background-depth', x: 0.02, y: 0.1, width: 0.96, height: 0.78 },
    ],
    maxTravelPx1080: 24,
    readableByMs: 560,
    calm: {
      handover: 'crossfade',
      handoverMs: 250,
      inMs: 250,
      outMs: 180,
      maxOrnamentOpacity: 0.1,
      loopPeriodMs: 24000,
      wordTracks: [],
    },
    reduced: { construct: false, loop: false, handover: 'cut' },
    in: {
      durationMs: 700,
      mechanism: 'name impression, role impression, then full ink',
      tracks: [
        {
          target: 'p0',
          property: 'pressProgress',
          keyframes: [
            [0, 0],
            [130, 0.7],
            [280, 1],
            [700, 1],
          ],
        },
        {
          target: 'p1',
          property: 'pressProgress',
          keyframes: [
            [100, 0],
            [260, 0.7],
            [420, 1],
            [700, 1],
          ],
        },
        {
          target: 'p2',
          property: 'opacity',
          keyframes: [
            [0, 0.3],
            [420, 0.08],
            [700, 0.08],
          ],
        },
        {
          target: 'name',
          property: 'opacity',
          keyframes: [
            [0, 0],
            [240, 0],
            [500, 1],
          ],
        },
        {
          target: 'role',
          property: 'opacity',
          keyframes: [
            [0, 0],
            [300, 0],
            [560, 1],
          ],
        },
      ],
    },
    out: {
      durationMs: 420,
      mechanism: 'depth face separates diagonally while the two grounds erase as blocks',
      tracks: [
        {
          target: 'p2',
          property: 'translateXpx',
          keyframes: [
            [0, 0],
            [280, 12],
            [420, 12],
          ],
        },
        {
          target: 'p2',
          property: 'translateYpx',
          keyframes: [
            [0, 0],
            [280, 8],
            [420, 8],
          ],
        },
        {
          target: 'p0+p1',
          property: 'blockErase',
          keyframes: [
            [100, 0],
            [420, 1],
          ],
        },
        {
          target: 'name',
          property: 'opacity',
          keyframes: [
            [0, 1],
            [140, 0],
            [420, 0],
          ],
        },
        {
          target: 'role',
          property: 'opacity',
          keyframes: [
            [0, 1],
            [160, 0],
            [420, 0],
          ],
        },
      ],
    },
    takeover: {
      durationMs: 600,
      mechanism: 'new grounds are impressed into the old depth face before the words exchange',
      tracks: [
        {
          target: 'shared.depth',
          property: 'boundsMorph',
          keyframes: [
            [0, 0],
            [280, 1],
            [600, 1],
          ],
        },
        {
          target: 'to.p0+p1',
          property: 'pressProgress',
          keyframes: [
            [60, 0],
            [340, 1],
            [600, 1],
          ],
        },
        {
          target: 'from.words',
          property: 'opacity',
          keyframes: [
            [0, 1],
            [300, 1],
            [600, 0],
          ],
        },
        {
          target: 'to.words',
          property: 'opacity',
          keyframes: [
            [0, 0],
            [300, 0],
            [560, 1],
          ],
        },
      ],
    },
    loop: {
      durationMs: 12000,
      mechanism: 'the shallow outer depth edge carries a dim continuous reflection',
      tracks: [
        {
          target: 'p2.edge',
          property: 'highlightProgress',
          keyframes: [
            [0, 0],
            [6000, 1],
            [12000, 0],
          ],
        },
        {
          target: 'p2.edge',
          property: 'opacity',
          keyframes: [
            [0, 0.08],
            [6000, 0.16],
            [12000, 0.08],
          ],
        },
      ],
    },
  },
  {
    id: 'ticker-in',
    tier: 'pro',
    sha256: 'd7a9032f79267f6f58124de446d0b77ff330cda27285145290f847e32b2f456e',
    parts: [
      {
        id: 'p0',
        kind: 'blank-plane',
        relation: 'role-word-upper-half',
        x: 0,
        y: 0.6,
        width: 1,
        height: 0.13,
      },
      {
        id: 'p1',
        kind: 'blank-plane',
        relation: 'role-word-lower-half',
        x: 0,
        y: 0.73,
        width: 1,
        height: 0.13,
      },
      { id: 'p2', kind: 'line', relation: 'role-midline', x: 0, y: 0.73, width: 1, height: 0.008 },
    ],
    maxTravelPx1080: 24,
    readableByMs: 560,
    calm: {
      handover: 'crossfade',
      handoverMs: 250,
      inMs: 250,
      outMs: 180,
      maxOrnamentOpacity: 0.1,
      loopPeriodMs: 24000,
      wordTracks: [],
    },
    reduced: { construct: false, loop: false, handover: 'cut' },
    in: {
      durationMs: 700,
      mechanism: 'blank flap pairs turn and reveal whole role words',
      tracks: [
        {
          target: 'p0[*word]',
          property: 'rotateXdeg',
          keyframes: [
            [0, -70],
            [220, 0],
            [700, 0],
          ],
        },
        {
          target: 'p1[*word]',
          property: 'rotateXdeg',
          keyframes: [
            [100, 70],
            [380, 0],
            [700, 0],
          ],
        },
        {
          target: 'p2',
          property: 'opacity',
          keyframes: [
            [0, 0],
            [300, 1],
            [700, 1],
          ],
        },
        {
          target: 'name',
          property: 'opacity',
          keyframes: [
            [0, 0],
            [240, 0],
            [500, 1],
          ],
        },
        {
          target: 'role',
          property: 'opacity',
          keyframes: [
            [0, 0],
            [300, 0],
            [560, 1],
          ],
        },
      ],
    },
    out: {
      durationMs: 420,
      mechanism: 'the midline compresses while blank flap fronts clear vertically',
      tracks: [
        {
          target: 'p0[*word]',
          property: 'scaleY',
          keyframes: [
            [80, 1],
            [300, 0],
            [420, 0],
          ],
        },
        {
          target: 'p1[*word]',
          property: 'translateYpx',
          keyframes: [
            [80, 0],
            [300, 10],
            [420, 10],
          ],
        },
        {
          target: 'p2',
          property: 'scaleX',
          keyframes: [
            [180, 1],
            [420, 0],
          ],
        },
        {
          target: 'name',
          property: 'opacity',
          keyframes: [
            [0, 1],
            [140, 0],
            [420, 0],
          ],
        },
        {
          target: 'role',
          property: 'opacity',
          keyframes: [
            [0, 1],
            [160, 0],
            [420, 0],
          ],
        },
      ],
    },
    takeover: {
      durationMs: 600,
      mechanism:
        'flap midlines remain fixed while empty replacement faces turn before a whole-word crossfade',
      tracks: [
        {
          target: 'shared.seams',
          property: 'wordBoundsMorph',
          keyframes: [
            [0, 0],
            [300, 1],
            [600, 1],
          ],
        },
        {
          target: 'to.p0[*word]',
          property: 'rotateXdeg',
          keyframes: [
            [0, -40],
            [240, 0],
            [600, 0],
          ],
        },
        {
          target: 'to.p1[*word]',
          property: 'rotateXdeg',
          keyframes: [
            [80, 40],
            [340, 0],
            [600, 0],
          ],
        },
        {
          target: 'from.words',
          property: 'opacity',
          keyframes: [
            [0, 1],
            [300, 1],
            [600, 0],
          ],
        },
        {
          target: 'to.words',
          property: 'opacity',
          keyframes: [
            [0, 0],
            [300, 0],
            [560, 1],
          ],
        },
      ],
    },
    loop: {
      durationMs: 12000,
      mechanism: 'a narrow highlight travels along the fixed flap seam',
      tracks: [
        {
          target: 'p2',
          property: 'highlightProgress',
          keyframes: [
            [0, 0],
            [6000, 1],
            [12000, 0],
          ],
        },
        {
          target: 'p2',
          property: 'opacity',
          keyframes: [
            [0, 0.1],
            [6000, 0.2],
            [12000, 0.1],
          ],
        },
      ],
    },
  },
  {
    id: 'swap-slide',
    tier: 'pro',
    sha256: 'b25325dcaaf0e0dd891735397c4087224641ce751413cce4a9c6a0d7464495cd',
    parts: [
      { id: 'p0', kind: 'line', relation: 'cross-axis', x: 0.22, y: 0.02, width: 0.008, height: 0.94 },
      { id: 'p1', kind: 'line', relation: 'cross-axis', x: 0.02, y: 0.55, width: 0.96, height: 0.008 },
      { id: 'p2', kind: 'rect', relation: 'offset-joint', x: 0.16, y: 0.47, width: 0.13, height: 0.16 },
    ],
    maxTravelPx1080: 24,
    readableByMs: 560,
    calm: {
      handover: 'crossfade',
      handoverMs: 250,
      inMs: 250,
      outMs: 180,
      maxOrnamentOpacity: 0.1,
      loopPeriodMs: 24000,
      wordTracks: [],
    },
    reduced: { construct: false, loop: false, handover: 'cut' },
    in: {
      durationMs: 700,
      mechanism: 'vertical stroke, horizontal stroke, then flat joint',
      tracks: [
        {
          target: 'p0',
          property: 'scaleY',
          keyframes: [
            [0, 0],
            [240, 1],
            [700, 1],
          ],
        },
        {
          target: 'p1',
          property: 'scaleX',
          keyframes: [
            [120, 0],
            [420, 1],
            [700, 1],
          ],
        },
        {
          target: 'p2',
          property: 'opacity',
          keyframes: [
            [200, 0],
            [460, 1],
            [700, 1],
          ],
        },
        {
          target: 'name',
          property: 'opacity',
          keyframes: [
            [0, 0],
            [240, 0],
            [500, 1],
          ],
        },
        {
          target: 'role',
          property: 'opacity',
          keyframes: [
            [0, 0],
            [300, 0],
            [560, 1],
          ],
        },
      ],
    },
    out: {
      durationMs: 420,
      mechanism: 'joint separates into two short dashes that erase along different axes',
      tracks: [
        {
          target: 'p2',
          property: 'jointSplit',
          keyframes: [
            [0, 0],
            [220, 1],
            [420, 1],
          ],
        },
        {
          target: 'p0',
          property: 'eraseProgress',
          keyframes: [
            [100, 0],
            [340, 1],
            [420, 1],
          ],
        },
        {
          target: 'p1',
          property: 'eraseProgress',
          keyframes: [
            [180, 0],
            [420, 1],
          ],
        },
        {
          target: 'name',
          property: 'opacity',
          keyframes: [
            [0, 1],
            [140, 0],
            [420, 0],
          ],
        },
        {
          target: 'role',
          property: 'opacity',
          keyframes: [
            [0, 1],
            [160, 0],
            [420, 0],
          ],
        },
      ],
    },
    takeover: {
      durationMs: 600,
      mechanism: 'the shared junction moves between the two ground contours while both word runs stay fixed',
      tracks: [
        {
          target: 'shared.joint',
          property: 'boundsMorph',
          keyframes: [
            [0, 0],
            [280, 1],
            [600, 1],
          ],
        },
        {
          target: 'to.p0+p1',
          property: 'drawProgress',
          keyframes: [
            [100, 0],
            [420, 1],
            [600, 1],
          ],
        },
        {
          target: 'from.words',
          property: 'opacity',
          keyframes: [
            [0, 1],
            [300, 1],
            [600, 0],
          ],
        },
        {
          target: 'to.words',
          property: 'opacity',
          keyframes: [
            [0, 0],
            [300, 0],
            [560, 1],
          ],
        },
      ],
    },
    loop: {
      durationMs: 12000,
      mechanism: 'a point traces the crossing strokes in alternating branches',
      tracks: [
        {
          target: 'p0+p1',
          property: 'branchProgress',
          keyframes: [
            [0, 0],
            [6000, 1],
            [12000, 0],
          ],
        },
        {
          target: 'p2',
          property: 'opacity',
          keyframes: [
            [0, 0.1],
            [6000, 0.18],
            [12000, 0.1],
          ],
        },
      ],
    },
  },
];
