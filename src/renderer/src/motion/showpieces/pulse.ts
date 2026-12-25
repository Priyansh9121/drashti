import { oklabMix } from '../../../../shared/appearance/colours/oklab';
import { contrastRatio } from '../../../../shared/words/contrast';
import { handMotion31 } from '../../ui/buttons/use-console-motion';
import { channels31, layer31, play31, standOver31 } from '../answers/answers';
import { CONSOLE_LINEAR30, CONSOLE_MOTION30, CONSOLE_OUT30 } from '../console/console-motion';
import { lastPress31, lookOf31, pressStands31 } from '../answers/press';
import type { Look31 } from '../answers/press';
import { groundsUnder31, hex31 } from '../answers/work-light';

/*
 * Pulse to confirm (alpha.31, the first of the owner's nine rules, 23 Dec): one ring goes out from the button that was
 * pressed, in the metal its key is set in, once what it was pressed for is done: saved, copied, added, made, brought back.
 * Never as it is pressed, never when the work was refused, and never from what changes the screens: Next has a ring of
 * its own (NextBack.tsx), and Back, Oops, Black-out and Clear all answer on the screens.
 *
 * It is one inert layer over the window, so no list, dialog or panel cuts it off, and it is gone in under half a second.
 */
export const PULSE31 = { duration: CONSOLE_MOTION30.ring, out: 13, line: 2.5, within: 1500 } as const;

/** What says that the work is done, in the words the app says it with (library/undo/undo.ts). */
export const confirms31 = (said: string): boolean =>
  /^(?:Added|Saved|Made|Copied|Duplicated|Joined|Undone)\b/u.test(said);

/** The line of a colour is seen from this much on (WCAG's figure for what is no words). */
const SEEN = 3;
type Ground31 = readonly [number, number, number];
/**
 * The metal every key is set in (keyMetal30): itself where it is seen, else deeper in its own shade by as little as it
 * takes, as the light under the mouse does on white (console-pointer.css). None in the two simple colours.
 */
export function ringMetal31(ring: string, side: string, round: readonly Ground31[]): string | null {
  if (![ring, side].every((paint) => /^#[0-9a-f]{6}$/iu.test(paint))) return null;
  for (let share = 100; share >= 0; share -= 2) {
    const metal = oklabMix(ring, share / 100, side);
    if (round.every((ground) => contrastRatio(metal, hex31(ground)) >= SEEN)) return metal;
  }
  return null;
}
/** Without it, the first of the button's own colours that stands out: its face, its edge, its words. */
export function ringColour31(
  own: readonly (readonly [number, number, number, number])[],
  round: readonly Ground31[],
): string | null {
  const solid = own.filter((colour) => colour[3] > 0.6);
  const worst = (colour: readonly [number, number, number, number]) =>
    Math.min(
      21,
      ...round.map((ground) => contrastRatio(hex31([colour[0], colour[1], colour[2]]), hex31(ground))),
    );
  const picked =
    solid.find((colour) => worst(colour) >= SEEN) ?? [...solid].sort((a, b) => worst(b) - worst(a))[0];
  return picked ? hex31([picked[0], picked[1], picked[2]]) : null;
}

const playing = new WeakMap<Element, Animation>();
/** The ring goes out from this control now. What it was pressed for is done. */
export function pulse31(control: HTMLElement | null, was?: { box: DOMRect; look: Look31 }): void {
  if (!control || !handMotion31(control.ownerDocument) || control.closest('[data-show-control]')) return;
  const doc = control.ownerDocument;
  const box = was?.box ?? control.getBoundingClientRect();
  if (box.width === 0 || box.height === 0) return;
  playing.get(control)?.cancel();
  const look = was?.look ?? lookOf31(control);
  const faces = look.face.match(/(?:rgba?|oklch|oklab|color)\([^()]*\)/gu) ?? [];
  const middle = faces[Math.floor(faces.length / 2)];
  const root = getComputedStyle(doc.documentElement);
  const paint = (name: string) => root.getPropertyValue(name).trim();
  const round = groundsUnder31(control.parentElement ?? doc.body);
  // It goes 13 px past its button, over the window's own ground too, which on white is a shade darker than its panels.
  const ground = paint('--console-bg');
  if (ground !== '') {
    const [r, g, b] = channels31(ground, doc);
    round.push([r, g, b]);
  }
  const colour =
    ringMetal31(
      paint('--console-set-ring'),
      // Silver's own shade is too pale on white: there it goes towards the edge of a chosen row (chosenEdge31).
      paint('--console-chosen-edge') || paint('--console-set-side'),
      round,
    ) ??
    ringColour31(
      [...(middle ? [middle] : []), look.ground, look.edge, look.words].map((c) => channels31(c, doc)),
      round,
    ) ??
    paint('--color-primary');
  const { out, line, duration } = PULSE31;
  const ring = layer31('ring', control);
  standOver31(ring, box, out);
  Object.assign(ring.style, {
    borderRadius: `${String(Math.min(look.round, box.height / 2) + out)}px`,
    borderWidth: `${String(line)}px`,
    borderColor: colour,
    boxShadow: `0 0 10px color-mix(in oklab, ${colour} 45%, transparent)`,
  });
  doc.body.append(ring);
  const from = `scale(${String(box.width / (box.width + 2 * out))}, ${String(box.height / (box.height + 2 * out))})`;
  play31(ring, [{ transform: from }, { transform: 'scale(1)' }], {
    duration,
    easing: CONSOLE_OUT30,
    fill: 'both',
  });
  const fades = play31(
    ring,
    [{ opacity: 0 }, { opacity: 1, offset: 0.08 }, { opacity: 1, offset: 0.5 }, { opacity: 0 }],
    { duration, easing: CONSOLE_LINEAR30, fill: 'both' },
    () => ring.remove(),
  );
  playing.set(control, fades);
}

/** The press last answered; never kept for it, as the button pressed holds all of the window it stood in. */
let confirmed: WeakRef<object> | null = null;
/**
 * The work the last press asked for is done: the ring goes out from the button pressed, or from what opened the menu or
 * dialog it was in, now that this has closed. Once a press, and not for a press long ago: that work came to its end by
 * itself. `mine`: a dialog's own Save, that knows whose work it was, however long it took. `kept`: the button may be
 * gone with its own line, whose room is still there (the Undo line).
 */
export function pulsePressed31({
  kept = false,
  mine = false,
}: { kept?: boolean; mine?: boolean } = {}): void {
  const press = lastPress31();
  if (!press || confirmed?.deref() === press || (!mine && performance.now() - press.at > PULSE31.within))
    return;
  confirmed = new WeakRef(press);
  // A dialog closes, and a menu has gone, in the frame this is said in.
  requestAnimationFrame(() => {
    const now = pressStands31(press);
    if (now) pulse31(now.control);
    else if (kept) pulse31(press.control, press);
  });
}
/** A button that hears of its own work (ui/buttons/Button.tsx, successKey): the press is answered. */
export function pulseOwn31(control: HTMLElement | null): void {
  const press = lastPress31();
  if (press && (press.control === control || control?.contains(press.control))) {
    if (confirmed?.deref() === press) return;
    confirmed = new WeakRef(press);
  }
  pulse31(control);
}
