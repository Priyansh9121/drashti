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
