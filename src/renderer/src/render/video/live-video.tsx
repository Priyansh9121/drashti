import {
  createContext,
  type CSSProperties,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type { BackgroundLayer } from '../../../../shared/engine/state';
import { claimLiveVideo, playingClaim } from './live-video-claims';
import { type Playback, startPlayback } from './playback';

/*
 * The video on the screens on a phone or tablet (alpha.28, a28-phone-4k; the owner: "make sure that the phone live isnt
 * blurred, the video if 4k should show in 4k in phone"). Until now a phone drew it as one still frame. Now it plays the
 * video's own file, a 4K video at 4K, through a link Drashti makes for this device and this video (it works only while
 * the video is up: shared/video-and-sound/live-video.ts), muted (the hall has the sound), by the same playback as every screen's, so it
 * keeps the hall's place by the engine's clock as the phone knows it, pausing, moving on the time bar and going round
 * as the screens do. Its still stays under it until its first frame is in, and whenever it cannot play (a link refused,
 * a phone that will not play it): the picture is never blank. One place plays it at a time (live-video-claims.ts).
 * At most three devices play it at once (the owner, 11 Dec, Q2): a fourth keeps the still and asks again, and a page out
 * of sight (the phone locked, another app in front) lets go of the file, so its place is free for another.
 */

/** How a page has a link to the video on the screens (a phone's or tablet's page: web/live-video.ts); none elsewhere. */
export type LiveVideoLink = (mediaId: string) => Promise<string | null>;

export const LiveVideoLinks = createContext<LiveVideoLink | null>(null);

/**
 * A link or file refused (its time up, Drashti started again, three devices playing it already) is asked for again
 * this long after.
 */
const AGAIN_MS = 10_000;

/** Whether the page is in sight: a page out of sight lets go of the file. */
const inSight = () => document.visibilityState !== 'hidden';
const watchSight = (then: () => void) => {
  document.addEventListener('visibilitychange', then);
  return () => {
    document.removeEventListener('visibilitychange', then);
  };
};

type MediaLayer = Extract<BackgroundLayer, { kind: 'media' }>;

/** Whether this place plays the video now: the one drawn last does (live-video-claims.ts). */
function usePlaysHere(wanted: boolean): boolean {
  const key = useId();
  // Claimed while this place is drawn; told when the place drawn after it comes or goes.
  const subscribe = useCallback(
    (then: () => void) => {
      if (!wanted) return () => undefined;
      const claim = claimLiveVideo(then, key);
      return () => {
        claim.release();
      };
    },
    [wanted, key],
  );
  return useSyncExternalStore(subscribe, () => wanted && playingClaim() === key);
}

/** The video on the screens, over its still, on a page that has links to it (a phone's, a tablet's). */
export function LiveVideo({ layer, style }: { layer: MediaLayer; style: CSSProperties }) {
  const link = useContext(LiveVideoLinks);
  const plays = usePlaysHere(link !== null);
  const seen = useSyncExternalStore(watchSight, inSight, () => true);
  const { mediaId, startedAt } = layer;
  const [asked, setAsked] = useState(0);
  // The request (this video, this try) whose link or file was refused: asked again AGAIN_MS after.
  const [failed, setFailed] = useState<string | null>(null);
  // The link had for a request (this video, this try), and the link whose first frame is in.
  const [got, setGot] = useState<{ wanted: string; url: string | null } | null>(null);
  const [shownFor, setShownFor] = useState<string | null>(null);
  const wanted = link && plays && seen ? `${mediaId}#${String(asked)}` : null;
  const url = wanted !== null && got?.wanted === wanted ? got.url : null;
  const shown = url !== null && shownFor === url;
  const ref = useRef<HTMLVideoElement>(null);
  const playback = useRef<Playback | null>(null);
  // How it plays now, read at each check: a change lands without loading it again.
  const timing = useRef({ loop: layer.loop, clip: layer.clip, seek: layer.seek });
  useLayoutEffect(() => {
    timing.current = { loop: layer.loop, clip: layer.clip, seek: layer.seek };
  }, [layer.loop, layer.clip, layer.seek]);
  useEffect(() => {
    if (!link || wanted === null) return;
    let live = true;
    void link(mediaId)
      .then((had) => {
        if (!live) return;
        setGot({ wanted, url: had });
        if (had === null) setFailed(wanted);
      })
      .catch(() => {
        if (live) setFailed(wanted);
      });
    return () => {
      live = false;
    };
  }, [link, wanted, mediaId]);
  useEffect(() => {
    if (wanted === null || failed !== wanted) return;
    // eslint-disable-next-line no-restricted-syntax -- when a refused link or file is asked for again: never a frame of the show's
    const again = setTimeout(() => {
      setAsked((n) => n + 1);
    }, AGAIN_MS);
    return () => {
      clearTimeout(again);
    };
  }, [failed, wanted]);
  useEffect(() => {
    const v = ref.current;
    if (!v || !url) return;
    const p = startPlayback(v, {
      mediaId,
      startedAt,
      url,
      timing: () => timing.current,
      onFrame: () => {
        setShownFor(url);
      },
      onError: () => {
        setShownFor(null);
        setFailed(wanted);
      },
    });
    playback.current = p;
    return () => {
      playback.current = null;
      p();
    };
  }, [url, wanted, mediaId, startedAt]);
  // Sent somewhere new (a move on the time bar, a marker, Pause or Play, new start or end points): checked at once.
  const seek = layer.seek;
  const clipKey = `${String(layer.clip?.startMs)}/${String(layer.clip?.endMs)}`;
  useEffect(() => {
    playback.current?.resync();
  }, [seek, clipKey]);
  if (!link) return null;
  return (
    <video
      ref={ref}
      muted
      playsInline
      disablePictureInPicture
      preload="auto"
      loop={layer.loop && !layer.clip}
      aria-hidden="true"
      data-live-video={mediaId}
      data-shown={shown ? 'true' : undefined}
      style={{ ...style, opacity: shown ? 1 : 0 }}
    />
  );
}
