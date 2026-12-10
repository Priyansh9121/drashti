import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { NetworkStatus } from '../../../shared/network';
import { OnOff, SECURE_ON } from './NetworkPanel';

/*
 * Security NET-1, option D (alpha.27, OWNER-CONFIRM): the Phones panel says, beside its switch, that phones
 * connect without encryption, as docs/admin-guide.md and the manual's phones chapter already do. The words
 * are the owner's to confirm (reports/n-a27-net1-options.md); this test holds them exactly. A placeholder
 * status only: a documentation address, never a real one.
 */

const WORDS = 'Phones connect without encryption. Pair them only on a Wi-Fi that visitors do not join.';

const OFF: NetworkStatus = {
  on: false,
  state: 'off',
  port: 8080,
  message: null,
  addresses: [],
  localName: null,
  connected: 0,
  devices: [],
  pairing: null,
};
const LISTENING: NetworkStatus = {
  ...OFF,
  on: true,
  state: 'listening',
  addresses: ['http://192.0.2.1:8080'],
};

const render = (status: NetworkStatus): string => renderToStaticMarkup(createElement(OnOff, { status }));

/** The rendered opening tag of the element with this test id. */
const opening = (markup: string, testId: string): string => {
  const tag = new RegExp(`<[^>]*data-testid="${testId}"[^>]*>`).exec(markup)?.[0];
  if (!tag) throw new Error(`Rendered element missing: ${testId}`);
  return tag;
};

describe('security NET-1 option D: the Phones panel says phones are not encrypted', () => {
  it.each([
    ['off', OFF],
    ['on', LISTENING],
  ])('says so beside the switch while the network is %s', (_, status) => {
    const markup = render(status);
    expect(markup).toContain(WORDS);
    // In the panel's own Notice, with its rail (a border, which forced colours keep), never in faint words.
    const note = opening(markup, 'network-not-encrypted');
    expect(note).toContain('data-notice');
    expect(note).toContain('border-l-4');
    expect(note).not.toContain('text-faint');
    // Not a live region: it is there from the start, never announced again (the state line is the live one).
    expect(note).not.toMatch(/role=|aria-live/u);
    // The switch is described by the words, so a screen reader says them when the switch has focus.
    const describedBy = /aria-describedby="([^"]+)"/u.exec(opening(markup, 'network-switch'))?.[1];
    expect(describedBy).toBeTruthy();
    const at = markup.indexOf(`id="${describedBy ?? ''}"`);
    expect(at).toBeGreaterThan(-1);
    expect(markup.slice(markup.indexOf('>', at) + 1).slice(0, WORDS.length + 1)).toBe(`${WORDS}<`);
  });
});

describe('alpha.28: with the secure address on, the panel says what is secure and what is not', () => {
  it('says Remote and Stage connect securely, and what still does not', () => {
    const markup = render({
      ...LISTENING,
      secure: {
        state: 'on',
        port: 8081,
        address: 'https://192.0.2.1:8081',
        trustUrl: 'http://192.0.2.1:8080/secure',
        authority: 'Drashti phones 0000',
        fingerprint: '00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00',
        message: null,
      },
    });
    expect(markup).toContain(SECURE_ON);
    expect(markup).not.toContain(WORDS);
    // The secure address is the first one listed.
    expect(markup.indexOf('https://192.0.2.1:8081')).toBeLessThan(markup.indexOf('http://192.0.2.1:8080'));
  });

  it('before the first Remote or Stage pairing opens the secure address, already shows its lines (nothing grows then)', () => {
    for (const state of ['waiting', 'starting'] as const) {
      const markup = render({
        ...LISTENING,
        secure: {
          state,
          port: 8081,
          address: null,
          trustUrl: null,
          authority: null,
          fingerprint: null,
          message: null,
        },
      });
      expect(markup, state).toContain(SECURE_ON);
      expect(markup.indexOf('https://192.0.2.1:8081'), state).toBeGreaterThan(-1);
      expect(markup.indexOf('https://192.0.2.1:8081'), state).toBeLessThan(
        markup.indexOf('http://192.0.2.1:8080'),
      );
    }
  });

  it('says why when the secure address is not there, and keeps the alpha.27 words', () => {
    const markup = render({
      ...LISTENING,
      secure: {
        state: 'unavailable',
        port: 8081,
        address: null,
        trustUrl: null,
        authority: null,
        fingerprint: null,
        message: 'No secure storage here.',
      },
    });
    expect(markup).toContain(WORDS);
    expect(markup).toContain('No secure storage here.');
  });
});
