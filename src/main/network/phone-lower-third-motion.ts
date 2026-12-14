import type { EngineMessage } from '../../shared/engine/protocol';
import type { EngineState, LowerThirdLayer } from '../../shared/engine/state';
import { choreographyOf } from '../../shared/lower-third-choreographies';
import { NEAREST_ALPHA17_MOTION } from '../../shared/lower-third-styles';
import { reviewedLowerThird } from '../../shared/lower-third-29';
import { isTemplateAnimation29, isTemplateStyle29 } from '../../shared/lower-third-template-registration-29';

/**
 * The older page a projection is for: alpha.17 (its hello names no lower-third motions), or alpha.18 to alpha.28
 * (its hello says 'alpha.18', ALPHA18_PHONE_LOWER_THIRD_MOTIONS in shared/network.ts).
 */
export type OlderPhone = 'alpha.17' | 'alpha.18';

/**
 * The only reviewed animations (lower-third-29.ts, added after alpha.28) whose IDs alpha.28 already had, checked
 * against alpha.28's source (d516cc4d0): an alpha.18 to alpha.28 page draws these; every other reviewed one is new.
 */
const ALPHA28_REVIEWED_IDS: ReadonlySet<string> = new Set(['letter-rise', 'letter-drop']);

function compatibleLayer(layer: LowerThirdLayer, page: OlderPhone): LowerThirdLayer {
  // An alpha.29 template's own animation and style (lower-third-template-registration-29.ts) are unknown to every
  // older page. Its animation goes as the whole-box Fade. Its style goes as the plain box: an older page's
  // styleDrawing has no case for a style it lacks and returns nothing, and its LowerThirdView then throws, blanking
  // the page (independent review of 1676e1f8b, 15 Dec 2026), so this mapping is what keeps that page drawing. The
  // template's words, colours and logo go as they are. A reviewed animation (lower-third-29.ts, added after
  // alpha.28) goes as the same Fade, but for the two whose IDs alpha.28 already had (ALPHA28_REVIEWED_IDS).
  // alpha.17 also lacks alpha.18's moving backgrounds and alpha.28's choreographies, and is sent the whole-box Fade
  // for every reviewed one: the nearest background it knows, an alpha.28 choreography's nearest design move (it would
  // play the default slide), and otherwise the Fade, never unknown IDs, shader/Lottie work or a guessed spatial
  // version.
  const newer = (id: string) =>
    isTemplateAnimation29(id) ||
    (reviewedLowerThird(id) !== null && (page === 'alpha.17' || !ALPHA28_REVIEWED_IDS.has(id)));
  const moveFor = (id: string) =>
    (page === 'alpha.17' ? choreographyOf(id)?.nearest : undefined) ??
    (newer(id) ? 'fade-steady' : undefined);
  const original = layer.look.motion;
  const motion = page === 'alpha.17' && original !== undefined ? NEAREST_ALPHA17_MOTION[original] : undefined;
  const nearest = moveFor(layer.animation);
  const exit = layer.outAnimation === undefined ? undefined : moveFor(layer.outAnimation);
  const style = isTemplateStyle29(layer.look.style) ? 'box' : undefined;
  if (motion === undefined && nearest === undefined && exit === undefined && style === undefined)
    return layer;
  return {
    ...layer,
    ...(nearest !== undefined && { animation: nearest }),
    ...(exit !== undefined && { outAnimation: exit }),
    ...((motion !== undefined || style !== undefined) && {
      look: { ...layer.look, ...(motion !== undefined && { motion }), ...(style !== undefined && { style }) },
    }),
  };
}

function compatibleExit(exit: EngineState['lowerThirdOff'], page: OlderPhone): EngineState['lowerThirdOff'] {
  if (exit === null) return null;
  const layer = compatibleLayer(exit.layer, page);
  return layer === exit.layer ? exit : { ...exit, layer };
}

/** Project the live and leaving lower thirds for a phone or tablet page still running older code. */
export function engineForOlderPhone(
  message: EngineMessage,
  state: EngineState,
  page: OlderPhone,
): EngineMessage {
  const { lowerThird } = state.layers;
  if (message.kind === 'snapshot') {
    const live = lowerThird && compatibleLayer(lowerThird, page);
    const leaving = compatibleExit(state.lowerThirdOff, page);
    if (live === lowerThird && leaving === state.lowerThirdOff && !Object.hasOwn(state, 'lowerThirdTakeover'))
      return message;
    // That page has no handover renderer. Never send its unknown predecessor animation IDs or new state field.
    const projected = {
      ...state,
      layers: live === lowerThird ? state.layers : { ...state.layers, lowerThird: live },
      lowerThirdOff: leaving,
    };
    delete projected.lowerThirdTakeover;
    return {
      ...message,
      state: projected,
    };
  }

  // engineDescend sends each changed layer whole. Keep all other ops and the original revision.
  const nativeOps = message.ops.filter((op) => op.path[0] !== 'lowerThirdTakeover');
  let ops: typeof message.ops | undefined = nativeOps.length === message.ops.length ? undefined : nativeOps;
  for (const [i, op] of nativeOps.entries()) {
    const [field, layer] = op.path;
    if (op.path.length === 2 && field === 'layers' && layer === 'lowerThird' && lowerThird) {
      const value = compatibleLayer(lowerThird, page);
      if (value !== lowerThird) (ops ??= nativeOps.slice())[i] = { ...op, value };
    }
    if (op.path.length === 1 && field === 'lowerThirdOff') {
      const value = compatibleExit(state.lowerThirdOff, page);
      if (value !== state.lowerThirdOff) (ops ??= nativeOps.slice())[i] = { ...op, value };
    }
  }
  return ops ? { ...message, ops } : message;
}

/** A page still running alpha.17 code. */
export const engineForAlpha17Phone = (message: EngineMessage, state: EngineState): EngineMessage =>
  engineForOlderPhone(message, state, 'alpha.17');

/** A page running alpha.18 to alpha.28 code. */
export const engineForAlpha18Phone = (message: EngineMessage, state: EngineState): EngineMessage =>
  engineForOlderPhone(message, state, 'alpha.18');
