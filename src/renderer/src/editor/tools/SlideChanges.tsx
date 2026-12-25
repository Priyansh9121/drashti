import { useState } from 'react';
import { type EditDoc, type EditSlide, slidesOf } from '../../../../shared/decks/slide-edit';
import { TRANSITION_NAMES } from '../../../../shared/slides/transition-registry';
import { plural } from '../../ui/drawing/text';
import { Checkbox } from '../../ui/buttons/Toggle';
import { mapSlide, slideWord } from '../ops';
import {
  changeOf,
  changeOfAll,
  chosenTransition,
  plainFor,
  plainForAll,
  withChange,
  withChangeForAll,
  withTheirOwn,
} from './slide-changes';
import { TransitionGallery31 } from './TransitionGallery';

/**
 * The list of slide changes, saying whose change it is: this slide's (the slide editor's key), or all the slides'
 * (ticked there, and from the main window always). A choice is made to the presentation as it is by then.
 */
export function SlideChanges({
  doc,
  slide = null,
  onChange,
  onClose,
}: {
  doc: EditDoc;
  /** The slide it is for until all are; null: for all of them. */
  slide?: EditSlide | null;
  /** The change to make, and it in words: "Through the universes for all 12 slides". */
  onChange: (change: (doc: EditDoc) => EditDoc, said: string) => void;
  onClose: () => void;
}) {
  const [all, setAll] = useState(slide === null);
  const [theirsToo, setTheirsToo] = useState(false);
  const word = slideWord(doc);
  const count = slidesOf(doc).length;
  const own = withTheirOwn(doc).length;
  const one = all ? null : slide;
  const every = count === 1 ? `its one ${word}` : `all ${plural(count, word)}`;
  const whom = one ? `this ${word}` : every;
  const was = one ? changeOf(one) : changeOfAll(doc);
  const offersAll = slide !== null && count > 1;
  const offersTheirs = !one && own > 0;
  const plain = one ? plainFor(one) : plainForAll(doc);
  return (
    <TransitionGallery31
      label="Slide changes"
      whom={`For ${whom}`}
      value={was?.kind ?? 'none'}
      plain={plain}
      foot={
        (offersAll || offersTheirs) && (
          <div className="flex shrink-0 flex-wrap gap-x-6 gap-y-2 border-t border-line px-5 py-2.5">
            {offersAll && (
              <Checkbox
                label={`For ${every}`}
                checked={all}
                data-testid="slide-changes-all"
                onChange={(e) => setAll(e.target.checked)}
              />
            )}
            {offersTheirs && (
              <Checkbox
                label={
                  own === 1
                    ? `1 ${word} has its own; use this for it too`
                    : `${plural(own, word)} have their own; use this for them too`
                }
                checked={theirsToo}
                data-testid="slide-changes-theirs"
                onChange={(e) => setTheirsToo(e.target.checked)}
              />
            )}
          </div>
        )
      }
      onChoose={(choice) => {
        // The one this slide has already is no change to save or undo.
        if (one && choice === (was?.kind ?? 'none')) return;
        const change = chosenTransition(choice, was);
        const name =
          plain.find(([value]) => value === choice)?.[1] ?? TRANSITION_NAMES[change?.kind ?? 'cut'];
        onChange(
          (now) =>
            one
              ? mapSlide(now, one.id, (each) => withChange(each, change))
              : withChangeForAll(now, change, theirsToo),
          `${name} for ${whom}`,
        );
      }}
      onClose={onClose}
    />
  );
}
