import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { endWindow, freshWindow } from '../help/fresh-window';

interface Facts {
  stream?: 'off' | 'starting' | 'live' | 'reconnecting' | 'ending';
  recording?: boolean;
  recordingState?: 'off' | 'starting' | 'recording';
  connected?: number;
  recordingWarning?: string;
  noSound?: boolean;
  phones?: boolean;
  networkFailed?: boolean;
  known?: boolean;
  audience?: boolean;
  stage?: boolean;
}

async function header(arranged: boolean, facts: Facts = {}) {
  freshWindow('pro', false);
  vi.doMock('../network/network-store', async (original) => {
    const { create } = await import('zustand');
    return {
      ...(await original<object>()),
      useNetwork: create(() => ({
        status: facts.phones
          ? {
              on: true,
              state: facts.networkFailed ? 'failed' : 'listening',
              port: 8787,
              message: null,
              addresses: [],
              localName: null,
              connected: facts.connected ?? 3,
              devices: [],
              pairing: null,
            }
          : null,
        open: false,
        error: null,
      })),
    };
  });
  vi.doMock('../stream/stream-store', async (original) => {
    const { create } = await import('zustand');
    return {
      ...(await original<object>()),
      useStream: create(() => ({
        status: {
          live: { state: facts.stream ?? 'off', destinations: [] },
          recording: {
            state: facts.recordingState ?? (facts.recording ? 'recording' : 'off'),
            warning: facts.recordingWarning ?? null,
          },
          noSound: facts.noSound ? { since: 0 } : null,
        },
      })),
    };
  });
  vi.doMock('./screen-switches-store', async (original) => {
    const { create } = await import('zustand');
    return {
      ...(await original<object>()),
      useScreenSwitches: create(() => ({
        switches: { audience: facts.audience ?? true, stage: facts.stage ?? true },
        known: facts.known ?? false,
        asking: null,
        covered: false,
      })),
    };
  });
  const { Header } = await import('./Header');
  // The caller supplies the day and its one canonical tool host.
  const props = {
    platform: 'win32',
    onOpenScreens: () => undefined,
    arranged,
    day: 'Sabha · 14 Dec 2026',
    tools: createElement('div', { 'data-testid': 'placeholder-canonical-tool-target' }),
  };
  return renderToStaticMarkup(createElement(Header, props));
}

afterEach(() => {
  vi.doUnmock('../network/network-store');
  vi.doUnmock('../stream/stream-store');
  vi.doUnmock('./screen-switches-store');
  endWindow();
});

describe('the arranged Header', () => {
  it('keeps a starting recording visible and names its actual pending state', async () => {
    const html = await header(true, { recordingState: 'starting' });
    expect(html).toContain('aria-label="1 active control"');
    expect(/<button[^>]*data-testid="header-more"[^>]*>/u.exec(html)?.[0]).toContain('Recording starting');
  });

  it('keeps an enabled listening phone network visible even before a device connects', async () => {
    const html = await header(true, { phones: true, connected: 0 });
    expect(html).toContain('aria-label="1 active control"');
    const trigger = /<button[^>]*data-testid="header-more"[^>]*>/u.exec(html)?.[0] ?? '';
    expect(trigger).toContain('Network on');
    expect(trigger).toContain('0 devices');
  });
  it('keeps the home name, supplied day and exactly one assembly-owned tool target', async () => {
    const html = await header(true);
    expect(html).toContain('data-header-arranged=""');
    expect(html).toContain('data-testid="drashti-home"');
    expect(html).toContain('Sabha · 14 Dec 2026');
    expect(html.match(/data-testid="placeholder-canonical-tool-target"/gu)).toHaveLength(1);
    expect(html).not.toContain('data-testid="tool-rail-audio"');
  });

  it('keeps Screens and Simple Mode available and exposes the separate Header More popover trigger', async () => {
    const html = await header(true);
    expect(html).toContain('>Screens</button>');
    expect(html).toContain('>Simple Mode</span>');
    expect(html).toContain('data-testid="header-more"');
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).toContain('aria-expanded="false"');
  });

  it('retains the original PiP icon, native-window mark, identity and crowding in the arranged header', async () => {
    const html = await header(true, { phones: true });
    const pip = /<button[^>]*data-testid="open-pip"[^>]*>([\s\S]*?)<\/button>/u.exec(html)?.[0] ?? '';
    expect(pip).toContain('data-tool-icon-owner="picture-in-picture"');
    expect(pip).toContain('--tool-picture-in-picture-chrome');
    expect(pip).toContain('max-[1408px]:w-8 max-[1408px]:px-0!');
    expect(pip).toMatch(/<svg[^>]*width="16"[^>]*height="16"/u);
    expect(pip).toContain('data-opens-window=""');
    expect(pip).toContain('Picture in Picture');
    expect(html.match(/data-testid="open-pip"/gu)).toHaveLength(1);
  });

  it.each(['starting', 'live', 'reconnecting', 'ending'] as const)(
    'keeps the Stream control active badge while the stream is %s',
    async (stream) => {
      const html = await header(true, { stream });
      expect(html).toContain('data-testid="header-more-active"');
      expect(html).toContain('aria-label="1 active control"');
      const trigger = /<button[^>]*data-testid="header-more"[^>]*>/u.exec(html)?.[0] ?? '';
      expect(trigger).toContain('Stream');
      expect(trigger).toContain(stream === 'live' ? 'On air' : stream);
    },
  );

  it('counts recording and streaming as one active Stream control, alongside Phones/Audience/Stage', async () => {
    const html = await header(true, {
      stream: 'live',
      recording: true,
      phones: true,
      known: true,
      audience: true,
      stage: true,
    });
    expect(html).toContain('aria-label="4 active controls"');
    const trigger = /<button[^>]*data-testid="header-more"[^>]*>/u.exec(html)?.[0] ?? '';
    for (const state of ['On air', 'Rec', 'Phones', '3 devices', 'Audience on', 'Stage on']) {
      expect(trigger).toContain(state);
    }
  });

  it('counts recording alone but never invents known screen-switch states before their first reading', async () => {
    const html = await header(true, { recording: true, known: false });
    expect(html).toContain('aria-label="1 active control"');
  });

  it('does not mark More active when every known auxiliary control is off', async () => {
    const html = await header(true, { known: true, audience: false, stage: false });
    expect(html).toContain('data-testid="header-more"');
    expect(html).not.toContain('data-testid="header-more-active"');
    expect(html).toContain('data-testid="header-more-attention"');
    const trigger = /<button[^>]*data-testid="header-more"[^>]*>/u.exec(html)?.[0] ?? '';
    expect(trigger).toContain('Audience off');
    expect(trigger).toContain('Stage off');
  });

  it('keeps a failed Phones network visible and named while the popover is closed', async () => {
    const html = await header(true, { phones: true, networkFailed: true });
    expect(html).toContain('data-testid="header-more-attention"');
    const trigger = /<button[^>]*data-testid="header-more"[^>]*>/u.exec(html)?.[0] ?? '';
    expect(trigger).toContain('Network: not listening');
  });

  it('keeps the stream’s No sound warning visible and named while the popover is closed', async () => {
    const html = await header(true, { stream: 'live', noSound: true });
    expect(html).toContain('data-testid="header-more-attention"');
    const trigger = /<button[^>]*data-testid="header-more"[^>]*>/u.exec(html)?.[0] ?? '';
    expect(trigger).toContain('No sound');
  });

  it('keeps a recording warning visible and names its actual status words', async () => {
    const warning = 'The recording disk has less than an hour left.';
    const html = await header(true, { recording: true, recordingWarning: warning });
    expect(html).toContain('data-testid="header-more-attention"');
    const trigger = /<button[^>]*data-testid="header-more"[^>]*>/u.exec(html)?.[0] ?? '';
    expect(trigger).toContain(warning);
  });

  it('preserves the legacy Header when the additive arranged mode is off', async () => {
    const html = await header(false);
    expect(html).not.toContain('data-header-arranged');
    expect(html).not.toContain('data-testid="header-more"');
    expect(html).not.toContain('placeholder-canonical-tool-target');
    expect(html).toContain('data-testid="open-stream"');
    expect(html).toContain('data-testid="open-network"');
    expect(html).toContain('data-testid="screen-switches"');
  });
});
