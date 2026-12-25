import {
  createContext,
  type ReactNode,
  type RefObject,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
} from 'react';
import type { DeckEffect } from '../../../../shared/decks/deck';
import {
  builtParagraphEffects,
  deckEffectsByTarget,
  deckElementTargets,
  type DeckMotionFrame,
  deckMotionFrame,
  deckParagraphEffects,
  deckParagraphRuns,
  deckTargetBounds,
} from '../../../../shared/decks/deck-motion';
import type { NativeStepTiming } from '../../../../shared/decks/deck-show';
import type { Rect, RenderSlide, SlideElement, TextElement } from '../../../../shared/slides/model';
import { clockHeld, engineFrameNow, engineNow, onClockJump } from '../timer/clock';
import { deckTargetMaskedTwice, paintDeckColour, paintDeckPiece, paintDeckTarget } from './deck-target-paint';
import { wakeAt } from '../timer/wake-at';

interface Target {
  bounds: Rect;
  effects: readonly DeckEffect[];
}

interface Mounted {
  target: Target;
  element: Rect;
  /** The element within it for a second mask (a Shape's Box, Plus or Diamond: deckTargetMaskedTwice), if any. */
  inner: HTMLDivElement | null;
  /** Whether an effect of its colours its words (p:animClr). */
  coloured: boolean;
}

/** One paragraph of a paragraph build: its own entrances and exits, and how much of it shows now and its move. */
interface Paragraph {
  effects: readonly DeckEffect[];
  opacity: number;
  /** Whether an effect of its moves it (a Fly by paragraph): then its box is measured (paragraphBox). */
  moves: boolean;
  /** Its box on the slide, in the slide's own px, as last laid out (NOWHERE until measured). */
  bounds: Rect;
  x: number;
  y: number;
}

interface MotionContext {
  timing: NativeStepTiming;
  targets: ReadonlyMap<string, Target>;
  mounted: RefObject<Map<HTMLDivElement, Mounted>>;
  /** A paragraph build's paragraphs, by shape and then by paragraph (from 0). */
  paragraphs: ReadonlyMap<string, ReadonlyMap<number, Paragraph>>;
  /** Each drawn piece of a built paragraph (a run of its words, its list mark), with its paragraph. */
  pieces: RefObject<Map<HTMLElement, Paragraph>>;
  /** The slide's own width, in its px. */
  width: number;
}

const NOWHERE: Rect = { x: 0, y: 0, width: 0, height: 0 };

const DeckMotionContext = createContext<MotionContext | null>(null);

export function useNativeDeckTiming(): NativeStepTiming | null {
  return useContext(DeckMotionContext)?.timing ?? null;
}

/** The colour each run of words is drawn in, as the screen draws it. */
const drawnColour = (run: HTMLElement) => getComputedStyle(run).color;

function paint(element: HTMLDivElement, mounted: Mounted, frame: DeckMotionFrame): void {
  paintDeckTarget(element.style, frame, mounted.target.bounds, mounted.element, mounted.inner?.style);
  // The words' colour (p:animClr: the owner's Pulse), only on a shape with an effect that colours them.
  if (mounted.coloured)
    paintDeckColour(element.querySelectorAll<HTMLElement>('[data-run]'), frame.color, drawnColour);
}

function paintPiece(node: HTMLElement, paragraph: Paragraph): void {
  paintDeckPiece(node.style, paragraph.opacity, paragraph.x, paragraph.y);
}

/**
 * A moving paragraph's box on the slide (`slide`: the slide's own box on the screen, `width` px wide), in the slide's
 * own px: its lines' boxes where it is a list's (they never move: its pieces do), without their space before and after,
 * else its pieces' own, less the move already drawn on them. PowerPoint's own movie of lect82 (11 Dec 2026): a Fly by
 * paragraph moves the paragraph's box, its top from the slide's bottom edge. Null where nothing is laid out.
 */
function paragraphBox(
  nodes: readonly HTMLElement[],
  paragraph: Paragraph,
  slide: Element | null,
  width: number,
): Rect | null {
  const origin = slide?.getBoundingClientRect();
  if (!origin || !(origin.width > 0) || !(width > 0)) return null;
  const scale = origin.width / width;
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const node of nodes) {
    const line = node.closest<HTMLElement>('[data-line]');
    const box = (line ?? node).getBoundingClientRect();
    if (!(box.width > 0 || box.height > 0)) continue;
    // A list's line: its lines only, without its space before and after (its padding).
    const own = line ? getComputedStyle(line) : null;
    const [above, below] = own
      ? [own.paddingTop, own.paddingBottom].map((px) => (Number.parseFloat(px) || 0) * scale)
      : [0, 0];
    const [dx, dy] = line ? [0, 0] : [paragraph.x * scale, paragraph.y * scale];
    left = Math.min(left, box.left - dx);
    top = Math.min(top, box.top + (above ?? 0) - dy);
    right = Math.max(right, box.right - dx);
    bottom = Math.max(bottom, box.bottom - (below ?? 0) - dy);
  }
  if (!Number.isFinite(left)) return null;
  return {
    x: (left - origin.left) / scale,
    y: (top - origin.top) / scale,
    width: (right - left) / scale,
    height: (bottom - top) / scale,
  };
}

/** One engine-clock frame loop for a whole slide, sleeping until its next effect when nothing moves. */
export function NativeDeckMotion({
  slide,
  timing,
  children,
}: {
  slide: RenderSlide;
  timing: NativeStepTiming | null;
  children: ReactNode;
}) {
  const mounted = useRef(new Map<HTMLDivElement, Mounted>());
  const effects = timing?.motion.effects;
  const targets = useMemo(() => {
    const byTarget = deckEffectsByTarget(effects ?? []);
    const found = new Map<string, Target>();
    for (const [id, bounds] of deckTargetBounds(slide.elements, byTarget)) {
      const own = byTarget.get(id);
      if (own) found.set(id, { bounds, effects: own });
    }
    return found;
  }, [effects, slide.elements]);
  const paragraphs = useMemo(() => {
    const byShape = deckParagraphEffects(effects ?? []);
    const found = new Map<string, Map<number, Paragraph>>();
    for (const element of slide.elements) {
      const shapeId = element.kind === 'text' ? element.sourceShapeId : undefined;
      const own = shapeId === undefined ? undefined : byShape.get(shapeId);
      if (!own || !shapeId || element.kind !== 'text') continue;
      const built = found.get(shapeId) ?? new Map<number, Paragraph>();
      for (const index of new Set(deckParagraphRuns(element).paragraphs)) {
        // A paragraph with no effect of its own (added after an edit) comes in with the built one before it.
        const list = built.has(index) ? [] : builtParagraphEffects(own, index);
        // Hidden until it is drawn when it comes in: a later paragraph never shows before its click.
        if (list.length > 0)
          built.set(index, {
            effects: list,
            opacity: list.find((effect) => effect.phase !== 'emphasis')?.phase === 'in' ? 0 : 1,
            moves: list.some((effect) => effect.kind !== 'appear' && effect.kind !== 'fade'),
            bounds: NOWHERE,
            x: 0,
            y: 0,
          });
      }
      found.set(shapeId, built);
    }
    return found;
  }, [effects, slide.elements]);
  const pieces = useRef(new Map<HTMLElement, Paragraph>());
  const { width, height } = slide;
  useLayoutEffect(() => {
    if (!timing || (targets.size === 0 && paragraphs.size === 0)) return;
    let frameId = 0;
    let cancelWake: (() => void) | undefined;
    const settled = timing.still || timing.drashti?.mode === 'instead';
    const frames = new Map<Target, DeckMotionFrame>();
    const size = { width, height };
    const draw = (now = engineNow()) => {
      cancelAnimationFrame(frameId);
      cancelWake?.();
      const elapsed = settled ? Infinity : now - timing.clipAt;
      let moving = false;
      let nextAt = Infinity;
      for (const target of targets.values()) {
        const frame = deckMotionFrame(target.effects, timing.index, elapsed, target.bounds, size);
        frames.set(target, frame);
        moving ||= frame.moving;
        nextAt = Math.min(nextAt, frame.nextAt ?? Infinity);
      }
      for (const own of paragraphs.values())
        for (const paragraph of own.values()) {
          const frame = deckMotionFrame(paragraph.effects, timing.index, elapsed, paragraph.bounds, size);
          paragraph.opacity = frame.opacity;
          // Only a measured paragraph moves: its box is where it moves from and to.
          const placed = paragraph.moves && paragraph.bounds !== NOWHERE;
          paragraph.x = placed ? frame.x : 0;
          paragraph.y = placed ? frame.y : 0;
          moving ||= frame.moving;
          nextAt = Math.min(nextAt, frame.nextAt ?? Infinity);
        }
      for (const [element, registration] of mounted.current) {
        const frame = frames.get(registration.target);
        if (frame) paint(element, registration, frame);
      }
      for (const [node, paragraph] of pieces.current) paintPiece(node, paragraph);
      if (clockHeld()) return;
      if (moving)
        frameId = requestAnimationFrame(() => {
          draw(engineFrameNow());
        });
      else if (Number.isFinite(nextAt)) cancelWake = wakeAt(timing.clipAt + nextAt, engineNow, draw);
    };
    draw();
    const off = onClockJump(draw);
    return () => {
      off();
      cancelAnimationFrame(frameId);
      cancelWake?.();
    };
  }, [height, mounted, paragraphs, targets, timing, width]);
  if (!timing) return <>{children}</>;
  return (
    <DeckMotionContext.Provider value={{ timing, targets, mounted, paragraphs, pieces, width }}>
      <div data-native-deck-step={timing.index} style={{ position: 'absolute', inset: 0 }}>
        {children}
      </div>
    </DeckMotionContext.Provider>
  );
}

function DeckTarget({
  id,
  target,
  element,
  outer,
  mounted,
  children,
}: {
  id: string;
  target: Target;
  element: Rect;
  outer: boolean;
  mounted: RefObject<Map<HTMLDivElement, Mounted>>;
  children: ReactNode;
}) {
  const previous = useRef<HTMLDivElement | null>(null);
  // Known when the slide is drawn: the element within is there from the start, never added as the effect begins.
  const twice = deckTargetMaskedTwice(target.effects);
  const ref = useCallback(
    (node: HTMLDivElement | null) => {
      if (previous.current) mounted.current.delete(previous.current);
      if (node)
        mounted.current.set(node, {
          target,
          element,
          inner: node.querySelector<HTMLDivElement>(':scope > [data-deck-motion-mask]'),
          coloured: target.effects.some((effect) => effect.color !== undefined),
        });
      previous.current = node;
    },
    [element, mounted, target],
  );
  const { bounds } = target;
  const x = bounds.x + bounds.width / 2 - element.x;
  const y = bounds.y + bounds.height / 2 - element.y;
  return (
    <div
      ref={ref}
      data-deck-motion-target={id}
      style={{
        position: 'absolute',
        left: outer ? element.x : 0,
        top: outer ? element.y : 0,
        width: element.width,
        height: element.height,
        transformOrigin: `${String(x)}px ${String(y)}px`,
      }}
    >
      {twice ? (
        <div data-deck-motion-mask="" style={{ position: 'absolute', inset: 0 }}>
          {children}
        </div>
      ) : (
        children
      )}
    </div>
  );
}

/**
 * A paragraph build's text box, drawn as it is with its runs cut where its paragraphs end: each paragraph's runs and
 * list marks are shown and hidden by themselves, so nothing moves and a later paragraph never shows before its click.
 */
function ParagraphBuild({
  element,
  paragraphs,
  pieces,
  width,
  children,
}: {
  element: TextElement;
  paragraphs: ReadonlyMap<number, Paragraph>;
  pieces: RefObject<Map<HTMLElement, Paragraph>>;
  width: number;
  children: (element: SlideElement) => ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const cut = useMemo(() => deckParagraphRuns(element), [element]);
  const drawn = useMemo(() => ({ ...element, runs: cut.runs }), [element, cut]);
  // After every commit: the words' own nodes may have been drawn again.
  useLayoutEffect(() => {
    const root = box.current;
    if (!root) return;
    const own = new Map<HTMLElement, Paragraph>();
    const paragraphOf = (node: Element | null | undefined): Paragraph | undefined => {
      const run = Number(node?.getAttribute('data-run') ?? Number.NaN);
      const index = Number.isInteger(run) ? cut.paragraphs[run] : undefined;
      return index === undefined ? undefined : paragraphs.get(index);
    };
    for (const node of root.querySelectorAll<HTMLElement>('[data-run]')) {
      const paragraph = paragraphOf(node);
      if (paragraph) own.set(node, paragraph);
    }
    // A list's mark goes with the paragraph of the words on its line.
    for (const mark of root.querySelectorAll<HTMLElement>('[data-list-marker]')) {
      const paragraph = paragraphOf(mark.closest('[data-line]')?.querySelector('[data-run]'));
      if (paragraph) own.set(mark, paragraph);
    }
    // A moving paragraph's box where it is laid out now, before the slide's frame loop draws it (its own layout
    // effect runs after this one).
    const moving = new Map<Paragraph, HTMLElement[]>();
    for (const [node, paragraph] of own)
      if (paragraph.moves) moving.set(paragraph, [...(moving.get(paragraph) ?? []), node]);
    const slide = root.closest('[data-native-deck-step]');
    for (const [paragraph, nodes] of moving)
      paragraph.bounds = paragraphBox(nodes, paragraph, slide, width) ?? paragraph.bounds;
    const all = pieces.current;
    for (const [node, paragraph] of own) {
      all.set(node, paragraph);
      paintPiece(node, paragraph);
    }
    return () => {
      for (const node of own.keys()) all.delete(node);
    };
  });
  return (
    <div ref={box} data-deck-paragraph-build={element.sourceShapeId} style={{ display: 'contents' }}>
      {children(drawn)}
    </div>
  );
}

/** Wrap each animated shape outside its own rotation, opacity and crop. */
export function NativeDeckElement({
  element,
  children,
}: {
  element: SlideElement;
  children: (element: SlideElement) => ReactNode;
}) {
  const motion = useContext(DeckMotionContext);
  if (!motion) return children(element);
  const built =
    element.kind === 'text' && element.sourceShapeId
      ? motion.paragraphs.get(element.sourceShapeId)
      : undefined;
  const draw = (el: SlideElement): ReactNode =>
    built && el.kind === 'text' ? (
      <ParagraphBuild element={el} paragraphs={built} pieces={motion.pieces} width={motion.width}>
        {children}
      </ParagraphBuild>
    ) : (
      children(el)
    );
  const found = deckElementTargets(element).flatMap((id) => {
    const target = motion.targets.get(id);
    return target ? [{ id, target }] : [];
  });
  if (found.length === 0) return draw(element);
  const local = { ...element, frame: { ...element.frame, x: 0, y: 0 } };
  return found.reduceRight<ReactNode>(
    (body, { id, target }, index) => (
      <DeckTarget
        key={id}
        id={id}
        target={target}
        element={element.frame}
        outer={index === 0}
        mounted={motion.mounted}
      >
        {body}
      </DeckTarget>
    ),
    draw(local),
  );
}
