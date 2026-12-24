import { memo } from 'react';
import type { Appearance } from '../../../shared/appearance/appearances';
import { nearing31 } from '../ui/in-sight31';
import { Near31 } from '../ui/Near31';
import { AppearancePreview } from './AppearancePreview';

/** An appearance's picture in Depth (Follow's Black and White): the palette-preserving drawing the cards use. */
export const DepthPreview = memo(function DepthPreview({ appearance }: { appearance: Appearance }) {
  return <AppearancePreview appearance={appearance} depth />;
});

/** The cards' one watcher, a window's height ahead of what is in sight. */
const nearing = nearing31('[data-dialog-body]', 800);

/** A card's picture, drawn once the card is near: all 55 of them at once were 2,500 parts. */
export const CardPreview = ({ appearance }: { appearance: Appearance }) => (
  <span className="relative block aspect-video w-full">
    <Near31 nearing={nearing}>
      <DepthPreview appearance={appearance} />
    </Near31>
  </span>
);
