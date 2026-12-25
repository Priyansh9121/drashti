import { isLayerEmpty } from '../../../../shared/engine/state';
import type { LayerName } from '../../../../shared/engine/state';
import { useShowState } from '../../practice/practice-store';
import { SectionTitle } from '../../ui/panels/SectionTitle';
import { cx } from '../../ui/drawing/cx';
import './on-screen-list.css';

/*
 * What is on the screens now, layer by layer, where the open tool goes while none is open (alpha.31, the approved
 * picture's "On screen"): always the same six rows, so nothing moves as a layer comes or goes. A timer for the audience
 * is no layer of its own there: while one is up it has a row after them, or all six would say Off under a full screen of
 * it, and its own keys stand over the list (LivePreview.tsx, AudienceTimerUp). It only tells; the bar's clears act.
 */
const ROWS: readonly { layer: LayerName; label: string }[] = [
  { layer: 'slide', label: 'Slide' },
  { layer: 'background', label: 'Background' },
  { layer: 'pip', label: 'Picture in Picture' },
  { layer: 'lowerThird', label: 'Lower thirds' },
  { layer: 'messages', label: 'Messages' },
  { layer: 'audio', label: 'Audio' },
];

export function OnScreenList() {
  const layers = useShowState()?.layers;
  const rows = ROWS.map(({ layer, label }) => ({
    label,
    up: layers !== undefined && !isLayerEmpty(layers, layer),
  }));
  if (layers?.timer) rows.push({ label: 'Timer', up: true });
  return (
    <div className="on-screen-list" data-testid="on-screen-list">
      <SectionTitle>On screen</SectionTitle>
      <ul>
        {rows.map(({ label, up }) => (
          <li key={label} data-up={up ? '' : undefined}>
            <span aria-hidden="true" className={cx('on-screen-dot', up && 'on-screen-dot-up')} />
            <span className="min-w-0 flex-1 truncate">{label}</span>
            <span className="on-screen-state">{up ? 'Showing' : 'Off'}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
