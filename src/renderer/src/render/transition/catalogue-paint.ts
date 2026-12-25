import { bigMomentWait } from '../../../../shared/wallpapers/big-moments';
import { drawsWholeSlides, HALL_MOVES_WAIT, isHallMove } from '../../../../shared/slides/hall-moves';
import type { TransitionKind } from '../../../../shared/slides/model';
import type { Size } from '../../../../shared/screens/scaling';
import { CATALOGUE_TRANSITIONS } from '../../../../shared/slides/transition-registry';
import { EASE, seg } from './easing';
import { cascadeUnitFrame, refrainWordFrame, transitionAFrame } from './transitions-a';
import { transitionBFrame, WHITE_LIGHT } from './transitions-b';
import { phase2UnitFrame, transitionPhase2Frame } from './transitions-phase2';
import { isPhase2Transition } from '../../../../shared/decks/phase2-transition-registry';
import type { PartFrame, TransitionPartsFrame } from './transition-parts';
import { paintBoundTransitionRework } from './rework/transition-rework-binding';
import { paintReworkWordEntries, restoreReworkWordEntries } from './rework/transition-rework-word-paint';
import { paintBoundTransitionShader } from './transition-shader-binding';
import { curvedSheet31, sheetPlace31 } from './big-moments/curved-reveal';
import type { SlidePlace } from './transition-frame';

export interface CatalogueLayers {
  in: HTMLDivElement | null;
  out: HTMLDivElement | null;
  wordsIn: HTMLDivElement | null;
  wordsOut: HTMLDivElement | null;
  ornamentsIn?: HTMLDivElement | null;
  ornamentsOut?: HTMLDivElement | null;
  effects?: HTMLDivElement | null;
}

export function catalogueFrame(
  kind: TransitionKind,
  progress: number,
  size: Size,
  durationMs?: number,
): TransitionPartsFrame {
  const found =
    transitionAFrame(kind, progress, size) ??
    transitionBFrame(kind, progress, size) ??
    transitionPhase2Frame(kind, progress, size, durationMs) ??
    transitionAFrame('dissolve', progress, size);
  if (!found) throw new Error('The slide frame is unavailable.');
  return found;
}

const paint = (element: HTMLElement | null | undefined, frame: PartFrame) => {
  if (!element) return;
  element.style.opacity = String(frame.opacity);
  element.style.transform = frame.transform;
  element.style.clipPath = frame.clip;
  element.style.mask = frame.mask ?? '';
  element.style.transformOrigin = frame.origin ?? '';
};
const lines = (root: HTMLElement | null) =>
  root
    ? [...root.querySelectorAll<HTMLElement>('[data-reveal-line]')].filter(
        (line) => line.dataset['revealEmpty'] === undefined,
      )
    : [];

interface RefrainLayout {
  oldRoot: HTMLElement | null;
  width: number;
  height: number;
  signature: string;
  pairs: { from: HTMLElement; to: HTMLElement; dx: number; dy: number }[];
  oldLines: Set<HTMLElement>;
  newLines: Set<HTMLElement>;
}
const refrainCache = new WeakMap<HTMLElement, RefrainLayout>();

/** Measure once for each laid-out pair, before painting; pure frame functions receive only the resulting offsets. */
function refrainLayout(layers: CatalogueLayers, size: Size): RefrainLayout | null {
  const incoming = layers.wordsIn;
  const outgoing = layers.wordsOut;
  if (!incoming || !outgoing) return null;
  const signature = `${incoming.textContent}\u0000${outgoing.textContent}`;
  const cached = refrainCache.get(incoming);
  if (
    cached?.oldRoot === outgoing &&
    cached.width === size.width &&
    cached.height === size.height &&
    cached.signature === signature
  )
    return cached;
  for (const root of [incoming, outgoing]) {
    root.style.transform = '';
    root.style.clipPath = '';
    for (const unit of root.querySelectorAll<HTMLElement>('[data-reveal-line], [data-reveal-word]')) {
      unit.style.transform = '';
      unit.style.opacity = '';
      unit.style.top = '';
    }
  }
  const bounds = incoming.getBoundingClientRect();
  const scaleX = bounds.width / size.width || 1;
  const scaleY = bounds.height / size.height || 1;
  const layout: RefrainLayout = {
    oldRoot: outgoing,
    width: size.width,
    height: size.height,
    signature,
    pairs: [],
    oldLines: new Set(),
    newLines: new Set(),
  };
  const old = lines(outgoing);
  for (const line of lines(incoming)) {
    const text = line.textContent.trim();
    const matched = old.find(
      (candidate) => !layout.oldLines.has(candidate) && text && candidate.textContent.trim() === text,
    );
    if (!matched) continue;
    const to = [...line.querySelectorAll<HTMLElement>('[data-reveal-word]')];
    const from = [...matched.querySelectorAll<HTMLElement>('[data-reveal-word]')];
    if (to.length === 0 || to.length !== from.length) continue;
    layout.oldLines.add(matched);
    layout.newLines.add(line);
    to.forEach((word, index) => {
      const previous = from[index];
      if (!previous) return;
      const a = previous.getBoundingClientRect();
      const b = word.getBoundingClientRect();
      layout.pairs.push({
        from: previous,
        to: word,
        dx: (a.left - b.left) / scaleX,
        dy: (a.top - b.top) / scaleY,
      });
    });
  }
  refrainCache.set(incoming, layout);
  return layout;
}

function paintRefrain(layers: CatalogueLayers, layout: RefrainLayout, progress: number): void {
  const p = Math.min(1, Math.max(0, progress));
  const t = p * 670;
  for (const pair of layout.pairs) {
    paint(pair.from, { opacity: 0, transform: '', clip: '' });
    paint(pair.to, refrainWordFrame(p, pair.dx, pair.dy));
  }
  lines(layers.wordsIn)
    .filter((line) => !layout.newLines.has(line))
    .forEach((line, index) => {
      const e = seg(t, 180 + index * 70, 420, EASE.out);
      paint(line, { opacity: e, transform: e >= 1 ? '' : `translateY(${String(8 * (1 - e))}px)`, clip: '' });
    });
  for (const line of lines(layers.wordsOut).filter((line) => !layout.oldLines.has(line))) {
    const e = seg(t, 0, 260, EASE.smooth);
    paint(line, { opacity: 1 - e, transform: `translateY(${String(-8 * e)}px)`, clip: '' });
  }
}

/**
 * One writer for words, ornaments and effects; picture boxes always receive identity transform and no clip, but where
 * whole slides move (Curved reveal), then by where each slide stands on the layer (`placeIn`, `placeOut`; else all of it).
 */
export function paintCatalogueLayers(
  layers: CatalogueLayers,
  kind: TransitionKind,
  progress: number,
  size: Size & { placeIn?: SlidePlace; placeOut?: SlidePlace },
  durationMs?: number,
): void {
  // Next commits the interrupted slide before using it as the new outgoing slide.
  restoreReworkWordEntries(layers.wordsOut);
  for (const unit of layers.wordsOut?.querySelectorAll<HTMLElement>(
    '[data-reveal-line], [data-reveal-word], [data-reveal-grapheme]',
  ) ?? []) {
    paint(unit, { opacity: 1, transform: '', clip: '' });
    unit.style.top = '';
  }
  const refrain = kind === 'refrain-hold' ? refrainLayout(layers, size) : null;
  const frame = catalogueFrame(
    kind === 'refrain-hold' && !refrain?.pairs.length ? 'focus-pull' : kind,
    progress,
    size,
    durationMs,
  );
  const sheet = frame.sheet
    ? curvedSheet31(
        frame.sheet.rise,
        size,
        sheetPlace31(size, [size.placeIn, layers.out ? size.placeOut : undefined]),
      )
    : null;
  paint(layers.in, sheet?.in ?? { opacity: frame.pictures.in, transform: '', clip: '' });
  paint(layers.out, sheet?.out ?? { opacity: frame.pictures.out, transform: '', clip: '' });
  paint(layers.wordsIn, sheet?.in ?? frame.words.in);
  paint(layers.wordsOut, sheet?.out ?? frame.words.out);
  paint(layers.ornamentsIn, sheet?.in ?? frame.ornaments.in);
  paint(layers.ornamentsOut, sheet?.out ?? frame.ornaments.out);
  if (!isPhase2Transition(kind)) {
    for (const element of [layers.wordsIn, layers.wordsOut, layers.ornamentsIn, layers.ornamentsOut])
      if (element) element.style.zIndex = '';
  } else {
    for (const [element, incoming] of [
      [layers.wordsIn, true],
      [layers.wordsOut, false],
      [layers.ornamentsIn, true],
      [layers.ornamentsOut, false],
    ] as const) {
      if (element) element.style.zIndex = String(incoming === !frame.outgoingAbove ? 2 : 1);
    }
    if (frame.unit && !frame.rework) {
      const selector =
        frame.unit === 'grapheme'
          ? '[data-reveal-grapheme]'
          : frame.unit === 'word'
            ? '[data-reveal-word]'
            : '[data-reveal-line]';
      for (const [root, side] of [
        [layers.wordsIn, 'in'],
        [layers.wordsOut, 'out'],
      ] as const) {
        const units = root
          ? [...root.querySelectorAll<HTMLElement>(selector)].filter(
              (element) => element.dataset['revealEmpty'] === undefined,
            )
          : [];
        units.forEach((unit, index) =>
          paint(unit, phase2UnitFrame(kind, side, progress, index, units.length, size, durationMs)),
        );
      }
    }
  }
  if (kind === 'line-cascade' || kind === 'word-rise') {
    const fresh =
      kind === 'line-cascade'
        ? lines(layers.wordsIn)
        : layers.wordsIn
          ? [...layers.wordsIn.querySelectorAll<HTMLElement>('[data-reveal-word]')]
          : [];
    fresh.forEach((unit, index) => paint(unit, cascadeUnitFrame(kind, index, fresh.length, progress)));
  }
  if (refrain?.pairs.length) paintRefrain(layers, refrain, progress);
  if (frame.rework) {
    paintReworkWordEntries(layers.wordsIn, frame.rework, size);
    // Existing native readable floors must arrive at least as quickly as their newly ordered words.
    if (layers.wordsIn && layers.ornamentsIn)
      layers.ornamentsIn.style.opacity = String(
        Math.max(frame.ornaments.in.opacity, Number(layers.wordsIn.style.opacity)),
      );
  }
  const effects = layers.effects;
  if (!effects) return;
  if (frame.gpu) {
    const result = paintBoundTransitionShader(
      effects,
      progress,
      frame.gpuProgress ?? progress,
      size,
      durationMs,
    );
    const whole = drawsWholeSlides(kind);
    if (whole && layers.wordsIn) layers.wordsIn.style.zIndex = kind === 'line-drawing' ? '4' : '';
    if (whole && kind !== 'line-drawing' && result === 'painted') {
      paint(layers.in, { opacity: 0, transform: '', clip: '' });
      paint(layers.out, { opacity: 0, transform: '', clip: '' });
    }
    if (result !== 'painted' && result !== 'settled') {
      // Until these have their pictures the old slide stands whole, or the next would ghost in and go back.
      const move = isHallMove(kind);
      const waits = result === 'pending' ? 2 * (move ? HALL_MOVES_WAIT : bigMomentWait(kind)) : 0;
      const at = Math.max(0, ((move ? (frame.gpuProgress ?? progress) : progress) - waits) / (1 - waits));
      const fallback = catalogueFrame('dissolve', at, size);
      if (whole) {
        paint(layers.in, { opacity: fallback.pictures.in, transform: '', clip: '' });
        paint(layers.out, { opacity: fallback.pictures.out, transform: '', clip: '' });
      }
      const words = whole
        ? catalogueFrame('dissolve', waits ? at : (frame.gpuProgress ?? progress), size).words
        : fallback.words;
      paint(layers.wordsIn, words.in);
      paint(layers.wordsOut, words.out);
      paint(layers.ornamentsIn, fallback.ornaments.in);
      paint(layers.ornamentsOut, fallback.ornaments.out);
    }
  }
  if (frame.rework && paintBoundTransitionRework(effects, frame.rework, progress, size) === 'fallback') {
    restoreReworkWordEntries(layers.wordsIn);
    const fallback = catalogueFrame('dissolve', progress, size);
    paint(layers.in, { opacity: fallback.pictures.in, transform: '', clip: '' });
    paint(layers.out, { opacity: fallback.pictures.out, transform: '', clip: '' });
    paint(layers.wordsIn, fallback.words.in);
    paint(layers.wordsOut, fallback.words.out);
    paint(layers.ornamentsIn, fallback.ornaments.in);
    paint(layers.ornamentsOut, fallback.ornaments.out);
  }
  const light = effects.querySelector<HTMLElement>('[data-transition-light]');
  if (light) {
    const shown = sheet?.shade ?? frame.light;
    paint(light, shown ?? { opacity: 0, transform: '', clip: '' });
    light.style.background = shown?.background ?? '';
    // A sheet's shade is on the whole slide before, its words too; a flare is behind all the words.
    light.style.zIndex = sheet ? '1' : '0';
  }
  for (const line of effects.querySelectorAll<HTMLElement>('[data-transition-line]')) {
    const value = frame.lines.find((candidate) => candidate.id === line.dataset['transitionLine']);
    line.style.transform = value ? `translateX(${String(value.x)}px)` : '';
    line.style.opacity = String(value?.opacity ?? 0);
  }
  let flash = frame.flash;
  // A saved longer transition never stretches a single flash beyond the catalogue's 160 ms pulse.
  const pace = CATALOGUE_TRANSITIONS.find((entry) => entry.kind === kind)?.durationMs;
  if (
    pace &&
    durationMs !== undefined &&
    durationMs > pace &&
    (kind === 'crash-zoom' || kind === 'impact-cut')
  )
    flash = catalogueFrame(kind, (progress * durationMs) / pace, size).flash;
  const white = effects.querySelector<HTMLElement>('[data-transition-flash]');
  if (white) white.style.opacity = String(Math.min(WHITE_LIGHT, Math.max(0, flash)));
  paint(
    effects.querySelector<HTMLElement>('[data-transition-sweep]'),
    frame.sweep ?? { opacity: 0, transform: '', clip: '' },
  );
  effects
    .querySelectorAll<HTMLElement>('[data-transition-door]')
    .forEach((door, index) =>
      paint(door, frame.outgoingCopies?.[index] ?? { opacity: 0, transform: '', clip: '' }),
    );
}
