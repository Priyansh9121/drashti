import { useId, useState } from 'react';
import type { NewItem } from '../../../shared/playlists/playlists';
import type { VideoInput } from '../../../shared/video-and-sound/video-inputs';
import { useEngine } from '../engine/engine-store';
import { AddToPlaylistButton, rowMenu } from '../playlists/add/AddToPlaylist';
import { startDrag } from '../playlists/rows/drag';
import { LiveDot, LiveEdge } from '../ui/drawing/Badge';
import { ConfirmDialog } from '../ui/dialogs/Dialog';
import { Pencil } from '../ui/drawing/icons';
import { rowClass } from '../ui/lists/ListRow';
import { Notice } from '../ui/dialogs/Notice';
import { RowAction, RowDelete } from '../ui/buttons/RowDelete';
import { Truncate } from '../ui/lists/Truncate';
import { InputPicture, useSmallPicture } from './InputPicture';
import { openChangeInput, removeInput, showInput, useVideoInputs } from './video-inputs-store';
import { inputRowNote } from './words';

/*
 * Media's Video inputs (Session 50): this computer's named inputs, above the library's files, each with its own
 * small live picture. One click puts it up on the screens as the live background (the slide stays over it);
 * Change and Delete sit at the end of the row, as on the library's other rows (shown on the chosen row and the
 * row under the mouse). Only while there are any: Add a Video Input… names the first.
 *
 * Into a playlist (Session 51), by its name, as the library's other rows go: its right-click (or Shift+F10, or the
 * Menu key) has Add to playlist, the chosen row has it on a line under it, and it can be dragged onto a playlist.
 * Choosing a row with the keyboard puts nothing up; a click does.
 */

/** What an input's row adds to a playlist (Session 51): the input, by its name. */
const pickInput = (name: string) => (): NewItem[] => [{ kind: 'input', name }];

function InputRow({
  input,
  live,
  chosen,
  onChoose,
  onRemove,
}: {
  input: VideoInput;
  live: boolean;
  /** Its Change and Delete show, and are in the Tab order. */
  chosen: boolean;
  onChoose: () => void;
  onRemove: () => void;
}) {
  const capture = useSmallPicture(input.device);
  const pick = pickInput(input.name);
  return (
    <li
      className={`${rowClass({ selected: live })} group relative @container/input flex flex-col`}
      data-testid="video-input-row"
      data-name={input.name}
      data-live={live ? 'true' : undefined}
    >
      {/* Up (alpha.24, uitop: the word LIVE is said once, in the top bar): its red edge here and its dot at its end. */}
      {live && <LiveEdge />}
      {/* Room at the end for Change and Delete, shown or not, so the row never changes as they show. */}
      <button
        type="button"
        draggable
        data-testid="video-input-show"
        data-puts-up
        title={`Put “${input.name}” on the screens`}
        onFocus={onChoose}
        onClick={() => {
          onChoose();
          void showInput(input.id);
        }}
        {...rowMenu(input.name, pick, 'input')}
        onDragStart={(e) => {
          startDrag(e, 'inputs', [input.name]);
        }}
        className="flex h-14 min-w-0 items-center gap-2 pr-[4.5rem] pl-1.5 text-left"
      >
        {/* Smaller in the narrowest column: its name kept 40 px there, "Plac…". */}
        <InputPicture capture={capture} className="w-16 shrink-0 @max-[15rem]/input:w-10" />
        <span className="min-w-0 flex-1">
          <Truncate text={input.name} className="text-sm" />
          <span className="block truncate text-xs text-muted" data-testid="video-input-note">
            {inputRowNote(capture, input.fit)}
          </span>
        </span>
        {live && <LiveDot />}
      </button>
      {chosen && <AddToPlaylistButton pick={pick} className="px-1.5 pb-1.5" />}
      <RowAction
        icon={Pencil}
        label={`Change “${input.name}”`}
        chosen={chosen}
        onPress={() => {
          openChangeInput(input);
        }}
        className="absolute top-3.5 right-9"
        testId="video-input-change"
      />
      <RowDelete
        label={`Delete “${input.name}”`}
        chosen={chosen}
        onDelete={onRemove}
        className="absolute top-3.5 right-1.5"
      />
    </li>
  );
}

export function VideoInputsSection() {
  const inputs = useVideoInputs((s) => s.inputs);
  const upId = useEngine((s) =>
    s.state?.layers.background?.kind === 'input' ? s.state.layers.background.inputId : null,
  );
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [removing, setRemoving] = useState<VideoInput | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const titleId = useId();
  // None, or not read yet (the window has just opened).
  if (inputs === null || inputs.length === 0) return null;
  return (
    // A group, not a landmark: the window's regions stay as they are (docs/design.md, "Landmarks").
    <div
      role="group"
      aria-labelledby={titleId}
      className="shrink-0 border-b border-line pb-2"
      data-testid="video-inputs"
    >
      <h3 id={titleId} className="px-3 pt-2 pb-1 text-xs font-bold text-muted">
        Video inputs
      </h3>
      <ul className="space-y-1 px-2">
        {inputs.map((input) => (
          <InputRow
            key={input.id}
            input={input}
            live={input.id === upId}
            chosen={input.id === chosenId || input.id === upId}
            onChoose={() => {
              setChosenId(input.id);
            }}
            onRemove={() => {
              setRemoving(input);
            }}
          />
        ))}
      </ul>
      {problem && (
        <Notice
          tone="warning"
          compact
          className="mx-3 mt-2"
          onDismiss={() => {
            setProblem(null);
          }}
        >
          {problem}
        </Notice>
      )}
      {removing && (
        <ConfirmDialog
          title={`Delete the video input “${removing.name}”?`}
          confirmLabel="Delete"
          forGood
          testId="video-input-remove"
          onCancel={() => {
            setRemoving(null);
          }}
          onConfirm={() => {
            const id = removing.id;
            setRemoving(null);
            void removeInput(id).then(setProblem);
          }}
        >
          <p>
            It goes from Media on this computer. The camera or capture input itself is not changed: Add a
            Video Input… can name it again.
          </p>
        </ConfirmDialog>
      )}
    </div>
  );
}
