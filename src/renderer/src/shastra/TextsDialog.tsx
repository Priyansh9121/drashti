import { HumanDate30 } from '../ui/numbers/HumanDate';
import { useState } from 'react';
import type { Lang } from '../../../shared/slides/model';
import { LANGS } from '../../../shared/slides/model';
import type { ShastraTextInfo } from '../../../shared/library/shastra';
import { LANG_NAMES, LANG_SHORT } from '../../../shared/slides/themes';
import { importWithDialog } from '../library/import/import-store';
import { Badge } from '../ui/drawing/Badge';
import { Button } from '../ui/buttons/Button';
import { ConfirmDialog, Dialog } from '../ui/dialogs/Dialog';
import { BookOpen, Import, Trash2 } from '../ui/drawing/icons';
import { Notice } from '../ui/dialogs/Notice';
import { EmptyState } from '../ui/panels/States';
import { plural } from '../ui/drawing/text';
import { loadTexts, openTexts, useShastra } from './shastra-store';

/*
 * The loaded books (Pro Mode; Shastra texts until alpha.15): load one
 * (a file prepared from a source BAPS or the mandir has authorised,
 * docs/shastra-format.md), or remove one. Each text's passages are drawn
 * with the theme it had (Session 55: Themes are gone from the window).
 */

function Languages({ text }: { text: ShastraTextInfo }) {
  return (
    <span className="flex flex-wrap gap-1">
      {LANGS.filter((l) => (text.languages[l] ?? 0) > 0).map((l: Lang) => (
        <Badge key={l} title={`${LANG_NAMES[l]}: ${plural(text.languages[l] ?? 0, 'item')}`}>
          {LANG_SHORT[l]}
        </Badge>
      ))}
    </span>
  );
}

export function TextsDialog() {
  const open = useShastra((s) => s.textsOpen);
  const texts = useShastra((s) => s.texts);
  const [problem, setProblem] = useState<string | null>(null);
  const [removing, setRemoving] = useState<ShastraTextInfo | null>(null);

  if (!open) return null;
  const close = () => {
    openTexts(false);
    setProblem(null);
  };

  const load = (
    <Button
      variant={texts.length > 0 ? 'secondary' : 'primary'}
      icon={Import}
      data-testid="load-shastra-text"
      onClick={() => void importWithDialog('files')}
    >
      Load a book…
    </Button>
  );
  return (
    <Dialog
      title="Books"
      subtitle="Load only books that BAPS or the mandir has authorised."
      onClose={close}
      closeLabel="Close Books"
      size="lg"
      testId="shastra-texts-dialog"
      headerActions={texts.length > 0 && load}
    >
      {problem && (
        <Notice tone="warning" compact className="mb-3" onDismiss={() => setProblem(null)}>
          {problem}
        </Notice>
      )}
      {texts.length === 0 ? (
        <EmptyState icon={BookOpen} title="No books loaded" first action={load}>
          A book’s verses can then go on the screens. You can also drag its file onto the library.
        </EmptyState>
      ) : (
        <table className="w-full text-sm" data-testid="shastra-texts-table">
          <thead className="text-left text-xs text-muted">
            <tr>
              <th className="py-1 font-medium">Book</th>
              <th className="font-medium">Items</th>
              <th className="font-medium">Languages</th>
              <th className="font-medium">
                <span className="sr-only">Remove</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {texts.map((t) => (
              <tr key={t.id} data-testid="shastra-text-row" className="border-t border-line align-top">
                <td className="py-2 pr-3">
                  <span className="own-name block font-medium wrap-anywhere">{t.name}</span>
                  <span className="block text-xs text-muted">
                    Type “<bdi>{t.abbreviation}</bdi>”{t.sectionCount > 0 ? ', a section' : ''} and a number ·
                    loaded <HumanDate30 value={t.loadedAt} />
                  </span>
                </td>
                <td className="py-2 pr-3 text-muted tabular-nums">
                  {t.itemCount}
                  {t.sectionCount > 0 && (
                    <span className="block text-xs">{plural(t.sectionCount, 'section')}</span>
                  )}
                </td>
                <td className="py-2 pr-3">
                  <Languages text={t} />
                </td>
                <td className="py-2 text-right">
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={Trash2}
                    aria-label={`Remove ${t.name}`}
                    onClick={() => {
                      setRemoving(t);
                    }}
                  >
                    Remove
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {removing && (
        <ConfirmDialog
          title={`Remove “${removing.name}”?`}
          confirmLabel="Remove"
          forGood
          testId="shastra-remove-confirm"
          onCancel={() => {
            setRemoving(null);
          }}
          onConfirm={() => {
            const text = removing;
            setRemoving(null);
            void window.drashti.shastra.remove(text.id).then((r) => {
              if (r.ok) useShastra.setState({ texts: r.texts });
              else setProblem(r.message);
              void loadTexts();
            });
          }}
        >
          Its {plural(removing.itemCount, 'item')} leave the library. Playlists that name its passages show
          them as missing until the book is loaded again.
        </ConfirmDialog>
      )}
    </Dialog>
  );
}
