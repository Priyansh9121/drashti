// GENERATED from LT-ANIMATION-REWORKS-29.json (sha256 f3513cf1fffcd9b2c9cd6841e363c8a6493425b7fc32be1c37641aa95727cfcb). Values are verbatim; do not hand-edit.
import type { LtReworkItem29 } from './lt-rework-types-29-rw1';

export const LT_REWORK_SOURCE_SHA256_29 = 'f3513cf1fffcd9b2c9cd6841e363c8a6493425b7fc32be1c37641aa95727cfcb';
export const LT_REWORK_DATA_29_RW1: Readonly<Record<string, LtReworkItem29>> = {
  'hairline-type': {
    id: 'hairline-type',
    reviewId: 'LT-R29-hairline-type',
    name: 'Cluster shuttle',
    sourceSha256: '82f506f97eff99a0d6bba0943dec2d532de4db998388a4e4eece385ad27111bd',
    parts: [
      {
        id: 'p0',
        kind: 'line',
        relation: 'below-words',
        x: 0,
        y: 0.58,
        width: 1,
        height: 0.01,
      },
      {
        id: 'p1',
        kind: 'rect',
        relation: 'per-grapheme',
        x: 0,
        y: 0.12,
        width: 1,
        height: 0.42,
      },
      {
        id: 'p2',
        kind: 'round-rect',
        relation: 'shared-contour',
        x: 0,
        y: 0.51,
        width: 0.04,
        height: 0.07,
      },
    ],
    in: {
      durationMs: 700,
      tracks: [
        {
          target: 'p0',
          property: 'scaleX',
          keyframes: [
            {
              atMs: 0,
              value: 0,
            },
            {
              atMs: 240,
              value: 1,
            },
            {
              atMs: 700,
              value: 1,
            },
          ],
        },
        {
          target: 'p1[*]',
          property: 'cellReveal',
          keyframes: [
            {
              atMs: 120,
              value: 0,
            },
            {
              atMs: 560,
              value: 1,
            },
          ],
        },
        {
          target: 'p2',
          property: 'pathProgress',
          keyframes: [
            {
              atMs: 0,
              value: 0,
            },
            {
              atMs: 560,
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
          keyframes: [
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
          keyframes: [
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
          target: 'p1[*]',
          property: 'scaleY',
          keyframes: [
            {
              atMs: 0,
              value: 1,
            },
            {
              atMs: 260,
              value: 0,
            },
            {
              atMs: 420,
              value: 0,
            },
          ],
        },
        {
          target: 'p0',
          property: 'dashErase',
          keyframes: [
            {
              atMs: 160,
              value: 0,
            },
            {
              atMs: 420,
              value: 1,
            },
          ],
        },
        {
          target: 'name',
          property: 'opacity',
          keyframes: [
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
          keyframes: [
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
          target: 'shared.baseline',
          property: 'lengthMorph',
          keyframes: [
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
          target: 'to.p1[*]',
          property: 'cellReveal',
          keyframes: [
            {
              atMs: 140,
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
          keyframes: [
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
          keyframes: [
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
          property: 'pathProgress',
          keyframes: [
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
          property: 'opacity',
          keyframes: [
            {
              atMs: 0,
              value: 0,
            },
            {
              atMs: 2000,
              value: 0.2,
            },
            {
              atMs: 10000,
              value: 0.2,
            },
            {
              atMs: 12000,
              value: 0,
            },
          ],
        },
      ],
      continuous: true,
    },
    calm: {
      handover: 'crossfade',
      handoverMs: 250,
      inMs: 250,
      outMs: 180,
      maxOrnamentOpacity: 0.1,
      loopPeriodMs: 24000,
      wordTracks: [],
    },
    reduced: {
      construct: false,
      loop: false,
      handover: 'cut',
    },
    text: {
      readableByMs: 560,
      maxTravelPx1080: 24,
    },
  },
  'tab-stack': {
    id: 'tab-stack',
    reviewId: 'LT-R29-tab-stack',
    name: 'Edge drawer',
    sourceSha256: '4041e439f9d46c63c538e9fe33970da4881d8d4af2aaf6cb2edf641d11e958ac',
    parts: [
      {
        id: 'p0',
        kind: 'rect',
        relation: 'top-edge',
        x: 0.66,
        y: 0,
        width: 0.24,
        height: 0.04,
      },
      {
        id: 'p1',
        kind: 'blank-plane',
        relation: 'above-words',
        x: 0.72,
        y: 0.04,
        width: 0.12,
        height: 0.52,
      },
      {
        id: 'p2',
        kind: 'line',
        relation: 'below-words',
        x: 0.55,
        y: 0.6,
        width: 0.4,
        height: 0.01,
      },
    ],
    in: {
      durationMs: 700,
      tracks: [
        {
          target: 'p1',
          property: 'scaleY',
          keyframes: [
            {
              atMs: 0,
              value: 0,
            },
            {
              atMs: 360,
              value: 1,
            },
            {
              atMs: 700,
              value: 1,
            },
          ],
        },
        {
          target: 'p0',
          property: 'opacity',
          keyframes: [
            {
              atMs: 0,
              value: 0,
            },
            {
              atMs: 100,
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
          keyframes: [
            {
              atMs: 200,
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
          keyframes: [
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
          keyframes: [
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
          property: 'translateYpx',
          keyframes: [
            {
              atMs: 0,
              value: 0,
            },
            {
              atMs: 300,
              value: -24,
            },
            {
              atMs: 420,
              value: -24,
            },
          ],
        },
        {
          target: 'p1',
          property: 'clipBottom',
          keyframes: [
            {
              atMs: 0,
              value: 0,
            },
            {
              atMs: 340,
              value: 1,
            },
          ],
        },
        {
          target: 'p2',
          property: 'opacity',
          keyframes: [
            {
              atMs: 240,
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
          keyframes: [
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
          keyframes: [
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
          target: 'shared.slot',
          property: 'boundsMorph',
          keyframes: [
            {
              atMs: 0,
              value: 0,
            },
            {
              atMs: 280,
              value: 1,
            },
            {
              atMs: 600,
              value: 1,
            },
          ],
        },
        {
          target: 'to.p1',
          property: 'scaleY',
          keyframes: [
            {
              atMs: 100,
              value: 0,
            },
            {
              atMs: 380,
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
          keyframes: [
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
          keyframes: [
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
          target: 'p1.edge',
          property: 'highlightProgress',
          keyframes: [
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
          target: 'p1.edge',
          property: 'opacity',
          keyframes: [
            {
              atMs: 0,
              value: 0.08,
            },
            {
              atMs: 6000,
              value: 0.2,
            },
            {
              atMs: 12000,
              value: 0.08,
            },
          ],
        },
      ],
      continuous: true,
    },
    calm: {
      handover: 'crossfade',
      handoverMs: 250,
      inMs: 250,
      outMs: 180,
      maxOrnamentOpacity: 0.1,
      loopPeriodMs: 24000,
      wordTracks: [],
    },
    reduced: {
      construct: false,
      loop: false,
      handover: 'cut',
    },
    text: {
      readableByMs: 560,
      maxTravelPx1080: 24,
    },
  },
  'split-stagger': {
    id: 'split-stagger',
    reviewId: 'LT-R29-split-stagger',
    name: 'Offset press',
    sourceSha256: 'dc6b7b3162b807924ae06809d80a3063eb3b31a90a27270e70808ec34c9bb2ca',
    parts: [
      {
        id: 'p0',
        kind: 'round-rect',
        relation: 'name-ground',
        x: 0,
        y: 0.05,
        width: 0.78,
        height: 0.4,
      },
      {
        id: 'p1',
        kind: 'round-rect',
        relation: 'role-ground',
        x: 0.12,
        y: 0.61,
        width: 0.88,
        height: 0.28,
      },
      {
        id: 'p2',
        kind: 'rect',
        relation: 'offset-joint',
        x: 0.12,
        y: 0.5,
        width: 0.66,
        height: 0.04,
      },
    ],
    in: {
      durationMs: 700,
      tracks: [
        {
          target: 'p0',
          property: 'scaleY',
          keyframes: [
            {
              atMs: 0,
              value: 1.02,
            },
            {
              atMs: 160,
              value: 0.98,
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
          target: 'p1',
          property: 'scaleY',
          keyframes: [
            {
              atMs: 100,
              value: 1.02,
            },
            {
              atMs: 260,
              value: 0.98,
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
          target: 'p2',
          property: 'opacity',
          keyframes: [
            {
              atMs: 0,
              value: 0,
            },
            {
              atMs: 420,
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
          keyframes: [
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
          keyframes: [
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
          property: 'translateXpx',
          keyframes: [
            {
              atMs: 0,
              value: 0,
            },
            {
              atMs: 300,
              value: 24,
            },
            {
              atMs: 420,
              value: 24,
            },
          ],
        },
        {
          target: 'p2',
          property: 'opacity',
          keyframes: [
            {
              atMs: 140,
              value: 1,
            },
            {
              atMs: 420,
              value: 0,
            },
          ],
        },
        {
          target: 'p0',
          property: 'opacity',
          keyframes: [
            {
              atMs: 0,
              value: 1,
            },
            {
              atMs: 320,
              value: 0,
            },
          ],
        },
        {
          target: 'name',
          property: 'opacity',
          keyframes: [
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
          keyframes: [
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
          target: 'shared.overlap',
          property: 'edgeProgress',
          keyframes: [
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
          property: 'scaleY',
          keyframes: [
            {
              atMs: 0,
              value: 0.98,
            },
            {
              atMs: 280,
              value: 1,
            },
            {
              atMs: 600,
              value: 1,
            },
          ],
        },
        {
          target: 'to.p1',
          property: 'scaleY',
          keyframes: [
            {
              atMs: 100,
              value: 0.98,
            },
            {
              atMs: 420,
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
          keyframes: [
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
          keyframes: [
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
          keyframes: [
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
          property: 'opacity',
          keyframes: [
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
      continuous: true,
    },
    calm: {
      handover: 'crossfade',
      handoverMs: 250,
      inMs: 250,
      outMs: 180,
      maxOrnamentOpacity: 0.1,
      loopPeriodMs: 24000,
      wordTracks: [],
    },
    reduced: {
      construct: false,
      loop: false,
      handover: 'cut',
    },
    text: {
      readableByMs: 560,
      maxTravelPx1080: 24,
    },
  },
  'sidebar-push': {
    id: 'sidebar-push',
    reviewId: 'LT-R29-sidebar-push',
    name: 'Hinged plane',
    sourceSha256: '68b04dce4687b90966be0b7a07a2170dac2c8397abd036f46750d77cd7cb072d',
    parts: [
      {
        id: 'p0',
        kind: 'line',
        relation: 'left-edge',
        x: 0.02,
        y: 0.04,
        width: 0.008,
        height: 0.92,
      },
      {
        id: 'p1',
        kind: 'blank-plane',
        relation: 'on-plate',
        x: 0.04,
        y: 0.04,
        width: 0.96,
        height: 0.92,
      },
      {
        id: 'p2',
        kind: 'rect',
        relation: 'background-depth',
        x: 0.035,
        y: 0.04,
        width: 0.02,
        height: 0.92,
      },
    ],
    in: {
      durationMs: 700,
      tracks: [
        {
          target: 'p1',
          property: 'rotateYdeg',
          keyframes: [
            {
              atMs: 0,
              value: -58,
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
          target: 'p2',
          property: 'opacity',
          keyframes: [
            {
              atMs: 0,
              value: 0.4,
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
          target: 'p0',
          property: 'scaleY',
          keyframes: [
            {
              atMs: 0,
              value: 0,
            },
            {
              atMs: 200,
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
          keyframes: [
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
          keyframes: [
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
          property: 'scaleX',
          keyframes: [
            {
              atMs: 100,
              value: 1,
            },
            {
              atMs: 320,
              value: 0.04,
            },
            {
              atMs: 420,
              value: 0,
            },
          ],
        },
        {
          target: 'p0',
          property: 'opacity',
          keyframes: [
            {
              atMs: 240,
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
          keyframes: [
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
          keyframes: [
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
          target: 'shared.edge',
          property: 'boundsMorph',
          keyframes: [
            {
              atMs: 0,
              value: 0,
            },
            {
              atMs: 300,
              value: 1,
            },
            {
              atMs: 600,
              value: 1,
            },
          ],
        },
        {
          target: 'to.p1',
          property: 'rotateYdeg',
          keyframes: [
            {
              atMs: 0,
              value: -30,
            },
            {
              atMs: 320,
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
          keyframes: [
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
          keyframes: [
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
          property: 'highlightProgress',
          keyframes: [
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
          keyframes: [
            {
              atMs: 0,
              value: 0.8,
            },
            {
              atMs: 6000,
              value: 1,
            },
            {
              atMs: 12000,
              value: 0.8,
            },
          ],
        },
      ],
      continuous: true,
    },
    calm: {
      handover: 'crossfade',
      handoverMs: 250,
      inMs: 250,
      outMs: 180,
      maxOrnamentOpacity: 0.1,
      loopPeriodMs: 24000,
      wordTracks: [],
    },
    reduced: {
      construct: false,
      loop: false,
      handover: 'cut',
    },
    text: {
      readableByMs: 560,
      maxTravelPx1080: 24,
    },
  },
  'sidebar-glint': {
    id: 'sidebar-glint',
    reviewId: 'LT-R29-sidebar-glint',
    name: 'Offset rule',
    sourceSha256: '2aab59251f899c1df63204ae9d3fbbd318d36fffc76befe65bee23830b42e269',
    parts: [
      {
        id: 'p0',
        kind: 'line',
        relation: 'left-edge',
        x: 0.04,
        y: 0.22,
        width: 0.008,
        height: 0.7,
      },
      {
        id: 'p1',
        kind: 'rect',
        relation: 'top-edge',
        x: 0.01,
        y: 0.12,
        width: 0.12,
        height: 0.04,
      },
      {
        id: 'p2',
        kind: 'line',
        relation: 'cross-axis',
        x: 0.04,
        y: 0.2,
        width: 0.18,
        height: 0.008,
      },
    ],
    in: {
      durationMs: 700,
      tracks: [
        {
          target: 'p0',
          property: 'scaleY',
          keyframes: [
            {
              atMs: 0,
              value: 0,
            },
            {
              atMs: 240,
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
          property: 'translateYpx',
          keyframes: [
            {
              atMs: 100,
              value: -20,
            },
            {
              atMs: 340,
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
          property: 'scaleX',
          keyframes: [
            {
              atMs: 260,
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
          keyframes: [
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
          keyframes: [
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
          property: 'scaleX',
          keyframes: [
            {
              atMs: 0,
              value: 1,
            },
            {
              atMs: 220,
              value: 0,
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
          keyframes: [
            {
              atMs: 80,
              value: 1,
            },
            {
              atMs: 320,
              value: 0,
            },
          ],
        },
        {
          target: 'p0',
          property: 'opacity',
          keyframes: [
            {
              atMs: 160,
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
          keyframes: [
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
          keyframes: [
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
          target: 'shared.cap',
          property: 'boundsMorph',
          keyframes: [
            {
              atMs: 0,
              value: 0,
            },
            {
              atMs: 200,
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
          property: 'heightMorph',
          keyframes: [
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
          target: 'to.p2',
          property: 'scaleX',
          keyframes: [
            {
              atMs: 200,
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
          keyframes: [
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
          keyframes: [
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
          target: 'contour',
          property: 'pathProgress',
          keyframes: [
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
          target: 'contour',
          property: 'pointOpacity',
          keyframes: [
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
      continuous: true,
    },
    calm: {
      handover: 'crossfade',
      handoverMs: 250,
      inMs: 250,
      outMs: 180,
      maxOrnamentOpacity: 0.1,
      loopPeriodMs: 24000,
      wordTracks: [],
    },
    reduced: {
      construct: false,
      loop: false,
      handover: 'cut',
    },
    text: {
      readableByMs: 560,
      maxTravelPx1080: 24,
    },
  },
};
