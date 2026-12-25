import { LivePreviewSlot as LivePreview } from '../../live/PersistentLive';
import type { ReactNode } from 'react';
import type { OperatorAction } from '../../../../../shared/controls/keymap';
import { NextBack } from '../../keys/NextBack';
import './arrangement-live.css';

export interface LiveMonitorProps {
  platform: string;
  run: (action: OperatorAction) => void;
  /**
   * Drawn first under the show controls, above LIVE's own rows (a timer for the audience, the picture-in-picture strip,
   * Repeat Slides going round): what comes and goes there never moves it. The video input's button (alpha.28 kept it
   * still as LIVE's rows came; alpha.29 drew it after them and it moved 92 px, video-cue-still :1547).
   */
  accessory?: ReactNode;
  details?: ReactNode;
}

/** LIVE in the operator window alone, never on an audience or stage screen: its picture, the show controls, its rows. */
export function LiveMonitor({ platform, run, accessory, details }: LiveMonitorProps) {
  return (
    <aside className="arrangement-live" aria-label="Live" data-testid="arrangement-live">
      <div className="arrangement-monitors">
        <div className="arrangement-program">
          <LivePreview />
        </div>
      </div>
      <NextBack platform={platform} run={run} arranged />
      <div data-testid="arrangement-live-details">
        {accessory}
        {details}
      </div>
    </aside>
  );
}
