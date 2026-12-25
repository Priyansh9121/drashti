import { CONSOLE_GLIDE30, CONSOLE_LINEAR30, CONSOLE_OUT30 } from '../console/console-motion';
import { inset31 } from '../showpieces/cut';

/*
 * The small answers (alpha.31, the owner's twenty small movements): what changed says so where it changed. Words that
 * change lift out and in, a tick draws itself, a field refused by a press shakes once, a search box's words dissolve as
 * it is cleared, a tick box fills from its middle. Each is one shared part, so every control of its kind has it: here
 * the plans and the drawing; what listens for them in a window is answers-bindings.ts.
 *
 * Nothing moves for a press made on the keyboard (DESIGN.md): for a key each is as it will be at once. Only with
 * <html data-console-motion30='on'>: Drashti's own windows, a graphics chip, no reduced motion, no Moving Off. Paint
 * alone: what is pressed, read or typed into is in its final place from the first frame, and nothing is left.
 */
export const ANSWERS31 = {
  /** Words: how long a swap takes, how far they lift, and how soft they are half-way. */
  words: 200,
  lift: 8,
  soft: 2,
  /** A tick with its ring; a tick box; a dot. */
  tick: 260,
  box: 280,
  shake: 320,
  dissolve: 300,
  /** A menu out of its button and back into it, and its rows. */
  grow: 220,
  fold: 130,
  row: 18,
  rows: 8,
  /** A notice out of its pill and back. */
  pill: 300,
  tuck: 170,
  /** How long a tick box put back until it is saved is waited for. */
  wait: 700,
} as const;

/** One shape growing into another: away at once, but not half-way there before it is seen (--ease-drawer, app.css). */
export const MORPH31 = 'cubic-bezier(0.32, 0.72, 0, 1)';
/** Side to side, slowing at each end. */
const SWAY31 = 'cubic-bezier(0.37, 0, 0.63, 1)';

/** What is playing, and what is left to do once each is over. */
const playing = new Map<Animation, () => void>();
/** This page moves at all. */
export const moving31 = (doc: Document): boolean =>
  doc.documentElement.dataset['consoleMotion30'] === 'on' && !doc.hidden;
/** What was pressed last was a key (ui/buttons/use-console-motion.ts). */
export const byKey31 = (doc: Document): boolean => doc.body.hasAttribute('data-by-key');
/** The answers may play in this page now. */
export const answering31 = (doc: Document = document): boolean => moving31(doc) && !byKey31(doc);

/** Plays paint on a part; `done` runs once, however it ends. */
export function play31(
  node: Element,
  frames: Keyframe[],
  options: KeyframeAnimationOptions,
  done?: () => void,
): Animation {
  const animation = node.animate(frames, options);
  const over = () => {
    if (playing.delete(animation)) done?.();
  };
  playing.set(animation, over);
  animation.addEventListener('finish', over, { once: true });
  animation.addEventListener('cancel', over, { once: true });
  return animation;
}
/** Ends one now. The browser says so only at its next frame, and a hidden window has none. */
export function end31(animation: Animation): void {
  const over = playing.get(animation);
  animation.cancel();
  over?.();
}
/** Motion went off half-way (reduced motion, Moving Off, a hidden window): everything stands where it belongs. */
export function stopAnswers31(): void {
  for (const animation of [...playing.keys()]) end31(animation);
}

/** The control last pressed, by the pointer or a key. */
const pressed: { target: Element | null; at: number } = { target: null, at: -Infinity };
export function notePress31(target: Element | null, at: number): void {
  pressed.target = target;
  pressed.at = at;
}
/** How long a press is taken to be what changed another control's words. */
const ANOTHERS_PRESS_MS = 400;
/**
 * Whether a control's words change as its own answer: it was pressed, or its work came to an end by itself. Another
 * control's press that changes them (a switch in the editor, and Save's words) has an answer of its own.
 */
export function ownAnswer31(control: Element, now = performance.now()): boolean {
  const from = pressed.target;
  if (!from?.isConnected || now - pressed.at > ANOTHERS_PRESS_MS) return true;
  return from.contains(control) || control.contains(from);
}

/** Words that differ in their numbers alone are a count (a time running, "Make 3 slides" as one types): no swap. */
export const sameButForNumbers31 = (a: string, b: string): boolean =>
  a.replace(/\d+/gu, '0') === b.replace(/\d+/gu, '0');

export const wordsIn31 = (): Keyframe[] => [
  { opacity: 0, translate: `0 ${ANSWERS31.lift}px`, filter: `blur(${ANSWERS31.soft}px)` },
  { opacity: 1, translate: '0 0', filter: 'blur(0px)' },
];
export const wordsOut31 = (): Keyframe[] => [
  { opacity: 1, translate: '0 0', filter: 'blur(0px)' },
  { opacity: 0, translate: `0 -${ANSWERS31.lift}px`, filter: `blur(${ANSWERS31.soft}px)` },
];
export const WORDS31: KeyframeAnimationOptions = { duration: ANSWERS31.words, easing: MORPH31 };

/** Where a part stands in the control around it, and its size, however a press has drawn it just now. */
function standsAt31(part: HTMLElement, holder: HTMLElement) {
  let left = 0;
  let top = 0;
  for (
    let at: HTMLElement | null = part;
    at && at !== holder;
    at = at.offsetParent instanceof HTMLElement ? at.offsetParent : null
  ) {
    left += at.offsetLeft;
    top += at.offsetTop;
  }
  return { left, top, width: part.offsetWidth, height: part.offsetHeight };
}

const swaps = new WeakMap<Element, Animation>();
/**
 * A label's new words rise in as the old ones lift out from where they stood. The old ones are paint: drawn from an
 * attribute, so nothing reads them, and nothing on the page is wider for them. A button that fits its words has its new
 * size at once, for the hand, and its face goes there with the words.
 */
export function swapWords31(label: HTMLElement, was: string): void {
  if (!answering31(label.ownerDocument) || label.closest('[data-show-control]')) return;
  const control = label.closest<HTMLElement>('[data-console-button30]');
  const holder = control ?? label.parentElement;
  const now = holder && standsAt31(label, holder);
  if (!holder || !now || now.width === 0) return;
  const before = swaps.get(holder);
  if (before) end31(before);
  play31(label, wordsIn31(), WORDS31);
  const style = getComputedStyle(holder);
  // Words on more lines than one have no one place to lift out of.
  if (now.height > parseFloat(style.fontSize) * 2.2) return;
  const old = label.ownerDocument.createElement('span');
  old.setAttribute('aria-hidden', 'true');
  old.dataset['answerOld31'] = '';
  old.dataset['words'] = was;
  holder.append(old);
  const wide = old.offsetWidth;
  // A button no wider than its words keeps their start where it was; in a wider one they are in the middle, as they are in
  // a key that is held for, which keeps its width whatever it says (ui/buttons/hold-button.css).
  const gap = parseFloat(style.columnGap) || 0;
  const room = [...holder.children].reduce(
    (left, part) =>
      left -
      (part instanceof HTMLElement && getComputedStyle(part).position !== 'absolute'
        ? part.offsetWidth + gap
        : 0),
    holder.clientWidth + gap - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
  );
  const fits = control === null || (room < now.height && !control.hasAttribute('data-hold'));
  old.style.left = `${String(now.left + (fits ? 0 : (now.width - wide) / 2))}px`;
  old.style.top = `${String(now.top + (now.height - old.offsetHeight) / 2)}px`;
  // With room to spare it is held as wide as it was (a Send that says Sent): its face stays the button's own.
  const face = control && fits && room < 2 ? faceFollows31(control, now.width - wide) : null;
  const goes = play31(old, wordsOut31(), { ...WORDS31, fill: 'forwards' }, () => {
    if (swaps.get(holder) === goes) swaps.delete(holder);
    old.remove();
    face?.();
  });
  swaps.set(holder, goes);
}

/**
 * The face of a button that has just grown or shrunk by its words goes from its old width to the new one. It is paint
 * of its own behind the words: the button is its new size already, and takes a press all over from the first frame.
 */
function faceFollows31(control: HTMLElement, by: number): (() => void) | null {
  // A button at work has a face of its own already (ui/buttons/console-button-motion.css), and so has one drawn aside by the
  // pointer: its nothing would be kept here as the button's own, for good (motion/console/console-pointer-bindings.ts).
  if (
    Math.abs(by) < 2 ||
    control.matches('[data-console-magnetic-active30]') ||
    control.querySelector(':scope > [data-console-work-face30]')
  )
    return null;
  const { style } = control;
  const kept = {
    background: style.background,
    borderColor: style.borderColor,
    boxShadow: style.boxShadow,
    isolation: style.isolation,
  };
  const transition = style.transition;
  style.transition = 'none';
  const seen = getComputedStyle(control);
  const face = control.ownerDocument.createElement('span');
  face.setAttribute('aria-hidden', 'true');
  face.dataset['answerFace31'] = '';
  Object.assign(face.style, {
    top: `-${seen.borderTopWidth}`,
    bottom: `-${seen.borderBottomWidth}`,
    left: `-${seen.borderLeftWidth}`,
    width: `${String(control.offsetWidth + Math.max(0, -by))}px`,
    background: seen.background,
    border: seen.border,
    borderRadius: seen.borderRadius,
    boxShadow: seen.boxShadow,
  });
  Object.assign(style, {
    background: 'transparent',
    borderColor: 'transparent',
    boxShadow: 'none',
    isolation: 'isolate',
  });
  control.append(face);
  // A key stands on a side of its own under its box (styles/buttons.css): the cut goes round that too.
  const box = { width: control.offsetWidth + Math.max(0, -by), height: control.offsetHeight };
  const cut = (right: number) => inset31(box, [-2, right, -6, -2], seen.borderRadius);
  const [from, to] = by > 0 ? [by, -2] : [-2, -by];
  const goes = play31(face, [{ clipPath: cut(from) }, { clipPath: cut(to) }], {
    ...WORDS31,
    fill: 'forwards',
  });
  return () => {
    Object.assign(style, kept);
    // Read before its colours may ease again, or it would fade in from nothing under the face just taken away.
    getComputedStyle(control).getPropertyValue('background-color');
    style.transition = transition;
    face.remove();
    goes.cancel();
  };
}

/** A tick's lines, drawn in the order a hand would: the ring closes, then the tick. */
export function tickPlan31(ring: boolean, share: number): { delay: number; duration: number } {
  const { tick } = ANSWERS31;
  if (!ring) return { delay: 0, duration: tick * 0.75 };
  return share === 0 ? { delay: 0, duration: tick * 0.65 } : { delay: tick * 0.4, duration: tick * 0.6 };
}
/** The tick of a `CircleCheck` or a `Check` draws itself, in its ring where it has one. */
export function drawTick31(svg: Element | null | undefined): void {
  if (!svg || !answering31(svg.ownerDocument)) return;
  const lines = [...svg.querySelectorAll<SVGGeometryElement>('circle, path, polyline')];
  lines
    .sort((a, b) => Number(b.localName === 'circle') - Number(a.localName === 'circle'))
    .forEach((line, i) => {
      // A little over: a round end shows as a dot where a line of no length would start.
      const long = Math.ceil(line.getTotalLength()) + 2;
      const plan = tickPlan31(lines.length > 1, i);
      play31(
        line,
        [
          { strokeDasharray: `${String(long)} ${String(long)}`, strokeDashoffset: String(long) },
          { strokeDasharray: `${String(long)} ${String(long)}`, strokeDashoffset: '0' },
        ],
        { ...plan, easing: CONSOLE_OUT30, fill: 'backwards' },
      );
    });
}
export const isTick31 = (svg: Element | null | undefined): boolean =>
  svg?.matches('.lucide-check, .lucide-circle-check') ?? false;

/** Once, side to side, and still again: nine pixels at its widest. */
export const shakeFrames31 = (): Keyframe[] =>
  [0, -9, 7.5, -5, 3, 0].map((x) => ({ translate: `${String(x)}px 0`, easing: SWAY31 }));

/** Paint over the page that takes no pointer, is read by nobody and goes with its answer. */
export function layer31(kind: string, over: Element): HTMLSpanElement {
  const node = over.ownerDocument.createElement('span');
  node.setAttribute('aria-hidden', 'true');
  node.inert = true;
  node.dataset['answerLayer31'] = kind;
  // What stands over a place left out of a problem report is left out of it too (shared/help/report-private.ts).
  const hidden = over.closest('[data-report-private]')?.getAttribute('data-report-private');
  if (hidden !== undefined && hidden !== null) node.setAttribute('data-report-private', hidden);
  return node;
}
export function standOver31(
  node: HTMLElement,
  box: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>,
  out = 0,
): void {
  Object.assign(node.style, {
    left: `${String(box.left - out)}px`,
    top: `${String(box.top - out)}px`,
    width: `${String(box.width + 2 * out)}px`,
    height: `${String(box.height + 2 * out)}px`,
  });
}

/** What may never move: a control that changes the screens, and the pictures of them. */
const HELD = '[data-show-control], [data-a11y-picture]';
const shaking = new WeakSet<Element>();
/** A field or a dialog refused by a press shakes once, in its red edge. False where it may not move. */
export function shake31(node: HTMLElement): boolean {
  if (node.closest(HELD) || node.querySelector(HELD)) return false;
  const box = node.getBoundingClientRect();
  if (!answering31(node.ownerDocument) || shaking.has(node) || box.width === 0 || box.height === 0)
    return true;
  shaking.add(node);
  const options = { duration: ANSWERS31.shake, easing: CONSOLE_LINEAR30, composite: 'add' as const };
  const edge = layer31('edge', node);
  standOver31(edge, box);
  edge.style.borderRadius = getComputedStyle(node).borderRadius;
  node.ownerDocument.body.append(edge);
  play31(edge, shakeFrames31(), options);
  play31(
    edge,
    [{ opacity: 1 }, { opacity: 1, offset: 0.6 }, { opacity: 0 }],
    { duration: ANSWERS31.shake, easing: CONSOLE_LINEAR30, fill: 'forwards' },
    () => edge.remove(),
  );
  play31(node, shakeFrames31(), options, () => shaking.delete(node));
  return true;
}

/** Letters that stand by themselves. In Gujarati they lean on each other: a word of it is never taken apart. */
const APART31 = /^[\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]*$/u;
/** A search box's words in pieces: a letter each in Latin, and every other word whole. */
export function dissolvePieces31(words: string, most = 28): string[] {
  const clusters = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  const letters = (words.match(/\s*\S+|\s+$/gu) ?? []).flatMap((word) =>
    APART31.test(word) ? [...clusters.segment(word)].map((part) => part.segment) : [word],
  );
  const each = Math.max(1, Math.ceil(letters.length / most));
  const pieces: string[] = [];
  for (let i = 0; i < letters.length; i += each) pieces.push(letters.slice(i, i + each).join(''));
  return pieces;
}
/** The first piece goes first; all are gone in the one time. */
export function dissolvePlan31(at: number, of: number): { delay: number; duration: number; by: number } {
  const share = of > 1 ? at / (of - 1) : 0;
  const { dissolve } = ANSWERS31;
  return { delay: share * dissolve * 0.35, duration: dissolve * 0.65, by: 15 + share * 33 };
}
/** The words just cleared from a box drift apart and fade over it. The box is empty already, and takes typing. */
export function dissolveWords31(field: HTMLInputElement, words: string, scrolled = 0): void {
  const doc = field.ownerDocument;
  if (words.trim() === '' || !answering31(doc)) return;
  const box = field.getBoundingClientRect();
  if (box.width === 0) return;
  const style = getComputedStyle(field);
  const layer = layer31('words', field);
  const left = field.clientLeft + parseFloat(style.paddingLeft);
  standOver31(
    layer,
    new DOMRect(
      box.left + left,
      box.top,
      box.width - left - field.clientLeft - parseFloat(style.paddingRight),
      box.height,
    ),
  );
  Object.assign(layer.style, {
    font: style.font,
    letterSpacing: style.letterSpacing,
    lineHeight: `${String(box.height)}px`,
    color: style.color,
  });
  const line = doc.createElement('span');
  line.style.marginLeft = `${String(-scrolled)}px`;
  const pieces = dissolvePieces31(words).map((words) => {
    const piece = doc.createElement('i');
    piece.dataset['words'] = words;
    return piece;
  });
  // What the box says while it is empty comes only once they are gone (ui/movement/answers31.css).
  field.setAttribute('data-dissolving31', '');
  line.append(...pieces);
  layer.append(line);
  doc.body.append(layer);
  let left31 = pieces.length;
  pieces.forEach((piece, i) => {
    const { by, ...plan } = dissolvePlan31(i, pieces.length);
    play31(
      piece,
      [
        { opacity: 1, transform: 'translateX(0px)', filter: 'blur(0px)' },
        { opacity: 0, transform: `translateX(${String(by)}px)`, filter: 'blur(5px)' },
      ],
      { ...plan, easing: SWAY31, fill: 'both' },
      () => {
        if (--left31 > 0) return;
        layer.remove();
        field.removeAttribute('data-dissolving31');
      },
    );
  });
}

const TICK31 = 'M2 5 L4 7 L8 2';
const boxes = new WeakMap<HTMLInputElement, () => void>();
const FILL31 = [{ clipPath: 'circle(0% at 50% 50%)' }, { clipPath: 'circle(75% at 50% 50%)' }];
/** A drawn box's own two parts (styles/ticks.css), shut and open: its fill, and its tick or its ball. */
export const drawnParts31 = (radio: boolean): Record<'::before' | '::after', Keyframe[]> => ({
  '::before': FILL31,
  '::after': radio ? [{ scale: '0' }, { scale: '1' }] : [{ maskPosition: '100% 0' }, { maskPosition: '0 0' }],
});
/** When each part of a drawn box moves: the fill, then the tick along its line; back, the tick first. */
export const drawnPlan31 = (on: boolean): Record<'::before' | '::after', KeyframeAnimationOptions> => {
  const share = ANSWERS31.box;
  const fill = { duration: share * 0.6, delay: on ? 0 : share * 0.25 };
  const mark = on ? { duration: share * 0.55, delay: share * 0.45 } : { duration: share * 0.4, delay: 0 };
  return {
    '::before': { ...fill, easing: on ? SWAY31 : CONSOLE_GLIDE30, fill: 'backwards' },
    // At an even pace, or a tick this small is there before its line is seen.
    '::after': { ...mark, easing: on ? CONSOLE_LINEAR30 : CONSOLE_GLIDE30, fill: 'backwards' },
  };
};
/** The same answer of a box that a sheet of ours draws: its own parts move, with nothing laid over it. */
function drawnBox31(field: HTMLInputElement, on: boolean, radio: boolean): void {
  const parts = drawnParts31(radio);
  const plan = drawnPlan31(on);
  const played: Animation[] = [];
  const end = () => {
    boxes.delete(field);
    for (const one of played) end31(one);
  };
  for (const part of ['::before', '::after'] as const) {
    const frames = on ? parts[part] : [...parts[part]].reverse();
    played.push(play31(field, frames, { ...plan[part], pseudoElement: part }));
  }
  boxes.set(field, end);
}
/**
 * A tick box fills from its middle in its own colour, then its tick draws itself; unticked, the tick is wiped back and
 * the colour goes in to the middle. A radio's dot grows and shrinks. The box itself is changed already: this is drawn
 * over it, on a copy of it as it was, and goes.
 */
export function tickBox31(field: HTMLInputElement): void {
  boxes.get(field)?.();
  const doc = field.ownerDocument;
  if (!answering31(doc) || field.closest('[data-show-control]')) return;
  const style = getComputedStyle(field);
  const box = field.getBoundingClientRect();
  if (box.width < 8 || !field.checkVisibility({ checkOpacity: true })) return;
  const on = field.checked;
  const radio = field.type === 'radio';
  if (style.appearance === 'none') {
    drawnBox31(field, on, radio);
    return;
  }
  const layer = layer31(radio ? 'dot' : 'tick', field);
  // Its parts are in a closed root of their own, as a leaving copy's (ui/movement/motion.ts): no page looking for its tick boxes
  // finds one more.
  const inside = layer.attachShadow({ mode: 'closed' });
  const copy = (checked: boolean) => {
    const node = doc.createElement('input');
    node.type = field.type;
    node.checked = checked;
    node.tabIndex = -1;
    Object.assign(node.style, {
      position: 'absolute',
      inset: '0',
      width: '100%',
      height: '100%',
      margin: '0',
      accentColor: style.accentColor,
      colorScheme: style.colorScheme,
    });
    return node;
  };
  inside.append(copy(false));
  standOver31(layer, box);
  doc.body.append(layer);
  // The box may move in the window meanwhile: what it opens makes its dialog taller.
  const follow = () => {
    if (!layer.isConnected) return;
    standOver31(layer, field.getBoundingClientRect());
    requestAnimationFrame(follow);
  };
  requestAnimationFrame(follow);
  const end = () => {
    if (boxes.get(field) === end) boxes.delete(field);
    layer.remove();
  };
  boxes.set(field, end);
  // To the corners of a box; a dot and its ring end at its edge.
  const open = `circle(${radio ? '52' : '75'}% at 50% 50%)`;
  const shut = 'circle(0% at 50% 50%)';
  const share = ANSWERS31.box;
  if (radio) {
    const dot = copy(true);
    inside.append(dot);
    play31(
      dot,
      [{ clipPath: on ? shut : open }, { clipPath: on ? open : shut }],
      { duration: on ? share : share * 0.6, easing: SWAY31, fill: 'both' },
      end,
    );
    return;
  }
  const fill = doc.createElement('span');
  const accent = style.accentColor === 'auto' ? 'AccentColor' : style.accentColor;
  Object.assign(fill.style, {
    position: 'absolute',
    inset: '0',
    borderRadius: '2px',
    background: accent,
  });
  inside.append(fill);
  const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 10 10');
  Object.assign(svg.style, { position: 'absolute', inset: '0', width: '100%', height: '100%' });
  const tick = doc.createElementNS('http://www.w3.org/2000/svg', 'path');
  tick.setAttribute('d', TICK31);
  tick.setAttribute('fill', 'none');
  tick.setAttribute('stroke', tickInk31(accent, doc));
  tick.setAttribute('stroke-width', '1.6');
  svg.append(tick);
  inside.append(svg);
  const long = Math.ceil(tick.getTotalLength()) + 1;
  const dash = `${String(long)} ${String(long)}`;
  const colour = play31(
    fill,
    [{ clipPath: on ? shut : open }, { clipPath: on ? open : shut }],
    on
      ? { duration: share * 0.6, easing: SWAY31, fill: 'both' }
      : { duration: share * 0.6, delay: share * 0.25, easing: CONSOLE_GLIDE30, fill: 'both' },
    on ? undefined : end,
  );
  const drawn = play31(
    tick,
    [
      { strokeDasharray: dash, strokeDashoffset: String(on ? long : 0) },
      { strokeDasharray: dash, strokeDashoffset: String(on ? 0 : long) },
    ],
    on
      ? { duration: share * 0.55, delay: share * 0.45, easing: CONSOLE_OUT30, fill: 'both' }
      : { duration: share * 0.4, easing: CONSOLE_GLIDE30, fill: 'both' },
    on ? end : undefined,
  );
  boxes.set(field, () => {
    colour.cancel();
    drawn.cancel();
    end();
  });
}

let pen: CanvasRenderingContext2D | null = null;
/** Any colour the page can say, as red, green, blue (0 to 255) and how solid it is (0 to 1). */
export function channels31(colour: string, doc: Document): [number, number, number, number] {
  if (!pen) {
    const canvas = doc.createElement('canvas');
    canvas.width = canvas.height = 1;
    pen = canvas.getContext('2d', { willReadFrequently: true });
  }
  if (!pen) return [0, 0, 0, 0];
  pen.clearRect(0, 0, 1, 1);
  pen.fillStyle = colour;
  pen.fillRect(0, 0, 1, 1);
  const [r = 0, g = 0, b = 0, a = 0] = pen.getImageData(0, 0, 1, 1).data;
  return [r, g, b, a / 255];
}
/** The browser's own choice for a tick on a colour: white on a dark one, dark on a light one. */
function tickInk31(accent: string, doc: Document): string {
  const [r, g, b] = channels31(accent, doc);
  return (r * 299 + g * 587 + b * 114) / 1000 > 150 ? '#1f1f1f' : '#ffffff';
}
