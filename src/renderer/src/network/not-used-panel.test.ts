import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { DeviceInfo, NetworkStatus } from '../../../shared/phones/network';
import { Devices } from './NetworkPanel';

/*
 * NET-1 question 2, the owner's option A (alpha.27): the Phones panel's Paired devices mark, in words, a device not
 * used for 8 weeks, and offer one button that removes such devices after asking (its dialog and the removal are
 * network-pairing.spec's). The marker's words are the recommended ones, the owner's to confirm. Times are taken from
 * the real clock, as the panel's are. Placeholder names only.
 */

const MARKER = 'Not used for 8 weeks';
const BUTTON = 'Remove devices not used for 8 weeks…';

const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY).toISOString();

const device = (id: string, name: string, over: Partial<DeviceInfo> = {}): DeviceInfo => ({
  id,
  name,
  kind: 'remote',
  pairedAt: daysAgo(400),
  lastSeenAt: daysAgo(1),
  connected: false,
  ...over,
});

const STATUS: NetworkStatus = {
  on: true,
  state: 'listening',
  port: 8080,
  message: null,
  addresses: ['http://192.0.2.1:8080'],
  localName: null,
  connected: 0,
  devices: [],
  pairing: null,
};

const render = (devices: DeviceInfo[]): string =>
  renderToStaticMarkup(createElement(Devices, { status: { ...STATUS, devices } }));

/** Each device row's markup, in order. */
const rows = (markup: string): string[] => markup.split('data-testid="device-row"').slice(1);

/** The rendered opening tag of the element with this test id. */
const opening = (markup: string, testId: string): string => {
  const tag = new RegExp(`<[^>]*data-testid="${testId}"[^>]*>`, 'u').exec(markup)?.[0];
  if (!tag) throw new Error(`Rendered element missing: ${testId}`);
  return tag;
};

describe('the Phones panel and devices not used for 8 weeks (NET-1 question 2, option A)', () => {
  it('marks, in words, only the devices not used for 8 weeks', () => {
    const markup = render([
      device('a', 'Placeholder phone', { lastSeenAt: daysAgo(60) }),
      device('b', 'Placeholder tablet', { kind: 'stage' }),
      device('c', 'Placeholder hall tablet', { kind: 'stage', connected: true, lastSeenAt: daysAgo(90) }),
      device('d', 'Placeholder spare phone', { lastSeenAt: null, pairedAt: daysAgo(70) }),
    ]);
    const [phone = '', tablet = '', hall = '', spare = ''] = rows(markup);
    expect(rows(markup)).toHaveLength(4);
    expect(phone).toContain(MARKER);
    expect(tablet, 'seen yesterday').not.toContain(MARKER);
    expect(hall, 'connected now').not.toContain(MARKER);
    expect(spare, 'never seen, paired 70 days ago').toContain(MARKER);
    expect(markup.split('data-testid="device-not-used"')).toHaveLength(3);
    // Words in the row's own colour, never faint and never colour alone, so forced colours keep them.
    expect(opening(markup, 'device-not-used')).not.toContain('text-faint');
    // The seen words stay as they were beside it.
    expect(phone).toContain('data-testid="device-seen"');
    // The row's second line may wrap, so the marker never runs out of the row at the panel's least width.
    expect(phone).toMatch(/<span class="[^"]*\bflex-wrap\b[^"]*">/u);
  });

  it('offers one button that removes them, after asking', () => {
    const markup = render([
      device('a', 'Placeholder phone', { lastSeenAt: daysAgo(60) }),
      device('b', 'Placeholder tablet', { kind: 'stage' }),
    ]);
    const button = opening(markup, 'remove-not-used');
    expect(button).toMatch(/^<button /u);
    expect(button).toContain('type="button"');
    expect(markup.slice(markup.indexOf(button) + button.length)).toContain(BUTTON);
    expect(markup.split('data-testid="remove-not-used"')).toHaveLength(2);
    // Nothing is asked until the button is pressed.
    expect(markup).not.toContain('remove-not-used-confirm');
  });

  it('shows a long device name whole on hover, as the row cuts it to fit', () => {
    // fit-sweep's rule (network-not-used.spec at the window's least): words cut with "…" are shown whole on hover.
    const name = 'Placeholder phone with a long name for the hall and stage';
    const markup = render([device('a', name, { lastSeenAt: daysAgo(60) })]);
    const at = markup.indexOf(`>${name}</span>`);
    expect(at).toBeGreaterThan(-1);
    const tag = markup.slice(markup.lastIndexOf('<span', at), at + 1);
    expect(tag).toContain('truncate');
    expect(tag).toContain(`title="${name}"`);
  });

  it('offers nothing when every device was used in the last 8 weeks, or none is paired', () => {
    for (const markup of [
      render([
        device('a', 'Placeholder phone', { lastSeenAt: daysAgo(55) }),
        device('b', 'Placeholder tablet', { kind: 'stage', connected: true, lastSeenAt: daysAgo(200) }),
      ]),
      render([]),
    ]) {
      expect(markup).not.toContain(MARKER);
      expect(markup).not.toContain('device-not-used');
      expect(markup).not.toContain('remove-not-used');
    }
  });
});
