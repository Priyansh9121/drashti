import { WORDS_IF_NARROWER } from '../operator/top-bar';
import { cx } from '../ui/cx';
import { Smartphone } from '../ui/icons';
import { openNetwork, useNetwork } from './network-store';
import { useMode } from '../operator/mode-store';
import { NetworkPanel } from './NetworkPanel';

/**
 * While the network is on, the operator window always says so, with how many
 * devices are connected: in the header and in Simple Mode. Its own quiet look,
 * apart from LIVE and ON AIR.
 */
export function NetworkBadge({
  className,
  compact = false,
}: {
  className?: string;
  /**
   * In a crowded top bar (Session 51, operator/top-bar.ts): below 1280 px wide, how many devices beside its icon,
   * its words for screen readers (and said when the mouse rests on it), so ON AIR and REC fit beside it.
   */
  compact?: boolean;
}) {
  const status = useNetwork((s) => s.status);
  const simple = useMode((s) => s.mode === 'simple');
  const open = useNetwork((s) => s.open);
  if (!status?.on) return null;
  const failed = status.state === 'failed';
  const devices = status.connected === 1 ? ' device' : ' devices';
  const words = compact ? WORDS_IF_NARROWER : undefined;
  const badge = (
    <span
      role="status"
      data-testid="network-badge"
      title={compact && !failed ? `Network on · ${String(status.connected)}${devices}` : undefined}
      className={cx(
        'inline-flex shrink-0 items-center gap-1 rounded-sm border px-1.5 text-2xs leading-5 font-bold tracking-wide whitespace-nowrap uppercase',
        failed ? 'border-warning/60 bg-warning-bg text-warning-fg' : 'border-accent/60 bg-panel-2 text-fg',
        className,
      )}
    >
      <Smartphone size={11} aria-hidden="true" strokeWidth={2.5} />
      {/* Not listening is a warning: always in words. */}
      {failed ? (
        'Network: not listening'
      ) : (
        <span>
          <span className={words}>Network on · </span>
          {String(status.connected)}
          <span className={words}>{devices}</span>
        </span>
      )}
    </span>
  );
  if (!simple) return badge;
  return (
    <>
      <button
        type="button"
        aria-label="Show Wi-Fi join QR"
        title="Show Wi-Fi join QR"
        className="min-h-6 min-w-6 shrink-0 rounded-sm text-left"
        onClick={openNetwork}
      >
        {badge}
      </button>
      {open && <NetworkPanel />}
    </>
  );
}
