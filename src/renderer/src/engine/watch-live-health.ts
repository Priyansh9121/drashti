import { videoQualityDelta, type LiveHealthReport } from '../../../shared/stream/live-health-report';

/** Low-frequency counters only: no screenshots or continuous frame requests. */
export function watchLiveHealth(send: (report: LiveHealthReport) => void, live: () => boolean): () => void {
  const waiting = new Map<HTMLMediaElement, number>();
  const quality = new WeakMap<HTMLVideoElement, { dropped: number; corrupt: number }>();
  let videoDropped = 0;
  let videoCorrupt = 0;
  const mediaRefs = new Set<WeakRef<HTMLMediaElement>>();
  const observed = new WeakSet<HTMLMediaElement>();
  const seenLoads = new WeakSet<Event>();
  let audioStalls = 0;
  let audioWaitingMs = 0;
  let videoStalls = 0;
  let videoWaitingMs = 0;
  let longTaskMs = 0;
  const now = () => performance.now();
  const elapsed = (media: HTMLMediaElement, at: number) => {
    const start = waiting.get(media);
    if (start === undefined) return;
    const ms = Math.max(0, at - start);
    if (media instanceof HTMLVideoElement) videoWaitingMs = Math.max(videoWaitingMs, ms);
    else audioWaitingMs = Math.max(audioWaitingMs, ms);
  };
  const start = (e: Event) => {
    const media = e.target;
    if (!(media instanceof HTMLMediaElement) || media.paused || waiting.has(media) || waiting.size >= 32)
      return;
    waiting.set(media, now());
    if (media instanceof HTMLVideoElement) videoStalls++;
    else audioStalls++;
  };
  const readQuality = (media: HTMLMediaElement) => {
    if (!(media instanceof HTMLVideoElement)) return;
    const q = media.getVideoPlaybackQuality();
    // The legacy corruption counter is optional in newer Chromium; read it only as numeric capability data.
    const corruption = (q as unknown as Record<string, unknown>)['corruptedVideoFrames'];
    const current = {
      dropped: q.droppedVideoFrames,
      corrupt: typeof corruption === 'number' ? corruption : 0,
    };
    const delta = videoQualityDelta(quality.get(media), current);
    videoDropped += delta.dropped;
    videoCorrupt += delta.corrupt;
    quality.set(media, current);
  };
  const end = (e: Event) => {
    if (!(e.target instanceof HTMLMediaElement)) return;
    readQuality(e.target);
    elapsed(e.target, now());
    waiting.delete(e.target);
  };
  const observe = (media: HTMLMediaElement): void => {
    if (observed.has(media)) return;
    for (const ref of mediaRefs) if (!ref.deref()) mediaRefs.delete(ref);
    if (mediaRefs.size >= 128) return;
    observed.add(media);
    mediaRefs.add(new WeakRef(media));
    media.addEventListener('loadstart', load);
    for (const kind of ['waiting', 'stalled']) media.addEventListener(kind, start);
    for (const kind of ['playing', 'pause', 'ended', 'emptied', 'error']) media.addEventListener(kind, end);
    readQuality(media);
  };
  const load = (e: Event): void => {
    if (seenLoads.has(e)) return;
    seenLoads.add(e);
    if (e.target instanceof HTMLMediaElement) {
      if (e.target instanceof HTMLVideoElement) quality.delete(e.target);
      observe(e.target);
    }
  };
  document.addEventListener('loadstart', load, true);
  for (const media of document.querySelectorAll<HTMLMediaElement>('video, audio')) observe(media);
  for (const kind of ['waiting', 'stalled']) document.addEventListener(kind, start, true);
  for (const kind of ['playing', 'pause', 'ended', 'emptied']) document.addEventListener(kind, end, true);
  let observer: PerformanceObserver | null = null;
  if (
    typeof PerformanceObserver !== 'undefined' &&
    PerformanceObserver.supportedEntryTypes.includes('longtask')
  ) {
    observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) longTaskMs = Math.max(longTaskMs, entry.duration);
    });
    try {
      observer.observe({ type: 'longtask' });
    } catch {
      observer.disconnect();
      observer = null;
    }
  }
  const report = () => {
    const at = now();
    for (const media of waiting.keys()) {
      elapsed(media, at);
      if (!media.isConnected) waiting.delete(media);
    }
    for (const media of [...document.querySelectorAll('video')].slice(0, 32)) {
      observe(media);
      readQuality(media);
    }
    const bounded = (value: number) =>
      Number.isFinite(value) ? Math.min(1_000_000_000, Math.round(Math.max(0, value))) : 0;
    send({
      live: live(),
      audioStalls: bounded(audioStalls),
      audioWaitingMs: bounded(audioWaitingMs),
      videoDropped: bounded(videoDropped),
      videoCorrupt: bounded(videoCorrupt),
      videoWaitingMs: bounded(videoWaitingMs),
      videoStalls: bounded(videoStalls),
      longTaskMs: bounded(longTaskMs),
    });
    videoDropped =
      videoCorrupt =
      audioStalls =
      audioWaitingMs =
      videoStalls =
      videoWaitingMs =
      longTaskMs =
        0;
  };
  const timer = setInterval(report, 10_000);
  return () => {
    clearInterval(timer);
    observer?.disconnect();
    waiting.clear();
    document.removeEventListener('loadstart', load, true);
    for (const ref of mediaRefs) {
      const media = ref.deref();
      if (!media) continue;
      media.removeEventListener('loadstart', load);
      for (const kind of ['waiting', 'stalled']) media.removeEventListener(kind, start);
      for (const kind of ['playing', 'pause', 'ended', 'emptied', 'error'])
        media.removeEventListener(kind, end);
    }
    mediaRefs.clear();
    for (const kind of ['waiting', 'stalled']) document.removeEventListener(kind, start, true);
    for (const kind of ['playing', 'pause', 'ended', 'emptied'])
      document.removeEventListener(kind, end, true);
  };
}
