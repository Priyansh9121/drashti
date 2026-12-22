import { useCallback } from 'react';
import { Button } from '../../ui/Button';
import { LayoutTemplate } from '../../ui/icons';
import { usePersistentState } from '../../ui/persist';
import { useLaterPart } from './later-part';
import { makeNew, useStudio } from './studio-store';

/*
 * The studio's Templates button, and the gallery it opens (TemplatePicker.tsx) as a chunk of its own (later-part.ts):
 * the 200 templates' list and their tiles are not part of the studio's start. Pressed before it is there, the button
 * shows that it is working until the gallery opens.
 */
const loadGallery = () => import('./TemplatePicker');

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
  const gallery = useLaterPart(loadGallery, open, failed);

  return (
    <>
      <Button
        variant="ghost"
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
          onChoose={(template) => {
            onOpenChange(false);
            makeNew(template.input, () => {
              setRecent([template.id, ...recent.filter((id) => id !== template.id)].slice(0, 20));
            });
          }}
        />
      )}
    </>
  );
}
