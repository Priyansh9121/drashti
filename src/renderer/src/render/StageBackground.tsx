import { type CSSProperties, useEffect, useRef, useState } from 'react';
import type { StageBackgroundMedia } from '../../../shared/stage-layouts';
import { stillUrl } from '../../../shared/media';
import { useGpuRestarts, useMediaAttempt } from './media-attempts';
import { useMediaUrl } from './media-urls';
import { startPlayback } from './playback';
import { PreviewPicture, usePreviewsOnly } from './previews';
import { requestStill, useStill } from './stills';

function StageBackgroundStill({ mediaId, style }: { mediaId: string; style: CSSProperties }) {
  const still = useStill(mediaId);
  const [loaded, setLoaded] = useState(false);
  if (still.failed) return null;
  return (
    <img
      data-testid="stage-background-image"
      data-media-id={mediaId}
      src={stillUrl(mediaId, still.version)}
      alt=""
      draggable={false}
      onLoad={() => {
        setLoaded(true);
      }}
      onError={() => {
        setLoaded(false);
        requestStill(mediaId);
      }}
      style={{ ...style, opacity: loaded ? 1 : 0 }}
    />
  );
}

function StageBackgroundFile({
  background,
  attempt,
  still,
}: {
  background: StageBackgroundMedia;
  attempt: number;
  still: boolean;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const url = useMediaUrl();
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const previews = usePreviewsOnly();
  const moving = background.kind === 'video' && !still && !previews;
  useEffect(() => {
    const element = video.current;
    if (!element || !moving || failed) return;
    // Decorative stage loops share the engine's clock without changing any audience playback or sound.
    // A fixed origin also keeps their position when a layout's boxes are saved or a stage screen reconnects.
    return startPlayback(element, {
      mediaId: background.mediaId,
      attempt,
      startedAt: 0,
      timing: () => ({ loop: true }),
      onFrame: () => {
        if (element.videoWidth > 0 && element.videoHeight > 0) setReady(true);
        else setFailed(true);
      },
      onError: () => {
        setFailed(true);
      },
    });
  }, [background.mediaId, attempt, moving, failed]);
  const style: CSSProperties = {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    objectFit: background.fit === 'fill' ? 'cover' : 'contain',
    pointerEvents: 'none',
    opacity: moving && !ready ? 0 : 1,
  };
  if (failed) return null;
  if (previews)
    return <PreviewPicture mediaId={background.mediaId} style={style} waitingColor="transparent" />;
  if (still && background.kind === 'video')
    return <StageBackgroundStill mediaId={background.mediaId} style={style} />;
  if (moving)
    return (
      <video
        ref={video}
        data-testid="stage-background-video"
        data-media-id={background.mediaId}
        data-ready={String(ready)}
        muted
        loop
        playsInline
        disablePictureInPicture
        style={style}
      />
    );
  return (
    <img
      data-testid="stage-background-image"
      data-media-id={background.mediaId}
      src={url(background.mediaId, attempt)}
      alt=""
      draggable={false}
      onError={() => {
        setFailed(true);
      }}
      style={style}
    />
  );
}

/** Library media only; a failed or absent file leaves the layout's own background colour visible. */
export function StageBackground({
  background,
  still = false,
}: {
  background: StageBackgroundMedia | undefined;
  /** The editor and small operator preview use a still, keeping another moving decoder off the operator window. */
  still?: boolean;
}) {
  const attempt = useMediaAttempt(background?.mediaId ?? '') + useGpuRestarts();
  if (!background) return null;
  return (
    <StageBackgroundFile
      key={`${background.mediaId}:${background.kind}:${attempt}:${String(still)}`}
      background={background}
      attempt={attempt}
      still={still}
    />
  );
}
