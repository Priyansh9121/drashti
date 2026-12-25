interface VideoTracks {
  readonly length: number;
  readonly [index: number]: { selected: boolean };
}

/** An audio element must not spend decoder time on pictures its sound player never displays. */
export function audioOnlyTracks(audio: HTMLMediaElement): boolean {
  if (audio.tagName !== 'AUDIO') return true;
  const tracks = (audio as HTMLMediaElement & { videoTracks?: VideoTracks }).videoTracks;
  if (!tracks) return false;
  for (const track of Array.from(tracks)) {
    if (track.selected) track.selected = false;
  }
  return true;
}

/**
 * Whether a sound player's file has no sound to play (pip10, alpha.27): an audio element whose tracks are known (the
 * sound pages' AudioVideoTracks) and none of them is sound, a video file with no sound track. With its picture track
 * off (above) it has nothing left to play, and Chromium's player then neither plays nor rests: stuck at its file's
 * start, measured on the dev Mac (9 Dec 2026), it kept 116 % of a core busy on the audio page and 82 % in the browser
 * process for as long as the video played (a file with a sound track: 1.5 % each). Unknown tracks: false, as before.
 */
export function playsNoSound(audio: HTMLMediaElement): boolean {
  if (audio.tagName !== 'AUDIO') return false;
  const tracks = (audio as HTMLMediaElement & { audioTracks?: { readonly length: number } }).audioTracks;
  return tracks?.length === 0;
}
