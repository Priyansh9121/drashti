import { useCallback } from 'react';
import { CONSOLE_MOTION30, CONSOLE_OUT30 } from '../../motion/console/console-motion';
import { showpiece31 } from '../../motion/showpieces/showpiece';
import { Button } from '../../ui/buttons/Button';
import { chunk31 } from '../../ui/chunk';
import { LayoutTemplate } from '../../ui/drawing/icons';
import { usePersistentState } from '../../ui/panels/persist';
import { makeNew, useStudio } from './studio-store';

/*
 * The studio's Templates button, and the gallery it opens (TemplatePicker.tsx) as a chunk of its own (ui/chunk.ts):
 * the 200 templates' list and their tiles are not part of the studio's start. Pressed before it is there, the button
 * shows that it is working until the gallery opens.
 */
const templates = chunk31(() => import('./TemplatePicker'));

/** The card's place as a movement of the preview, which stands in its own. */
const grownFrom31 = (from: DOMRect, to: DOMRect): string =>
  `translate(${String(from.left - to.left)}px, ${String(from.top - to.top)}px) scale(${String(from.width / to.width)}, ${String(from.height / to.height)})`;

/**
 * The template chosen grows from its card into the big preview (alpha.31): the preview itself, already drawing it, so it
 * is one picture all the way. For the mouse only and while nothing is live; it stops at once if anything goes live.
 */
function growFrom31(card: DOMRect): void {
  if (!showpiece31()) return;
  requestAnimationFrame(() => {
    const preview = document.querySelector('[data-testid="lower-third-preview"]');
    const place = preview?.getBoundingClientRect();
    if (!preview || !place || place.width < 1) return;
    const under = { transformOrigin: '0 0', zIndex: 1 };
    const growing = preview.animate(
      [
        { ...under, transform: grownFrom31(card, place) },
        { ...under, transform: 'none' },
      ],
      { duration: GROW_MS, easing: CONSOLE_OUT30 },
    );
    const watch = () => {
      if (growing.playState !== 'running') return;
      if (showpiece31()) requestAnimationFrame(watch);
      else growing.cancel();
    };
    watch();
  });
}
const GROW_MS = CONSOLE_MOTION30.ring;

const isIdList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((id: unknown) => typeof id === 'string');

export function TemplatePicker({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [favourites, setFavourites] = usePersistentState('lower-third-template-favourites', [], isIdList);
  const [recent, setRecent] = usePersistentState('lower-third-template-recent', [], isIdList);
  const failed = useCallback(() => {
    onOpenChange(false);
    useStudio.setState({ problem: 'The templates could not be opened. Try again.' });
  }, [onOpenChange]);
  const gallery = templates.useCode(open, failed);

  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        icon={LayoutTemplate}
        aria-expanded={open}
        aria-haspopup="dialog"
        data-testid="studio-templates"
        workState={open && !gallery ? 'busy' : undefined}
        onClick={(event) => {
          event.currentTarget.focus();
          onOpenChange(true);
        }}
      >
        Templates
      </Button>
      {open && gallery && (
        <gallery.Gallery
          favourites={favourites}
          recent={recent}
          onClose={() => {
            onOpenChange(false);
          }}
          onFavourite={(id) => {
            setFavourites(
              favourites.includes(id) ? favourites.filter((item) => item !== id) : [...favourites, id],
            );
          }}
          onChoose={(template, card) => {
            onOpenChange(false);
            // Asked first about changes not saved, the answer is what it follows, and nothing grows any more.
            let atOnce = true;
            makeNew(template.input, () => {
              setRecent([template.id, ...recent.filter((id) => id !== template.id)].slice(0, 20));
              if (atOnce) growFrom31(card);
            });
            atOnce = false;
          }}
        />
      )}
    </>
  );
}
