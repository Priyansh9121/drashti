import { useState } from 'react';
import type { EditDoc } from '../../../../shared/decks/slide-edit';
import { pdfHandout, PDF_HANDOUT_PREFIX } from '../../../../shared/pdf/pdf-handout';
import { Button } from '../../ui/buttons/Button';
import { Dialog } from '../../ui/dialogs/Dialog';
import { Field, TextInput } from '../../ui/panels/Field';
import { Checkbox } from '../../ui/buttons/Toggle';

/** The same words, and the page's number, on every page (they are the presentation's master's). */
export function PdfHandoutDialog({
  doc,
  onKeep,
  onClose,
}: {
  doc: EditDoc;
  onKeep: (doc: EditDoc) => Promise<boolean>;
  onClose: () => void;
}) {
  const [words, setWords] = useState(() => {
    const has = (name: string) => doc.master?.elements.find((e) => e.name === PDF_HANDOUT_PREFIX + name);
    const said = (name: string) => {
      const element = has(name);
      return element?.kind === 'text' ? element.text : '';
    };
    return {
      header: said('header'),
      footer: said('footer'),
      watermark: said('watermark'),
      numbers: has('numbers') !== undefined,
    };
  });
  const box = (label: string, name: 'header' | 'footer' | 'watermark', hint?: string) => (
    <Field label={label} hint={hint}>
      <TextInput
        maxLength={200}
        value={words[name]}
        onChange={(e) => setWords({ ...words, [name]: e.target.value })}
      />
    </Field>
  );
  return (
    <Dialog
      title="Words on every page"
      subtitle="Leave a box empty for no words there."
      testId="pdf-handout-dialog"
      size="md"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            variant="primary"
            onClick={() => {
              void onKeep(pdfHandout(doc, words)).then((kept) => {
                if (kept) onClose();
              });
            }}
          >
            Put on every page
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {box('At the top', 'header')}
        {box('At the bottom', 'footer')}
        {box('Faint, across the middle', 'watermark', 'For example Draft')}
        <Checkbox
          label="The page’s number at the bottom"
          checked={words.numbers}
          onChange={(e) => setWords({ ...words, numbers: e.target.checked })}
        />
      </div>
    </Dialog>
  );
}
