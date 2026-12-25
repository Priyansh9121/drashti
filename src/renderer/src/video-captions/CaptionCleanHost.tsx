import { useMode } from '../operator/top-bar/mode-store';
import { CaptionCleanDialog } from './CaptionCleanDialog';
import { useCaptionClean } from './caption-clean-store';

/** Operator-owned dialog survives the caption menu closing. */
export function CaptionCleanHost() {
  const open = useCaptionClean((s) => s.open);
  const mode = useMode((s) => s.mode);
  if (!open || mode !== 'pro') return null;
  return <CaptionCleanDialog listening="auto" onClose={() => useCaptionClean.setState({ open: false })} />;
}
