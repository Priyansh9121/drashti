import type { StreamStatus } from '../stream/stream';
export function pdfOffAir(status: Pick<StreamStatus, 'live' | 'recording'> | null): boolean {
  return status !== null && status.live.state === 'off' && status.recording.state === 'off';
}

/**
 * Cut edges…, Copy pages out…, Swap this page…, Split in two… and Words on every page… (x85, alpha.21) wait while the
 * stream is on air or recording, and so do Undo and Redo of pages copied out. Everything else in the PDF editor goes on
 * during a show: marks, Save, page preparation, a single Make a slide… and Save as PDF… (QA21-TAKEPDF-1 A).
 */
export const PDF_PAGES_ON_AIR =
  'Pages can’t be copied out while the stream is on air or recording. Try again once it has stopped.';
/** Pages being copied to a new PDF, stopped by the stream going on air or starting to record. */
export const PDF_PAGES_STOPPED =
  'The pages were not copied out: the stream went on air or started recording. Try again once it has stopped.';
/** The editor's word when one of those is chosen and Main says the stream is on air or recording. */
export const PDF_PAGES_WAIT =
  'That changes whole pages, so it waits while the stream is on air or recording. Marks and words can still be put on.';
/** The row's note while the editor knows the stream or a recording is starting, on or ending. */
export const PDF_PAGES_WAIT_NOTE =
  'Swap, Copy out, Split and Words on every page wait until the stream and recording are off.';
/** Cutting the edges has its own words, shared by the row and its dialog. */
export const PDF_CUT_WAIT = 'Cut edges waits until the stream and recording are off.';

/** IPC refusals must never become permission through JavaScript truthiness. */
export function pdfAcknowledged(value: unknown): boolean {
  return value === true;
}
