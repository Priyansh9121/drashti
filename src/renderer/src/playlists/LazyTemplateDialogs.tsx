import { lazy, Suspense } from 'react';
import { usePlaylists } from './playlist-store';

/*
 * The open playlist's template dialogs (TemplateDialogs.tsx: Save as template, a slot's Add, Fill and Edit, a timer's
 * cues), a chunk of their own (sc-pstart, for the owner's older Intel Macs: the operator window's start,
 * tests/e2e/page-weight.spec.ts). Each opens as it did, from the playlists' store; what it shows is in the chunk, asked
 * for once the window has drawn and is idle (operator/LazyDialogs.tsx), so it is there before one is first opened.
 */
export const loadTemplateDialogs = () => import('./TemplateDialogs');

const SaveTemplate = lazy(() => loadTemplateDialogs().then((m) => ({ default: m.SaveTemplate })));
const AddSlot = lazy(() => loadTemplateDialogs().then((m) => ({ default: m.AddSlot })));
const FillSlot = lazy(() => loadTemplateDialogs().then((m) => ({ default: m.FillSlot })));
const EditSlot = lazy(() => loadTemplateDialogs().then((m) => ({ default: m.EditSlot })));
const TimerCues = lazy(() => loadTemplateDialogs().then((m) => ({ default: m.TimerCues })));

export function SaveTemplateDialog() {
  const playlistId = usePlaylists((s) => s.savingTemplate);
  if (!playlistId) return null;
  return (
    <Suspense fallback={null}>
      <SaveTemplate key={playlistId} playlistId={playlistId} />
    </Suspense>
  );
}

export function AddSlotDialog() {
  const open = usePlaylists((s) => s.addingSlot);
  if (!open) return null;
  return (
    <Suspense fallback={null}>
      <AddSlot />
    </Suspense>
  );
}

export function FillSlotDialog() {
  const slot = usePlaylists((s) => s.filling);
  if (!slot) return null;
  return (
    <Suspense fallback={null}>
      <FillSlot key={slot.id} slot={slot} />
    </Suspense>
  );
}

export function EditSlotDialog() {
  const slot = usePlaylists((s) => s.editingSlot);
  if (!slot) return null;
  return (
    <Suspense fallback={null}>
      <EditSlot key={slot.id} slot={slot} />
    </Suspense>
  );
}

export function TimerCuesDialog() {
  const item = usePlaylists((s) => s.cuesFor);
  if (!item) return null;
  return (
    <Suspense fallback={null}>
      <TimerCues key={item.id} item={item} />
    </Suspense>
  );
}
