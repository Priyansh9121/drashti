import type { StreamResult } from '../../shared/stream/stream';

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
  /**
   * endtail27: resolves once the places on air at End have taken what was encoded before it (the stream service's
   * drained()). YouTube's end of the broadcast waits for it; without it, it is asked at once.
   */
  drained?: () => Promise<void>;
}

/** A name or a code as code gives it (SqliteError, SQLITE_BUSY, ENOENT): one word, so never a path or a profile's name. */
const ONE_WORD = /^[A-Za-z][A-Za-z0-9_]{0,39}$/u;

/**
 * What failed, by its kind alone: the error's name and its code, each only when it is one word. The error's own
 * words can carry a path, a profile's name or a key, and the log line keeps none of them (endfirst (c)).
 */
function kindOf(error: unknown): string {
  if (!(error instanceof Error)) return typeof error;
  const { code } = error as { code?: unknown };
  const parts = [error.name, code].filter(
    (part): part is string => typeof part === 'string' && ONE_WORD.test(part),
  );
  return parts.length > 0 ? parts.join(' ') : 'Error';
}

/**
 * End the stream first, always: it never waits on the library (endfirst). Its profile's YouTube broadcast ends there
 * too (x31), in the background, after the encoder was told to stop. When the profile in use cannot be read, or
 * YouTube's end cannot be started, the stream has still ended: End answers that it did, and the log says that the
 * broadcast was not ended with it.
 */
export function endStream(p: EndStreamParts): StreamResult {
  const ended = p.end();
  if (!ended.ok) return ended;
  const notEnded = (error: unknown) => {
    p.warn(`The stream ended; any YouTube broadcast of its profile was not ended with it (${kindOf(error)})`);
  };
  // The profile on air is read right after end(): the one ended, even if the operator switches profile meanwhile.
  let profileId: string;
  try {
    profileId = p.profileInUse();
  } catch (error) {
    notEnded(error);
    return ended;
  }
  const youtube = () => {
    try {
      p.streamEnded(profileId);
    } catch (error) {
      notEnded(error);
    }
  };
  // After the places' drain (endtail27): End still answers at once, never waiting on the drain or on YouTube.
  if (p.drained) void p.drained().then(youtube, notEnded);
  else youtube();
  return ended;
}
