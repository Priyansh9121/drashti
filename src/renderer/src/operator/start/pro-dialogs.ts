import { closeAppearance } from '../../appearance/appearance-store';
import { closeBackups } from '../../backups/backups-store';
import { openCalendar, useCalendar } from '../../calendar/calendar-store';
import { closeDrop } from '../../drop/drop-store';
import { closeEventsOut } from '../../events/events-store';
import { cancelRemoval } from '../../library/import/import-store';
import { closeQrSlide } from '../../library/import/QrSlideDialog';
import { cancelMediaRemoval } from '../../library/list/media-removal';
import { closeCombineVideos, useCombineVideos } from '../../library/videos/combine-videos';
import { closeEditVideo } from '../../library/videos/edit-video';
import { closeSoundPicture } from '../../library/videos/sound-picture';
import { closeWords, useWords } from '../../library/words/words-store';
import { closeMidiDialog } from '../../midi/MidiTool';
import { closeNetwork } from '../../network/network-store';
import { closeOpening } from '../../opening/opening-store';
import { closePictureEditor } from '../../pictures/picture-editor';
import { closePipLayouts, isPipLayoutDirty, usePipLayouts } from '../../pip-layouts/pip-layouts-store';
import { closeSetup, useSetup } from '../../setup/setup-store';
import { closeStageLayouts, isDirty, useStageLayouts } from '../../stage/stage-layouts-store';
import { closeStreamPanel, useStream } from '../../stream/stream-store';
import { closeUpdates } from '../../updates/UpdatesDialog';
import { closeInputDialog } from '../../video-inputs/video-inputs-store';
import { closePipDialog } from '../pip/pip-store';
import { closeReady } from '../tools/ready-store';

/**
 * As Pro Mode gives way to Simple Mode by its key or the menu: the windows that only Pro Mode has are closed. Their
 * stores said they were open still, so each came back by itself, unasked, on the return. One that holds what is not
 * saved (New words, a stage or a Picture in Picture layout) stays, with it.
 */
export function closeProDialogs(): void {
  closeAppearance();
  closeBackups();
  closeDrop();
  closeEditVideo();
  closeEventsOut();
  closeInputDialog();
  closeMidiDialog();
  closeNetwork();
  closeOpening();
  closePictureEditor();
  closePipDialog();
  closeQrSlide();
  closeReady();
  closeSoundPicture();
  closeStreamPanel();
  useStream.setState({ settingsOpen: false });
  closeUpdates();
  cancelRemoval();
  cancelMediaRemoval();
  // These do more than close: only where they are open.
  if (useCalendar.getState().open) openCalendar(false);
  if (useCombineVideos.getState().videos) closeCombineVideos();
  if (useSetup.getState().open) closeSetup();
  const words = useWords.getState();
  if (!words.saving && `${words.name}${words.text}`.trim() === '') closeWords();
  if (!isDirty(useStageLayouts.getState())) closeStageLayouts();
  const pip = usePipLayouts.getState();
  if (!pip.saving && !isPipLayoutDirty(pip)) closePipLayouts();
}
