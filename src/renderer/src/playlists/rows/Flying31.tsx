import { useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { NewItem, PlaylistItemInfo } from '../../../../shared/playlists/playlists';
import { useMedia } from '../../library/list/library-store';
import { CONSOLE_LINEAR30 } from '../../motion/console/console-motion';
import { trackConsoleAnimation30 } from '../../motion/console/console-transition';
import { type Flight31, flightFrames31, FLY31, landed31, useFlights31 } from '../../motion/cards/fly';
import { ItemPicture } from '../panel/OpenPlaylist';
import { usePlaylists } from '../panel/playlist-store';
import './flying31.css';

/** What was just added as a row of a playlist says it, for its picture: the same one its row shows. */
function rowOf(what: NewItem, media: 'image' | 'video' | 'audio' | undefined): PlaylistItemInfo {
  const row = { id: '', label: '', timers: [] };
  switch (what.kind) {
    case 'presentation':
      return { ...row, ...what, presentationName: '', order: { mode: 'all' }, arrangementName: null };
    case 'media':
      return media === undefined
        ? { ...row, kind: 'placeholder', hint: null, category: null }
        : { ...row, ...what, media, missing: false, unplayable: null };
    case 'shastra':
    case 'input':
      return { ...row, ...what, missing: false };
    case 'header':
      return { ...row, ...what, color: null };
  }
}

function Flying({ flight }: { flight: Flight31 }) {
  const ref = useRef<HTMLSpanElement>(null);
  const { what } = flight;
  const id = what.kind === 'media' ? what.mediaId : null;
  // An import's own file is in the playlist before the library's list has been read again.
  const listed = useMedia((s) => s.media.find((m) => m.id === id)?.kind);
  const added = usePlaylists((s) => s.items.find((i) => i.kind === 'media' && i.mediaId === id));
  const media = listed ?? (added?.kind === 'media' ? added.media : undefined);
  useLayoutEffect(() => {
    const move =
      ref.current &&
      trackConsoleAnimation30(
        ref.current.animate(flightFrames31(flight), {
          duration: FLY31.ms,
          delay: flight.nth * FLY31.apart,
          easing: CONSOLE_LINEAR30,
          fill: 'both',
        }),
      );
    move?.finished.then(
      () => landed31(flight.key, true),
      () => landed31(flight.key, false),
    );
    return () => move?.cancel();
  }, [flight]);
  return (
    <span ref={ref} aria-hidden="true" inert data-showpiece31="fly" className="flying31">
      <ItemPicture item={rowOf(what, media)} />
    </span>
  );
}

/** The pictures on their way into a playlist (motion/cards/fly.ts), over everything and taking no press. */
export function Flying31() {
  const flights = useFlights31((s) => s.flights);
  if (flights.length === 0) return null;
  return createPortal(
    flights.map((flight) => <Flying key={flight.key} flight={flight} />),
    document.body,
  );
}
