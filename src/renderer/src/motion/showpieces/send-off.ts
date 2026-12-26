import { useLayoutEffect, useRef } from 'react';
import { consolePress31 } from '../../ui/buttons/use-console-motion';
import { layer31, play31 } from '../answers/answers';
import { CONSOLE_LINEAR30 } from '../console/console-motion';
import './send-off.css';
import { flourish31 } from './showpiece';

/*
 * What was sent flies off (alpha.31; the owner's recording of 25 Dec, "Send mail"): a small paper plane leaves the key
 * along a short dotted arc and lands on what was sent, in the chat or where the window says that it is up. Sent, and only
 * then: one that was refused turns back on its way and comes home. Nothing waits for it, and with anything live it stays.
 */

interface Place {
  x: number;
  y: number;
}
export const PLANE = { away: 560, home: 420, steps: 24 } as const;
/** How far of its way one that is refused gets. */
const TURNS = 0.42;
/** How far off what was sent it is gone. */
const OFF = 5;

const lineOf = (from: Place, over: Place, to: Place, t: number): Place => ({
  x: (1 - t) ** 2 * from.x + 2 * t * (1 - t) * over.x + t ** 2 * to.x,
  y: (1 - t) ** 2 * from.y + 2 * t * (1 - t) * over.y + t ** 2 * to.y,
});
/** The arc from one place to the other: over the higher of the two, and to the side where one is above the other. */
export function arcOf(from: Place, to: Place): Place {
  const far = Math.hypot(to.x - from.x, to.y - from.y);
  const level = Math.abs(to.x - from.x) / (far || 1);
  return {
    x: (from.x + to.x) / 2 - (1 - level) * far * 0.45 * (to.x > from.x ? -1 : 1),
    y:
      Math.min(from.y, to.y) + (1 - level) * Math.abs(from.y - to.y) * 0.4 - level * Math.max(16, far * 0.34),
  };
}

/** The plane's whole way: up from its key and down on the other side, its nose along the line. */
export function planeFrames(from: Place, to: Place, sent: boolean): Keyframe[] {
  const over = arcOf(from, to);
  return Array.from({ length: PLANE.steps + 1 }, (_, i) => {
    const t = i / PLANE.steps;
    // Away: slowly out of the key, then off. Refused: as far as it gets and back, its nose still forward.
    const way = sent ? t * t * (3 - 2 * t) : TURNS * Math.sin(Math.PI * t);
    const at = lineOf(from, over, to, way);
    const next = lineOf(from, over, to, way + 0.01);
    const nose = (Math.atan2(next.y - at.y, next.x - at.x) * 180) / Math.PI;
    const size = sent ? 1 - 0.35 * Math.max(0, way - 0.7) * (1 / 0.3) : 1;
    return {
      offset: t,
      transform: `translate(${at.x.toFixed(2)}px, ${at.y.toFixed(2)}px) rotate(${nose.toFixed(1)}deg) scale(${size.toFixed(3)})`,
      opacity: Math.min(1, t * 8, sent ? (1 - t) * 6 : (1 - t) * 8),
    };
  });
}

const draw = (
  doc: Document,
  name: string,
  says: Record<string, string>,
  ...inside: Element[]
): SVGElement => {
  const part = doc.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [key, value] of Object.entries(says)) part.setAttribute(key, value);
  part.append(...inside);
  return part;
};
let nth = 0;
/** The place just off a part that is nearest: a plane is gone at its edge, before it is over its words. */
export function nearestOn(box: DOMRectReadOnly, { x, y }: Place): Place {
  const aside = Math.min(14, box.width / 2);
  return {
    x: Math.max(box.left + aside, Math.min(x, box.right - aside)),
    y: Math.max(box.top - OFF, Math.min(y, box.bottom + OFF)),
  };
}

/** From a key to what was sent, or a little way up and to the side where that is out of sight; `dots` behind it. */
export function flyPlane(key: Element, lands: Element | null, sent = true, dots = true): void {
  const doc = key.ownerDocument;
  const box = (key.querySelector('svg') ?? key).getBoundingClientRect();
  const from = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  const wide = doc.documentElement.clientWidth;
  const to = lands
    ? nearestOn(lands.getBoundingClientRect(), from)
    : { x: from.x + (from.x + 90 > wide ? -76 : 76), y: from.y - 34 };
  const over = arcOf(from, to);
  const layer = layer31('plane', key);
  const d = `M${[from.x, from.y].join(' ')}Q${[over.x, over.y, to.x, to.y].join(' ')}`;
  const id = `plane-line-${String(++nth)}`;
  // The dots are the line seen through one that is drawn along it.
  const through = draw(doc, 'path', { d }) as SVGPathElement;
  const plane = draw(
    doc,
    'svg',
    { viewBox: '-9 -9 18 18' },
    draw(doc, 'path', { d: 'M9 0L-8 -7L-4.5 0Z' }),
    draw(doc, 'path', { d: 'M9 0L-4.5 0L-8 7Z', 'data-shade': '' }),
  );
  // No larger than the line: a mask is painted apart.
  const [xs, ys] = [
    [from.x, over.x, to.x],
    [from.y, over.y, to.y],
  ];
  const [x, y] = [Math.min(...xs) - 4, Math.min(...ys) - 4];
  const [width, height] = [Math.max(...xs) + 4 - x, Math.max(...ys) + 4 - y].map(String) as [string, string];
  const line = draw(
    doc,
    'svg',
    { viewBox: [x, y, width, height].join(' '), width, height },
    draw(
      doc,
      'mask',
      { id, maskUnits: 'userSpaceOnUse', x: String(x), y: String(y), width, height },
      through,
    ),
    draw(doc, 'path', { d, mask: `url(#${id})` }),
  );
  line.style.translate = `${String(x)}px ${String(y)}px`;
  if (dots) layer.append(line);
  layer.append(plane);
  doc.body.append(layer);
  key.setAttribute('data-plane-out', '');
  const options = {
    duration: sent ? PLANE.away : PLANE.home,
    easing: CONSOLE_LINEAR30,
    fill: 'both' as const,
  };
  // They come behind the plane, and go again from the key on.
  if (dots) {
    const long = Math.ceil(through.getTotalLength());
    const strokeDasharray = `${String(long)} ${String(long)}`;
    const seen = [long, sent ? -0.1 * long : long * (1 - TURNS), sent ? -long : long];
    play31(
      through,
      seen.map((by) => ({ strokeDasharray, strokeDashoffset: String(by) })),
      options,
    );
  }
  play31(plane, planeFrames(from, to, sent), options, () => {
    layer.remove();
    key.removeAttribute('data-plane-out');
  });
}

/** A press on a control that puts something up is this long ago at most, or it is no longer what put it there. */
export const ITS_PRESS_MS = 1500;
/**
 * A message for the hall or the stage is up first; then a plane goes from what was pressed to the badge that says so
 * (`data-lands`). What it returns is called as it is pressed. With anything live already nothing flies, and the control
 * itself never moves.
 */
export function useFliesUp(up: boolean): () => void {
  const pressed = useRef<{ key: Element; at: number } | null>(null);
  useLayoutEffect(() => {
    const from = pressed.current;
    pressed.current = null;
    const lands = from?.key.closest('li, section')?.querySelector('[data-lands]');
    // Its way is over the message's own words: the plane alone, no dots on them.
    if (up && from && lands && performance.now() - from.at < ITS_PRESS_MS)
      flyPlane(from.key, lands, true, false);
  }, [up]);
  return () => {
    const key = flourish31() ? consolePress31()?.on.closest('button') : null;
    pressed.current = key ? { key, at: performance.now() } : null;
  };
}
