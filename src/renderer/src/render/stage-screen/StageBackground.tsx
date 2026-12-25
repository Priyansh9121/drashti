import { type CSSProperties, useCallback, useEffect, useRef, useState } from 'react';
import type { StageBackgroundMedia } from '../../../../shared/stage/stage-layouts';
import { stillUrl } from '../../../../shared/video-and-sound/media';
import { mediaReadyVersion, useGpuRestarts, useMediaAttempt } from '../video/media-attempts';
import { useMediaUrl } from '../wallpaper/media-urls';
import { startPlayback } from '../video/playback';
import { PreviewPicture, usePreviewsOnly } from '../slide/previews';
import { requestStill, retryStillAfterRepair, useStill } from '../video/stills';

function StageBackgroundStill({ mediaId, style }: { mediaId: string; style: CSSProperties }) {
  const still = useStill(mediaId);
  const [loaded, setLoaded] = useState(false);
  const [readyGeneration, setReadyGeneration] = useState(0);
  const readiness = useRef(0);
  const issued = useRef(0);
  const requested = useRef(false);
  useEffect(
    () =>
      window.drashti.output.onMediaReady((id) => {
        if (id !== mediaId) return;
        readiness.current++;
        setReadyGeneration(readiness.current);
      }),
    [mediaId],
  );
  useEffect(() => {
    // A verified repair can land while the old queue request is still pending. Keep it until that request fails.
    if (!still.failed || readiness.current <= issued.current) return;
    issued.current = readiness.current;
    requested.current = true;
    retryStillAfterRepair(mediaId);
  }, [mediaId, still.failed, readyGeneration]);
  useEffect(() => {
    if (still.version <= 0) return;
    issued.current = readiness.current;
    requested.current = false;
  }, [still.version]);
  if (still.failed) return null;
  return (
    <img
      key={still.version}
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
        if (!requested.current) {
          requested.current = true;
          issued.current = readiness.current;
        }
        requestStill(mediaId);
      }}
      style={{ ...style, opacity: loaded ? 1 : 0 }}
    />
  );
}

function StageBackgroundFile({
  background,
  gpuRestarts,
  initialAttempt,
  still,
}: {
  background: StageBackgroundMedia;
  gpuRestarts: number;
  initialAttempt: number;
  still: boolean;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const url = useMediaUrl();
  const [attempt, setAttempt] = useState(initialAttempt);
  const serial = useRef(initialAttempt);
  const [failed, setFailed] = useState(false);
  const failedNow = useRef(false);
  const readiness = useRef(0);
  const issued = useRef(0);
  const lastGpu = useRef(gpuRestarts);
  const [ready, setReady] = useState(false);
  const previews = usePreviewsOnly();
  const moving = background.kind === 'video' && !still && !previews;
  const retry = useCallback(() => {
    issued.current = readiness.current;
    failedNow.current = false;
    serial.current++;
    setReady(false);
    setFailed(false);
    setAttempt(serial.current);
  }, []);
  const fail = useCallback(
    (issuedAttempt: number) => {
      if (issuedAttempt !== serial.current) return;
      // Readiness itself leaves a healthy decoder alone. A later old failure may consume that newer verification once.
      if (readiness.current > issued.current) {
        retry();
        return;
      }
      failedNow.current = true;
      setFailed(true);
    },
    [retry],
  );
  useEffect(
    () =>
      window.drashti.output.onMediaReady((id) => {
        if (id !== background.mediaId) return;
        readiness.current++;
        if (failedNow.current) retry();
      }),
    [background.mediaId, retry],
  );
  useEffect(() => {
    if (lastGpu.current === gpuRestarts) return;
    lastGpu.current = gpuRestarts;
    retry();
  }, [gpuRestarts, retry]);
  useEffect(() => {
    const element = video.current;
    if (!element || !moving || failed) return;
    let active = true;
    // Decorative stage loops share the engine's clock without changing any audience playback or sound.
    // A fixed origin also keeps their position when a layout's boxes are saved or a stage screen reconnects.
    const dispose = startPlayback(element, {
      mediaId: background.mediaId,
      attempt,
      startedAt: 0,
      timing: () => ({ loop: true }),
      onFrame: () => {
        if (!active || serial.current !== attempt) return;
        if (element.videoWidth > 0 && element.videoHeight > 0) setReady(true);
        else fail(attempt);
      },
      onError: () => {
        if (active) fail(attempt);
      },
    });
    return () => {
      active = false;
      dispose();
    };
  }, [background.mediaId, attempt, moving, failed, fail]);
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
        key={attempt}
        ref={video}
        data-testid="stage-background-video"
        data-media-id={background.mediaId}
        data-ready={String(ready)}
        data-loops="true"
        muted
        loop
        playsInline
        disablePictureInPicture
        style={style}
      />
    );
  return (
    <img
      key={attempt}
      data-testid="stage-background-image"
      data-media-id={background.mediaId}
      src={url(background.mediaId, attempt)}
      alt=""
      draggable={false}
      onError={() => {
        fail(attempt);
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
  const gpuRestarts = useGpuRestarts();
  const arrival = useMediaAttempt(background?.mediaId ?? '');
  const verified = mediaReadyVersion(background?.mediaId ?? '');
  if (!background) return null;
  return (
    <StageBackgroundFile
      key={`${background.mediaId}:${background.kind}:${String(still)}`}
      background={background}
      gpuRestarts={gpuRestarts}
      initialAttempt={Math.max(arrival, verified) + gpuRestarts}
      still={still}
    />
  );
}
