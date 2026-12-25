import type { ReactNode } from 'react';

export interface ArrangementTransportProps {
  upNext: ReactNode;
  back: ReactNode;
  next: ReactNode;
  oops: ReactNode;
}

/** Up next, then Back, Next and Oops: never in the independently scrolling tool body. */
export function ArrangementTransport({ upNext, back, next, oops }: ArrangementTransportProps) {
  return (
    <div className="arrangement-transport">
      {upNext}
      <div
        data-testid="live-transport"
        className="arrangement-live-actions"
        role="group"
        aria-label="Next and Back"
      >
        {back}
        {next}
        {oops}
      </div>
    </div>
  );
}
