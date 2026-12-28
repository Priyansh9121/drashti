import type { Box31 } from '../console/console-choice-motion';

/*
 * A clip that leaves places out of what lies over the window: the stage's dim (stage.ts), the old colours as the sun switch
 * crosses (ui/switches/day-was.ts), and the turning window (motion/showpieces/window-change.ts). Geometry alone.
 */

/** What two boxes share; of no size where they do not meet. */
const shared = (a: Box31, b: Box31): Box31 => {
  const [left, top] = [Math.max(a.left, b.left), Math.max(a.top, b.top)];
  return {
    left,
    top,
    width: Math.max(0, Math.min(a.left + a.width, b.left + b.width) - left),
    height: Math.max(0, Math.min(a.top + a.height, b.top + b.height) - top),
  };
};

const px = (n: number) => String(Math.round(n * 10) / 10);

/** A box's outline, each corner as round as `round` says: its left or right, its top or foot. */
function outline31(
  { left, top, width: w, height: h }: Box31,
  round: (right: boolean, foot: boolean) => number,
): string {
  const [a, b, c, d] = [round(false, false), round(true, false), round(true, true), round(false, true)];
  const arc = (r: number, x: number, y: number) =>
    r > 0 ? `a${px(r)} ${px(r)} 0 0 1 ${px(x * r)} ${px(y * r)}` : '';
  return `M${px(left + a)} ${px(top)}h${px(w - a - b)}${arc(b, 1, 1)}v${px(h - b - c)}${arc(c, -1, 1)}h${px(c + d - w)}${arc(d, -1, -1)}v${px(d + a - h)}${arc(a, 1, -1)}z`;
}

/**
 * The window but for these places, as one cut (`round`: their corners, unless one says its own). A place inside another is left to that one: two holes would fill up.
 * `lids`: dialogs that lie over the places already. What they cover is not in sight, so it is dimmed as they are: the
 * second dialog left a white slab of the first one lit where LIVE stood behind it. A lid that says how round it is keeps
 * its own corners.
 */
export function holedCut31(
  width: number,
  height: number,
  holes: readonly (Box31 & { round?: number })[],
  round = 10,
  lids: readonly (Box31 & { round?: number })[] = [],
): string {
  const whole = holes.filter((hole) => hole.width > 0 && hole.height > 0);
  const inside = (a: Box31, b: Box31) =>
    a.left >= b.left - 1 &&
    a.top >= b.top - 1 &&
    a.left + a.width <= b.left + b.width + 1 &&
    a.top + a.height <= b.top + b.height + 1;
  const outer = whole.filter(
    (hole, i) => !whole.some((other, j) => i !== j && inside(hole, other) && (!inside(other, hole) || j < i)),
  );
  // Two that cross would fill up where they do: the later one gives way.
  const apart = outer.filter(
    (hole, i) =>
      !outer
        .slice(0, i)
        .some(
          (other) =>
            hole.left < other.left + other.width &&
            other.left < hole.left + hole.width &&
            hole.top < other.top + other.height &&
            other.top < hole.top + hole.height,
        ),
  );
  const cuts = apart.flatMap((hole) => {
    const covered = lids
      .map((lid) => ({ ...shared(hole, lid), own: lid.round ?? 0 }))
      .filter((lid) => lid.width > 0 && lid.height > 0)
      .sort((a, b) => b.width * b.height - a.width * a.height);
    if (covered[0] && inside(hole, covered[0])) return [];
    const r = Math.min(hole.round ?? round, hole.width / 2, hole.height / 2);
    const right = (box: Box31) => box.left + box.width;
    const foot = (box: Box31) => box.top + box.height;
    const near = (apart: number) => Math.abs(apart) < 0.5;
    return [
      outline31(hole, () => r),
      // A hole in the hole is dim again. The widest of those that meet is enough. A corner it shares with the hole is as
      // round as the hole's: a square one left a speck of light outside the hole's own.
      ...covered
        .filter(
          (lid, i) =>
            !covered.slice(0, i).some((wider) => shared(lid, wider).width * shared(lid, wider).height),
        )
        .map((lid) =>
          outline31(lid, (atRight, atFoot) => {
            const side = near(atRight ? right(lid) - right(hole) : lid.left - hole.left);
            const end = near(atFoot ? foot(lid) - foot(hole) : lid.top - hole.top);
            return side && end ? r : side || end ? 0 : lid.own;
          }),
        ),
    ];
  });
  if (cuts.length === 0) return 'none';
  return `path(evenodd, "M0 0H${px(width)}V${px(height)}H0z${cuts.join('')}")`;
}
