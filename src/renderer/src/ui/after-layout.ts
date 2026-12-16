/*
 * Drawings done once the page has worked out the frame that changed them (sc-panim round 5, E191).
 *
 * A row's pointer and focus change its own colour at once, and so the surface a slide's group colour bar is measured on
 * (ui/Identity.tsx). Measured at the event, each bar's read of the row's colour made the page work its styles out there
 * and then, early: a forced style pass a bar, two a row (a row has two bars), four as the pointer crosses from one row to
 * the next, each bar's write making the next bar's read force another. Asked for here instead, a target's drawings
 * wait for the next observation of it by a ResizeObserver: the first observation of an element comes in the frame's own
 * steps, after its styles and layout are worked out and before it is painted. There every due drawing reads first and
 * then every one writes, so the reads find the styles already worked out and the writes are drawn in that same frame, as
 * before: the bar takes its colour in the frame the row takes its own.
 */

/** A drawing in two halves: `read` measures (it changes nothing), `write` applies what it measured. */
export interface LayoutDraw {
  read: () => void;
  write: () => void;
}

/** What is needed of a ResizeObserver: a target's next observation comes through the `deliver` it was made with. */
export interface LayoutWatch {
  observe: (target: Element) => void;
  unobserve: (target: Element) => void;
}

export interface AfterLayout {
  /** `draw` at `target`'s next observation, once however often it is asked for before then. */
  request: (target: Element, draw: LayoutDraw) => void;
  /** `draw` no longer wanted (its owner has gone). */
  cancel: (target: Element, draw: LayoutDraw) => void;
}

export function afterLayout(
  make: (deliver: (targets: readonly Element[]) => void) => LayoutWatch,
): AfterLayout {
  const due = new Map<Element, Set<LayoutDraw>>();
  const watch = make((targets) => {
    const draws: LayoutDraw[] = [];
    for (const target of targets) {
      const wanted = due.get(target);
      if (!wanted) continue;
      due.delete(target);
      watch.unobserve(target);
      draws.push(...wanted);
    }
    // Every read before any write: a write first would make the next read work the styles out again.
    for (const draw of draws) draw.read();
    for (const draw of draws) draw.write();
  });
  return {
    request: (target, draw) => {
      let wanted = due.get(target);
      if (!wanted) {
        wanted = new Set();
        due.set(target, wanted);
        watch.observe(target);
      }
      wanted.add(draw);
    },
    cancel: (target, draw) => {
      const wanted = due.get(target);
      if (!wanted?.delete(draw) || wanted.size > 0) return;
      due.delete(target);
      watch.unobserve(target);
    },
  };
}
