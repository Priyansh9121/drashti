import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SendButton, type Sending } from './SendButton';

const drawn = (says: Sending['says'], more = false) =>
  renderToStaticMarkup(
    <SendButton sending={{ key: { current: null }, says, send: () => Promise.resolve(true) }} more={more}>
      Send a test
    </SendButton>,
  );

describe('the key that sends', () => {
  it('says what it does, that it is on its way, and that it went, in its own words', () => {
    expect(drawn('send')).toContain('Send a test');
    expect(drawn('send')).toContain('lucide-send');
    expect(drawn('sending')).toContain('Sending…');
    const sent = drawn('sent');
    expect(sent).toMatch(/>Sent</u);
    expect(sent).toContain('lucide-check');
    expect(sent).not.toContain('Send a test');
  });

  it('is a Send again at once when there is more to send', () => {
    expect(drawn('sent', true)).toContain('Send a test');
    expect(drawn('sent', true)).not.toContain('lucide-check');
  });
});
