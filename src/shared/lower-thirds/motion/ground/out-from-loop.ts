/**
 * An out taken mid-loop starts from the live loop pose (LtMotionContext29.loopMsAtOut), for the items whose loop
 * moves their ornaments away from the landed pose their out starts from.
 *
 * frame() is a pure seek: an item's out is authored from its landed pose, so an out the operator takes while the
 * loop's light is half way along its path snapped that light back (beam-gl's by up to 1014 px). With loopMsAtOut,
 * every value the loop moves (a field of a node or native slot that changes over the loop), and the opacity of every
 * node of a scene part the loop moves, that differs from the out's own first frame carries that difference and fades
 * it out over the out:
 *
 *   value(t) = out(t) + (still(loopMsAtOut) - out(0)) * (1 - t / outLength)
 *
 * so the out's first frame is the loop's frame, its own motion plays on top, and its last frame is its own (nothing
 * left on screen). A value the loop does not move, and anything the loop never shows, is the out's own: a hand-over
 * at the out's first frame (an overlay copy taking over from a native part, in the same place) stays exactly as
 * authored, while a light the loop moves at a constant opacity carries that opacity with its place (and a relay's dark
 * points theirs). Numbers inside strings (d, transform, points, dashArray) carry the same way when the strings have the
 * same shape; a string whose shape differs (a path that gains a segment) stays the out's own. Reduced motion has no
 * loop: nothing carries.
 */
import type { ReviewedPoseFrame } from '../../lower-third';
import type {
  LtBox29,
  LtMotion29,
  LtMotionContext29,
  LtMotionFrame29,
  LtMotionPhase29,
  LtNodeFrame29,
} from '../kit/contract';

/** The approved Calm out (contract: Calm uses 250/180) and its loop (every item's Calm loop is 24 s). */
const CALM_OUT_MS = 180;
const CALM_LOOP_MS = 24000;
/** How many loop moments decide what the loop moves and shows (loopMsAtOut and evenly after it). */
const LOOP_SAMPLES = 32;
const NATIVE_SLOTS = ['panel', 'accent', 'flare', 'name', 'role'] as const;
const NUMBER = /-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/giu;

type Fields = Readonly<Record<string, unknown>>;

/** One carried value: a number's two ends, or a string's shape (its text around the numbers) and each number's. */
type Delta29 =
  | { readonly kind: 'number'; readonly first: number; readonly live: number }
  | {
      readonly kind: 'string';
      readonly first: string;
      readonly live: string;
      /** The text around the numbers: numbers.length + 1 pieces. */
      readonly pieces: readonly string[];
      readonly firstNumbers: readonly number[];
      readonly deltas: readonly number[];
    };

/** What an out from loopMsAtOut carries: per node id or 'native.slot', the values that differ, worked out once. */
export interface LtOutCarry29 {
  readonly deltas: ReadonlyMap<string, ReadonlyMap<string, Delta29>>;
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
/** Short, stable text for a carried number in a string (a dash fraction keeps 6 decimals, as ltDashNum29). */
const text = (n: number) => {
  const r = Math.round(n * 1e6) / 1e6;
  return String(Object.is(r, -0) ? 0 : r);
};
const piecesOf = (s: string) => s.split(NUMBER);
const numbersOf = (s: string) => (s.match(NUMBER) ?? []).map(Number);
const join = (pieces: readonly string[], numbers: readonly number[]) =>
  pieces.reduce((all, piece, i) => all + piece + (i < numbers.length ? text(numbers[i] ?? 0) : ''), '');
const sameList = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((piece, i) => piece === b[i]);

/** A node or a native pose, read as its fields by name (both are plain objects of fields). */
const asFields = (o: object): Fields => o as Fields;

/** Every scope (node id or 'native.slot') of a frame with its fields. */
function fieldsOf(frame: LtMotionFrame29): Map<string, Fields> {
  const all = new Map<string, Fields>();
  for (const node of frame.nodes ?? []) all.set(node.id, asFields(node));
  for (const slot of NATIVE_SLOTS) {
    const pose = frame.native?.[slot];
    if (pose) all.set(`native.${slot}`, asFields(pose));
  }
  return all;
}

/** Shown: an opacity a frame does not give is the last paint's, taken as shown. */
const shownBy = (scope: string, fields: Fields) =>
  (scope.startsWith('native.') ? fields['op'] : fields['opacity']) !== 0;

function deltaOf(first: unknown, live: unknown): Delta29 | null {
  if (first === live) return null;
  if (typeof first === 'number' && typeof live === 'number') return { kind: 'number', first, live };
  if (typeof first !== 'string' || typeof live !== 'string') return null;
  const pieces = piecesOf(first);
  if (!sameList(pieces, piecesOf(live))) return null;
  const firstNumbers = numbersOf(first);
  const liveNumbers = numbersOf(live);
  const deltas = firstNumbers.map((n, i) => (liveNumbers[i] ?? n) - n);
  return deltas.every((d) => d === 0) ? null : { kind: 'string', first, live, pieces, firstNumbers, deltas };
}

/** What an out from loopMsAtOut carries (pure: the item's own scene and frames only). */
export function ltOutCarry29(
  motion: Pick<LtMotion29, 'frame' | 'loopMs' | 'scene'>,
  loopMsAtOut: number,
  ctx: LtMotionContext29,
): LtOutCarry29 {
  const period = ctx.movement === 'calm' ? CALM_LOOP_MS : motion.loopMs;
  const live = fieldsOf(motion.frame('still', loopMsAtOut, ctx));
  const changed = new Map<string, Set<string>>();
  const shown = new Set<string>();
  // Each live scope's keys are read once, and a key found changed is not compared again: the same sets, in the same
  // order, as comparing every key at every moment, for less work in an out's first frame (A059).
  const scopes = [...live].map(([scope, fields]) => {
    const own = Object.keys(fields);
    return { scope, fields, compared: own.filter((key) => key !== 'id'), known: new Set(own) };
  });
  for (const [scope, fields] of live) if (shownBy(scope, fields)) shown.add(scope);
  for (let i = 1; i < LOOP_SAMPLES; i++) {
    const there = fieldsOf(motion.frame('still', loopMsAtOut + (i * period) / LOOP_SAMPLES, ctx));
    for (const { scope, fields, compared, known } of scopes) {
      const other = there.get(scope) ?? {};
      let keys = changed.get(scope);
      for (const key of compared)
        if (!keys?.has(key) && fields[key] !== other[key]) (keys ??= new Set()).add(key);
      for (const key in other) if (!known.has(key) && !(key in fields)) (keys ??= new Set()).add(key);
      if (keys) changed.set(scope, keys);
    }
    for (const [scope, fields] of there) if (!shown.has(scope) && shownBy(scope, fields)) shown.add(scope);
  }
  // A part moves when any of its nodes does: every shown node of it carries its opacity (a light the loop moves at a
  // constant opacity, a relay's dark points). Only what the loop shows carries: an overlay copy the still keeps hidden
  // is a hand-over at the out's first frame, never carried.
  const parts = new Map(motion.scene(ctx).map((node) => [node.id, node.part]));
  const movedParts = new Set(
    [...changed.keys()].map((scope) => parts.get(scope)).filter((part) => part !== undefined),
  );
  const carriedKeys = new Map<string, Set<string>>();
  for (const [scope, keys] of changed) if (shown.has(scope)) carriedKeys.set(scope, new Set(keys));
  for (const [scope] of live) {
    const part = parts.get(scope);
    if (!shown.has(scope) || part === undefined || !movedParts.has(part)) continue;
    carriedKeys.set(scope, (carriedKeys.get(scope) ?? new Set()).add('opacity'));
  }
  for (const scope of carriedKeys.keys()) if (scope.startsWith('native.')) carriedKeys.get(scope)?.add('op');
  const first = fieldsOf(motion.frame('out', 0, ctx));
  const deltas = new Map<string, Map<string, Delta29>>();
  for (const [scope, keys] of carriedKeys) {
    const from = first.get(scope);
    const to = live.get(scope);
    if (!from || !to) continue;
    const fields = new Map<string, Delta29>();
    for (const key of keys) {
      const delta = deltaOf(from[key], to[key]);
      if (delta) fields.set(key, delta);
    }
    if (fields.size > 0) deltas.set(scope, fields);
  }
  return { deltas };
}

function carried(key: string, value: unknown, delta: Delta29, w: number): unknown {
  if (delta.kind === 'number') {
    if (typeof value !== 'number') return value;
    // The first frame is the loop's own value exactly (no float noise from the sum).
    const v = w === 1 && value === delta.first ? delta.live : value + (delta.live - delta.first) * w;
    return key === 'opacity' || key === 'op' ? clamp01(v) : v;
  }
  if (typeof value !== 'string') return value;
  if (value === delta.first)
    return w === 1
      ? delta.live
      : join(
          delta.pieces,
          delta.firstNumbers.map((n, i) => n + (delta.deltas[i] ?? 0) * w),
        );
  if (!sameList(piecesOf(value), delta.pieces)) return value;
  return join(
    delta.pieces,
    numbersOf(value).map((n, i) => n + (delta.deltas[i] ?? 0) * w),
  );
}

/** The carried values of a node's or pose's fields (only the fields the carry changes). */
function carriedValues(
  fields: object,
  deltas: ReadonlyMap<string, Delta29> | undefined,
  w: number,
): Record<string, unknown> {
  const own = asFields(fields);
  const next: Record<string, unknown> = {};
  if (deltas) for (const [key, delta] of deltas) if (key in own) next[key] = carried(key, own[key], delta, w);
  return next;
}

/** The out frame at ms, started from the live loop pose (see the file comment); `carry` is ltOutCarry29's. */
export function ltOutFromLoopFrame29(
  motion: Pick<LtMotion29, 'frame' | 'outMs' | 'loopMs' | 'scene'>,
  ms: number,
  ctx: LtMotionContext29,
  carry?: LtOutCarry29,
): LtMotionFrame29 {
  const { loopMsAtOut, ...plain } = ctx;
  const out = motion.frame('out', ms, plain);
  if (loopMsAtOut === undefined || ctx.reduced || !(motion.loopMs > 0)) return out;
  const length = ctx.movement === 'calm' ? CALM_OUT_MS : motion.outMs;
  const w = length > 0 ? 1 - clamp01(ms / length) : 0;
  if (w <= 0) return out;
  const { deltas } = carry ?? ltOutCarry29(motion, loopMsAtOut, plain);
  if (deltas.size === 0) return out;
  const nodes = out.nodes?.map((node): LtNodeFrame29 => ({
    ...node,
    ...carriedValues(node, deltas.get(node.id), w),
  }));
  let native: ReviewedPoseFrame | undefined = out.native;
  if (out.native) {
    const own: ReviewedPoseFrame = { ...out.native };
    for (const slot of NATIVE_SLOTS) {
      const pose = out.native[slot];
      if (pose) own[slot] = { ...pose, ...carriedValues(pose, deltas.get(`native.${slot}`), w) };
    }
    native = own;
  }
  return { ...out, ...(native ? { native } : {}), ...(nodes ? { nodes } : {}) };
}

/**
 * The item with its out started from the live loop pose (ltOutFromLoopFrame29); every other phase is its own. What an
 * out carries is worked out once per out (the band, movement and loopMsAtOut it began with), not every frame.
 */
export function ltOutFromLoop29<M extends LtMotion29>(motion: M): M {
  const own = motion.frame.bind(motion);
  const plainMotion = {
    frame: own,
    scene: motion.scene.bind(motion),
    outMs: motion.outMs,
    loopMs: motion.loopMs,
  };
  const last = new WeakMap<LtBox29, { key: string; carry: LtOutCarry29 }>();
  const frame = (phase: LtMotionPhase29, ms: number, ctx: LtMotionContext29): LtMotionFrame29 => {
    if (phase !== 'out') return own(phase, ms, ctx);
    const { loopMsAtOut, ...plain } = ctx;
    if (loopMsAtOut === undefined || ctx.reduced || !(motion.loopMs > 0)) return own(phase, ms, plain);
    const key = `${ctx.movement}|${String(loopMsAtOut)}`;
    let entry = last.get(ctx.box);
    if (entry?.key !== key) {
      entry = { key, carry: ltOutCarry29(plainMotion, loopMsAtOut, plain) };
      last.set(ctx.box, entry);
    }
    return ltOutFromLoopFrame29(plainMotion, ms, ctx, entry.carry);
  };
  return { ...motion, frame };
}
