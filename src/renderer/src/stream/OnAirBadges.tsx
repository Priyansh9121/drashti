import './on-air.css';
import { useStream } from './stream-store';
import { cx } from '../ui/drawing/cx';
import { Radio, VolumeX } from '../ui/drawing/icons';

/*
 * ON AIR and REC: the stream is public now, and it is being recorded. Kept
 * apart from the slide's LIVE (which means "on the hall's screens"): ON AIR
 * has a colour of its own, REC is a red dot beside the word, and both say
 * so in words. Beside them, No sound (Session 31) when nothing has reached
 * the stream for 20 s, in the warning's kesar (NoSoundNotice says why).
 */

export function OnAirBadges({ size = 'md', className }: { size?: 'md' | 'lg'; className?: string }) {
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
  const text = size === 'lg' ? 'text-sm px-2.5 py-1' : 'text-2xs px-1.5 leading-5';
  return (
    <div className={cx('flex shrink-0 items-center gap-1.5', className)} role="status" aria-live="polite">
      {onAir && (
        <span
          data-testid="on-air"
          className={cx(
            'inline-flex items-center gap-1 rounded-sm border border-onair bg-onair font-bold tracking-wide text-white uppercase',
            text,
          )}
        >
          <Radio aria-hidden="true" data-on-air-sign="" className={size === 'lg' ? 'h-4 w-4' : 'h-3 w-3'} />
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
          className={cx(
            'inline-flex items-center gap-1.5 rounded-sm border border-line-strong bg-panel-2 font-bold tracking-wide text-fg uppercase',
            text,
          )}
        >
          {/* A state's dot, as LIVE's and the switches' (6 px; alpha.28 UI pass, P1: audit topbar T4), in the bar. */}
          <span
            aria-hidden="true"
            className={cx('rounded-full bg-rec', size === 'lg' ? 'h-2 w-2' : 'h-1.5 w-1.5')}
          />
          Rec
        </span>
      )}
      {noSound && (
        <span
          data-testid="no-sound"
          className={cx(
            'inline-flex items-center gap-1 rounded-sm border border-warning bg-warning-bg font-bold tracking-wide text-warning-fg uppercase',
            text,
          )}
        >
          <VolumeX aria-hidden="true" className={size === 'lg' ? 'h-4 w-4' : 'h-3 w-3'} />
          No sound
        </span>
      )}
    </div>
  );
}
