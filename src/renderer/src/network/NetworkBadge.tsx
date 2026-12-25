import { RollNumber30 } from '../ui/numbers/RollNumber';
import { WORDS_IF_NARROWER } from '../operator/top-bar/top-bar';
import { cx } from '../ui/drawing/cx';
import { Smartphone } from '../ui/drawing/icons';
import { Tooltip } from '../ui/panels/Tooltip';
import { openNetwork, useNetwork } from './network-store';
import { useMode } from '../operator/top-bar/mode-store';
import { NetworkPanel } from './LazyNetworkPanel';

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
   * In a crowded top bar (Session 51, operator/top-bar/top-bar.ts): below 1280 px wide, how many devices beside its icon,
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
          {/* Its words, which the arranged top bar may give up for its icon and count alone before any tool folds
              (data-header-network-icon; top-bar-fold.ts), as it does below 1280 px. */}
          <span className={words} data-network-words="">
            {'Network on · '}
          </span>
          <RollNumber30 value={status.connected} />
          <span className={words} data-network-words="">
            {devices}
          </span>
        </span>
      )}
    </span>
  );
  // Its count alone, narrower: its words in the window's own tooltip, not the system's (alpha.28 UI pass, P1: audit
  // topbar S3); they are its words for screen readers already.
  if (!simple)
    return compact && !failed ? (
      <Tooltip content={`Network on · ${String(status.connected)}${devices}`} describes={false} side="bottom">
        {badge}
      </Tooltip>
    ) : (
      badge
    );
  return (
    <>
      {/* It answers the pointer and a press, and says what it opens in the window's own tooltip (alpha.28 UI pass, P1:
          audit topbar T6). */}
      <Tooltip content="Show Wi-Fi join QR" describes={false} side="bottom">
        <button
          type="button"
          aria-label="Show Wi-Fi join QR"
          // It answers the pointer and a press on its badge (operator/top-bar/layout-topbar.css).
          data-bar-answer={failed ? 'badge-warning' : 'badge'}
          className="min-h-6 min-w-6 shrink-0 rounded-sm text-left"
          onClick={openNetwork}
        >
          {badge}
        </button>
      </Tooltip>
      {open && <NetworkPanel />}
    </>
  );
}
