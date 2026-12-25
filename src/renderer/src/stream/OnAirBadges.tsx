import './on-air.css';
import { useStream } from './stream-store';
import { Radio, VolumeX } from '../ui/drawing/icons';

/*
 * ON AIR and REC: the stream is public now, and it is being recorded. Kept
 * apart from the slide's LIVE (which means "on the hall's screens"): ON AIR
 * has a colour of its own, REC is a red dot beside the word, and both say
 * so in words. Beside them, No sound (Session 31) when nothing has reached
 * the stream for 20 s, in the warning's kesar (NoSoundNotice says why).
 */

export function OnAirBadges() {
  const status = useStream((s) => s.status);
  const live = status?.live.state ?? 'off';
  const rec = status?.recording.state === 'recording';
  // Still on air while End lets each place take its last seconds (endtail27): the places still send them.
  const onAir = live === 'live' || live === 'reconnecting' || live === 'ending';
  // Several places (Session 28): ON AIR while any is, with how many of them.
  const places = status?.live.destinations ?? [];
  const onCount = places.filter((d) => d.state === 'live').length;
  const noSound = status?.noSound ?? null;
  if (!onAir && !rec) return null;
  return (
    <div className="flex shrink-0 items-center gap-1.5" role="status" aria-live="polite">
      {onAir && (
        <span
          data-testid="on-air"
          className="inline-flex items-center gap-1 rounded-sm border border-onair bg-onair font-bold tracking-wide text-white uppercase px-1.5 text-2xs leading-5"
        >
          <Radio aria-hidden="true" data-on-air-sign="" className="h-3 w-3" />
          {live === 'reconnecting'
            ? 'On air · reconnecting'
            : live === 'ending'
              ? 'On air · ending'
              : places.length > 1
                ? `On air · ${String(onCount)} of ${String(places.length)}`
                : 'On air'}
        </span>
      )}
      {rec && (
        <span
          data-testid="rec"
          className="inline-flex items-center gap-1.5 rounded-sm border border-line-strong bg-panel-2 font-bold tracking-wide text-fg uppercase px-1.5 text-2xs leading-5"
        >
          {/* A state's dot, as LIVE's and the switches' (6 px; alpha.28 UI pass, P1: audit topbar T4), in the bar. */}
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-rec" />
          Rec
        </span>
      )}
      {noSound && (
        <span
          data-testid="no-sound"
          className="inline-flex items-center gap-1 rounded-sm border border-warning bg-warning-bg font-bold tracking-wide text-warning-fg uppercase px-1.5 text-2xs leading-5"
        >
          <VolumeX aria-hidden="true" className="h-3 w-3" />
          No sound
        </span>
      )}
    </div>
  );
}
