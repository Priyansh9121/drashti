import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { endWindow, freshWindow } from '../help/fresh-window';
import type { ToolRailPlacement } from './tool-dock-navigation';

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
  placement?: ToolRailPlacement;
}

async function header(arranged: boolean, facts: Facts = {}, summaryOnly = false) {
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
  if (summaryOnly) {
    const { HeaderMore } = await import('./HeaderMore');
    return renderToStaticMarkup(createElement(HeaderMore, { children: null }));
  }
  const { Header } = await import('./Header');
  // The caller supplies the day and its one canonical tool host.
  const props = {
    platform: 'win32',
    onOpenScreens: () => undefined,
    arranged,
    toolPlacement: facts.placement ?? 'topbar',
    day: 'Sabha · 14 Dec 2026',
    tools: createElement('div', { 'data-testid': 'placeholder-canonical-tool-target' }),
  };
  return renderToStaticMarkup(createElement(Header, props));
}

// The superseded popover remains an isolated compatibility component; it is no longer mounted by Header.
const summary = (facts: Facts = {}) => header(true, facts, true);

afterEach(() => {
  vi.doUnmock('../network/network-store');
  vi.doUnmock('../stream/stream-store');
  vi.doUnmock('./screen-switches-store');
  endWindow();
});

describe('the arranged Header', () => {
  it('keeps the original Stream, Phones and screen switches directly in the right group', async () => {
    const html = await header(true, { known: true });
    const group = html.slice(html.indexOf('data-top-group=""'));
    for (const id of [
      'open-stream',
      'open-network',
      'screens-summary',
      'screen-switches',
      'switch-audience',
      'switch-stage',
    ]) {
      expect(group).toContain(`data-testid="${id}"`);
    }
    expect(group).not.toContain('data-testid="header-more"');
    expect(group).not.toContain('hidden=""');
    expect(group).not.toContain('inert=""');
  });

  it('uses the date as the Calendar button, before the original status bodies', async () => {
    const html = await header(true, { stream: 'live', recording: true, phones: true });
    const calendar = html.indexOf('data-testid="today-calendar"');
    expect(calendar).toBeGreaterThan(0);
    expect(calendar).toBeLessThan(html.indexOf('data-testid="header-states"'));
    for (const id of ['on-air', 'rec', 'network-badge']) {
      expect(html.indexOf(`data-testid="${id}"`)).toBeGreaterThan(calendar);
      expect(html.indexOf(`data-testid="${id}"`)).toBeLessThan(html.indexOf('data-top-group=""'));
    }
  });

  it.each(['live', 'reconnecting', 'ending'] as const)(
    'keeps the original %s stream badge after the date',
    async (stream) => {
      const html = await header(true, { stream });
      const at = html.indexOf('data-testid="on-air"');
      expect(at).toBeGreaterThan(html.indexOf('data-testid="today-calendar"'));
      expect(at).toBeLessThan(html.indexOf('data-top-group=""'));
      expect(html).toContain(stream === 'live' ? 'On air' : `On air · ${stream}`);
    },
  );

  it.each([false, true])(
    'keeps the enabled phone network’s actual zero-device or failed state visible (failed=%s)',
    async (networkFailed) => {
      const html = await header(true, { phones: true, connected: 0, networkFailed });
      expect(html).toContain('data-testid="network-badge"');
      expect(html).toContain(networkFailed ? 'Network: not listening' : 'Network on · ');
      if (!networkFailed) expect(html).toContain('0<span');
      expect(html.indexOf('data-testid="network-badge"')).toBeLessThan(html.indexOf('data-top-group=""'));
    },
  );

  it('keeps the inline switch names, state and tooltip while their words can give way', async () => {
    const html = await header(true, { known: true, audience: false, stage: true });
    for (const [which, name, on] of [
      ['audience', 'Audience', false],
      ['stage', 'Stage', true],
    ] as const) {
      const button =
        new RegExp(`<button[^>]*data-testid="switch-${which}"[^>]*>[\\s\\S]*?<\\/button>`, 'u').exec(
          html,
        )?.[0] ?? '';
      expect(button).toContain(`aria-label="${name}"`);
      expect(button).toContain(`aria-checked="${String(on)}"`);
      expect(button).toContain('data-header-words=""');
      expect(button).toContain('<svg');
      expect(html).toContain(`data-tip-words="${name}:`);
    }
    expect(html.match(/data-testid="simple-mode-switch"/gu)).toHaveLength(1);
    expect(html).toContain('data-tip-words="Simple Mode:');
  });

  it.each(['rail', 'grid'] as const)(
    '%s tools leave native PiP in the top group before Screens',
    async (placement) => {
      const html = await header(true, { placement });
      const group = html.indexOf('data-top-group=""');
      const pip = html.indexOf('data-testid="open-pip"');
      expect(pip).toBeGreaterThan(group);
      expect(pip).toBeLessThan(html.indexOf('data-testid="screens-summary"'));
      expect(html.match(/data-testid="open-pip"/gu)).toHaveLength(1);
    },
  );

  it('keeps native PiP after the canonical top tools and before the right group', async () => {
    const html = await header(true, { placement: 'topbar' });
    const pip = html.indexOf('data-testid="open-pip"');
    expect(pip).toBeGreaterThan(html.indexOf('placeholder-canonical-tool-target'));
    expect(pip).toBeLessThan(html.indexOf('data-top-group=""'));
    expect(html.match(/data-testid="open-pip"/gu)).toHaveLength(1);
  });

  it('keeps a starting recording visible and names its actual pending state', async () => {
    const html = await summary({ recordingState: 'starting' });
    expect(html).toContain('aria-label="1 active control"');
    expect(/<button[^>]*data-testid="header-more"[^>]*>/u.exec(html)?.[0]).toContain('Recording starting');
  });

  it('keeps an enabled listening phone network visible even before a device connects', async () => {
    const html = await summary({ phones: true, connected: 0 });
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

  it('keeps Screens and Simple Mode available beside the inline Header controls', async () => {
    const html = await header(true);
    expect(html).toContain('>Screens</button>');
    expect(html).toContain('>Simple Mode</span>');
    expect(html).toContain('data-testid="open-stream"');
    expect(html).toContain('data-testid="open-network"');
    expect(html).toContain('data-testid="screen-switches"');
    expect(html).not.toContain('data-testid="header-more"');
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
      const html = await summary({ stream });
      expect(html).toContain('data-testid="header-more-active"');
      expect(html).toContain('aria-label="1 active control"');
      const trigger = /<button[^>]*data-testid="header-more"[^>]*>/u.exec(html)?.[0] ?? '';
      expect(trigger).toContain('Stream');
      expect(trigger).toContain(stream === 'live' ? 'On air' : stream);
    },
  );

  it('counts recording and streaming as one active Stream control, alongside Phones/Audience/Stage', async () => {
    const html = await summary({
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
    const html = await summary({ recording: true, known: false });
    expect(html).toContain('aria-label="1 active control"');
  });

  it('does not mark More active when every known auxiliary control is off', async () => {
    const html = await summary({ known: true, audience: false, stage: false });
    expect(html).toContain('data-testid="header-more"');
    expect(html).not.toContain('data-testid="header-more-active"');
    expect(html).toContain('data-testid="header-more-attention"');
    const trigger = /<button[^>]*data-testid="header-more"[^>]*>/u.exec(html)?.[0] ?? '';
    expect(trigger).toContain('Audience off');
    expect(trigger).toContain('Stage off');
  });

  it('keeps a failed Phones network visible and named while the popover is closed', async () => {
    const html = await summary({ phones: true, networkFailed: true });
    expect(html).toContain('data-testid="header-more-attention"');
    const trigger = /<button[^>]*data-testid="header-more"[^>]*>/u.exec(html)?.[0] ?? '';
    expect(trigger).toContain('Network: not listening');
  });

  it('keeps the stream’s No sound warning visible and named while the popover is closed', async () => {
    const html = await summary({ stream: 'live', noSound: true });
    expect(html).toContain('data-testid="header-more-attention"');
    const trigger = /<button[^>]*data-testid="header-more"[^>]*>/u.exec(html)?.[0] ?? '';
    expect(trigger).toContain('No sound');
  });

  it('keeps a recording warning visible and names its actual status words', async () => {
    const warning = 'The recording disk has less than an hour left.';
    const html = await summary({ recording: true, recordingWarning: warning });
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
