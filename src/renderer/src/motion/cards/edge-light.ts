import { end31, layer31, play31 } from '../answers/answers';
import { CONSOLE_LINEAR30, CONSOLE_MOTION30 } from '../console/console-motion';
import { share31 } from '../showpieces/cut';
import './edge-light.css';

/*
 * A light that goes once round the edge of a thing (alpha.31, the owner's twenty, the thirteenth): a search box given the
 * hand (search-light.ts), a screen that came on (screens/screen-light.ts). It is the light that already runs along the edge of
 * a card pointed at (console-pointer-bindings.ts): a disc under a frame two pixels wide, so that only its place changes.
 * Behind it the edge itself is drawn, and stays.
 *
 * All of it is paint on a layer over the page that takes no press and is read by nobody. The layer hangs on the thing it
 * goes round (an anchor), so it goes with it where the page scrolls.
 */
export const EDGE31 = {
  once: 700,
  /** How wide the edge is, how far the light glows past it, and the disc's own size. */
  wide: 2,
  glow: 9,
  disc: 130,
  /** The light comes and goes in these shares of its way. */
  comes: 0.06,
  goes: 0.84,
  /** How strongly the thing itself is lit, and from which share of the way. */
  lit: 0.22,
  home: 0.7,
} as const;
/** Off gently, evenly round, and slower home. */
const ROUND31 = 'cubic-bezier(0.4, 0, 0.3, 1)';
/** Each has a name of its own to hang on: two at once never take each other's thing. */
let hung = 0;

/** The light's own part, on a card or on a layer: a frame, and the disc under it. */
export function edgeSpan31(doc: Document): HTMLSpanElement {
  const edge = doc.createElement('span');
  edge.setAttribute('data-card-edge31', '');
  edge.setAttribute('aria-hidden', 'true');
  edge.inert = true;
  edge.append(doc.createElement('i'));
  return edge;
}
export const discAt31 = (x: number, y: number, disc: number): string =>
  `translate(${String(x - disc / 2)}px, ${String(y - disc / 2)}px)`;

export interface Corner31 {
  readonly x: number;
  readonly y: number;
  /** How much of the way round is behind it. */
  readonly at: number;
}
/** Once round a box, the way a clock goes, from a point on its top edge back to it. Even all the way: at a corner no wait. */
export function round31(width: number, height: number, from = 0): Corner31[] {
  const start = Math.max(0, Math.min(width, from));
  const stops = [
    [start, 0],
    [width, 0],
    [width, height],
    [0, height],
    [0, 0],
    [start, 0],
  ] as const;
  const whole = 2 * (width + height);
  let gone = 0;
  let [lastX, lastY]: readonly [number, number] = stops[0];
  return stops.map(([x, y]) => {
    gone += Math.abs(x - lastX) + Math.abs(y - lastY);
    [lastX, lastY] = [x, y];
    return { x, y, at: whole === 0 ? 0 : gone / whole };
  });
}
export const lightFrames31 = (way: readonly Corner31[], disc: number, out = 0): Keyframe[] =>
  way.map(({ x, y, at }) => ({ offset: at, transform: discAt31(x + out, y + out, disc) }));
/** The edge as far as the light has come: a cut from the middle that opens like a clock's hand going round. */
export function drawnFrames31(way: readonly Corner31[], width: number, height: number): Keyframe[] {
  const point = (x: number, y: number) => `${share31(x, width)} ${share31(y, height)}`;
  const middle = point(width / 2, height / 2);
  return way.map(({ at }, i) => {
    const seen = way.map((_, j) => way[Math.min(i, j)]).map((stop) => (stop ? point(stop.x, stop.y) : ''));
    return { offset: at, clipPath: `polygon(${[middle, ...seen].join(', ')})` };
  });
}

export interface RunEdge31 {
  /** How far outside its box the edge stands, and how round its corners are there. */
  readonly out: number;
  readonly round: string;
  /** Where on its top edge the light sets off, from its left. */
  readonly from?: number;
  /** The colour of the edge the light leaves behind it: its own metal, if not said. */
  readonly edge?: string;
  readonly disc?: number;
  readonly ms?: number;
  /** The thing itself is lit as the light comes home, and that and the edge fade: nothing of it stays. */
  readonly lights?: boolean;
}

/** Sends the light round it once. `done` runs when it is over, however it ends. Returns what ends it now. */
export function runEdge31(node: HTMLElement, run: RunEdge31, done?: () => void): () => void {
  const doc = node.ownerDocument;
  const width = node.offsetWidth + 2 * run.out;
  const height = node.offsetHeight + 2 * run.out;
  const disc = run.disc ?? EDGE31.disc;
  const ms = run.ms ?? EDGE31.once;
  const layer = layer31('edge-light', node);
  const anchor = `--edge-light31-${String(++hung)}`;
  const before = node.style.getPropertyValue('anchor-name');
  node.style.setProperty('anchor-name', anchor);
  Object.assign(layer.style, {
    left: `calc(anchor(left) - ${String(run.out)}px)`,
    top: `calc(anchor(top) - ${String(run.out)}px)`,
    width: `${String(width)}px`,
    height: `${String(height)}px`,
    borderRadius: run.round,
  });
  layer.style.setProperty('position-anchor', anchor);
  if (run.edge) layer.style.setProperty('--edge31', run.edge);
  layer.style.setProperty('--disc31', `${String(disc)}px`);
  const glow = edgeSpan31(doc);
  glow.dataset['edgeGlow31'] = '';
  const drawn = doc.createElement('span');
  drawn.dataset['edgeDrawn31'] = '';
  const light = edgeSpan31(doc);
  const wash = doc.createElement('span');
  wash.dataset['edgeWash31'] = '';
  layer.append(...(run.lights ? [wash] : []), glow, drawn, light);
  doc.body.append(layer);

  const way = round31(width, height, run.from);
  const plan = { duration: ms, easing: ROUND31, fill: 'both' as const };
  const seen = { ...plan, easing: CONSOLE_LINEAR30 };
  const comesAndGoes = [
    { opacity: 0 },
    { opacity: 1, offset: EDGE31.comes },
    { opacity: 1, offset: EDGE31.goes },
    { opacity: 0 },
  ];
  const parts = [glow, light].flatMap((frame) => {
    const at = frame.firstElementChild;
    const out = frame === glow ? EDGE31.glow : 0;
    return [
      play31(frame, comesAndGoes, seen),
      ...(at ? [play31(at, lightFrames31(way, disc, out), plan)] : []),
    ];
  });
  const after = run.lights ? CONSOLE_MOTION30.ring : 0;
  if (run.lights) {
    parts.push(
      play31(wash, [{ opacity: 0 }, { opacity: EDGE31.lit, offset: 0.4 }, { opacity: 0 }], {
        ...seen,
        delay: ms * EDGE31.home,
        duration: ms * (1 - EDGE31.home) + after,
      }),
    );
    parts.push(play31(drawn, drawnFrames31(way, width, height), plan));
  }
  // The last to end: the edge as it is drawn, or as it fades.
  const [frames, last] = run.lights
    ? [[{ opacity: 1 }, { opacity: 0 }], { ...seen, delay: ms, duration: after, fill: 'forwards' as const }]
    : [drawnFrames31(way, width, height), plan];
  const goes = play31(drawn, frames, last, () => {
    for (const part of parts) end31(part);
    layer.remove();
    if (before) node.style.setProperty('anchor-name', before);
    else node.style.removeProperty('anchor-name');
    done?.();
  });
  return () => {
    end31(goes);
  };
}
