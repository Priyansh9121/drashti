import { useLayoutEffect, useRef } from 'react';
import { useNoticePlace } from '../notices/notice-place';
import { NoticesHidden31 } from '../notices/NoticeMore';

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
  // Its height is given by what stands in it (notice-place.ts, inTool31; motion/notices/notice-stack.ts asks as anything in
  // it or the slot changes): max(72px, 40%) of the tool slot as before, or what the front message and the status cards
  // want, but never over the open tool's header: the slot's least keeps that header and one notice with its Dismiss
  // (the lead's ruling 2, 16 Dec; live-tool-split.ts TOOL_HEAD_PX 32 and NOTICE_LEAST_PX 44), so in a slot that short
  // the notices scroll in 44 px under the header. On whole pixels (BASICS point 10): 40% of a 231 px slot (1410 × 900)
  // was 92.4, which stood the place's top on a fraction, and whole-pixel scrolling could never bring a long notice's
  // first words whole to it (a25-ui3-followups' stacked notices).
  return (
    // A container (`notices`) by its width, the LIVE column's (300 to 620 px), so what it holds can give way to it: the
    // screens' line's Set up Stage screen… (ScreensSaid.tsx SET_UP_STAGE_PARTS).
    <>
      <div
        ref={foot}
        data-testid="notice-place"
        data-in-tool=""
        className="relative flex shrink-0 flex-col-reverse overflow-x-hidden overflow-y-auto @container/notices"
      />
      {/* On its foot, with no height of its own: it takes no room, and does not scroll away. */}
      <div className="relative z-10 h-0 shrink-0">
        <NoticesHidden31 />
      </div>
    </>
  );
}
