import type { EngineMessage } from '../../shared/engine/protocol';
import type { EngineState, LowerThirdLayer } from '../../shared/engine/state';
import { choreographyOf } from '../../shared/lower-third-choreographies';
import { NEAREST_ALPHA17_MOTION } from '../../shared/lower-third-styles';
import { reviewedLowerThird } from '../../shared/lower-third-29';
import { isTemplateAnimation29, isTemplateStyle29 } from '../../shared/lower-third-template-registration-29';

function compatibleLayer(layer: LowerThirdLayer): LowerThirdLayer {
  const original = layer.look.motion;
  const motion = original === undefined ? undefined : NEAREST_ALPHA17_MOTION[original];
  // An alpha.28 choreography: the nearest design move the older page knows (it would play the default slide).
  // An older page has none of the new paint faces. Its existing whole-box Fade retains every word and logo
  // without sending unknown IDs, shader/Lottie work or a guessed spatial version of the new choreography.
  // An alpha.29 template's own animation and style (lower-third-template-registration-29.ts): the same whole-box Fade,
  // in the plain box an older page draws for a style it lacks, with the template's words, colours and logo as they are.
  const newer = (id: string) => reviewedLowerThird(id) !== null || isTemplateAnimation29(id);
  const nearest =
    choreographyOf(layer.animation)?.nearest ?? (newer(layer.animation) ? 'fade-steady' : undefined);
  const exit = layer.outAnimation !== undefined && newer(layer.outAnimation) ? 'fade-steady' : undefined;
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

function compatibleExit(exit: EngineState['lowerThirdOff']): EngineState['lowerThirdOff'] {
  if (exit === null) return null;
  const layer = compatibleLayer(exit.layer);
  return layer === exit.layer ? exit : { ...exit, layer };
}

/** Project the live and leaving lower thirds for a phone or tablet page still running alpha.17 code. */
export function engineForAlpha17Phone(message: EngineMessage, state: EngineState): EngineMessage {
  const { lowerThird } = state.layers;
  if (message.kind === 'snapshot') {
    const live = lowerThird && compatibleLayer(lowerThird);
    const leaving = compatibleExit(state.lowerThirdOff);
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
      const value = compatibleLayer(lowerThird);
      if (value !== lowerThird) (ops ??= nativeOps.slice())[i] = { ...op, value };
    }
    if (op.path.length === 1 && field === 'lowerThirdOff') {
      const value = compatibleExit(state.lowerThirdOff);
      if (value !== state.lowerThirdOff) (ops ??= nativeOps.slice())[i] = { ...op, value };
    }
  }
  return ops ? { ...message, ops } : message;
}
