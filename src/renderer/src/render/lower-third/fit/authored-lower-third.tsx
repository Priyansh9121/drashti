import { fitIntrinsicLowerThird30 } from './lower-third-intrinsic-fit';
import { growAuthoredPlates30, plateGrowthBounds30 } from './lower-third-plate-growth';
import {
  parseAuthoredMarkup30,
  type AuthoredMarkup30,
} from '../../../../../shared/lower-thirds/authored-markup';
import { controls30, recolour30 } from '../../../../../shared/lower-thirds/templates/lower-third-controls';
import {
  DEFAULT_LOWER_THIRD_LOOK,
  type LowerThirdLook,
} from '../../../../../shared/lower-thirds/lower-thirds';
import { wallAhead } from '../../../../../shared/messages-and-timers/wall-clock';
import { fontFamilyFor } from '../../letters/fonts';
import { createElement, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { buildAuthored30, nameUnits30, type Piece30 } from './authored-geometry-30';
import {
  fallbackNameChangeClock30,
  lowerThirdDesign30,
  lowerThirdFrame30,
  type LowerThirdPhase30,
} from '../../../../../shared/lower-thirds/lifecycle/lower-third-clock';
import { engineNow, onClockJump } from '../../timer/clock';
import { ReadingPlane } from '../ReadingPlane';
import { wakeAt } from '../../timer/wake-at';
import { whenStill } from '../../warm-up/when-still';
import '../../transition/lt-keyframes.css';

const escapeText = (s: string) =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
/** A letter that no line has. */
const MARK = '\uFFFF';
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
/** What the lower thirds with a clock show: the time of day (shared/messages-and-timers/wall-clock.ts). */
const timeOfDay = (): number => engineNow() + wallAhead();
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
      'data-lt-fit-viewport',
      'data-lt-fit-group',
      'data-lt-fit-mode',
      'data-lt-fit-plate',
      'data-lt-fit-max',
      'data-lt-fit-width',
      'data-lt-fit-tile',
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
        attrs[
          name.startsWith('data-') ? name : name.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())
        ] =
          look.designColours === false && ['fill', 'stroke'].includes(name) && /^(#|rgb)/.test(value)
            ? (look.accent ?? look.band)
            : value;
    return createElement(tag, attrs, node.children.map(visit));
  };
  return parseAuthoredMarkup30(markup).map(visit);
}
function CssBox({
  css,
  children,
  face,
  fit,
}: {
  css: string;
  children?: ReactNode;
  face?: boolean;
  fit?: Piece30['fit'];
}) {
  return (
    <div
      data-lt30-face={face ? '' : undefined}
      className={face ? 'fc' : undefined}
      data-lt-fit-plate={fit?.key}
      data-lt-fit-width={fit?.width}
      data-lt-fit-max={fit?.max}
      ref={(el) => {
        if (el) el.style.cssText = `box-sizing:border-box;${css}`;
      }}
    >
      {children}
    </div>
  );
}
function piecesOf(lib: ReturnType<typeof buildAuthored30>, id: string, phase: LowerThirdPhase30): Piece30[] {
  for (const [list, draw] of [
    [lib.more, lib.draw],
    [lib.fresh, lib.draw3],
    [lib.odd, lib.draw3],
  ] as const) {
    const found = list.find((entry) => entry[0] === id);
    if (found) return draw(true, found[3], { ph: phase, cur: 0, t: 0 });
  }
  for (const tier of ['std', 'pro', 'max']) {
    const found = (phase === 'rest' ? lib.off : lib.on)[tier]?.find((entry) => entry[0] === id);
    if (found) return found[3];
  }
  return [];
}
/** One of them made ready outside the page, for nobody to see, in two steps: a press between them is not late. */
const aheadSteps30 = () => [
  () => {
    const names = nameRecord(['Placeholder name', 'Placeholder role']);
    buildAuthored30({ acc: 'own', met: 'own', now: timeOfDay() }, [names, names]);
  },
  () => {
    const root = createRoot(document.createElement('div'));
    flushSync(() => {
      root.render(
        <AuthoredLowerThird30
          id="MX-01"
          lines={['Placeholder name', 'Placeholder role']}
          phase="in"
          elapsedMs={0}
        />,
      );
    });
    root.unmount();
  },
];
let aheadAsked30 = false;
/**
 * The first drawing of any of them held a page 17 ms, a slow computer's four times as long, most of it to read the code
 * of this and what it needs: so one is drawn before one is wanted, while the show stands still.
 */
export function authoredAhead30(): void {
  if (aheadAsked30) return;
  aheadAsked30 = true;
  const steps = aheadSteps30();
  whenStill({
    turn() {
      steps.shift()?.();
      return steps.length > 0 ? 'more' : 'none';
    },
  });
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
  const [wallClock, setWallClock] = useState(() => Math.floor(timeOfDay() / 60_000) * 60_000);
  const hasClock = id === 'PR-09' || id === 'MX-08' || id === 'MX-09';
  useLayoutEffect(() => {
    if (!hasClock) return;
    let cancelWake: (() => void) | undefined;
    const tick = () => {
      cancelWake?.();
      const now = timeOfDay();
      setWallClock(Math.floor(now / 60_000) * 60_000);
      cancelWake = wakeAt(Math.floor(now / 60_000) * 60_000 + 60_000, timeOfDay, tick);
    };
    tick();
    const disconnect = onClockJump(tick);
    return () => {
      cancelWake?.();
      disconnect();
    };
  }, [hasClock, id]);
  const [fitState, setFitState] = useState<Record<string, { width: number; attempts: number }>>({});
  const fitWidths = useMemo(
    () => Object.fromEntries(Object.entries(fitState).map(([key, value]) => [key, value.width])),
    [fitState],
  );
  const root = useRef<HTMLDivElement>(null);
  const animations = useRef<{ animation: Animation; loops: boolean; endTime: number }[]>([]);
  const neededSlots = Math.max(
    ...[lines[0] ?? '', previousLines?.[0] ?? ''].map((text) => nameUnits30(text).length),
  );
  const [nameSlots, setNameSlots] = useState(neededSlots);
  const [tileWidths, setTileWidths] = useState<readonly number[]>([]);
  const tileFit = useRef({ key: '', attempts: 0 });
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
    const was = changing && (!fallback || !fallbackAtRender) ? (previousLines ?? lines) : lines;
    const generate = (names: ReturnType<typeof nameRecord>[]): Piece30[] =>
      piecesOf(
        buildAuthored30({ acc: 'own', met: 'own', nameSlots, tileWidths, now: wallClock, fitWidths }, names),
        id,
        geometryPhase,
      );
    // Whether the design has a place for a third line is asked with a mark: the line's own words may stand in another
    // line too, and one without a place goes under the second, the leaving name's as well.
    const placed =
      ![was, lines].some((of) => of[2]) ||
      JSON.stringify(generate([was, lines].map((of) => ({ ...nameRecord(of), s: MARK })))).includes(MARK);
    return generate([was, lines].map((of) => nameRecord(of, !placed)));
  }, [
    design,
    id,
    lines,
    previousLines,
    geometryPhase,
    fallbackAtRender,
    nameSlots,
    tileWidths,
    wallClock,
    fitWidths,
  ]);
  const [sceneGrowth, setSceneGrowth] = useState<Record<string, number>>({});
  const sceneAttempts = useRef<Record<string, number>>({});
  const growth = sceneGrowth[id] ?? 1;
  const grownPieces = useMemo(() => growAuthoredPlates30(pieces, growth), [pieces, growth]);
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
    const element = root.current;
    let cancelled = false;
    let undoFit: (() => void) | undefined;
    const fit = () => {
      if (cancelled || !element) return;
      undoFit?.();
      undoFit = fitIntrinsicLowerThird30(element, {
        fontFamily: look.designTypography === false ? fontFamilyFor(look.font, 'en') : undefined,
        fontWeight: look.weight,
        sizeScale: controls30(look).scale,
        align: look.align,
        names: [lines[0] ?? '', previousLines?.[0] ?? ''].filter(Boolean),
        onTileWidths: (widths) => {
          const key = JSON.stringify([lines[0], previousLines?.[0], root.current?.clientWidth]);
          if (tileFit.current.key !== key) tileFit.current = { key, attempts: 0 };
          if (tileFit.current.attempts >= 3) return false;
          const sum = widths.reduce((total, width) => total + width, 0);
          const scale = Math.min(1, 90 / sum);
          const next = widths.map((width) => width * scale);
          if (
            next.length === tileWidths.length &&
            next.every((width, i) => Math.abs(width - (tileWidths[i] ?? 0)) < 0.01)
          )
            return false;
          setTileWidths(next);
          tileFit.current.attempts++;
          return true;
        },
        onGrowScene: (ratio) => {
          const max = plateGrowthBounds30(pieces).max;
          const attempts = sceneAttempts.current[id] ?? 0;
          const next = attempts >= 3 ? max : Math.min(max, growth * ratio);
          if (next <= growth + 0.001) return false;
          sceneAttempts.current[id] = attempts + 1;
          setSceneGrowth((previous) => ({ ...previous, [id]: next }));
          return true;
        },
        onGrow: (requests, limits) =>
          setFitState((previous) => {
            const next = { ...previous };
            let changed = false;
            for (const [key, width] of Object.entries(requests)) {
              if (!Number.isFinite(width) || width <= 0 || width > 100) continue;
              const old = previous[key];
              // A flex child's available share may converge asymptotically. At most four geometry
              // commits are allowed before using the authored safe maximum and then fitting text.
              const bounded = (old?.attempts ?? 0) >= 3 ? (limits[key] ?? width) : width;
              if (bounded > (old?.width ?? 0) + 0.01) {
                next[key] = { width: bounded, attempts: (old?.attempts ?? 0) + 1 };
                changed = true;
              }
            }
            return changed ? next : previous;
          }),
      });
    };
    fit();
    // Font completion can change Gujarati ink bearings; repeat from the authored baseline, never from fitted type.
    if (element?.ownerDocument.fonts.status !== 'loaded') void element?.ownerDocument.fonts.ready.then(fit);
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
    return () => {
      cancelled = true;
      undoFit?.();
      onPainter?.(null);
    };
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
  const textPieces = grownPieces.filter(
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
      <ReadingPlane lines={lines} />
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
        {grownPieces.map((piece, key) => (
          <CssBox
            key={key}
            css={`
              position: absolute;
              inset: 0;
              ${piece.o}
            `}
          >
            <CssBox
              fit={piece.fit}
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
