import type { DragEvent } from 'react';

/**
 * A place that takes a drag, for every step of one over it and for its coming to anything inside it. Whether a drop is
 * taken is only what the last of these said: a row's words that make way under a hand that is still leave its edge there
 * instead, which Chromium tells as an entry and nothing more, and a row let go just then was refused with its line drawn.
 * Alone in its file: the slide editor's window has none of the lists, and takes nothing of theirs in with it.
 */
export const dragsOver = (over: (e: DragEvent) => void) => ({ onDragEnter: over, onDragOver: over });
