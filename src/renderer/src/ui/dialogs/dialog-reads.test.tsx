import type { ReactNode } from 'react';
import type * as ReactDom from 'react-dom';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfirmDialog, Dialog } from './Dialog';
import { Field, TextInput } from '../panels/Field';
import { TimerKeys } from '../../operator/timers/TimerKeys';
import type { TimerKind, TimerState } from '../../../../shared/messages-and-timers/timers';

/*
 * What every dialog and a tool's rows share, so that all of them read alike (alpha.31, the owner's "even a laymen should understand"; his
 * pictures' "Main button same spot", "Separate destructive actions", "Explain disabled buttons", "Readable line length",
 * "Bigger hit areas"): the foot's keys are one size, what takes something away has its picture and stands apart from
 * Cancel, and what still has to be done is said beside the main button.
 */

vi.mock('react-dom', async (all) => ({
  ...(await all<typeof ReactDom>()),
  createPortal: (what: ReactNode) => what,
}));

beforeEach(() => {
  vi.stubGlobal('document', { documentElement: { dataset: {} }, body: {}, hidden: false });
});
afterEach(() => vi.unstubAllGlobals());

const nothing = () => undefined;
const foot = (page: string) => /<footer\b[\s\S]*<\/footer>/u.exec(page)?.[0] ?? '';
const buttons = (page: string) => page.match(/<button\b[\s\S]*?<\/button>/gu) ?? [];
const ask = (confirmLabel: string, danger = true) =>
  renderToStaticMarkup(
    <ConfirmDialog
      title="Placeholder?"
      confirmLabel={confirmLabel}
      confirmVariant={danger ? 'danger' : 'primary'}
      onCancel={nothing}
      onConfirm={nothing}
    >
      Placeholder
    </ConfirmDialog>,
  );

describe('an “Are you sure?” question', () => {
  it('shows what takes something away by a picture beside its word; Cancel has the word alone, and the keyboard', () => {
    for (const word of ['Delete', 'Remove', 'Clear chat', 'Take out', 'Forget relay']) {
      const [cancel = '', away = ''] = buttons(foot(ask(word)));
      expect(cancel).toContain('data-autofocus');
      expect(cancel).not.toContain('<svg');
      expect(away, word).toContain('lucide-trash');
      expect(away).toContain(word);
    }
  });
  it('draws no bin where nothing is thrown away', () => {
    expect(ask('Cover the controls')).not.toContain('lucide-trash');
    expect(ask('Go live', false)).not.toContain('lucide-trash');
  });
});

describe('a dialog', () => {
  const page = () =>
    renderToStaticMarkup(
      <Dialog title="Placeholder" note="Type a name first." onClose={nothing} footer={<button>Save</button>}>
        <Field label="Name">
          <TextInput />
        </Field>
      </Dialog>,
    );
  it('says what still has to be done at the left of its foot, before the keys', () => {
    expect(foot(page())).toMatch(/Type a name first\.[\s\S]*Save/u);
  });
  it('has the foot’s keys in one size, 36 px tall', () => {
    expect(foot(page())).toContain('h-9');
  });
  it('writes the name above a field as large as what is typed', () => {
    expect(/<label\b[^>]*>/u.exec(page())?.[0]).toContain('d-label');
  });
});

describe('a timer’s keys', () => {
  const timer = (kind: TimerKind, startedAt: number | null): TimerState => ({
    id: 'placeholder',
    name: 'Placeholder',
    kind,
    durationMs: 60_000,
    targetTime: null,
    allowsOverrun: false,
    startedAt,
    elapsedMs: 0,
  });
  const words = (t: TimerState) =>
    buttons(renderToStaticMarkup(<TimerKeys timer={t} />)).map((b) => b.replace(/<[^>]*>/gu, '').trim());
  it('say in words what each does, beside its picture', () => {
    expect(words(timer('countdown', null))).toEqual(['Start', 'Reset']);
    expect(words(timer('countdown', 1))).toEqual(['Pause', 'Reset']);
    expect(words(timer('clock', 1))).toEqual(['Stop']);
  });

  it('take the same room at rest and running, so no key beside them goes to another line as a timer starts', () => {
    const room = (t: TimerState) =>
      /\bmin-w-\d+\b/u.exec(buttons(renderToStaticMarkup(<TimerKeys timer={t} />))[0] ?? '')?.[0];
    expect(room(timer('countdown', null))).toBeDefined();
    expect(room(timer('countdown', 1))).toBe(room(timer('countdown', null)));
    expect(room(timer('clock', 1))).toBe(room(timer('clock', null)));
  });
});
