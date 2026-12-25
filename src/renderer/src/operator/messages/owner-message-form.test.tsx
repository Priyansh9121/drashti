import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { MessageTemplate } from '../../../../shared/messages-and-timers/messages';
import { MessageForm } from './MessageForm';

// P11: the editor may show immediately only when the operator has no blank to fill in on the side.
const draw = (template: MessageTemplate) =>
  renderToStaticMarkup(
    createElement(MessageForm, { initial: template, timers: [], onClose: () => undefined }),
  );
const message = (fields: MessageTemplate['fields']): MessageTemplate => ({
  id: 'placeholder',
  name: 'Placeholder notice',
  template: 'Starting {when}',
  fields,
});

describe('the owner’s message editor decision', () => {
  it('keeps Save and Cancel, but no Save and show for a blank typed in on the side', () => {
    const html = draw(message({ when: { kind: 'text' } }));
    expect(html).toContain('>Save</button>');
    expect(html).toContain('>Cancel</button>');
    expect(html).not.toContain('Save and show');
  });
  it('an unconfigured blank is typed in too, never silently shown empty', () => {
    expect(draw(message({}))).not.toContain('Save and show');
  });
  it('a calendar-filled blank can be saved and shown from the editor', () => {
    expect(draw(message({ when: { kind: 'samvat', lang: 'gu' } }))).toContain('Save and show');
  });
  it('a message with no blanks can be saved and shown from the editor', () => {
    expect(draw({ ...message({}), template: 'Placeholder welcome' })).toContain('Save and show');
  });
});
