import { lowerThirdName } from '../../../../shared/lower-thirds/lower-third-words';
import { KeepChangesDialog, settingsChanged } from '../../ui/dialogs/KeepChanges';
import { askWords, keepEditing, saveThenGo, throwAway, useStudio } from './studio-store';

/** The studio's question about changes not saved, a chunk of its own (ui/chunk.ts): `up`, it is on the screens. */
export function StudioQuestion({ up }: { up: boolean }) {
  const asking = useStudio((s) => s.asking);
  const id = useStudio((s) => s.id);
  const draft = useStudio((s) => s.draft);
  const saved = useStudio((s) => s.saved);
  const saving = useStudio((s) => s.saving);
  if (!asking) return null;
  return (
    <KeepChangesDialog
      name={id === null ? 'the new lower third' : `“${lowerThirdName(draft.lines)}”`}
      lost={
        saved === null
          ? 'This new lower third is not saved yet.'
          : `You changed ${String(Math.max(1, settingsChanged(saved, draft)))} setting${settingsChanged(saved, draft) === 1 ? '' : 's'}.`
      }
      {...(up ? { live: 'Saving changes it at once on the screens.' } : {})}
      {...askWords(asking.why)}
      onKeepEditing={keepEditing}
      onSave={saveThenGo}
      onThrowAway={throwAway}
      saving={saving}
    />
  );
}
