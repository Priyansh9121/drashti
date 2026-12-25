import { FOLLOW, type AppearanceView } from '../../../../shared/appearance/colours/appearances';
import { SWITCH_STOPS } from '../../../../shared/appearance/switches/switch-stops';
import { answering31 } from '../../motion/answers/answers';
import { showpiece31 } from '../../motion/showpieces/showpiece';
import { useNotice } from '../../operator/notices/notice-store';
import { chooseAppearance, useAppearance } from '../../appearance/appearance-store';
import { paintDay, standAt } from './day-look';

/*
 * What a press of the sun switch does (alpha.31): the knob goes to its stop and every window takes that stop's colour.
 * The way there is a showpiece (day-crossing.ts), for the mouse and while nothing is live. Else the colour is there at
 * once, and under a hand the knob alone glides to its stop, live too: it is one switch whatever is on the screens. For a
 * key, and with movement off, the knob is there at once as well.
 */

/** Which stop a colour is; -1 for every other one. */
export const stopOf = (id: string | undefined): number => SWITCH_STOPS.findIndex((stop) => stop === id);

/** Its movement is brought as a hand comes near, never as the window opens, and made ready while the hand rests on it. */
export async function nearDay(hand?: Element) {
  const crossing = await import('./day-crossing');
  if (hand) crossing.near(hand);
  return crossing;
}

const plainly = (_choice: string, change: () => Promise<boolean>): Promise<boolean> => change();

/** Say it, but never over another notice: that one may be about the show, this is about a colour. */
function say(text: string, back?: () => void): void {
  const { text: stands, undo: ours } = useNotice.getState();
  if (stands !== null && ours?.text !== stands) return;
  useNotice.setState({ text, undo: { text, run: back } });
  // It is about this colour: with the next one, whoever chooses it, it has gone.
  const gone = new MutationObserver(() => {
    gone.disconnect();
    if (useNotice.getState().text === text) useNotice.setState({ text: null, undo: null });
  });
  gone.observe(document.documentElement, { attributeFilter: ['data-appearance'] });
}

/** What was chosen before, in words, and the way back: said for a colour the switch itself cannot bring back. */
function offerBack(before: AppearanceView): void {
  const now = useAppearance.getState().view;
  if (!now || now.choice === before.choice || stopOf(before.choice) >= 0) return;
  const named = (view: AppearanceView) => view.list.find((colour) => colour.id === view.shown)?.name ?? '';
  const back = async () => {
    await chooseAppearance(before.choice);
    const { view, problem } = useAppearance.getState();
    // One of their own, deleted since.
    if (problem !== null) say(`${named(before)} is no longer there: ${named(view ?? now)} stays.`);
  };
  say(
    before.choice === FOLLOW
      ? `${named(now)}. Drashti no longer follows the computer.`
      : `${named(now)}, in place of ${named(before)}.`,
    () => void back(),
  );
}

/** Go to a stop: from a press on it, a key, or the knob let go near it (`on`, the switch in the hand). */
export async function turnTo(stop: number, on: Element): Promise<void> {
  const id = SWITCH_STOPS[stop];
  const { view } = useAppearance.getState();
  if (id === undefined || !view) return;
  useAppearance.setState({ going: id });
  const choose = (choice: string) => chooseAppearance(choice, plainly);
  try {
    if (showpiece31()) {
      const { crossDay } = await nearDay();
      await crossDay(on, stop, { id, choose });
    } else if (answering31()) {
      const colour = view.shown === id ? undefined : choose(id);
      const { glideDay } = await nearDay();
      await Promise.all([glideDay(on, stop), colour]);
    } else {
      for (const face of document.querySelectorAll('[data-day-switch]')) paintDay(face, standAt(stop));
      if (view.shown !== id) await choose(id);
    }
  } finally {
    // Every switch then stands where the colour is, whatever became of the asking (DaySwitch.tsx).
    if (useAppearance.getState().going === id) useAppearance.setState({ going: null });
  }
  offerBack(view);
}
