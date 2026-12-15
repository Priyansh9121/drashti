import {
  buildLifecycleSnapshot,
  clamp01,
  dashOpacity,
  lerp,
  type LifecycleOps,
  type LifecyclePhase,
  type LifecycleSpec,
} from './lower-third-lifecycle-core-29';

/** LT-ANIMATION-LIFECYCLES-29.json, item ribbon-left (sha256 d250226b…). */
export const RIBBON_LEFT_LIFECYCLE: LifecycleSpec = {
  id: 'ribbon-left',
  outMs: 420,
  takeoverMs: 600,
  loopMs: 12000,
  out: {
    target: 'panel+accent',
    op: 'tailCurlToStrip',
    keys: [
      [0, 0],
      [189, 0.65],
      [420, 1],
    ],
  },
  takeover: {
    target: 'shared.seam+to.panel',
    op: 'surfaceExchange',
    keys: [
      [0, 0],
      [270, 0.7],
      [600, 1],
    ],
  },
  loop: {
    target: 'accent',
    op: 'ribbonEdgeHighlight',
    keys: [
      [0, 0],
      [6000, 1],
      [12000, 0],
    ],
  },
};
/** The out track's 0.65 keyframe (189 ms) ends the curl; the remaining strip disappears over the rest. */
export const RIBBON_CURL_END = 0.65;
/** NOT AUTHORED: width of the "short edge strip" the tail curls into (px). Owner look decides. */
export const RIBBON_STRIP_PX = 12;
/** NOT AUTHORED: length of the travelling edge highlight (fraction of the ribbon edge). */
export const RIBBON_DASH_LENGTH = 0.1;
export interface RibbonGeometry {
  panelWidth: number;
}

const ops: LifecycleOps<RibbonGeometry> = {
  // tailCurlToStrip: the free (right) tail curls back towards the fixed left edge until only a short edge strip
  // remains (panel scaleX about the left edge); the strip is the last thing to disappear.
  out: (value, _t, g) => {
    const curl = clamp01(value / RIBBON_CURL_END);
    const strip = 1 - clamp01((value - RIBBON_CURL_END) / (1 - RIBBON_CURL_END));
    return {
      parts: {
        panel: { sx: lerp(1, Math.min(1, RIBBON_STRIP_PX / g.panelWidth), curl), org: '0% 50%', op: strip },
        accent: { op: strip, kind: 'line' },
      },
      dashes: [],
      metrics: { curl, stripOpacity: strip, stripWidth: lerp(g.panelWidth, RIBBON_STRIP_PX, curl) },
    };
  },
  // surfaceExchange: one seam travels left to right across the plate; left of it the new plate surface is
  // visible, right of it the old one, so the visible surface is handed over without either moving.
  takeover: (value) => {
    const seam = clamp01(value);
    return {
      parts: {
        panel: { cl: `inset(0 0 0 ${(100 * seam).toFixed(3)}%)`, op: 1 },
        toPanel: { cl: `inset(0 ${(100 * (1 - seam)).toFixed(3)}% 0 0)`, op: 1 },
      },
      dashes: [],
      metrics: { seam },
    };
  },
  // ribbonEdgeHighlight: a short dim highlight advances along the unrolled ribbon's edge and returns.
  loop: (value) => {
    const half = RIBBON_DASH_LENGTH / 2;
    const at = lerp(half, 1 - half, value);
    return {
      parts: {},
      dashes: [{ part: 'accent', from: at - half, to: at + half, opacity: dashOpacity(value) }],
      metrics: { at },
    };
  },
};
export const ribbonLeftSnapshot = (phase: LifecyclePhase, tMs: number, geometry: RibbonGeometry) =>
  buildLifecycleSnapshot(RIBBON_LEFT_LIFECYCLE, ops, phase, tMs, geometry);
