import type { WatchdogEvent } from '../watchdog';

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

/** What the operator is told as one of these windows' pages goes, or is given up on (alpha.31); null: nothing. */
export function ownWindowWords({ window, kind }: Pick<WatchdogEvent, 'window' | 'kind'>): string | null {
  const typed = TYPED_IN.get(window);
  if (kind === 'gave-up' && typed !== undefined)
    return `The ${window} keeps stopping by itself, and stays empty now. Open it again to go on.`;
  if (kind === 'crashed' && typed)
    return `The ${window} stopped by itself and opens again. Anything typed in it and not saved is gone.`;
  return null;
}
