import { createElement, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { buildAuthored30, type Piece30 } from './authored-geometry-30';
import {
  fallbackNameChangeClock30,
  lowerThirdDesign30,
  lowerThirdFrame30,
  type LowerThirdPhase30,
} from '../../../shared/lower-third-clock-30';
import './lt30-keyframes.css';

const escapeText = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
const nameRecord = (lines: readonly string[], includeThirdInRole = false) => ({
  n: escapeText(lines[0] ?? ''),
  r: escapeText((includeThirdInRole ? [lines[1], lines[2]] : [lines[1]]).filter(Boolean).join('\n')),
  s: escapeText(lines[2] ?? ''),
  i: escapeText(
    (lines[0] ?? '')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map(
        (word) => [...new Intl.Segmenter('gu', { granularity: 'grapheme' }).segment(word)][0]?.segment ?? '',
      )
      .join(''),
  ),
});
/** Trusted draft markup becomes an allowlisted React tree. User data remains text nodes. */
function markupTree(markup: string): ReactNode {
  const doc = new DOMParser().parseFromString(markup, 'text/html');
  const visit = (node: Node, key: number): ReactNode => {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent;
    if (!(node instanceof Element)) return null;
    const tag = node.localName;
    if (!['div', 'span', 'svg', 'path', 'circle', 'ellipse', 'rect', 'g', 'line', 'polygon'].includes(tag))
      return null;
    const css = node.getAttribute('style') ?? '';
    const attrs: Record<string, unknown> = {
      key,
      ref: (el: HTMLElement | SVGElement | null) => {
        if (el) el.style.cssText = `box-sizing:border-box;${css}`;
      },
    };
    const allowed = new Set([
      'viewBox',
      'd',
      'fill',
      'stroke',
      'stroke-width',
      'stroke-linecap',
      'stroke-linejoin',
      'opacity',
      'cx',
      'cy',
      'r',
      'x',
      'y',
      'rx',
      'ry',
      'width',
      'height',
      'transform',
      'points',
    ]);
    for (const attr of node.attributes)
      if (allowed.has(attr.name))
        attrs[attr.name.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())] = attr.value;
    return createElement(tag, attrs, [...node.childNodes].map(visit));
  };
  return [...doc.body.childNodes].map(visit);
}
function CssBox({ css, children }: { css: string; children?: ReactNode }) {
  return (
    <div
      ref={(el) => {
        if (el) el.style.cssText = `box-sizing:border-box;${css}`;
      }}
    >
      {children}
    </div>
  );
}
export function AuthoredLowerThird30({
  id,
  lines,
  previousLines,
  phase,
  elapsedMs,
  reducedMotion = false,
  onPainter,
  userLogo,
}: {
  id: string;
  lines: readonly string[];
  previousLines?: readonly string[];
  phase: LowerThirdPhase30;
  elapsedMs: number;
  reducedMotion?: boolean;
  userLogo?: ReactNode;
  onPainter?: (paint: ((elapsed: number) => void) | null, idle?: boolean) => void;
}) {
  const [fallbackSecond, setFallbackSecond] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const animations = useRef<{ animation: Animation; loops: boolean; endTime: number }[]>([]);
  const units = new Intl.Segmenter('gu', { granularity: 'grapheme' });
  const neededSlots = Math.max(
    ...[lines[0] ?? '', previousLines?.[0] ?? ''].map((text) => [...units.segment(text)].length),
  );
  const [nameSlots, setNameSlots] = useState(neededSlots);
  if (neededSlots > nameSlots) setNameSlots(neededSlots);
  const design = lowerThirdDesign30(id);
  const frame = design ? lowerThirdFrame30(design, phase, elapsedMs, reducedMotion) : null;
  const geometryPhase = frame?.phase;
  const fallbackAtRender =
    fallbackSecond || (design ? fallbackNameChangeClock30(design, elapsedMs).second : false);
  const pieces = useMemo(() => {
    if (!design || !geometryPhase) return [];
    const changing = geometryPhase === 'next';
    const fallback = changing && !design.nextMs;
    const generate = (includeThird: boolean): Piece30[] => {
      const lib = buildAuthored30({ acc: 'own', met: 'own', nameSlots }, [
        nameRecord(
          changing && (!fallback || !fallbackAtRender) ? (previousLines ?? lines) : lines,
          includeThird,
        ),
        nameRecord(lines, includeThird),
      ]);
      for (const [list, draw] of [
        [lib.more, lib.draw],
        [lib.fresh, lib.draw3],
        [lib.odd, lib.draw3],
      ] as const) {
        const found = list.find((entry) => entry[0] === id);
        if (found) return draw(true, found[3], { ph: geometryPhase, cur: 0, t: 0 });
      }
      for (const tier of ['std', 'pro', 'max']) {
        const found = (geometryPhase === 'rest' ? lib.off : lib.on)[tier]?.find((entry) => entry[0] === id);
        if (found) return found[3];
      }
      return [];
    };
    const result = generate(false);
    const third = escapeText(lines[2] ?? '');
    return third && !JSON.stringify(result).includes(third) ? generate(true) : result;
  }, [design, id, lines, previousLines, geometryPhase, fallbackAtRender, nameSlots]);
  const paint = (elapsed: number) => {
    if (!root.current || !design) return;
    const clock = lowerThirdFrame30(design, phase, elapsed, reducedMotion);
    for (const { animation, loops, endTime } of animations.current) {
      animation.pause();
      const fallback = phase === 'next' && !design.nextMs;
      animation.currentTime =
        phase === 'rest'
          ? loops
            ? Math.max(0, elapsed)
            : endTime
          : phase === 'out' && !design.outMs
            ? design.inMs - clock.timeMs
            : fallback
              ? fallbackNameChangeClock30(design, elapsed).animationTimeMs
              : clock.timeMs;
    }
  };
  useLayoutEffect(() => {
    if (root.current)
      for (const leaf of root.current.querySelectorAll<HTMLElement>('div, span')) {
        if (
          (leaf.children.length && ![...leaf.children].every((child) => child.tagName === 'SPAN')) ||
          !leaf.textContent.trim()
        )
          continue;
        leaf.style.whiteSpace = 'pre';
        const available = leaf.clientWidth > 0 ? leaf.clientWidth : (leaf.parentElement?.clientWidth ?? 0);
        const parentHeight = leaf.parentElement?.clientHeight ?? 0;
        const widthRatio = available > 0 ? available / Math.max(1, leaf.scrollWidth) : 1;
        const heightRatio = parentHeight > 0 ? parentHeight / Math.max(1, leaf.scrollHeight) : 1;
        const ratio = Math.min(1, widthRatio, heightRatio);
        if (ratio < 1) {
          const size = parseFloat(getComputedStyle(leaf).fontSize);
          leaf.style.fontSize = `${size * ratio}px`;
        }
      }
    // Discover once per geometry commit; ticks never walk the scene. Finite rest effects settle at their end.
    animations.current = (root.current?.getAnimations({ subtree: true }) ?? [])
      .filter(
        (animation) =>
          !(
            animation.effect instanceof KeyframeEffect &&
            animation.effect.target instanceof Element &&
            animation.effect.target.closest('[data-lt30-user-logo]')
          ),
      )
      .map((animation) => {
        const endTime = animation.effect?.getComputedTiming().endTime;
        return {
          animation,
          loops: animation.effect?.getTiming().iterations === Infinity,
          endTime: typeof endTime === 'number' && Number.isFinite(endTime) ? endTime : 0,
        };
      });
    const idle = animations.current.some((handle) => handle.loops);
    onPainter?.((elapsed) => {
      const second =
        phase === 'next' &&
        design !== undefined &&
        !design.nextMs &&
        fallbackNameChangeClock30(design, elapsed).second;
      if (second !== fallbackSecond) setFallbackSecond(second);
      paint(elapsed);
    }, idle);
    paint(elapsedMs);
    return () => onPainter?.(null);
  });
  const renderFace = (face: Piece30['faces'][number], key: number) => (
    <CssBox
      key={key}
      css={`
        position: absolute;
        transform-style: preserve-3d;
        ${face.f}
      `}
    >
      {face.words.length ? (
        <CssBox css={face.i}>
          {face.words.map((word, i) => (
            <span
              key={i}
              ref={(el) => {
                if (el) el.style.cssText = `display:inline-block;white-space:pre;${word.s}`;
              }}
            >
              {markupTree(word.t)}
            </span>
          ))}
        </CssBox>
      ) : null}
      {face.t && <CssBox css={face.i}>{markupTree(face.t)}</CssBox>}
      {face.t2 && <CssBox css={face.i2}>{markupTree(face.t2)}</CssBox>}
    </CssBox>
  );
  return (
    <div ref={root} data-lt30={id} style={{ position: 'absolute', inset: 0, containerType: 'inline-size' }}>
      {userLogo && (
        <div
          data-lt30-user-logo
          style={{
            position: 'absolute',
            right: '5cqw',
            bottom: '5cqw',
            width: '8cqw',
            height: '8cqw',
            zIndex: 100,
          }}
        >
          {userLogo}
        </div>
      )}
      {pieces.map((piece, key) => (
        <CssBox
          key={key}
          css={`
            position: absolute;
            inset: 0;
            ${piece.o}
          `}
        >
          <CssBox
            css={`
              position: absolute;
              ${piece.r}
            `}
          >
            {piece.faces.map(renderFace)}
          </CssBox>
        </CssBox>
      ))}
    </div>
  );
}
