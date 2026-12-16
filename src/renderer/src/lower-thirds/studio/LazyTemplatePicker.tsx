import { lazy, Suspense, useEffect } from 'react';
import { onceDrawnAndIdle } from '../../render/once-drawn-idle';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { LayoutTemplate } from '../../ui/icons';
import { usePersistentState } from '../../ui/persist';
import { Loading } from '../../ui/States';
import { makeNew } from './studio-store';

/*
 * The studio's Templates button, and the gallery it opens (TemplatePicker.tsx) as a chunk of its own (sc-pstart, for
 * the owner's older Intel Macs): the 200 templates' list and their tiles are not part of the studio's start
 * (tests/e2e/page-weight.spec.ts). Asked for once the studio has drawn and is idle, it is there before the button is
 * pressed; pressed sooner, the gallery says it is loading until it is.
 */
const loadGallery = () => import('./TemplatePicker');
const Gallery = lazy(() => loadGallery().then((module) => ({ default: module.Gallery })));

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
  useEffect(() => {
    if (typeof requestAnimationFrame !== 'function') return;
    return onceDrawnAndIdle(() => {
      void loadGallery().catch(() => undefined);
    });
  }, []);
  const close = () => {
    onOpenChange(false);
  };

  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        icon={LayoutTemplate}
        aria-expanded={open}
        aria-haspopup="dialog"
        data-testid="studio-templates"
        onClick={(event) => {
          event.currentTarget.focus();
          onOpenChange(true);
        }}
      >
        Templates
      </Button>
      {open && (
        <Suspense
          fallback={
            <Dialog title="Lower third templates" size="lg" className="h-[min(36rem,100%)]" onClose={close}>
              <Loading immediate label="Loading templates…" />
            </Dialog>
          }
        >
          <Gallery
            favourites={favourites}
            recent={recent}
            onClose={close}
            onFavourite={(id) => {
              setFavourites(
                favourites.includes(id) ? favourites.filter((item) => item !== id) : [...favourites, id],
              );
            }}
            onChoose={(template) => {
              onOpenChange(false);
              makeNew(template.input, () => {
                setRecent([template.id, ...recent.filter((id) => id !== template.id)].slice(0, 20));
              });
            }}
          />
        </Suspense>
      )}
    </>
  );
}
