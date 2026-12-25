import { chunk31 } from '../../ui/chunk';
import { usePlaylists } from '../panel/playlist-store';

/*
 * The open playlist's template dialogs (TemplateDialogs.tsx: Save as template, a slot's Add, Fill and Edit, a timer's
 * cues), a chunk of their own (sc-pstart, for the owner's older Intel Macs: the operator window's start,
 * tests/e2e/start-and-quit/page-weight.spec.ts). Each opens as it did, from the playlists' store; what it shows is in the chunk, asked
 * for once the window has drawn and is idle (operator/LazyDialogs.tsx), so it is there before one is first opened.
 */
export const templateDialogs = chunk31(() => import('./TemplateDialogs'));

const SaveTemplate = templateDialogs.part((m) => m.SaveTemplate);
const AddSlot = templateDialogs.part((m) => m.AddSlot);
const FillSlot = templateDialogs.part((m) => m.FillSlot);
const EditSlot = templateDialogs.part((m) => m.EditSlot);
const TimerCues = templateDialogs.part((m) => m.TimerCues);

export function SaveTemplateDialog() {
  const playlistId = usePlaylists((s) => s.savingTemplate);
  if (!playlistId) return null;
  return <SaveTemplate key={playlistId} playlistId={playlistId} />;
}

export function AddSlotDialog() {
  const open = usePlaylists((s) => s.addingSlot);
  if (!open) return null;
  return <AddSlot />;
}

export function FillSlotDialog() {
  const slot = usePlaylists((s) => s.filling);
  if (!slot) return null;
  return <FillSlot key={slot.id} slot={slot} />;
}

export function EditSlotDialog() {
  const slot = usePlaylists((s) => s.editingSlot);
  if (!slot) return null;
  return <EditSlot key={slot.id} slot={slot} />;
}

export function TimerCuesDialog() {
  const item = usePlaylists((s) => s.cuesFor);
  if (!item) return null;
  return <TimerCues key={item.id} item={item} />;
}
