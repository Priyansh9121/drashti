import { useId } from 'react';
import type { PipCorner, PipPlace, PipSize } from '../../../shared/engine/state';
import { PIP_CORNERS, PIP_SIZES } from '../../../shared/engine/state';
import { PIP_CORNER_NAMES, PIP_SIZE_NAMES } from '../../../shared/pip/pip';
import { Button } from '../ui/buttons/Button';
import { WINDOW_WORDS } from './pip-window';
import type { PipLayoutsView } from './pip-layouts-seam';
import { showsPlace } from './pip-layouts-seam';
import { Choices } from './Choices';

/*
 * The Picture in Picture window's layout slot (alpha.28 P8): the layout (P10's: Slides big, speaker small; Side by
 * side; Speaker big, slides small; the operator's own), with Edit layouts… (P10's editor, in the main window), read
 * and chosen through the window's one seam to P10 (pip-layouts-seam.ts); then, for the classic box (Slides big,
 * speaker small), where it goes and how big, as the engine places it (a corner and Small, Medium or Large). Without
 * P10's layouts on the page (this branch alone) the classic box is the one layout and Edit layouts… cannot open.
 * In Simple Mode a layout is only chosen: Edit layouts… is not there, as the editor is Pro Mode's.
 * Nothing else of the window depends on what is drawn here.
 */

/** The box's share of the screen's width by size (render/pip-box/pip.ts PIP_WIDTHS: a quarter, a third, two fifths). */
const SIZE_SHARE: Record<PipSize, number> = { small: 0.25, medium: 1 / 3, large: 0.4 };

/** A small picture of the screen with the box in a corner at a size, in the words' colour (forced colours too). */
function PlacePicture({ corner, size }: { corner: PipCorner; size: PipSize }) {
  const w = 32 * SIZE_SHARE[size];
  const h = w * (9 / 16);
  const x = corner.endsWith('left') ? 2 : 30 - w;
  const y = corner.startsWith('top') ? 2 : 16 - h;
  return (
    <svg aria-hidden="true" viewBox="0 0 32 18" className="h-[18px] w-8 shrink-0 overflow-visible">
      <rect x="0.5" y="0.5" width="31" height="17" rx="1.5" fill="none" stroke="currentColor" />
      <rect x={x} y={y} width={w} height={h} rx="0.75" fill="currentColor" />
    </svg>
  );
}

export function PipLayoutSlot({
  place,
  up,
  disabled = false,
  onChange,
  layouts,
  simple = false,
  onChooseLayout,
  onEditLayouts,
}: {
  /** The box's place while it is up; else where the next one goes. */
  place: PipPlace;
  up: boolean;
  disabled?: boolean;
  /** A corner or a size chosen: moves a box that is up at once, else is where the next one goes. */
  onChange: (next: Partial<PipPlace>) => void;
  /** The layouts to choose from, the chosen one, and whether Edit layouts… can open (pip-layouts-seam.ts). */
  layouts: PipLayoutsView;
  /** In Simple Mode: no Edit layouts…. */
  simple?: boolean;
  onChooseLayout: (id: string) => void;
  onEditLayouts: () => void;
}) {
  const headingId = useId();
  const whereId = useId();
  const noEditorId = useId();
  return (
    <section aria-labelledby={headingId} data-testid="pip-window-layout" className="space-y-2">
      <h2 id={headingId} className="text-sm font-semibold">
        {WINDOW_WORDS.slot}
      </h2>
      <Choices
        label={WINDOW_WORDS.slot}
        labelledBy={headingId}
        testId="pip-window-layout-choice"
        className="grid-cols-1"
        disabled={disabled}
        value={layouts.chosenId}
        onChoose={onChooseLayout}
        choices={layouts.options.map((o) => ({ id: o.id, label: o.name, picture: null }))}
      />
      {!simple && (
        <Button
          size="sm"
          variant="ghost"
          className="-ml-2 self-start"
          data-testid="pip-window-edit-layouts"
          disabled={disabled || !layouts.canEdit}
          aria-describedby={layouts.canEdit ? undefined : noEditorId}
          onClick={onEditLayouts}
        >
          {WINDOW_WORDS.editLayouts}
        </Button>
      )}
      {!simple && !layouts.canEdit && (
        <p id={noEditorId} className="text-xs text-muted">
          {WINDOW_WORDS.noEditor}
        </p>
      )}
      {showsPlace(layouts.chosenId) && (
        <div role="group" aria-labelledby={whereId} className="space-y-2 pt-2" data-testid="pip-window-place">
          <h3 id={whereId} className="text-sm font-semibold">
            {WINDOW_WORDS.where}
          </h3>
          <p className="text-xs text-muted">
            {up ? 'Moves it on the screens at once.' : 'Where the box goes.'}
          </p>
          {/* Where and Size stay live while a change is on its way, as the panel's were: the window's change() builds
              on the change still on its way (desiredPlace), so a quick second key (Home, then End) is kept, not lost. */}
          <Choices
            label="Where"
            testId="pip-window-corner"
            className="grid-cols-2"
            value={place.corner}
            onChoose={(corner) => {
              onChange({ corner });
            }}
            choices={PIP_CORNERS.map((corner) => ({
              id: corner,
              label: PIP_CORNER_NAMES[corner],
              picture: <PlacePicture corner={corner} size={place.size} />,
            }))}
          />
          <Choices
            label="Size"
            testId="pip-window-size"
            className="grid-cols-3"
            value={place.size}
            onChoose={(size) => {
              onChange({ size });
            }}
            choices={PIP_SIZES.map((size) => ({
              id: size,
              label: PIP_SIZE_NAMES[size].label,
              description: PIP_SIZE_NAMES[size].hint,
              picture: <PlacePicture corner={place.corner ?? 'bottom-right'} size={size} />,
            }))}
          />
        </div>
      )}
    </section>
  );
}
