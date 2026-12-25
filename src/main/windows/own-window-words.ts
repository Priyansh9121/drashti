import type { WatchdogEvent } from '../app/selftest/watchdog';

/** The operator's own windows, as the watchdog names them: whether words are typed there that only the page has. */
const TYPED_IN: ReadonlyMap<string, boolean> = new Map([
  ['Messages window', true],
  ['Timers window', true],
  ['Access List window', true],
  ['Picture in Picture window', false],
  ['window for Zoom', false],
  // These two know whether something was not saved, and say so themselves.
  ['slide editor', false],
  ['Lower Thirds studio', false],
]);
/** Run this long without stopping, a window is well again: stopping after that is news. */
const WELL_MS = 60_000;

/**
 * What the operator is told as one of these windows' pages stops by itself (alpha.31): as it stops where words are
 * typed, else as it is given up on. Once until it is well again, though the watchdog tries it again for ever.
 */
export class OwnWindowWords {
  private readonly trouble = new WeakMap<object, { at: number; said: boolean }>();

  /** The words for this event of this page; null: nothing to say. */
  of({ window, kind, at }: Pick<WatchdogEvent, 'window' | 'kind' | 'at'>, page: object): string | null {
    const typed = TYPED_IN.get(window);
    if (typed === undefined || (kind !== 'crashed' && kind !== 'gave-up' && kind !== 'retried')) return null;
    const was = this.trouble.get(page);
    const said = was?.said === true && !(kind === 'crashed' && at - was.at > WELL_MS);
    const say = !said && kind === (typed ? 'crashed' : 'gave-up');
    this.trouble.set(page, { at, said: said || say });
    if (!say) return null;
    return typed
      ? `The ${window} stopped by itself. Drashti opens it again; if it stays empty, open it again yourself. Anything typed in it and not saved is gone.`
      : `The ${window} keeps stopping by itself. Drashti tries it again in a few minutes, or open it again to go on.`;
  }
}
