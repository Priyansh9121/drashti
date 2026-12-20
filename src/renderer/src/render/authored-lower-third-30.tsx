import { columnFitScale30 } from '../../../shared/lower-third-column-fit-30';
import { parseAuthoredMarkup30, type AuthoredMarkup30 } from '../../../shared/authored-markup-30';
import { controls30, recolour30 } from '../../../shared/lower-third-controls-30';
import { DEFAULT_LOWER_THIRD_LOOK, type LowerThirdLook } from '../../../shared/lower-thirds';
import { fontFamilyFor } from './fonts';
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
function markupTree(markup: string, look: LowerThirdLook): ReactNode {
  const visit = (node: AuthoredMarkup30, key: number): ReactNode => {
    if (typeof node === 'string') return node;
    const tag = node.tag;
    if (!['div', 'span', 'svg', 'path', 'circle', 'ellipse', 'rect', 'g', 'line', 'polygon'].includes(tag))
      return null;
    const css = recolour30(node.attributes['style'] ?? '', look);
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
    for (const [name, value] of Object.entries(node.attributes))
      if (allowed.has(name))
        attrs[name.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())] =
          look.designColours === false && ['fill', 'stroke'].includes(name) && /^(#|rgb)/.test(value)
            ? (look.accent ?? look.band)
            : value;
    return createElement(tag, attrs, node.children.map(visit));
  };
  return parseAuthoredMarkup30(markup).map(visit);
}
function CssBox({ css, children, face }: { css: string; children?: ReactNode; face?: boolean }) {
  return (
    <div
      data-lt30-face={face ? '' : undefined}
      className={face ? 'fc' : undefined}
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
  layerId,
  viewPhase,
  look = DEFAULT_LOWER_THIRD_LOOK,
}: {
  id: string;
  lines: readonly string[];
  previousLines?: readonly string[];
  phase: LowerThirdPhase30;
  elapsedMs: number;
  reducedMotion?: boolean;
  userLogo?: ReactNode;
  layerId?: string;
  viewPhase?: 'in' | 'still' | 'out';
  look?: LowerThirdLook;
  onPainter?: (paint: ((elapsed: number) => void) | null, idle?: boolean) => void;
}) {
  const [fallbackSecond, setFallbackSecond] = useState(false);
  const [wallClock, setWallClock] = useState(() => Date.now());
  const hasClock = id === 'PR-09' || id === 'MX-08' || id === 'MX-09';
  useLayoutEffect(() => {
    if (!hasClock) return;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const now = Date.now();
      setWallClock(now);
      timer = setTimeout(tick, 60_000 - (now % 60_000) + 1);
    };
    tick();
    return () => clearTimeout(timer);
  }, [hasClock, id]);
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
      const lib = buildAuthored30({ acc: 'own', met: 'own', nameSlots, now: wallClock }, [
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
  }, [design, id, lines, previousLines, geometryPhase, fallbackAtRender, nameSlots, wallClock]);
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
        if (leaf.closest('[data-lt-reading-plane]')) continue;
        if (
          (leaf.children.length && ![...leaf.children].every((child) => child.tagName === 'SPAN')) ||
          !leaf.textContent.trim()
        )
          continue;
        leaf.style.whiteSpace = 'pre';
        if (look.designTypography === false) {
          leaf.style.fontFamily = fontFamilyFor(look.font, 'en');
          leaf.style.fontWeight = String(look.weight);
        }
        if (leaf.style.fontSize && look.size !== DEFAULT_LOWER_THIRD_LOOK.size)
          leaf.style.fontSize = `${parseFloat(getComputedStyle(leaf).fontSize) * controls30(look).scale}px`;
        if (look.align !== 'left') {
          leaf.style.textAlign = look.align === 'centre' ? 'center' : 'right';
          leaf.style.width = '100%';
        }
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
    if (root.current)
      for (const group of root.current.querySelectorAll<HTMLElement>('div')) {
        if (group.closest('[data-lt-reading-plane]')) continue;
        const style = getComputedStyle(group);
        if (style.display !== 'flex' || style.flexDirection !== 'column' || group.clientHeight <= 0) continue;
        const rows = [...group.children].filter(
          (row): row is HTMLElement => row instanceof HTMLElement && Boolean(row.textContent.trim()),
        );
        if (rows.length < 2) continue;
        const height = group.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
        const rowStyles = rows.map((row) => getComputedStyle(row));
        const margins = rowStyles.map((row) => parseFloat(row.marginTop) + parseFloat(row.marginBottom));
        const ratio = columnFitScale30(
          height,
          rows.map((row) => Math.max(row.offsetHeight, row.scrollHeight)),
          margins,
        );
        if (ratio >= 1) continue;
        rows.forEach((row, index) => {
          const before = rowStyles[index];
          if (!before) return;
          row.style.fontSize = `${parseFloat(before.fontSize) * ratio}px`;
          row.style.marginTop = `${parseFloat(before.marginTop) * ratio}px`;
          row.style.marginBottom = `${parseFloat(before.marginBottom) * ratio}px`;
        });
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
      face
      key={key}
      css={`
        position: absolute;
        ${recolour30(face.f, look)}
      `}
    >
      {face.words.length ? (
        <CssBox css={recolour30(face.i, look)}>
          {face.words.map((word, i) => (
            <span
              key={i}
              ref={(el) => {
                if (el) el.style.cssText = `display:inline-block;white-space:pre;${word.s}`;
              }}
            >
              {markupTree(word.t, look)}
            </span>
          ))}
        </CssBox>
      ) : null}
      {face.t && <CssBox css={recolour30(face.i, look)}>{markupTree(face.t, look)}</CssBox>}
      {face.t2 && <CssBox css={recolour30(face.i2, look)}>{markupTree(face.t2, look)}</CssBox>}
    </CssBox>
  );
  const textPieces = pieces.filter(
    (piece) =>
      Number(/width:([-\d.]+)cqw/.exec(piece.r)?.[1] ?? 100) < 95 ||
      piece.faces.some((face) => face.words.length || face.t.replace(/<[^>]*>/g, '').trim()),
  );
  const bounds = textPieces.map((piece) => ({
    left: Number(/left:([-\d.]+)cqw/.exec(piece.r)?.[1] ?? 0),
    width: Number(/width:([-\d.]+)cqw/.exec(piece.r)?.[1] ?? 100),
  }));
  const placement = controls30(
    { ...look, size: DEFAULT_LOWER_THIRD_LOOK.size },
    bounds.length
      ? {
          left: Math.min(...bounds.map((b) => b.left)),
          right: Math.max(...bounds.map((b) => b.left + b.width)),
        }
      : undefined,
  );
  return (
    <div
      ref={root}
      data-lt30={id}
      className="lt30-scene"
      data-lt-style={look.style}
      data-lt-font={look.font}
      data-lt-template-phase={phase === 'next' ? 'takeover' : phase === 'rest' ? 'hold' : phase}
      data-testid="lower-third-layer"
      data-lt-id={layerId ?? id}
      data-lt-phase={viewPhase ?? (phase === 'rest' || phase === 'next' ? 'still' : phase)}
      style={{ position: 'absolute', inset: 0, containerType: 'inline-size' }}
    >
      <div
        data-lt-reading-plane
        role="group"
        aria-label="Lower third"
        style={{
          position: 'absolute',
          width: 1,
          height: 1,
          overflow: 'hidden',
          clipPath: 'inset(50%)',
          whiteSpace: 'nowrap',
        }}
      >
        {lines
          .filter((line) => line.trim())
          .map((line, index) => (
            <div data-lt-line="" key={index}>
              {line}
            </div>
          ))}
      </div>
      <div
        aria-hidden="true"
        data-lt30-placement
        style={{
          position: 'absolute',
          inset: 0,
          transform: `translate(${placement.x}%, ${placement.y}%) scale(1)`,
          transformOrigin: 'left bottom',
        }}
      >
        {userLogo && (
          <div
            data-lt30-user-logo
            data-lt-logo=""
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
    </div>
  );
}
