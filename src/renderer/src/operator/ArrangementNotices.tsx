import { useLayoutEffect, useRef } from 'react';
import { useNoticePlace } from './notice-place';

/** The same notice/status-card portal, outside the tool scroller and below fixed LIVE. */
export function ArrangementNotices() {
  const foot = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const place = foot.current;
    if (!place) return;
    useNoticePlace.setState({ place });
    return () => {
      if (useNoticePlace.getState().place === place) useNoticePlace.setState({ place: null });
    };
  }, []);
  return (
    // A container (`notices`) by its width, the LIVE column's (300 to 620 px), so what it holds can give way to it: the
    // screens' line's Set up Stage screen… (ScreensSaid.tsx SET_UP_STAGE_PARTS).
    <div
      ref={foot}
      data-testid="notice-place"
      className="relative flex max-h-[max(72px,40%)] shrink-0 flex-col-reverse overflow-x-hidden overflow-y-auto @container/notices"
    />
  );
}
