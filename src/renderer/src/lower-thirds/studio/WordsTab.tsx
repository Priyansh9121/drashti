import { LOWER_THIRD_LINE_MAX, LOWER_THIRD_WHERE } from '../../../../shared/lower-thirds/lower-thirds';
import { WHERE_NAMES } from '../../../../shared/lower-thirds/lower-third-words';
import { Field, TextInput } from '../../ui/panels/Field';
import { Choices } from './Choices';
import { change, useStudio } from './studio-store';

const LINE_LABELS = ['First line (a name, say)', 'Second line (a title)', 'Third line (a place)'];

/** The tab the studio opens on: the words, and where they show. */
export function WordsTab() {
  const draft = useStudio((s) => s.draft);
  return (
    <div className="space-y-3">
      {LINE_LABELS.map((label, i) => (
        <Field key={label} label={label}>
          <TextInput
            value={draft.lines[i] ?? ''}
            maxLength={LOWER_THIRD_LINE_MAX}
            data-testid="lower-third-line"
            placeholder={i === 0 ? 'For example the speaker’s name' : ''}
            onChange={(e) => {
              const lines = [...draft.lines];
              lines[i] = e.target.value;
              change({ lines });
            }}
          />
        </Field>
      ))}
      <Choices
        label="Where it shows"
        choices={LOWER_THIRD_WHERE}
        value={draft.where}
        names={WHERE_NAMES}
        testId="lower-third-where"
        onChoose={(where) => {
          change({ where });
        }}
      />
    </div>
  );
}
