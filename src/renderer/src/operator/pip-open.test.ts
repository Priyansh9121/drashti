import { afterEach, describe, expect, it, vi } from 'vitest';
import { usePractice } from '../practice/practice-store';
import { openPip, PIP_TOOL } from './pip-open';
import { usePipUi } from './pip-store';

/*
 * Where Picture in Picture opens (alpha.27, pipux10; the lead's answer 3): the top bar's button, the bottom strip's
 * (unlit) and Tools › Picture in Picture… open its panel beside LIVE, not a dialog over everything, so LIVE stays in
 * view and the show's keys keep working. The practice show has no panel: there they open the dialog, which chooses
 * and previews only (rc4 review 9).
 */

const read = (files: Record<string, string>) => Object.values(files)[0] ?? '';
const header = read(
  import.meta.glob<string>('./Header.tsx', { query: '?raw', import: 'default', eager: true }),
);
const bar = read(
  import.meta.glob<string>('./LayerBar.tsx', { query: '?raw', import: 'default', eager: true }),
);
const tools = read(
  import.meta.glob<string>('./SetupTools.tsx', { query: '?raw', import: 'default', eager: true }),
);
const live = read(
  import.meta.glob<string>('./PipLive.tsx', { query: '?raw', import: 'default', eager: true }),
);
const dialog = read(
  import.meta.glob<string>('./PipDialog.tsx', { query: '?raw', import: 'default', eager: true }),
);

const dock = (result: 'applied' | 'queued' | 'ignored') => ({ request: vi.fn(() => result) });

afterEach(() => {
  usePractice.setState({ on: false });
  usePipUi.setState({ open: false, asked: 0 });
});

describe('openPip', () => {
  it('opens the panel beside LIVE, never the dialog, and asks the panel to come into view', () => {
    const d = dock('applied');
    openPip(d);
    expect(d.request).toHaveBeenCalledWith(PIP_TOOL, 'external');
    expect(PIP_TOOL).toBe('picture-in-picture');
    expect(usePipUi.getState().open).toBe(false);
    expect(usePipUi.getState().asked).toBeGreaterThan(0);
  });

  it('a dialog open meanwhile: the panel opens once it closes (queued), still no dialog', () => {
    const d = dock('queued');
    openPip(d);
    expect(usePipUi.getState().open).toBe(false);
  });

  it('practising: the dialog, which only chooses and previews there (rc4 review 9)', () => {
    usePractice.setState({ on: true });
    const d = dock('applied');
    openPip(d);
    expect(d.request).not.toHaveBeenCalled();
    expect(usePipUi.getState().open).toBe(true);
  });

  it('no panel to open (the dock refuses it): the dialog, so the button is never dead', () => {
    openPip(dock('ignored'));
    expect(usePipUi.getState().open).toBe(true);
  });
});

describe('every way in opens the panel', () => {
  it('the top bar', () => {
    const at = header.indexOf('data-testid="open-pip"');
    const button = header.slice(header.lastIndexOf('<Button', at), header.indexOf('</Button>', at));
    expect(button).toMatch(/onClick=\{\(\) => \{\s*openPip\(\);\s*\}\}/u);
    expect(header).not.toContain('openPipDialog');
  });

  it('the bottom strip, unlit (lit, it still takes the box off, as every clear does)', () => {
    const opener = bar.slice(
      bar.indexOf('export function PipOpenerButton'),
      bar.indexOf('function LowerThirdsOpener'),
    );
    expect(opener).toMatch(/if \(takeOff\) void takeOffPip\(\);\s*else openPip\(\);/u);
    expect(opener).not.toContain('openPipDialog');
  });

  it('Tools › Picture in Picture…', () => {
    const open = tools.slice(tools.indexOf('export function openTool'), tools.indexOf("/** A tool's line"));
    expect(open).toMatch(/else if \(item === 'picture-in-picture'\) openPip\(\);/u);
  });
});

describe('LIVE’s line while a box is up', () => {
  const strip = live.slice(live.indexOf('export function PipLiveStrip'), live.indexOf('/** Its edge'));

  it('Pro Mode: Change…, in words, opens the panel (an icon-only gear opening the dialog before)', () => {
    const at = strip.indexOf('data-testid="live-pip-change"');
    const change = strip.slice(strip.lastIndexOf('<Button', at), strip.indexOf('</Button>', at));
    expect(change).toMatch(/onClick=\{\(\) => \{\s*openPip\(\);\s*\}\}/u);
    expect(change).toContain('Change…');
    expect(strip).toMatch(/\{pro \? \(\s*<Button/u);
  });

  it('Simple Mode keeps its gear, opening the dialog, as before', () => {
    const at = strip.indexOf('data-testid="live-pip-settings"');
    const gear = strip.slice(strip.lastIndexOf('<IconButton', at), strip.indexOf('/>', at));
    expect(gear).toContain('onClick={openPipDialog}');
    expect(gear).toContain('label="Picture in Picture settings"');
  });
});

describe('More choices… (the dialog)', () => {
  it('starts as the panel does, never on The slides by itself', () => {
    expect(dialog).not.toMatch(/\?\? 'slides'/u);
    expect(dialog).toMatch(/startKind\(\{ last, inputs: inputs\.length, media: media\.length \}\)/u);
    expect(dialog).toMatch(/useState<Kind \| null>\(\(\) => box\?\.source\.kind \?\? null\)/u);
  });

  it('remembers what it put in, so the panel starts on it next', () => {
    expect(dialog).toMatch(/usePipLast\.setState\(\{ kind: source\.kind \}\);\s*closePipDialog\(\);/u);
  });
});
