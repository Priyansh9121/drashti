import type { StreamResult } from '../../shared/stream';

/** What Main's End the stream… is made of (index.ts), kept apart so that its order is tested (secfix27 endfirst). */
export interface EndStreamParts {
  /** The stream service's end(). */
  end: () => StreamResult;
  /** The id of the profile in use (the stream service's activeProfile()). */
  profileInUse: () => string;
  /** YouTube's end of that profile's broadcast, in the background (x31). */
  streamEnded: (profileId: string) => void;
  /** A line for the log, at warn. */
  warn: (line: string) => void;
}

/** End the stream: its profile's YouTube broadcast ends there too (x31), after the encoder was told to stop. */
export function endStream(p: EndStreamParts): StreamResult {
  const profileId = p.profileInUse();
  const ended = p.end();
  if (ended.ok) p.streamEnded(profileId);
  return ended;
}
