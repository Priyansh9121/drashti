import { memo } from 'react';
import type { Appearance } from '../../../shared/appearance/colours/appearances';
import { nearing31 } from '../ui/lists/in-sight';
import { Near31 } from '../ui/Near';
import { cx } from '../ui/drawing/cx';
import { AppearancePreview, ColourShares, glassWith } from './AppearancePreview';

/** An appearance's picture in Depth (Follow's Black and White): the palette-preserving drawing the cards use. */
export const DepthPreview = memo(function DepthPreview({ appearance }: { appearance: Appearance }) {
  return <AppearancePreview appearance={appearance} depth />;
});

/** The cards' one watcher, a window's height ahead of what is in sight. */
const nearing = nearing31('[data-dialog-body]', 800);

/** A card's picture, drawn once the card is near: all 55 of them at once were 2,500 parts. One of glass keeps a line
    more for how much there is of each of its colours. */
export const CardPreview = ({ appearance }: { appearance: Appearance }) => (
  <Near31
    nearing={nearing}
    className={cx(
      'relative w-full',
      glassWith(appearance.id) ? 'flex aspect-[16/10] flex-col justify-between' : 'block aspect-video',
    )}
  >
    <DepthPreview appearance={appearance} />
    <ColourShares id={appearance.id} />
  </Near31>
);
