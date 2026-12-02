import type { Appearance } from '../../../shared/appearance/appearances';
import { AppearancePreview } from './AppearancePreview';

/** An appearance's picture in Depth (Follow's Black and White): the palette-preserving drawing the cards use. */
export function DepthPreview({ appearance }: { appearance: Appearance }) {
  return <AppearancePreview appearance={appearance} depth />;
}
