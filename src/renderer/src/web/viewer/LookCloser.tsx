import { stepOf } from '../../../../shared/decks/deck-show';
import type { OrderedSlide } from '../../../../shared/playlists/order';
import { useEngine } from '../../engine/engine-store';
import { Button } from '../../ui/buttons/Button';
import { GalleryHorizontalEnd, ZoomIn } from '../../ui/drawing/icons';
import { presentationPages, screensPage } from './pages';
import { openViewer } from './viewer-store';

/*
 * Where the remote opens the viewer (Session 54, D1): the live picture (Look closer beside its heading, or a tap on
 * the picture itself), and a presentation's slides (Look through: its pages, a deck's or a PDF's, one by one).
 */

const openScreens = () => {
  openViewer([screensPage()]);
};

/** Beside "On the screens": their picture, larger and sharp, zoomed on this device (and, D2, put on the screens). */
export function LookCloser() {
  return (
    <Button size="lg" icon={ZoomIn} data-testid="remote-look-closer" onClick={openScreens}>
      Look closer
    </Button>
  );
}

/**
 * Over the live picture, which is hidden from screen readers: a tap opens it too (Look closer above it is the way
 * for the keyboard and a screen reader).
 */
export function LookOverlay({ ignore }: { ignore?: (at: number) => boolean } = {}) {
  return (
    <div
      aria-hidden="true"
      className="absolute inset-0 cursor-zoom-in"
      data-testid="remote-live-look"
      onClick={(e) => {
        // A swipe's own click (Session 55, Part 9: the page turned) opens nothing.
        if (ignore?.(e.timeStamp) === true) return;
        openScreens();
      }}
    />
  );
}

/**
 * Over a presentation's slides: looked through on this device, from the one on the screens (at the click the screens
 * show, a deck's) or the one found; a deck's slide a page for each click (D1/D2 review).
 */
export function LookThrough({
  presentationId,
  name,
  slides,
  from,
}: {
  presentationId: string;
  name: string;
  slides: readonly OrderedSlide[];
  /** The place in the order to start at. */
  from: number;
}) {
  return (
    <Button
      size="lg"
      icon={GalleryHorizontalEnd}
      data-testid="remote-look-through"
      disabled={slides.length === 0}
      onClick={() => {
        const up = useEngine.getState().state?.layers.slide;
        const step = up?.presentationId === presentationId && up.slideIndex === from ? stepOf(up) : null;
        const { pages, start } = presentationPages(presentationId, slides, from, step);
        openViewer(pages, start, name);
      }}
    >
      Look through
    </Button>
  );
}
