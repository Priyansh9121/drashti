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
    // Not a joined list (never sent so): read from here on.
    if (take?.toId !== to?.id || !take || !to) {
      drawn = null;
      continue;
    }
    // `drawn` is the handover into this Take's outgoing one: still running here when this Take came?
    const ran: number = drawn ? take.at - drawn.at : Infinity;
    const length = lengthOf(take.from);
    drawn =
      drawn && ran < length && handsOver(drawn.from, to)
        ? { from: drawn.from, at: take.at - (Math.max(0, ran) / length) * lengthOf(to) }
        : handsOver(take.from, to)
          ? { from: take.from, at: take.at }
          : null;
  }
  return drawn;
}
