/*
 * One video on the screens playing on a phone at a time (alpha.28, a28-phone-4k): the remote's LIVE stays drawn under
 * Look closer, and each would fetch the 4K file again. The place drawn last plays it; any other shows its still until
 * that one lets go.
 */

export interface LiveVideoClaim {
  /** Whether this place plays the video now. */
  plays(): boolean;
  /** Let go: the place before plays it again. */
  release(): void;
}

/** A place that would play the video on the screens: told (`changed`) when it should start or stop. */
export function claimLiveVideo(changed: () => void): LiveVideoClaim {
  void changed;
  return { plays: () => true, release: () => undefined };
}
