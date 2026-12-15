import type { LowerThirdLayer, LowerThirdTakeover } from '../../../shared/engine/state';

/** A handover a screen draws into a lower third: the one going, and the engine time its handover's clock began. */
export interface DrawnTakeover29 {
  from: LowerThirdLayer;
  at: number;
}

/**
 * The handover this screen draws into `into`, from the Takes into it (most recent first: EngineState.lowerThirdTakeovers,
 * or the one lowerThirdTakeover), by this screen's own rules: whether one lower third hands over to another here
 * (`handsOver`) and how long a handover into one is here (`lengthOf`).
 *
 * Read oldest first. A Take while the handover into its outgoing one still runs here carries that handover on from
 * where it is: the same one going, at the same share of it, over the new one's length (so its words never jump back,
 * and none are drawn whole that were not). Otherwise the outgoing one hands over from that Take, as it always did.
 * Null where none is drawn (the new one plays its in and the others go at once, as for a template or a Standard one).
 */
export function drawnTakeover29(
  takeovers: readonly LowerThirdTakeover[],
  into: LowerThirdLayer,
  handsOver: (from: LowerThirdLayer, to: LowerThirdLayer) => boolean,
  lengthOf: (to: LowerThirdLayer) => number,
): DrawnTakeover29 | null {
  let drawn: DrawnTakeover29 | null = null;
  for (let i = takeovers.length - 1; i >= 0; i--) {
    const take = takeovers[i];
    const to = i === 0 ? into : takeovers[i - 1]?.from;
    // Not joined here (the wall clock stepped back and the engine let a Take in the middle go): read from here on.
    if (take?.toId !== to?.id || !take || !to) {
      drawn = null;
      continue;
    }
    // `drawn` is the handover into this Take's outgoing one: still running here when this Take came? One of no
    // length, or of no finite length, never is; a Take before it began (the wall clock stepped back) finds it at its
    // start. Carried on at the same share: never a time that is not a number or is infinite.
    const ran: number = drawn ? take.at - drawn.at : Infinity;
    const length = lengthOf(take.from);
    const share = length > 0 && Number.isFinite(length) && ran < length ? Math.max(0, ran) / length : null;
    const next = lengthOf(to);
    const carried: number | null =
      drawn && share !== null && handsOver(drawn.from, to)
        ? take.at - share * (Number.isFinite(next) && next > 0 ? next : 0)
        : null;
    drawn =
      drawn && carried !== null && Number.isFinite(carried)
        ? { from: drawn.from, at: carried }
        : handsOver(take.from, to)
          ? { from: take.from, at: take.at }
          : null;
  }
  return drawn;
}
