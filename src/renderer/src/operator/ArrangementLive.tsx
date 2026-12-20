import { LivePreviewSlot as LivePreview } from './PersistentLive';
import type { ReactNode } from 'react';
import type { OperatorAction } from '../../../shared/keymap';
import { useShowState } from '../practice/practice-store';
import { LiveLines } from './LivePreview';
import { LiveZoomControls } from './LiveZoom';
import { NextBack } from './NextBack';
import { NextPicture, useNextCaption } from './NextPreview';
import './arrangement-live.css';

/** Presentation inside the live slot; the arrangement grid owns window placement. */
export type LivePresentation = 'column' | 'compact' | 'studio' | 'big';

export interface ArrangementLiveProps {
  presentation?: LivePresentation;
  program: ReactNode;
  preview?: ReactNode;
  controls: ReactNode;
  details?: ReactNode;
}

/** Only monitor composition: the grid keeps the tool and fixed Sound desk in their own slots. */
export function ArrangementLive({
  presentation = 'column',
  program,
  preview,
  controls,
  details,
}: ArrangementLiveProps) {
  return (
    <aside
      className="arrangement-live"
      aria-label="Live"
      data-testid="arrangement-live"
      data-live-presentation={presentation}
    >
      <div className="arrangement-monitors">
        {presentation === 'studio' && preview}
        <div className="arrangement-program">{program}</div>
      </div>
      {controls}
      {details !== undefined && <div data-testid="arrangement-live-details">{details}</div>}
    </aside>
  );
}

export interface LiveMonitorProps {
  platform: string;
  run: (action: OperatorAction) => void;
  presentation?: LivePresentation;
  /**
   * Drawn first under the show controls, above LIVE's own rows (a timer for the audience, the picture-in-picture strip,
   * Repeat Slides going round): what comes and goes there never moves it. The video input's button (alpha.28 kept it
   * still as LIVE's rows came; alpha.29 drew it after them and it moved 92 px, video-cue-still :1547).
   */
  accessory?: ReactNode;
  details?: ReactNode;
}

/** Connected operator-only convenience host; never used by audience or stage outputs. */
export function LiveMonitor({
  platform,
  run,
  presentation = 'column',
  accessory,
  details,
}: LiveMonitorProps) {
  const next = useShowState()?.next ?? null;
  const caption = useNextCaption(next);
  return (
    <ArrangementLive
      presentation={presentation}
      program={<LivePreview />}
      preview={
        <section className="arrangement-next" aria-label="Preview">
          <h2>Preview</h2>
          <div data-testid="arrangement-next-preview" role="img" aria-label={`Next up: ${caption}`}>
            <span className="arrangement-next-label" aria-hidden="true">
              NEXT
            </span>
            <NextPicture next={next} />
          </div>
        </section>
      }
      controls={
        <NextBack
          platform={platform}
          run={run}
          arranged
          warnings={<LiveLines part="warnings" />}
          tools={<LiveZoomControls />}
        />
      }
      details={
        <>
          {accessory}
          <LiveLines part="details" />
          {details}
        </>
      }
    />
  );
}
