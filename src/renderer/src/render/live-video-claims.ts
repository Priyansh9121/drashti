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

/** The places that would play it, the one drawn last at the end. */
const claims: { changed: () => void; key: string | undefined }[] = [];

/** The key of the place playing it now (as it claimed), if any. */
export function playingClaim(): string | undefined {
  return claims[claims.length - 1]?.key;
}

/**
 * A place that would play the video on the screens: told (`changed`) when it should start or stop. `key` names it to
 * playingClaim().
 */
export function claimLiveVideo(changed: () => void, key?: string): LiveVideoClaim {
  const mine = { changed, key };
  const before = claims[claims.length - 1];
  claims.push(mine);
  // Told once this one is in its place, so it no longer plays.
  before?.changed();
  return {
    plays: () => claims[claims.length - 1] === mine,
    release: () => {
      const at = claims.indexOf(mine);
      if (at < 0) return;
      const wasPlaying = at === claims.length - 1;
      claims.splice(at, 1);
      if (wasPlaying) claims[claims.length - 1]?.changed();
    },
  };
}
