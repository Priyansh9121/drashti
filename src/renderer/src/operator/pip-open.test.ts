import { afterEach, describe, expect, it, vi } from 'vitest';
import { usePractice } from '../practice/practice-store';
import { openPip } from './pip-open';
import { usePipUi } from './pip-store';

/*
 * Where Picture in Picture opens (alpha.28 P8; the owner, 10 Dec 2026: "not on right side, only on top, i click and a
 * new window opens"): the top bar's Picture in Picture ↗, Tools › Picture in Picture… and LIVE's Change… open its own
 * window, never the panel beside LIVE or a dialog over everything (alpha.27's pipux10 opened the panel; the lead's
 * answer 3), in Simple Mode too since alpha.31 (its section under LIVE and that section's dialog are gone). The bottom
 * strip has no Picture in Picture since P7. The practice show has no box: there they open the
 * dialog, which chooses and previews only (rc4 review 9).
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
const opener = read(
  import.meta.glob<string>('./pip-open.ts', { query: '?raw', import: 'default', eager: true }),
);

afterEach(() => {
  usePractice.setState({ on: false });
  usePipUi.setState({ open: false, asked: 0 });
});

describe('openPip', () => {
  it('opens Picture in Picture’s own window, never the dialog, and asks the tool dock for nothing', () => {
    const open = vi.fn();
    openPip(open);
    expect(open).toHaveBeenCalledOnce();
    expect(open).toHaveBeenCalledWith('pip');
    expect(usePipUi.getState().open).toBe(false);
    expect(usePipUi.getState().asked).toBe(0);
    // The window as every tool window opens (tool-windows.ts openToolWindow): never the panel's tool dock.
    expect(opener).toMatch(/open: \(kind: 'pip'\) => unknown = openToolWindow/u);
    expect(opener).not.toContain('toolDockStore');
  });

  it('practising: the dialog, which only chooses and previews there (rc4 review 9); no window', () => {
    usePractice.setState({ on: true });
    const open = vi.fn();
    openPip(open);
    expect(open).not.toHaveBeenCalled();
    expect(usePipUi.getState().open).toBe(true);
  });
});

describe('every way in opens the window', () => {
  it('the top bar', () => {
    const at = header.indexOf('data-testid="open-pip"');
    const button = header.slice(header.lastIndexOf('<Button', at), header.indexOf('</Button>', at));
    expect(button).toMatch(/onClick=\{\(\) => \{\s*openPip\(\);\s*\}\}/u);
    expect(header).not.toContain('openPipDialog');
  });

  it('never the bottom strip (alpha.28 P7: the top bar only)', () => {
    expect(bar).not.toContain('openPip');
    expect(bar).not.toContain('PipOpener');
    expect(bar).not.toContain('bar-pip');
  });

  it('Tools › Picture in Picture…', () => {
    const open = tools.slice(tools.indexOf('export function openTool'), tools.indexOf("/** A tool's line"));
    expect(open).toMatch(/else if \(item === 'picture-in-picture'\) openPip\(\);/u);
  });
});

describe('LIVE’s line while a box is up', () => {
  const strip = live.slice(live.indexOf('export function PipLiveStrip'), live.indexOf('/** Its edge'));

  it('Change…, in words, opens the window in both modes, where the tool is (an icon-only gear opening the dialog before)', () => {
    const at = strip.indexOf('data-testid="live-pip-change"');
    const change = strip.slice(strip.lastIndexOf('<Button', at), strip.indexOf('</Button>', at));
    expect(change).toMatch(/onClick=\{\(\) => \{\s*openPip\(\);\s*\}\}/u);
    expect(change).toContain('Change…');
    // Not in Simple Mode without Picture in Picture chosen for it, as Swap (pip-take-off.test.ts draws each).
    expect(strip.slice(0, at)).toMatch(/\{!boxLocked && \(\s*<Button[^{}]*$/u);
    expect(live).not.toContain('openPipDialog');
  });
});

describe('Simple Mode', () => {
  const simple = Object.values(
    import.meta.glob<string>(['../simple/SimpleApp.tsx', '../simple/SimpleFeatureSections.tsx'], {
      query: '?raw',
      import: 'default',
      eager: true,
    }),
  ).join('\n');

  it('has the top bar’s button alone: no section under LIVE and no dialog', () => {
    expect(simple).toMatch(/pipHere && <TopPip|<TopPip/u);
    expect(simple).toContain("f.id === 'picture-in-picture') return null;");
    expect(simple).not.toContain('PipDialog');
    expect(tools).not.toContain('PictureInPictureSection');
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
