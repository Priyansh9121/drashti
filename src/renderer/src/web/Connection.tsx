import { cx } from '../ui/drawing/cx';
import { useDeviceNow } from '../ui/device-now';
import { Waiting } from '../ui/numbers/Waiting';
import { useFeed } from './feed';

/**
 * Whether this device is connected to Drashti, always in sight: Connected,
 * Connecting…, or Not connected with when it tries again (it does by itself).
 */
export function ConnectionChip({ className }: { className?: string }) {
  const state = useFeed((s) => s.state);
  const retryAt = useFeed((s) => s.retryAt);
  const reason = useFeed((s) => s.reason);
  const now = useDeviceNow();
  const wait = retryAt ? Math.max(0, Math.ceil((retryAt - now) / 1000)) : 0;
  return (
    <span
      role="status"
      aria-live="polite"
      data-testid="connection"
      data-state={state}
      title={reason ?? undefined}
      className={cx(
        'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-base whitespace-nowrap',
        state === 'online'
          ? 'border-success/60 bg-success-bg text-success-fg'
          : state === 'connecting'
            ? 'border-line-strong bg-panel-2 text-muted'
            : 'border-warning/60 bg-warning-bg text-warning-fg',
        className,
      )}
    >
      {state === 'connecting' ? (
        <Waiting kind="joining" />
      ) : (
        <span
          aria-hidden="true"
          className={cx('h-2 w-2 rounded-full', state === 'online' ? 'bg-success' : 'bg-warning')}
        />
      )}
      {state === 'online'
        ? 'Connected'
        : state === 'connecting'
          ? 'Connecting…'
          : wait > 0
            ? `Not connected · again in ${wait} s`
            : 'Not connected · trying again'}
    </span>
  );
}
