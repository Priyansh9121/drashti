import { create } from 'zustand';

/**
 * The last problem to show the operator (for example "Slide 4 of 3 does not exist"). `media`: a notice of a new video
 * in Media (alpha.22: a row's trimmed video), offering Show in Media while that same notice is up. `undo`: a notice of
 * something the operator did themself (the sun switch leaving another colour, alpha.31), likewise: `run` takes it back,
 * where it can be, and there is nothing to report. `told`: what Drashti said by itself (tell).
 */
export const useNotice = create<{
  text: string | null;
  media?: { text: string; mediaId: string } | null;
  undo?: { text: string; run?: (() => void) | undefined } | null;
  told?: string | null;
}>(() => ({ text: null }));

/** Drashti says something by itself, not in answer to a press (the stream stopped): up until it is put away. */
export function tell(text: string, mediaId?: string): void {
  useNotice.setState({ text, told: text, media: mediaId === undefined ? null : { text, mediaId } });
}

/**
 * A press was answered: why it did nothing is said; done, what an earlier press was told goes. Never what Drashti said by
 * itself (alpha.31): the next Next took it down, read or not.
 */
export function answered(result: { ok: true } | { ok: false; message: string }): void {
  if (!result.ok) useNotice.setState({ text: result.message, told: null });
  else useNotice.setState((s) => (s.told === s.text ? s : { text: null }));
}
