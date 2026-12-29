import type { DeckEffect } from '../../../../shared/decks/deck';
import { deckBackgroundTarget } from '../../../../shared/decks/deck-motion';
import { pptxFormula, pptxFormulaMeasured, type ShapePlace } from '../../../../shared/decks/pptx-formula';
import { MAX_AUTO_ADVANCE_MS } from '../../../../shared/slides/model';
import type { XmlNode } from '../../files/xml';
import { type NativePptxTransition, nativePptxTransition } from './pptx-native-transition';

/*
 * What a PowerPoint slide does, read from its own XML (Session 54): its transition and the transition's sound, the
 * main sequence's click groups and how long each runs as PowerPoint plays it, and its videos and sounds with their
 * place, poster, trims, fades, volume, loop and when they start. ECMA-376 Part 1 §19.5 (timing) and [MS-PPTX]'s
 * p14 media. A deck's slides are shown as it was from this: the timed copy (./timed-copy.ts) chains the groups,
 * the cut (./cut.ts) finds them in the movie, and the deck's media become real media.
 *
 * Where a file holds both a newer form and its fallback (mc:AlternateContent), the newer one is read (p14's
 * transitions and their lengths), as PowerPoint 2010 and later read it.
 */

/** The deck's own transition into a slide. */
export interface PptxTransition {
  /** Its effect's name in the file (`p:fade`, `p:push`, `p14:vortex`, `p159:morph`), or '' for none (a cut). */
  name: string;
  durationMs: number;
  /** Its sound: a part of the deck (ppt/media/audio1.wav), and whether it loops until the next sound. */
  sound: { part: string; loop: boolean } | null;
  /** The deck's own "after N s" (advTm), or null. */
  advanceMs: number | null;
  /** Whole-slide motion to play without a baked clip, and whether it approximates the source. */
  native?: NativePptxTransition;
}

/** One group of the main sequence: what one click does (or what runs by itself as the slide comes in). */
export interface PptxGroup {
  /** It waits for a click; false for the first group when it starts with the slide. */
  byClick: boolean;
  /** How long it runs as PowerPoint plays it, its videos and sounds starting aside (ms). */
  lengthMs: number;
  /** It only starts videos or sounds: nothing in it moves. */
  mediaOnly: boolean;
  /** One turn of an effect in it that repeats until the slide ends (a spin), in ms; null for none. */
  repeatsMs: number | null;
  /** One turn of an effect in it that repeats until the next click (Session 54, C review), in ms; null for none. */
  untilClickMs: number | null;
}

/** When one of the slide's videos or sounds starts. */
export type PptxMediaStart =
  /** With a group of the main sequence (its index), this long after the group starts. */
  | { group: number; offsetMs: number }
  /** When its shape is clicked (a trigger), or by its own play button: never by Next. */
  | { clicked: true };

/** One of the slide's videos or sounds. */
export interface PptxMedia {
  kind: 'video' | 'audio';
  /** Its shape's id and name on the slide. */
  shapeId: string;
  name: string;
  /** Its file inside the deck (ppt/media/media1.mp4), or null when it is linked from outside it. */
  part: string | null;
  /** A linked file outside the deck: the path or file URL the deck names, or null. */
  link: string | null;
  /**
   * A file Drashti made of the deck's own parts, used as it is (alpha.28, #8: a Keynote soundtrack's songs joined into
   * one, ./key-soundtrack.ts); left out for every other.
   */
  file?: string;
  /** Where it sits, as fractions of the slide's width and height. */
  box: { x: number; y: number; w: number; h: number };
  /** The picture shown before it plays (a part of the deck), or null. */
  poster: string | null;
  /**
   * PowerPoint's trims: ms cut from its start, and ms cut from its END (p14:trim's `end`). A Keynote movie says where it
   * ends instead (alpha.28, #8): `endAtMs`, ms into the file.
   */
  trim: { startMs: number; endMs: number; endAtMs?: number } | null;
  fadeInMs: number;
  fadeOutMs: number;
  /** 0 to 1. */
  volume: number;
  muted: boolean;
  loop: boolean;
  start: PptxMediaStart;
  /** It plays on across this many slides (numSld), or null for its own. */
  acrossSlides: number | null;
  /** Hidden while it is not playing (showWhenStopped="0"). */
  hideWhenStopped: boolean;
  /** The group of its first entrance animation, before which it is not there (C review); null for none. */
  enterGroup: number | null;
  /** The group of its first exit animation, from which it is gone; null for none. */
  exitGroup: number | null;
}

export interface PptxDeckSlide {
  transition: PptxTransition | null;
  groups: PptxGroup[];
  media: PptxMedia[];
  /** Effects that run when a shape is clicked (a trigger's own sequence), videos' and sounds' starts aside. */
  triggers: number;
  /** Effects Drashti can play on editable shapes, and whether the original needs a movie when available. */
  motion?: { effects: DeckEffect[]; approximate: boolean };
}

/** A relationship of the slide's: its type and target (a part's path, or a link's own text when External). */
export interface SlideRel {
  type: string;
  target: string;
  external: boolean;
}

/** The slide's size in EMU (presentation.xml's p:sldSz). */
export interface SlideSize {
  cx: number;
  cy: number;
}

// ---- walking the tree ------------------------------------------------------------------------------

/** Children, with mc:AlternateContent read as its first choice (its fallback left out). */
function kids(node: XmlNode): XmlNode[] {
  const out: XmlNode[] = [];
  for (const c of node.children) {
    if (c.name === 'mc:AlternateContent') {
      const choice =
        c.children.find((x) => x.name === 'mc:Choice') ?? c.children.find((x) => x.name === 'mc:Fallback');
      if (choice) out.push(...kids(choice));
    } else out.push(c);
  }
  return out;
}

const kid = (node: XmlNode | undefined, name: string): XmlNode | undefined =>
  node ? kids(node).find((c) => c.name === name) : undefined;

/** No node: for a list that is not there. */
const NONE: XmlNode = { name: '', attrs: {}, children: [], text: '' };

function all(node: XmlNode, test: (n: XmlNode) => boolean, out: XmlNode[] = []): XmlNode[] {
  for (const c of kids(node)) {
    if (test(c)) out.push(c);
    all(c, test, out);
  }
  return out;
}

const num = (value: string | undefined): number | null => {
  if (value === undefined || value.trim() === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

/** A timing node's start delay (its first numeric `p:stCondLst/p:cond@delay`), 0 when none or "indefinite". */
function delayOf(cTn: XmlNode | undefined): number {
  for (const cond of kids(kid(cTn, 'p:stCondLst') ?? NONE))
    if (cond.name === 'p:cond') {
      const d = num(cond.attrs['delay']);
      if (d !== null) return Math.max(0, d);
    }
  return 0;
}

/** The cTn of a timing element: its own (p:par, p:seq) or its behaviour's (p:set, p:anim..., p:cmd). */
function cTnOf(node: XmlNode): XmlNode | undefined {
  return kid(node, 'p:cTn') ?? kid(kid(node, 'p:cBhvr'), 'p:cTn') ?? kid(kid(node, 'p:cMediaNode'), 'p:cTn');
}

/** An effect that starts a video or sound (its preset class is "mediacall"). */
const isMediaCall = (par: XmlNode) => kid(par, 'p:cTn')?.attrs['presetClass'] === 'mediacall';

/**
 * How long a timing node runs once started, its own delay aside (ms): its own `dur`, or its children's longest
 * (one after another in a p:seq), times its repeats and twice over when it plays back (`autoRev`). An endless
 * repeat counts one turn. Videos' and sounds' starts count nothing when `skipMedia` (the timed copy has none).
 */
function runLength(node: XmlNode, skipMedia: boolean): number {
  const cTn = cTnOf(node);
  if (!cTn) return 0;
  const repeat = cTn.attrs['repeatCount'];
  const times = repeat === undefined || repeat === 'indefinite' ? 1 : (num(repeat) ?? 1000) / 1000;
  const back = cTn.attrs['autoRev'] === '1' || cTn.attrs['autoRev'] === 'true' ? 2 : 1;
  const own = num(cTn.attrs['dur']);
  let base = 0;
  if (own !== null) base = own;
  else {
    const list = kid(cTn, 'p:childTnLst');
    const children = list
      ? kids(list).filter((c) => !(skipMedia && c.name === 'p:par' && isMediaCall(c)))
      : [];
    for (const c of children) {
      const span = delayOf(cTnOf(c)) + runLength(c, skipMedia);
      base = node.name === 'p:seq' ? base + span : Math.max(base, span);
    }
  }
  return Math.max(0, base * times * back);
}

/** Every effect (a p:par with a preset class) in a group, with when it starts within the group (ms). */
function effectsOf(group: XmlNode): { par: XmlNode; atMs: number }[] {
  const out: { par: XmlNode; atMs: number }[] = [];
  const visit = (par: XmlNode, at: number) => {
    const cTn = kid(par, 'p:cTn');
    if (!cTn) return;
    const start = at + delayOf(cTn);
    if (cTn.attrs['presetClass'] !== undefined) {
      out.push({ par, atMs: start });
      return;
    }
    for (const c of kids(kid(cTn, 'p:childTnLst') ?? NONE)) if (c.name === 'p:par') visit(c, start);
  };
  // The group's own delay is its click ("indefinite"): its sub-groups' delays count from the click.
  for (const c of kids(kid(kid(group, 'p:cTn'), 'p:childTnLst') ?? NONE)) if (c.name === 'p:par') visit(c, 0);
  return out;
}

/** The shape an effect works on (its behaviours' first target). */
function targetOf(par: XmlNode): string | null {
  const tgt = all(par, (n) => n.name === 'p:spTgt')[0];
  return tgt?.attrs['spid'] ?? null;
}

/** Whether a group waits for a click: every group does but a first one that begins with the slide. */
function waitsForClick(group: XmlNode): boolean {
  const conds = kids(kid(kid(group, 'p:cTn'), 'p:stCondLst') ?? NONE);
  if (conds.some((c) => c.attrs['evt'] === 'onBegin')) return false;
  return conds.some((c) => c.attrs['delay'] === 'indefinite');
}

/** The main sequence's groups (each a p:par of its cTn's childTnLst), in order. */
export function mainGroups(timing: XmlNode | undefined): XmlNode[] {
  if (!timing) return [];
  const main = all(timing, (n) => n.name === 'p:cTn' && n.attrs['nodeType'] === 'mainSeq')[0];
  const list = kid(main, 'p:childTnLst');
  return list ? kids(list).filter((c) => c.name === 'p:par') : [];
}

// ---- the transition ---------------------------------------------------------------------------------

/** PowerPoint's own lengths for a transition's speed (ECMA-376 §19.7.66: fast is the default). */
const SPEED_MS: Record<string, number> = { fast: 500, med: 750, slow: 1000 };

function readTransition(sld: XmlNode, rels: ReadonlyMap<string, SlideRel>): PptxTransition | null {
  const t = kid(sld, 'p:transition');
  if (!t) return null;
  const effect = kids(t).find((c) => c.name !== 'p:sndAc' && c.name !== 'p:extLst');
  const p14 = num(t.attrs['p14:dur']) ?? num(t.attrs['dur']);
  const durationMs = effect ? Math.round(p14 ?? SPEED_MS[t.attrs['spd'] ?? 'fast'] ?? 500) : 0;
  const native = nativePptxTransition(effect, durationMs);
  const advance = num(t.attrs['advTm']);
  const stSnd = kid(kid(t, 'p:sndAc'), 'p:stSnd');
  const snd = kid(stSnd, 'p:snd');
  const rel = snd ? rels.get(snd.attrs['r:embed'] ?? '') : undefined;
  return {
    name: effect?.name ?? '',
    durationMs,
    sound: rel && !rel.external ? { part: rel.target, loop: stSnd?.attrs['loop'] === '1' } : null,
    advanceMs: advance === null ? null : Math.min(MAX_AUTO_ADVANCE_MS, Math.max(0, Math.round(advance))),
    ...(native ? { native } : {}),
  };
}

// ---- the groups -------------------------------------------------------------------------------------

function readGroups(timing: XmlNode | undefined): PptxGroup[] {
  return mainGroups(timing).map((group) => {
    const effects = effectsOf(group);
    const seen = effects.filter((e) => !isMediaCall(e.par));
    // Its length as the timed copy plays it: each sub-group's start and its effects, videos and sounds aside.
    const lengthMs = Math.round(
      seen.reduce((longest, e) => Math.max(longest, e.atMs + runLength(e.par, true)), 0),
    );
    const endless = seen.filter((e) => kid(e.par, 'p:cTn')?.attrs['repeatCount'] === 'indefinite');
    // "Until Next Click": an endless repeat that ends at the next click (its end condition), not with the slide.
    const untilClick = (e: { par: XmlNode }) =>
      kids(kid(kid(e.par, 'p:cTn'), 'p:endCondLst') ?? NONE).some((c) => c.attrs['evt'] === 'onNext');
    const turnOf = (list: { par: XmlNode }[]) =>
      list.reduce((longest, e) => Math.max(longest, runLength(e.par, true)), 0);
    const toEnd = endless.filter((e) => !untilClick(e));
    const toClick = endless.filter(untilClick);
    return {
      byClick: waitsForClick(group),
      lengthMs,
      mediaOnly: seen.length === 0,
      repeatsMs: toEnd.length > 0 && turnOf(toEnd) > 0 ? Math.round(turnOf(toEnd)) : null,
      untilClickMs: toClick.length > 0 && turnOf(toClick) > 0 ? Math.round(turnOf(toClick)) : null,
    };
  });
}

// ---- shape animations -------------------------------------------------------------------------------

interface TimeWindow {
  start: number;
  end: number | null;
}

interface NativeSchedule {
  step: number;
  windows: Map<string, TimeWindow>;
  byNode: Map<XmlNode, TimeWindow>;
  /** Behaviours that go there and back (autoRev, alpha.28), their windows twice their own length. */
  reversed: Set<XmlNode>;
  effects: DeckEffect[];
  approximate: boolean;
}

const VISUAL_BEHAVIOURS = new Set([
  'p:set',
  'p:anim',
  'p:animEffect',
  'p:animMotion',
  'p:animScale',
  'p:animRot',
  'p:animClr',
]);
const EFFECT_NODE_TYPES = new Set(['clickEffect', 'withEffect', 'afterEffect']);

function nativeStart(tn: XmlNode, at: number, schedule: NativeSchedule): number {
  const conditions = kids(kid(tn, 'p:stCondLst') ?? NONE);
  if (conditions.length === 0) return at;

  // A par's children share its clock. PowerPoint encodes After Previous in a new delayed par.
  let first = Infinity;
  for (const cond of conditions) {
    const delay = num(cond.attrs['delay']);
    if (delay === null) continue;
    const evt = cond.attrs['evt'];
    const id = kid(cond, 'p:tn')?.attrs['val'];
    const window = id === undefined ? undefined : schedule.windows.get(id);
    const base =
      evt === undefined ? at : evt === 'onBegin' ? window?.start : evt === 'onEnd' ? window?.end : null;
    if (base == null) schedule.approximate = true;
    else first = Math.min(first, base + Math.max(0, delay));
  }
  if (first !== Infinity) return first;
  schedule.approximate = true;
  return at;
}

/**
 * An effect as Drashti draws it. `partial`: drawn by Drashti but not yet compared with PowerPoint's own movie, so a
 * slide using it keeps PowerPoint's video wherever one can be made, and Drashti plays it where none can.
 */
type NativeLook = Pick<
  DeckEffect,
  | 'kind'
  | 'direction'
  | 'verticalDirection'
  | 'degrees'
  | 'fade'
  | 'distance'
  | 'splitAxis'
  | 'scale'
  | 'scaleFrom'
  | 'shape'
  | 'inward'
  | 'spokes'
  | 'bars'
  | 'zoomAway'
> & { partial?: true };
type Direction = NonNullable<DeckEffect['direction']>;

const FLY_FROM = new Map<string, Direction>([
  ['1', 'down'],
  ['2', 'left'],
  ['4', 'up'],
  ['8', 'right'],
]);
const DIAGONAL_FLY = new Set(['3', '6', '9', '12']);
const OPPOSITE: Record<Direction, Direction> = {
  down: 'up',
  left: 'right',
  up: 'down',
  right: 'left',
};
const WIPE = new Map<string, Direction>([
  ['wipe(down)', 'down'],
  ['wipe(left)', 'left'],
  ['wipe(up)', 'up'],
  ['wipe(right)', 'right'],
]);

/** A pair of linear coordinates at the start and end of one animation behaviour. */
function animationValues(behaviour: XmlNode): [string, string] | null {
  const mode = behaviour.attrs['calcmode'];
  if (mode !== undefined && mode !== 'lin') return null;
  const values = kids(kid(behaviour, 'p:tavLst') ?? NONE);
  const [first, last] = values;
  if (
    values.length !== 2 ||
    first?.attrs['tm'] !== '0' ||
    last?.attrs['tm'] !== '100000' ||
    first.attrs['fmla'] ||
    last.attrs['fmla']
  )
    return null;
  const value = (n: XmlNode) => {
    const held = kid(n, 'p:val');
    const written = kid(held, 'p:strVal') ?? kid(held, 'p:fltVal') ?? kid(held, 'p:intVal');
    return written?.attrs['val']?.replace(/\s+/gu, '');
  };
  const from = value(first);
  const to = value(last);
  return from !== undefined && to !== undefined ? [from, to] : null;
}

function animationProperty(behaviour: XmlNode): string | undefined {
  return kid(kid(kid(behaviour, 'p:cBhvr'), 'p:attrNameLst'), 'p:attrName')?.text.trim();
}

/** A diagonal Fly has one linear track per axis, with the object's far edge outside the slide. */
function diagonalFly(behaviours: readonly XmlNode[], entering: boolean): NativeLook | null {
  const tracks = behaviours.filter((node) => node.name === 'p:anim');
  if (tracks.length !== 2) return null;
  const fromEdge = (axis: 'x' | 'y', extent: 'w' | 'h') => {
    const track = tracks.find((node) => animationProperty(node) === `ppt_${axis}`);
    const points = track ? animationValues(track) : null;
    if (!points) return null;
    const [away, rest] = entering ? points : [points[1], points[0]];
    if (rest !== `#ppt_${axis}`) return null;
    const half = `#ppt_${extent}/2`;
    if (away === `-${half}` || away === `0-${half}`) return 'min';
    if (away === `1+${half}`) return 'max';
    return null;
  };
  const horizontal = fromEdge('x', 'w');
  const vertical = fromEdge('y', 'h');
  if (!horizontal || !vertical) return null;
  return {
    kind: 'fly',
    direction: (horizontal === 'min') === entering ? 'right' : 'left',
    verticalDirection: (vertical === 'min') === entering ? 'down' : 'up',
  };
}

function uniformScale(point: XmlNode | undefined): number | null {
  const x = num(point?.attrs['x']);
  const y = num(point?.attrs['y']);
  return x !== null && x === y && x >= 0 && x <= 1_000_000 ? x / 100_000 : null;
}

function zoomLimit(behaviours: readonly XmlNode[], entering: boolean): number | null {
  const scales = behaviours.filter((node) => node.name === 'p:animScale' || node.name === 'p:anim');
  const [first] = scales;
  if (scales.length === 1 && first?.name === 'p:animScale') {
    const from = uniformScale(kid(first, 'p:from'));
    const to = uniformScale(kid(first, 'p:to'));
    return (entering ? to : from) === 1 ? (entering ? from : to) : null;
  }
  const dimensions = new Map<string, number>();
  for (const node of scales) {
    const property = animationProperty(node);
    const points = animationValues(node);
    if (!points || (property !== 'ppt_w' && property !== 'ppt_h')) return null;
    const base = `#${property}`;
    const [small, full] = entering ? points : [points[1], points[0]];
    if (full !== base || dimensions.has(property)) return null;
    const factor =
      small === '0'
        ? 0
        : small.startsWith(`${base}*`)
          ? num(small.slice(base.length + 1))
          : small.endsWith(`*${base}`)
            ? num(small.replace(`*${base}`, ''))
            : null;
    if (factor === null || factor < 0 || factor > 10) return null;
    dimensions.set(property, factor);
  }
  const width = dimensions.get('ppt_w');
  return width !== undefined && dimensions.get('ppt_h') === width ? width : null;
}

function floatLook(behaviours: readonly XmlNode[], entering: boolean): NativeLook | null {
  const movement = behaviours.filter((node) => node.name === 'p:anim');
  let look: NativeLook | null = null;
  for (const node of movement) {
    const property = animationProperty(node);
    const points = animationValues(node);
    if (!points || (property !== 'ppt_x' && property !== 'ppt_y')) return null;
    const [away, rest] = entering ? points : [points[1], points[0]];
    const origin = `#${property}`;
    if (rest !== origin || !away.startsWith(origin)) return null;
    if (away === origin) continue;
    const offset = away.slice(origin.length);
    if (!/^[+-](?:\d+(?:\.\d*)?|\.\d+)$/u.test(offset)) return null;
    const displacement = Number(offset) * (entering ? -1 : 1);
    const distance = Math.abs(displacement);
    if (distance === 0) continue;
    if (distance > 1 || look) return null;
    const direction =
      property === 'ppt_x' ? (displacement < 0 ? 'left' : 'right') : displacement < 0 ? 'up' : 'down';
    // As PowerPoint's own movie shows it (13 Nov 2026): its straight move and even fade, within half a pixel.
    look = { kind: 'float', direction, distance };
  }
  return look;
}

/** A turn's degrees from where it starts to where the shape rests (an entrance), or the other way (an exit). */
function turnOf(track: XmlNode | undefined, entering: boolean): number | null {
  const points = track ? animationValues(track) : null;
  if (!points) return null;
  const [away, rest] = entering ? points : [points[1], points[0]];
  const from = num(away);
  const to = num(rest);
  return from !== null && to !== null && Math.abs(from - to) <= 3600 ? from - to : null;
}

/** Shapes of every kind of size and place, to tell whether a Basic Zoom's width and height grow alike. */
const SOME_PLACES: readonly ShapePlace[] = [
  { x: 0.39, y: 0.39, w: 0.2, h: 0.21 },
  { x: 0.3, y: 0.7, w: 0.6, h: 0.9 },
  { x: 0.8, y: 0.2, w: 1, h: 0.4 },
  { x: 0.1, y: 0.9, w: 0.05, h: 0.5 },
  { x: 0.5, y: 0.5, w: 1, h: 1 },
];

/**
 * A Basic Zoom's tracks as PowerPoint writes them: its width and height (and for some its centre), each from where it
 * is away from rest to where the shape rests (#ppt_w, #ppt_h, #ppt_x, #ppt_y), the far value one of PowerPoint's own
 * formulas Drashti reads; the width and height growing alike. Null for anything else.
 */
function zoomTracks(behaviours: readonly XmlNode[], entering: boolean): DeckEffect['zoomAway'] | null {
  const away = new Map<string, string>();
  for (const node of behaviours) {
    if (node.name === 'p:animScale') return null;
    if (node.name !== 'p:anim') continue;
    const property = animationProperty(node);
    const points = animationValues(node);
    const key = /^ppt_([xywh])$/u.exec(property ?? '')?.[1];
    if (!points || !key || away.has(key)) return null;
    const [far, rest] = entering ? points : [points[1], points[0]];
    const formula = pptxFormula(far);
    if (
      rest !== `#${String(property)}` ||
      !formula ||
      !SOME_PLACES.every((place) => Number.isFinite(formula(place)))
    )
      return null;
    away.set(key, far);
  }
  const w = away.get('w');
  const h = away.get('h');
  const width = w === undefined ? null : pptxFormula(w);
  const height = h === undefined ? null : pptxFormula(h);
  if (w === undefined || h === undefined || !width || !height) return null;
  const alike = SOME_PLACES.every((place) => {
    const across = width(place) / place.w;
    return across >= 0 && Math.abs(across - height(place) / place.h) <= 1e-9 * Math.max(1, across);
  });
  if (!alike) return null;
  const x = away.get('x');
  const y = away.get('y');
  return { w, h, ...(x === undefined ? {} : { x }), ...(y === undefined ? {} : { y }) };
}

/**
 * Basic Zoom, as PowerPoint's own movie shows it (13 Nov 2026): each of its tracks played evenly as written, from where
 * the shape is away from rest to where it rests. In grows from nothing where the shape stands (and leaves back to
 * nothing); Out, In Slightly, In From Screen Center and Out From Screen Bottom start from the size and place their
 * tracks say, PowerPoint's own formulas of the shape's place and size, worked out for the shape as it is drawn; leaving,
 * Out, In Slightly, In To Screen Center and Out To Screen Bottom end there (runs 2 and 3, each within a pixel; Out To
 * Screen Bottom's last sliver across the slide's foot within by its edges, its own movie's whole pixels and 1/600 s
 * frame times). A formula Drashti reads but PowerPoint's movies never showed keeps the video (EF-2).
 */
function basicZoom(behaviours: readonly XmlNode[], entering: boolean): NativeLook {
  if (zoomLimit(behaviours, entering) === 0) return { kind: 'zoom' };
  const zoomAway = zoomTracks(behaviours, entering);
  if (!zoomAway) return { kind: 'zoom', partial: true };
  // A formula read but never compared with PowerPoint's own movie: drawn as written, keeping the video (EF-2).
  const measured = [zoomAway.w, zoomAway.h, zoomAway.x, zoomAway.y].every(
    (formula) => formula === undefined || pptxFormulaMeasured(formula),
  );
  return {
    kind: 'zoom',
    zoomAway,
    ...(measured ? {} : { partial: true }),
  };
}

/**
 * Grow & Turn (Shrink & Turn as it leaves): the gallery Zoom's scale and fade, turning as it grows. As PowerPoint writes
 * it, it plays as PowerPoint's own movie shows it (13 Nov 2026: within half a pixel and a degree); a size or turn Drashti
 * cannot read is drawn the closest way.
 */
function growAndTurn(behaviours: readonly XmlNode[], entering: boolean): NativeLook {
  const turns = behaviours.filter(
    (node) => node.name === 'p:anim' && animationProperty(node) === 'style.rotation',
  );
  const scale = zoomLimit(
    behaviours.filter((node) => !turns.includes(node)),
    entering,
  );
  const degrees = turns.length === 1 ? turnOf(turns[0], entering) : null;
  return scale === null || degrees === null
    ? { kind: 'zoom', fade: true, partial: true }
    : { kind: 'zoom', fade: true, scale, ...(degrees === 0 ? {} : { degrees }) };
}

const OUTLINES = ['circle', 'box', 'diamond', 'plus'] as const;
const RANDOM_BARS = new Map<string, NonNullable<DeckEffect['bars']>>([
  ['randombar(horizontal)', 'horizontal'],
  ['randombar(vertical)', 'vertical'],
]);
/**
 * Split out from the middle and in from both edges ("In": coming in or leaving, its edges travel from the box's own
 * edges to its middle). As PowerPoint's own movie shows all eight (13 Nov 2026): its soft edges and its exits within a
 * pixel (shared/decks/deck-motion.ts, deckSplitShows).
 */
const SPLITS = new Map<string, NativeLook>([
  ['barn(outvertical)', { kind: 'split', splitAxis: 'x' }],
  ['barn(outhorizontal)', { kind: 'split', splitAxis: 'y' }],
  ['barn(invertical)', { kind: 'split', splitAxis: 'x', inward: true }],
  ['barn(inhorizontal)', { kind: 'split', splitAxis: 'y', inward: true }],
]);

/**
 * Office's own reveal filters (ECMA-376 §19.5.3) that Drashti draws itself: Shape's circle, box, diamond and plus with
 * PowerPoint's soft edge (shared/decks/deck-motion.ts, deckShapeShows), exact in all sixteen ways, In and Out, coming in and
 * leaving (PowerPoint's own movies, runs 2, 3 and 4 at 16:9 and 4:3: within a pixel or two and a frame, a frame's shape
 * judged from 1 % of the box and its amount on every frame; under that, a trace's centre, size and turn are the movie's
 * encoding: C21); and, by masks, Wheel's spokes (as PowerPoint sweeps them in its movie of run 6: in the box's own
 * proportions, leaving the same way round, with its soft edge) and Random Bars (hair-thin bars fading in their own fixed
 * turns, as much showing at every moment as PowerPoint's rows: Q60-15), so a slide using one keeps PowerPoint's video
 * wherever one can be made and plays these where none can.
 */
function filterLook(filter: string | undefined): NativeLook | null {
  if (!filter) return null;
  const outline = OUTLINES.find((shape) => filter === `${shape}(in)` || filter === `${shape}(out)`);
  if (outline)
    return {
      kind: 'shape',
      shape: outline,
      ...(filter.endsWith('(in)') ? { inward: true } : {}),
    };
  const wheel = /^wheel\(([12348])\)$/u.exec(filter);
  if (wheel) return { kind: 'wheel', spokes: Number(wheel[1]), partial: true };
  const bars = RANDOM_BARS.get(filter);
  return bars ? { kind: 'bars', bars, partial: true } : null;
}

/** A number as a motion path writes one. */
const PATH_NUMBER = /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?$/iu;

/**
 * A motion path's way as PowerPoint writes it (ECMA-376 §19.5.4, p:animMotion's path): M (where it starts), then L
 * (straight lines), C (cubic curves: two control points and an end) and Z (back to the start), ended by E; its points
 * shares of the slide's width and height. As DeckEffect.path keeps it; null for anything else (another command, a
 * second start, no way at all).
 */
function motionPath(written: string | undefined): number[][] | null {
  const tokens = (written ?? '')
    .replace(/([A-Za-z])/gu, ' $1 ')
    .trim()
    .split(/[\s,]+/u);
  const path: number[][] = [];
  let i = 0;
  const numbers = (count: number): number[] | null => {
    const out: number[] = [];
    for (let k = 0; k < count; k++) {
      const token = tokens[i++];
      const value = Number(token);
      if (token === undefined || !PATH_NUMBER.test(token) || !(Math.abs(value) <= 100)) return null;
      out.push(value);
    }
    return out;
  };
  const more = () => PATH_NUMBER.test(tokens[i] ?? '');
  let start: number[] | null = null;
  let ended = false;
  while (i < tokens.length && !ended) {
    const command = tokens[i++];
    if (command === 'E') ended = true;
    else if (command === 'M') {
      if (start) return null;
      start = numbers(2);
      if (!start) return null;
      path.push(start);
    } else if (!start) return null;
    else if (command === 'L' || command === 'C')
      do {
        const point = numbers(command === 'L' ? 2 : 6);
        if (!point) return null;
        path.push(point);
      } while (more());
    else if (command === 'Z') path.push([...start]);
    else return null;
  }
  return i === tokens.length && path.length >= 2 && path.length <= 1000 ? path : null;
}

/**
 * A motion path (p:animMotion) Drashti draws: its way from the shape's own place; null when it cannot read it (from,
 * to or by in place of a path, or a path it cannot read). `partial` when it is drawn as written but PowerPoint's own
 * movie has not yet shown it so: any way but one straight line (Drashti paces turns, curves and a close evenly, as
 * SMIL's animateMotion does), drawn from elsewhere than the shape's own place (origin other than "layout"), or turned.
 */
function motionOf(node: XmlNode): { path: number[][]; partial: boolean } | null {
  if (kid(node, 'p:by') || kid(node, 'p:from') || kid(node, 'p:to')) return null;
  const path = motionPath(node.attrs['path']);
  if (!path) return null;
  const straight = path.length === 2 && path[1]?.length === 2;
  const turned = (num(node.attrs['rAng']) ?? 0) !== 0;
  return { path, partial: !straight || turned || node.attrs['origin'] !== 'layout' };
}

/**
 * The words' colour as a p:animClr gives it (ECMA-376 §19.5.2): to one sRGB colour of the deck's own ("RRGGBB"), on
 * the text (style.color), in its RGB space. Null for anything else: a theme's colour or one changed by a modifier,
 * from or by, a fill's or a line's colour, or HSL.
 */
function textColourOf(node: XmlNode): string | null {
  const space = node.attrs['clrSpc'];
  if ((space !== undefined && space !== 'rgb') || animationProperty(node) !== 'style.color') return null;
  if (kid(node, 'p:from') || kid(node, 'p:by')) return null;
  const to = kids(kid(node, 'p:to') ?? NONE);
  const [colour] = to;
  if (to.length !== 1 || colour?.name !== 'a:srgbClr' || kids(colour).length > 0) return null;
  const value = colour.attrs['val'] ?? '';
  return /^[0-9A-Fa-f]{6}$/u.test(value) ? value.toUpperCase() : null;
}

function nativeLook(
  tn: XmlNode,
  phase: DeckEffect['phase'],
  behaviours: readonly XmlNode[],
): NativeLook | null {
  const preset = tn.attrs['presetID'];
  if (phase === 'emphasis') {
    const rot = behaviours.find((n) => n.name === 'p:animRot');
    const degrees = num(rot?.attrs['by']);
    if (tn.attrs['presetClass'] !== 'emph') return null;
    if (preset === '8' && degrees !== null) return { kind: 'spin', degrees: degrees / 60_000 };
    if (preset === '6') {
      const scale = behaviours.find((node) => node.name === 'p:animScale');
      if (!scale || cTnOf(scale)?.attrs['fill'] === 'remove') return null;
      const by = kid(scale, 'p:by');
      const from = kid(scale, 'p:from');
      const to = kid(scale, 'p:to');
      const amount = uniformScale(by);
      if (by && !from && !to)
        // As PowerPoint's own movie shows it (13 Nov 2026): an even scale about its centre, within half a pixel.
        return amount !== null && amount > 0 ? { kind: 'grow-shrink', scale: amount } : null;
      // From a size (its own when none is given) to another, as the owner's decks write it (alpha.28): the same scale.
      const end = uniformScale(to);
      const start = from ? uniformScale(from) : 1;
      if (!by && end !== null && start !== null)
        return { kind: 'grow-shrink', scale: end, ...(start === 1 ? {} : { scaleFrom: start }) };
    }
    return null;
  }
  if (tn.attrs['presetClass'] !== 'entr' && tn.attrs['presetClass'] !== 'exit') return null;
  const filter = behaviours
    .find((n) => n.name === 'p:animEffect')
    ?.attrs['filter']?.trim()
    .toLowerCase();
  if (preset === '1' && behaviours.some((n) => n.name === 'p:set')) return { kind: 'appear' };
  if (preset === '10' && filter === 'fade') return { kind: 'fade' };
  if (preset === '2') {
    const subtype = tn.attrs['presetSubtype'] ?? '';
    if (DIAGONAL_FLY.has(subtype)) return diagonalFly(behaviours, phase === 'in');
    const direction = FLY_FROM.get(subtype);
    return direction ? { kind: 'fly', direction: phase === 'out' ? OPPOSITE[direction] : direction } : null;
  }
  if (preset === '22') {
    const direction = WIPE.get(filter ?? '');
    // PowerPoint's own movies (11 Dec 2026): an entrance's wipe(right) comes in from the box's right side, its edge
    // travelling left (Drashti's direction: run 7); an exit's wipe(down) hides the box's bottom first and wipe(left) its
    // left (run 8), as read before.
    return direction ? { kind: 'wipe', direction: phase === 'in' ? OPPOSITE[direction] : direction } : null;
  }
  if (preset === '23' && behaviours.some((n) => n.name === 'p:anim' || n.name === 'p:animScale')) {
    // Zoom as the owner's deck writes it (alpha.28): one p:animScale from a size to its own (or back), with a fade or
    // none, on one clock: drawn as written, the gallery Zoom's way.
    const scaled = behaviours.filter((n) => n.name === 'p:animScale');
    const far = zoomLimit(behaviours, phase === 'in');
    if (scaled.length === 1 && !behaviours.some((n) => n.name === 'p:anim') && far !== null && far > 0)
      return { kind: 'zoom', scale: far, ...(filter === 'fade' ? { fade: true as const } : {}) };
    return basicZoom(behaviours, phase === 'in');
  }
  if (preset === '53' && filter === 'fade') {
    const scale = zoomLimit(behaviours, phase === 'in');
    return scale === null ? { kind: 'zoom', fade: true, partial: true } : { kind: 'zoom', fade: true, scale };
  }
  if ((preset === '42' || preset === '47') && filter === 'fade') return floatLook(behaviours, phase === 'in');
  if (preset === '16') return SPLITS.get(filter ?? '') ?? null;
  if (preset === '31' && filter === 'fade') return growAndTurn(behaviours, phase === 'in');
  // Bounce's own path (its falls and squashes) is not read: Drashti drops the shape in with a bounce of its own.
  if (preset === '26') return { kind: 'bounce', partial: true };
  return filterLook(filter);
}

const PLAYED_BEHAVIOURS: Record<DeckEffect['kind'], readonly string[]> = {
  appear: ['p:set'],
  fade: ['p:animEffect'],
  fly: ['p:anim'],
  wipe: ['p:animEffect'],
  zoom: ['p:anim', 'p:animScale'],
  spin: ['p:animRot'],
  pulse: [],
  float: ['p:anim', 'p:animEffect'],
  split: ['p:animEffect'],
  'grow-shrink': ['p:animScale'],
  shape: ['p:animEffect'],
  wheel: ['p:animEffect'],
  bars: ['p:animEffect'],
  bounce: ['p:anim', 'p:animEffect', 'p:animScale', 'p:animMotion', 'p:animRot'],
};

/** Repeats, playing back, an early end, or text built word by word or letter by letter (p:iterate). */
function unsupportedTiming(tn: XmlNode): boolean {
  const { repeatCount, repeatDur, autoRev } = tn.attrs;
  return (
    (repeatCount !== undefined && repeatCount !== '1000') ||
    repeatDur !== undefined ||
    autoRev === '1' ||
    autoRev === 'true' ||
    kid(tn, 'p:endCondLst') !== undefined ||
    kid(tn, 'p:iterate') !== undefined
  );
}

/**
 * There and back, and nothing else unusual (alpha.28): ECMA-376 autoRev plays the node's own length forward, then the
 * same backwards (SMIL's autoReverse), each way smoothed by its accel and decel.
 */
function onlyReverses(tn: XmlNode): boolean {
  const { repeatCount, repeatDur, autoRev } = tn.attrs;
  return (
    (autoRev === '1' || autoRev === 'true') &&
    (repeatCount === undefined || repeatCount === '1000') &&
    repeatDur === undefined &&
    kid(tn, 'p:endCondLst') === undefined &&
    kid(tn, 'p:iterate') === undefined
  );
}

/** A timing node's smooth start and smooth end (accel, decel), as shares of its duration. */
function easeOf(tn: XmlNode): [number, number] {
  const share = (value: string | undefined) => Math.min(1, Math.max(0, num(value) ?? 0) / 100_000);
  return [share(tn.attrs['accel']), share(tn.attrs['decel'])];
}

/** An effect's smooth start and end: its own, or the one all its behaviours share; null when they differ. */
function smoothing(tn: XmlNode, behaviours: readonly XmlNode[]): [number, number] | null {
  const own = easeOf(tn);
  const inner = behaviours.flatMap((behaviour) => {
    const clock = cTnOf(behaviour);
    return clock && clock !== tn ? [easeOf(clock)] : [];
  });
  const [first] = inner;
  if (!first || inner.every(([a, d]) => a === 0 && d === 0)) return own[0] + own[1] <= 1 ? own : null;
  if (own[0] > 0 || own[1] > 0) return null;
  return first[0] + first[1] <= 1 && inner.every(([a, d]) => a === first[0] && d === first[1]) ? first : null;
}

/** Each paragraph range (first and last, from 0) a text effect's targets name, joined; null for anything else. */
function paragraphRange(targets: readonly XmlNode[]): [number, number] | null {
  let first = Infinity;
  let last = -Infinity;
  for (const target of targets) {
    const range = kid(kid(target, 'p:txEl'), 'p:pRg');
    const from = num(range?.attrs['st']);
    const to = num(range?.attrs['end']);
    if (from === null || to === null || !Number.isSafeInteger(from) || !Number.isSafeInteger(to)) return null;
    if (from < 0 || to < from || to > 9999) return null;
    first = Math.min(first, from);
    last = Math.max(last, to);
  }
  return Number.isFinite(first) ? [first, last] : null;
}

/** Office writes a visibility set alongside a fade or move, at its first or last frame. */
function matchesVisibilitySet(
  behaviour: XmlNode,
  clock: TimeWindow | undefined,
  phase: DeckEffect['phase'],
  start: number,
  end: number,
): boolean {
  const value = kid(kid(behaviour, 'p:to'), 'p:strVal')?.attrs['val'];
  if (
    animationProperty(behaviour) !== 'style.visibility' ||
    clock?.end == null ||
    clock.end - clock.start !== 1
  )
    return false;
  if (phase === 'in') return value === 'visible' && clock.start === start;
  return phase === 'out' && value === 'hidden' && (clock.start === end || clock.end === end);
}

function addNativeEffect(node: XmlNode, tn: XmlNode, window: TimeWindow, schedule: NativeSchedule): void {
  const behaviours = [
    ...(VISUAL_BEHAVIOURS.has(node.name) ? [node] : []),
    ...all(node, (n) => VISUAL_BEHAVIOURS.has(n.name)),
  ];
  const targets = behaviours.flatMap((behaviour) =>
    kids(kid(kid(behaviour, 'p:cBhvr'), 'p:tgtEl') ?? NONE).filter((target) => target.name === 'p:spTgt'),
  );
  const shapeId = targets[0]?.attrs['spid'];
  if (!shapeId || targets.some((target) => target.attrs['spid'] !== shapeId)) {
    schedule.approximate = true;
    return;
  }
  const subtarget = targets.some((target) => kids(target).length > 0);
  const textRange = targets.some((target) => kid(target, 'p:txEl') !== undefined);
  const background = !textRange && targets.some((target) => kid(target, 'p:bg') !== undefined);
  const cls = tn.attrs['presetClass'];
  const transition = behaviours.find((n) => n.name === 'p:animEffect')?.attrs['transition'];
  const phase =
    subtarget && !textRange && !background
      ? 'emphasis'
      : cls === 'entr'
        ? 'in'
        : cls === 'exit'
          ? 'out'
          : cls === undefined && (transition === 'in' || transition === 'out')
            ? transition
            : 'emphasis';
  const paragraphs = textRange && phase !== 'emphasis' ? paragraphRange(targets) : null;
  const native = subtarget && !paragraphs && !background ? null : nativeLook(tn, phase, behaviours);
  // A paragraph build shows or hides each paragraph by itself: at once for Appear, anything else as a fade.
  const selected: NativeLook = paragraphs
    ? { kind: native?.kind === 'appear' ? 'appear' : 'fade' }
    : (native ?? { kind: phase === 'emphasis' ? 'pulse' : 'fade' });
  const { partial, ...look } = selected;
  // A motion path and the words' colour go with an effect Drashti draws itself, whatever it is (alpha.28): one of each.
  const extras = native && !paragraphs && look.kind !== 'bounce';
  const ways = extras ? behaviours.filter((b) => b.name === 'p:animMotion') : [];
  const way = ways.length === 1 && ways[0] ? motionOf(ways[0]) : null;
  const tints = extras ? behaviours.filter((b) => b.name === 'p:animClr') : [];
  const color = tints.length === 1 && tints[0] ? textColourOf(tints[0]) : null;
  const played = [
    ...(look.kind === 'zoom' && look.fade
      ? [...PLAYED_BEHAVIOURS.zoom, 'p:animEffect']
      : PLAYED_BEHAVIOURS[look.kind]),
    ...(way ? ['p:animMotion'] : []),
    ...(color ? ['p:animClr'] : []),
  ];
  const clocks = behaviours
    .filter((b) => played.includes(b.name))
    .map((b) => schedule.byNode.get(b))
    .filter((clock) => clock !== undefined);
  const start = clocks.length > 0 ? Math.min(...clocks.map((w) => w.start)) : window.start;
  const end = clocks.length > 0 ? Math.max(...clocks.map((w) => w.end ?? w.start)) : (window.end ?? start);
  const delayMs = Math.round(start);
  const durationMs = look.kind === 'appear' ? 0 : Math.round(end - start);
  if (!Number.isSafeInteger(delayMs) || !Number.isSafeInteger(durationMs)) {
    schedule.approximate = true;
    return;
  }
  const moving = behaviours.filter((b) => b.name !== 'p:set' && played.includes(b.name));
  const ease = smoothing(tn, moving);
  // There and back: an emphasis whose every moving behaviour goes and comes back; any mix keeps PowerPoint's video.
  const reversing = moving.filter((b) => schedule.reversed.has(b)).length;
  const autoReverse = reversing > 0 && reversing === moving.length && phase === 'emphasis';
  if (reversing > 0 && !autoReverse) schedule.approximate = true;
  if (
    !native ||
    partial ||
    way?.partial === true ||
    background ||
    // A paragraph build is drawn exactly when each paragraph only shows at its click (Appear): its own opacity.
    (paragraphs && native.kind !== 'appear') ||
    // A smooth start or end (accel, decel) is the timing node's own clock (ECMA-376 p:cTn): every behaviour under it
    // runs on the same smoothed time, whatever the effect, as Drashti plays it (shared/decks/deck-motion.ts, smoothedProgress:
    // PowerPoint's half-cosine ramps, compared with its movie for a Fly, a Float and a Grow/Shrink on 13 Nov 2026;
    // alpha.28's run 7 compares a Fade, a Grow/Shrink and a Wipe so eased).
    !ease ||
    durationMs < 0 ||
    (durationMs === 0 && look.kind !== 'appear') ||
    behaviours.some(
      (b) =>
        !played.includes(b.name) &&
        (b.name !== 'p:set' || !matchesVisibilitySet(b, schedule.byNode.get(b), phase, start, end)),
    ) ||
    clocks.some((w) => w.start !== start || w.end !== end)
  )
    schedule.approximate = true;
  const effect: DeckEffect = {
    shapeId: background ? deckBackgroundTarget(shapeId) : shapeId,
    step: schedule.step,
    phase,
    ...look,
    delayMs,
    durationMs: Math.max(0, durationMs),
    ...(ease && ease[0] > 0 ? { accel: ease[0] } : {}),
    ...(ease && ease[1] > 0 ? { decel: ease[1] } : {}),
    ...(autoReverse ? { autoReverse: true } : {}),
    ...(way ? { path: way.path } : {}),
    ...(color ? { color } : {}),
    ...(paragraphs ? { paragraphs } : {}),
  };
  schedule.effects.push(effect);
}

/** Resolve time-node references and parallel/serial delays relative to this click. */
function scheduleNative(
  node: XmlNode,
  at: number,
  schedule: NativeSchedule,
  insideEffect = false,
  click = false,
): TimeWindow {
  const tn = cTnOf(node);
  if (!tn) return { start: at, end: at };
  const start = click ? at : nativeStart(tn, at, schedule);
  const window: TimeWindow = { start, end: null };
  const id = tn.attrs['id'];
  if (id !== undefined) schedule.windows.set(id, window);
  if (isMediaCall(node)) {
    window.end = start;
    return window;
  }

  schedule.byNode.set(node, window);
  const effect =
    !insideEffect &&
    (tn.attrs['presetClass'] !== undefined ||
      EFFECT_NODE_TYPES.has(tn.attrs['nodeType'] ?? '') ||
      VISUAL_BEHAVIOURS.has(node.name));
  let end = start;
  for (const child of kids(kid(tn, 'p:childTnLst') ?? NONE)) {
    const timed = scheduleNative(
      child,
      node.name === 'p:seq' ? end : start,
      schedule,
      insideEffect || effect,
    );
    end = Math.max(end, timed.end ?? timed.start);
  }

  const duration = num(tn.attrs['dur']);
  window.end = duration === null ? end : start + Math.max(0, duration);
  const [accel, decel] = easeOf(tn);
  // An effect's own smooth start and end, and its behaviours', are played; any other node's are not.
  if ((accel > 0 || decel > 0) && !effect && !(insideEffect && VISUAL_BEHAVIOURS.has(node.name)))
    schedule.approximate = true;
  if (insideEffect && VISUAL_BEHAVIOURS.has(node.name) && duration !== null && onlyReverses(tn)) {
    window.end = start + 2 * Math.max(0, duration);
    schedule.reversed.add(node);
  } else if (unsupportedTiming(tn)) {
    schedule.approximate = true;
    window.end = start + runLength(node, true);
  }
  if (effect) addNativeEffect(node, tn, window, schedule);
  return window;
}

function readNativeMotion(timing: XmlNode | undefined): PptxDeckSlide['motion'] {
  if (!timing) return undefined;
  const visual = all(timing, (n) => VISUAL_BEHAVIOURS.has(n.name));
  if (visual.length === 0) return undefined;
  const anchors = all(
    timing,
    (n) => n.name === 'p:cTn' && (n.attrs['nodeType'] === 'tmRoot' || n.attrs['nodeType'] === 'mainSeq'),
  ).flatMap((n): [string, TimeWindow][] => (n.attrs['id'] ? [[n.attrs['id'], { start: 0, end: null }]] : []));
  const schedule: NativeSchedule = {
    step: 0,
    windows: new Map(anchors),
    byNode: new Map(),
    reversed: new Set(),
    effects: [],
    approximate: false,
  };
  for (const group of mainGroups(timing)) {
    const click = waitsForClick(group);
    if (click) {
      schedule.step++;
      schedule.windows = new Map(anchors);
    }
    scheduleNative(group, 0, schedule, false, click);
  }
  return {
    effects: schedule.effects.sort((a, b) => a.step - b.step || a.delayMs - b.delayMs),
    approximate: schedule.approximate || visual.some((n) => !schedule.byNode.has(n)),
  };
}

// ---- the media --------------------------------------------------------------------------------------

/** A shape's place on the slide, in EMU, through the groups it sits in (their child coordinates). */
interface Place {
  x: number;
  y: number;
  w: number;
  h: number;
}

function xfrmOf(spPr: XmlNode | undefined): Place | null {
  const xfrm = kid(spPr, 'a:xfrm');
  const off = kid(xfrm, 'a:off');
  const ext = kid(xfrm, 'a:ext');
  const x = num(off?.attrs['x']);
  const y = num(off?.attrs['y']);
  const w = num(ext?.attrs['cx']);
  const h = num(ext?.attrs['cy']);
  return x === null || y === null || w === null || h === null ? null : { x, y, w, h };
}

/** Every p:pic in the shape tree, with its place on the slide (a group's child coordinates mapped out). */
function pictures(tree: XmlNode): { pic: XmlNode; place: Place | null }[] {
  const out: { pic: XmlNode; place: Place | null }[] = [];
  const visit = (node: XmlNode, map: (p: Place) => Place) => {
    for (const c of kids(node)) {
      if (c.name === 'p:pic') {
        const own = xfrmOf(kid(c, 'p:spPr'));
        out.push({ pic: c, place: own ? map(own) : null });
      } else if (c.name === 'p:grpSp') {
        const xfrm = kid(kid(c, 'p:grpSpPr'), 'a:xfrm');
        const outer = xfrmOf(kid(c, 'p:grpSpPr'));
        const chOff = kid(xfrm, 'a:chOff');
        const chExt = kid(xfrm, 'a:chExt');
        const cx = num(chOff?.attrs['x']) ?? 0;
        const cy = num(chOff?.attrs['y']) ?? 0;
        const cw = num(chExt?.attrs['cx']) ?? outer?.w ?? 1;
        const ch = num(chExt?.attrs['cy']) ?? outer?.h ?? 1;
        const sx = outer && cw > 0 ? outer.w / cw : 1;
        const sy = outer && ch > 0 ? outer.h / ch : 1;
        const inner = (p: Place): Place =>
          map({
            x: (outer?.x ?? 0) + (p.x - cx) * sx,
            y: (outer?.y ?? 0) + (p.y - cy) * sy,
            w: p.w * sx,
            h: p.h * sy,
          });
        visit(c, inner);
      }
    }
  };
  visit(tree, (p) => p);
  return out;
}

/** The p:cMediaNode for a shape in the slide's timing (its volume, loop and the rest), if any. */
function mediaNodeFor(timing: XmlNode | undefined, shapeId: string): XmlNode | undefined {
  if (!timing) return undefined;
  return all(timing, (n) => n.name === 'p:cMediaNode').find(
    (node) => all(node, (n) => n.name === 'p:spTgt')[0]?.attrs['spid'] === shapeId,
  );
}

/** The groups of a shape's first entrance and first exit in the main sequence (C review), null where it has none. */
function comesAndGoes(
  groups: readonly XmlNode[],
  shapeId: string,
): { enter: number | null; exit: number | null } {
  let enter: number | null = null;
  let exit: number | null = null;
  for (const [g, group] of groups.entries())
    for (const e of effectsOf(group)) {
      if (targetOf(e.par) !== shapeId) continue;
      const kind = kid(e.par, 'p:cTn')?.attrs['presetClass'];
      if (kind === 'entr') enter ??= g;
      if (kind === 'exit') exit ??= g;
    }
  return { enter, exit };
}

/** When a shape's video or sound starts: at an effect in the main sequence, by a trigger, or by its play button. */
function startOf(groups: readonly XmlNode[], shapeId: string): PptxMediaStart {
  for (const [g, group] of groups.entries()) {
    for (const e of effectsOf(group)) {
      if (!isMediaCall(e.par) || targetOf(e.par) !== shapeId) continue;
      const cmd = all(e.par, (n) => n.name === 'p:cmd')[0];
      const what = cmd?.attrs['cmd'] ?? '';
      // playFrom(…) starts it; a togglePause or stop in the sequence is no start.
      if (!what.startsWith('playFrom') && what !== 'play') continue;
      return { group: g, offsetMs: Math.round(e.atMs) };
    }
  }
  return { clicked: true };
}

function readMedia(
  sld: XmlNode,
  timing: XmlNode | undefined,
  rels: ReadonlyMap<string, SlideRel>,
  size: SlideSize,
): PptxMedia[] {
  const tree = kid(kid(sld, 'p:cSld'), 'p:spTree');
  if (!tree) return [];
  const groups = mainGroups(timing);
  const out: PptxMedia[] = [];
  for (const { pic, place } of pictures(tree)) {
    const nv = kid(pic, 'p:nvPicPr');
    const cNvPr = kid(nv, 'p:cNvPr');
    const nvPr = kid(nv, 'p:nvPr');
    const file = kid(nvPr, 'a:videoFile') ?? kid(nvPr, 'a:audioFile') ?? kid(nvPr, 'a:quickTimeFile');
    const p14 = nvPr ? all(nvPr, (n) => n.name === 'p14:media')[0] : undefined;
    if (!file && !p14) continue;
    const kind: PptxMedia['kind'] = file?.name === 'a:audioFile' ? 'audio' : 'video';
    // The embedded file (p14:media's r:embed) when there is one; else what a:videoFile links to.
    const embedded = p14 ? rels.get(p14.attrs['r:embed'] ?? '') : undefined;
    const linked = file ? rels.get(file.attrs['r:link'] ?? file.attrs['r:embed'] ?? '') : undefined;
    const rel = embedded && !embedded.external ? embedded : linked;
    if (!rel) continue;
    const shapeId = cNvPr?.attrs['id'] ?? '';
    const blip = kid(kid(pic, 'p:blipFill'), 'a:blip');
    const posterRel = blip ? rels.get(blip.attrs['r:embed'] ?? '') : undefined;
    const trim = kid(p14, 'p14:trim');
    const fade = kid(p14, 'p14:fade');
    const node = mediaNodeFor(timing, shapeId);
    const st = num(trim?.attrs['st']) ?? 0;
    const end = num(trim?.attrs['end']) ?? 0;
    const vol = num(node?.attrs['vol']);
    const numSld = num(node?.attrs['numSld']);
    const box = place ?? { x: 0, y: 0, w: size.cx, h: size.cy };
    const comes = comesAndGoes(groups, shapeId);
    out.push({
      kind,
      shapeId,
      name: cNvPr?.attrs['name'] ?? '',
      part: rel.external ? null : rel.target,
      link: rel.external ? rel.target : null,
      box: { x: box.x / size.cx, y: box.y / size.cy, w: box.w / size.cx, h: box.h / size.cy },
      poster: posterRel && !posterRel.external ? posterRel.target : null,
      trim: st > 0 || end > 0 ? { startMs: Math.round(st), endMs: Math.round(end) } : null,
      fadeInMs: Math.round(num(fade?.attrs['in']) ?? 0),
      fadeOutMs: Math.round(num(fade?.attrs['out']) ?? 0),
      // Thousandths of a percent (80000 is 80 %); left out for full.
      volume: vol === null ? 1 : Math.min(1, Math.max(0, vol / 100_000)),
      muted: node?.attrs['mute'] === '1' || node?.attrs['mute'] === 'true',
      loop: kid(node, 'p:cTn')?.attrs['repeatCount'] === 'indefinite',
      start: startOf(groups, shapeId),
      acrossSlides: numSld !== null && numSld > 1 ? Math.round(numSld) : null,
      hideWhenStopped: node?.attrs['showWhenStopped'] === '0' || node?.attrs['showWhenStopped'] === 'false',
      enterGroup: comes.enter,
      exitGroup: comes.exit,
    });
  }
  return out;
}

/**
 * What a slide does, from its XML (`sld`, the p:sld element), its relationships and the deck's slide size. A
 * slide with nothing of the kind has no transition, no groups and no media.
 */
export function readDeckSlide(
  sld: XmlNode,
  rels: ReadonlyMap<string, SlideRel>,
  size: SlideSize,
): PptxDeckSlide {
  const timing = kid(sld, 'p:timing');
  const triggered = timing
    ? all(timing, (n) => n.name === 'p:cTn' && n.attrs['nodeType'] === 'interactiveSeq')
    : [];
  return {
    transition: readTransition(sld, rels),
    groups: readGroups(timing),
    motion: readNativeMotion(timing),
    media: readMedia(sld, timing, rels, size),
    triggers: triggered.reduce(
      (n, seq) =>
        n +
        all(
          seq,
          (e) =>
            e.name === 'p:cTn' &&
            e.attrs['presetClass'] !== undefined &&
            e.attrs['presetClass'] !== 'mediacall',
        ).length,
      0,
    ),
  };
}

/** The step a group's work shows in: step 0 is the slide coming in (with a first group that needs no click). */
export function stepOfGroup(groups: readonly PptxGroup[], group: number): number {
  let step = 0;
  for (let g = 0; g <= group && g < groups.length; g++) if (groups[g]?.byClick) step++;
  return step;
}

/** How many steps a slide has: coming in, then one per click. */
export function stepsOf(groups: readonly PptxGroup[]): number {
  return 1 + groups.filter((g) => g.byClick).length;
}
