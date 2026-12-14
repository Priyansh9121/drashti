import type { ReactNode } from 'react';

export interface ArrangementTransportProps {
  upNext: ReactNode;
  warnings?: ReactNode;
  back: ReactNode;
  next: ReactNode;
  oops: ReactNode;
}

/** Warnings and actions never enter the independently scrolling tool body. */
export function ArrangementTransport({ upNext, warnings, back, next, oops }: ArrangementTransportProps) {
  return (
    <div className="arrangement-transport">
      {upNext}
      <div data-testid="live-warnings" className="arrangement-live-warnings">
        {warnings}
      </div>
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
