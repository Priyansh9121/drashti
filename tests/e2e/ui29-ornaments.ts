/*
 * BASICS point 12 on the built app's own screens (alpha.29): words and the user's own logo always sit above every
 * ornament, and no ornament is a symbol. The in-page probes for ui29-ornaments.spec.ts, ported from the review page's
 * check (N/reports/ui29/review/basics-ornaments.cjs, 14 Dec) to the output's real markup:
 *
 * - A word is an element that carries its own text, or the user's logo picture ([data-lt-logo] img).
 * - Each word box is sampled on a 5 × 3 grid. At each point the browser says what is drawn there, top first
 *   (document.elementsFromPoint), with pointer events switched on for the probe so ornaments that ignore the mouse are
 *   still seen. SVG shapes are hit only where they paint (their fill when it is visible, else their stroke); an <svg>
 *   layer that draws anything, a canvas, a picture or video, and an HTML box with a background, border, shadow or
 *   outline count by their whole box: an ornament layer stacked above a word fails even where it is transparent.
 * - Anything above the word that is not the word, part of it, one of its containers, or another word, is a cover.
 *   A cover is reported with how opaque it is drawn (its opacity times its ancestors').
 *
 * Every function here runs inside the page (page.evaluate): it is self-contained and imports nothing.
 */

export interface OrnamentCover {
  /** The word's first characters, or "(logo)". */
  word: string;
  /** The element drawn above it: tag, id and classes, or its data-* names. */
  above: string;
  /** Its parent, named the same way. */
  chain: string;
  /** How opaque it is drawn there (0: transparent). */
  shown: number;
  /** Grid points where it was above the word. */
  points: number;
  /** Its mark (data-orn12-cover), so the test can hide it for a pixel comparison; and the word's box (CSS px). */
  mark: string;
  rect: { x: number; y: number; width: number; height: number };
}

export interface LowerThirdLook {
  /** The layer's data-lt-phase (in, still, out), or 'none'. */
  phase: string;
  /** Whether the alpha.29 motion overlay (svg[data-lt-motion29]) is drawn. */
  overlay: boolean;
  /** Word boxes shown (logo included) and grid points sampled. */
  words: number;
  logo: boolean;
  points: number;
  covers: OrnamentCover[];
  /** Text, pictures or glyph elements in the layer that are neither its words nor the user's logo. */
  symbols: string[];
  /** Each word box shown: how opaque it is drawn, and at how many of its grid points it is drawn (not clipped). */
  read: { word: string; shown: number; hit: number; of: number }[];
  /** The layer's text drawn at least 95 % opaque, in order, without spaces (each line must be in it when settled). */
  text: string;
  /** Which ornament parts are in the layer now (a Max light, GPU volumes, a flare, a vector plane…). */
  parts: string[];
}

/** One lower third on an output, now: what is drawn above its words and its logo. */
export function lookAtLowerThird(lines: readonly string[]): LowerThirdLook {
  const root = document.querySelector<HTMLElement>('[data-testid="lower-third-layer"]');
  const none: LowerThirdLook = {
    phase: 'none',
    overlay: false,
    words: 0,
    logo: false,
    points: 0,
    covers: [],
    symbols: [],
    read: [],
    text: '',
    parts: [],
  };
  if (!root) return none;
  const ornamentParts: readonly (readonly [string, string])[] = [
    ['motion29 overlay', 'svg[data-lt-motion29]'],
    ['template vector plane', '[data-lt29-ornaments] svg'],
    ['template GPU volumes', '[data-lt29-ornaments] canvas'],
    ['max light', '[data-lt-light] video'],
    ['flare', '[data-lt-flare]'],
    ['gpu face', '[data-lt-gpu-face] canvas'],
    ['live ray', '[data-lt-live-ornament]'],
    ['accent', '[data-lt-accent]'],
  ];
  const style = document.createElement('style');
  style.textContent =
    '[data-testid="lower-third-layer"], [data-testid="lower-third-layer"] * { pointer-events: auto !important; }';
  document.head.appendChild(style);
  const SHAPES = 'path, rect, circle, ellipse, line, polyline, polygon';
  const alpha = (c: string): number => {
    const m = /rgba?\(([^)]+)\)/u.exec(c);
    if (!m) return c !== '' && c !== 'transparent' ? 1 : 0;
    const v = (m[1] ?? '').split(/[ ,/]+/u).filter(Boolean);
    return v.length > 3 ? Number(v[3]) : 1;
  };
  const boxPaints = (cs: CSSStyleDeclaration): boolean =>
    alpha(cs.backgroundColor) > 0 ||
    (cs.backgroundImage !== '' && cs.backgroundImage !== 'none') ||
    (cs.boxShadow !== '' && cs.boxShadow !== 'none') ||
    (['top', 'right', 'bottom', 'left'] as const).some(
      (k) =>
        parseFloat(cs.getPropertyValue(`border-${k}-width`)) > 0 &&
        alpha(cs.getPropertyValue(`border-${k}-color`)) > 0,
    ) ||
    (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0);
  const pseudo = (el: Element, which: '::before' | '::after'): boolean => {
    const cs = getComputedStyle(el, which);
    return cs.content !== '' && cs.content !== 'none' && cs.content !== 'normal' && boxPaints(cs);
  };
  const ownText = (el: Element): boolean =>
    [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim() !== '');
  const isLogo = (el: Element): boolean => el.tagName === 'IMG' && el.closest('[data-lt-logo]') !== null;
  const isWord = (el: Element): boolean => isLogo(el) || ownText(el);
  const fitted: [SVGElement, string][] = [];
  for (const sh of root.querySelectorAll<SVGElement>(SHAPES)) {
    const cs = getComputedStyle(sh);
    const fill = cs.fill !== 'none' && Number(cs.fillOpacity) > 0 && alpha(cs.fill) > 0;
    const stroke =
      cs.stroke !== 'none' &&
      Number(cs.strokeOpacity) > 0 &&
      alpha(cs.stroke) > 0 &&
      parseFloat(cs.strokeWidth) > 0;
    fitted.push([sh, sh.style.getPropertyValue('pointer-events')]);
    sh.style.setProperty(
      'pointer-events',
      fill ? 'visiblePainted' : stroke ? 'visibleStroke' : 'none',
      'important',
    );
  }
  const paints = (el: Element): boolean => {
    const t = el.tagName.toLowerCase();
    if (t === 'svg')
      return [...el.querySelectorAll<SVGElement>(SHAPES)].some(
        (sh) => sh.style.getPropertyValue('pointer-events') !== 'none',
      );
    if (el instanceof SVGElement) return true;
    if (t === 'canvas' || t === 'img' || t === 'video') return true;
    return boxPaints(getComputedStyle(el)) || pseudo(el, '::before') || pseudo(el, '::after');
  };
  const seen = (el: Element): number => {
    let o = 1;
    for (let e: Element | null = el; e && e !== root.parentElement; e = e.parentElement) {
      const cs = getComputedStyle(e);
      o *= Number(cs.opacity);
      if (cs.visibility === 'hidden' || cs.display === 'none') return 0;
    }
    return o;
  };
  const name = (el: Element): string => {
    const data = [...el.attributes]
      .filter((a) => a.name.startsWith('data-') && a.name !== 'data-orn12-cover')
      .map((a) => `[${a.name}${a.value ? `=${a.value}` : ''}]`)
      .join('');
    const cls = el.getAttribute('class');
    return `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${cls ? `.${cls.trim().split(/\s+/u).join('.')}` : ''}${data}`.slice(
      0,
      120,
    );
  };
  const out: LowerThirdLook = {
    ...none,
    symbols: [],
    read: [],
    parts: ornamentParts
      .filter(([, selector]) => root.querySelector(selector) !== null)
      .map(([part]) => part),
    phase: root.dataset['ltPhase'] ?? '',
    overlay: root.querySelector('svg[data-lt-motion29]') !== null,
  };
  // No symbols: the layer's only text is its own lines, and its only pictures are the user's logo.
  const allowed = lines.join('');
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = (n.textContent ?? '').replace(/\s+/gu, '');
    if (text !== '' && !allowed.replace(/\s+/gu, '').includes(text))
      out.symbols.push(`text "${text.slice(0, 24)}" in ${name(n.parentElement ?? root)}`);
    const parent = n.parentElement;
    if (text !== '' && parent && parent.getClientRects().length > 0 && seen(parent) >= 0.95) out.text += text;
  }
  for (const el of root.querySelectorAll(
    'img, image, use, text, foreignObject, symbol, object, embed, iframe',
  ))
    if (!isLogo(el)) out.symbols.push(`${el.tagName.toLowerCase()} ${name(el)}`);
  const covers = new Map<string, OrnamentCover>();
  try {
    const words = [...root.querySelectorAll('*')].filter(
      (el) => isWord(el) && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden',
    );
    for (const w of words) {
      const r = w.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      if (seen(w) <= 0.01) continue; // not shown yet (a letter still to come): nothing to cover
      out.words++;
      if (isLogo(w)) out.logo = true;
      const label = isLogo(w) ? '(logo)' : w.textContent.trim().slice(0, 24);
      const read = { word: label, shown: Math.round(seen(w) * 1000) / 1000, hit: 0, of: 0 };
      out.read.push(read);
      for (const fx of [0.1, 0.3, 0.5, 0.7, 0.9])
        for (const fy of [0.25, 0.5, 0.75]) {
          const x = r.left + r.width * fx;
          const y = r.top + r.height * fy;
          if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
          out.points++;
          read.of++;
          const hits = document.elementsFromPoint(x, y);
          if (!hits.some((el) => el === w || w.contains(el))) continue; // clipped out here: nothing to cover
          read.hit++;
          for (const el of hits) {
            if (el === w || w.contains(el) || el.contains(w)) break; // reached the word: nothing above it
            if (!root.contains(el)) continue; // another layer of the screen
            if (!paints(el)) continue; // a container that draws nothing itself
            if (
              isWord(el) ||
              ([...el.querySelectorAll('*')].some(isWord) && !el.querySelector('svg, canvas'))
            )
              continue; // another word, or a box holding only words
            const key = `${label} | ${name(el)}`;
            const was = covers.get(key);
            const op = seen(el);
            if (was) {
              was.points++;
              was.shown = Math.max(was.shown, op);
            } else {
              const mark =
                el.getAttribute('data-orn12-cover') ??
                String(document.querySelectorAll('[data-orn12-cover]').length);
              el.setAttribute('data-orn12-cover', mark);
              covers.set(key, {
                word: label,
                above: name(el),
                chain: name(el.parentElement ?? el),
                shown: op,
                points: 1,
                mark,
                rect: { x: r.left, y: r.top, width: r.width, height: r.height },
              });
            }
            break;
          }
        }
    }
  } finally {
    for (const [sh, was] of fitted)
      if (was) sh.style.setProperty('pointer-events', was);
      else sh.style.removeProperty('pointer-events');
    style.remove();
  }
  out.covers = [...covers.values()];
  return out;
}

export interface TransitionLook {
  /** The slide layer's data-transition while it plays ('' once it is over). */
  transition: string;
  words: number;
  points: number;
  /** Incoming words drawn less than 95 % opaque. */
  faint: { word: string; shown: number }[];
  /** Incoming words not drawn at a sampled point (clipped, not yet revealed). */
  clipped: { word: string; points: number }[];
  covers: OrnamentCover[];
  /** No incoming words drawn at all. */
  none: boolean;
  /** Text, pictures or glyph elements in a transition's own effect layers. */
  symbols: string[];
}

/** The slide layer on an output, now: the incoming words, and what is drawn above them. */
export function lookAtTransition(): TransitionLook {
  const out: TransitionLook = {
    transition: '',
    words: 0,
    points: 0,
    faint: [],
    clipped: [],
    covers: [],
    none: true,
    symbols: [],
  };
  const root = document.querySelector<HTMLElement>('[data-layer="slide"]');
  if (!root) return out;
  out.transition = root.dataset['transition'] ?? '';
  const style = document.createElement('style');
  style.textContent = '[data-layer="slide"], [data-layer="slide"] * { pointer-events: auto !important; }';
  document.head.appendChild(style);
  const SHAPES = 'path, rect, circle, ellipse, line, polyline, polygon';
  const alpha = (c: string): number => {
    const m = /rgba?\(([^)]+)\)/u.exec(c);
    if (!m) return c !== '' && c !== 'transparent' ? 1 : 0;
    const v = (m[1] ?? '').split(/[ ,/]+/u).filter(Boolean);
    return v.length > 3 ? Number(v[3]) : 1;
  };
  const boxPaints = (cs: CSSStyleDeclaration): boolean =>
    alpha(cs.backgroundColor) > 0 ||
    (cs.backgroundImage !== '' && cs.backgroundImage !== 'none') ||
    (cs.boxShadow !== '' && cs.boxShadow !== 'none') ||
    (['top', 'right', 'bottom', 'left'] as const).some(
      (k) =>
        parseFloat(cs.getPropertyValue(`border-${k}-width`)) > 0 &&
        alpha(cs.getPropertyValue(`border-${k}-color`)) > 0,
    ) ||
    (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0);
  const pseudo = (el: Element, which: '::before' | '::after'): boolean => {
    const cs = getComputedStyle(el, which);
    return cs.content !== '' && cs.content !== 'none' && cs.content !== 'normal' && boxPaints(cs);
  };
  const ownText = (el: Element): boolean =>
    [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim() !== '');
  const fitted: [SVGElement, string][] = [];
  for (const sh of root.querySelectorAll<SVGElement>(SHAPES)) {
    const cs = getComputedStyle(sh);
    const fill = cs.fill !== 'none' && Number(cs.fillOpacity) > 0 && alpha(cs.fill) > 0;
    const stroke =
      cs.stroke !== 'none' &&
      Number(cs.strokeOpacity) > 0 &&
      alpha(cs.stroke) > 0 &&
      parseFloat(cs.strokeWidth) > 0;
    fitted.push([sh, sh.style.getPropertyValue('pointer-events')]);
    sh.style.setProperty(
      'pointer-events',
      fill ? 'visiblePainted' : stroke ? 'visibleStroke' : 'none',
      'important',
    );
  }
  const paints = (el: Element): boolean => {
    const t = el.tagName.toLowerCase();
    if (t === 'svg')
      return [...el.querySelectorAll<SVGElement>(SHAPES)].some(
        (sh) => sh.style.getPropertyValue('pointer-events') !== 'none',
      );
    if (el instanceof SVGElement) return true;
    if (t === 'canvas' || t === 'img' || t === 'video') return true;
    if (ownText(el)) return true; // the outgoing slide's words count as a cover too
    return boxPaints(getComputedStyle(el)) || pseudo(el, '::before') || pseudo(el, '::after');
  };
  const seen = (el: Element): number => {
    let o = 1;
    for (let e: Element | null = el; e && e !== root.parentElement; e = e.parentElement) {
      const cs = getComputedStyle(e);
      o *= Number(cs.opacity);
      if (cs.visibility === 'hidden' || cs.display === 'none') return 0;
    }
    return o;
  };
  const name = (el: Element): string => {
    const data = [...el.attributes]
      .filter(
        (a) => a.name.startsWith('data-') && a.name !== 'data-fade-start' && a.name !== 'data-orn12-cover',
      )
      .map((a) => `[${a.name}${a.value ? `=${a.value.slice(0, 24)}` : ''}]`)
      .join('');
    return `${el.tagName.toLowerCase()}${data}`.slice(0, 120);
  };
  for (const el of root.querySelectorAll(
    '[data-transition-rework] text, [data-transition-rework] image, [data-transition-rework] use, [data-transition-rework] foreignObject, [data-transition-rework] img, [data-transition-parts] [data-transition-line] *',
  ))
    out.symbols.push(name(el));
  // The incoming words: their own layer while a move runs, else the incoming slide's, else the only slide's.
  const wordsIn = root.querySelector('[data-words-in]');
  const box =
    wordsIn && wordsIn.textContent.trim() !== '' ? wordsIn : (root.querySelector('[data-slide-in]') ?? root);
  const covers = new Map<string, OrnamentCover>();
  const clipped = new Map<string, number>();
  try {
    const words = [box, ...box.querySelectorAll('*')].filter(
      (el) => ownText(el) && el.getClientRects().length > 0 && seen(el) > 0.01,
    );
    out.none = words.length === 0;
    for (const w of words) {
      const r = w.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      out.words++;
      const label = w.textContent.trim().slice(0, 24);
      const op = seen(w);
      if (op < 0.95) out.faint.push({ word: label, shown: Math.round(op * 1000) / 1000 });
      // Its text's own line boxes (laid out, so a clip or a reveal does not change them): a point in the element's box
      // but beside a shorter line of its text (two centred lines of unlike length) is on no word, and is not probed.
      const range = document.createRange();
      range.selectNodeContents(w);
      const lines = [...range.getClientRects()];
      const onText = (x: number, y: number) =>
        lines.some((l) => x >= l.left && x <= l.right && y >= l.top && y <= l.bottom);
      for (const fx of [0.1, 0.3, 0.5, 0.7, 0.9])
        for (const fy of [0.25, 0.5, 0.75]) {
          const x = r.left + r.width * fx;
          const y = r.top + r.height * fy;
          if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
          if (!onText(x, y)) continue;
          out.points++;
          const hits = document.elementsFromPoint(x, y);
          if (!hits.some((el) => el === w || w.contains(el))) {
            clipped.set(label, (clipped.get(label) ?? 0) + 1);
            continue;
          }
          for (const el of hits) {
            if (el === w || w.contains(el) || el.contains(w)) break;
            if (box.contains(el) && ownText(el)) continue; // the incoming words' own neighbours
            const o = seen(el);
            if (!root.contains(el) || !paints(el) || o <= 0.01) continue;
            const key = `${label} | ${name(el)}`;
            const was = covers.get(key);
            if (was) {
              was.points++;
              was.shown = Math.max(was.shown, o);
            } else {
              const mark =
                el.getAttribute('data-orn12-cover') ??
                String(document.querySelectorAll('[data-orn12-cover]').length);
              el.setAttribute('data-orn12-cover', mark);
              covers.set(key, {
                word: label,
                above: name(el),
                chain: name(el.parentElement ?? el),
                shown: o,
                points: 1,
                mark,
                rect: { x: r.left, y: r.top, width: r.width, height: r.height },
              });
            }
            break;
          }
        }
    }
  } finally {
    for (const [sh, was] of fitted)
      if (was) sh.style.setProperty('pointer-events', was);
      else sh.style.removeProperty('pointer-events');
    style.remove();
  }
  out.covers = [...covers.values()];
  out.clipped = [...clipped].map(([word, points]) => ({ word, points }));
  return out;
}

/** Every cover mark taken off (after a moment's pixel comparison). */
export function clearCoverMarks(): void {
  for (const el of document.querySelectorAll('[data-orn12-cover]')) el.removeAttribute('data-orn12-cover');
}

/** One marked cover hidden (visibility only: nothing is laid out or drawn anew), or shown again. */
export function hideCover({ mark, hidden }: { mark: string; hidden: boolean }): void {
  for (const el of document.querySelectorAll<HTMLElement | SVGElement>(`[data-orn12-cover="${mark}"]`))
    if (hidden) el.style.setProperty('visibility', 'hidden', 'important');
    else el.style.removeProperty('visibility');
}
