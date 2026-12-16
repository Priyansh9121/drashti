import { useEffect } from 'react';
import { Button } from '../ui/Button';
import { AlertTriangle } from '../ui/icons';
import { connectCaptions, openCaptions, useCaptions } from './captions-store';

/*
 * The status bar's line while captions that are on show nothing (cap-threads: on CI's two-core Windows today's
 * captions rested again and again, and the operator saw no word of it): resting because this computer cannot keep up,
 * no sound input, no model yet, or stopped. In Pro Mode, Live Captions… opens the dialog, which says more.
 * Live Captions… is a warning's button, on the warning's wash in the warning's words (alpha.29): as a secondary button
 * it drew a colour set's window words, the wash's, on its zone's raised fill, and the card stands in LIVE's column, so
 * White drew #14171c on its LIVE's #000000, 1.16:1 (captions.spec.ts :168, :226, :366 on GitHub's Windows and Macs).
 * The warning's words read on its wash in every look and set (src/main/captions-warning-open.test.ts);
 * tests/e2e/ui29-captions-warning-open.spec.ts reads the button as the window draws it.
 */
export function CaptionsWarning({ canOpen }: { canOpen: boolean }) {
  const line = useCaptions((s) => s.line);
  useEffect(() => {
    connectCaptions();
  }, []);
  if (!line) return null;
  return (
    <span
      role="status"
      title={line}
      data-testid="captions-warning"
      className="flex min-w-0 items-center gap-1.5 rounded-sm bg-warning-bg px-1.5 py-0.5 text-warning-fg"
    >
      <AlertTriangle size={13} aria-hidden="true" className="shrink-0" />
      <span className="truncate">{line}</span>
      {canOpen && (
        <Button
          variant="warning"
          size="sm"
          className="h-5 shrink-0"
          data-testid="captions-warning-open"
          onClick={openCaptions}
        >
          Live Captions…
        </Button>
      )}
    </span>
  );
}
