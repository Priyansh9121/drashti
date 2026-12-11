/*
 * A deck's movie that makes no progress for a minute is given up on (Session 54, C review): its app is asking a
 * question nobody sees, or is stuck. Windows' is watched in its own script (POWERPOINT_WINDOWS_BAKE_SCRIPT), given this
 * limit. Since alpha.28 a Mac makes no deck's movie (the owner: "Never open them"), so the Mac's watch of Keynote's
 * movie went (the owner's yes, 11 Dec 2026: this limit alone stays).
 */

/** No progress for this long: given up on. */
export const NO_PROGRESS_MS = 60_000;
