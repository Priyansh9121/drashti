import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * bh-upgrade (alpha.29 bug hunt): what the operator window remembers on this computer (ui/panels/persist.ts: column widths,
 * the playlists' share of the left column, folded panels and playlists, the studio's starred and recent templates,
 * Help on or off, the stage colours) is kept under these names in the window's own storage. alpha.28
 * (d516cc4d0a) used exactly the names below; a later Drashti that renames one quietly forgets what the owner set
 * there. So each must still be in the renderer's own code, spelt as alpha.28 spelt it.
 */

const RENDERER = join(__dirname, '..', '..', '..', 'src', 'renderer', 'src');

/** The prefix in front of each name (ui/panels/persist.ts), and each name as alpha.28's source wrote it. */
const ALPHA28_PREFIX = "const PREFIX = 'drashti.ui.';";
const ALPHA28_NAMES = [
  "'layout.left'",
  "'layout.right'",
  "'layout.playlists'",
  "'playlist.previewWidth'",
  '`playlist.layout.${key}`',
  "'playlist.folded'",
  "'panel.sabha-flow.open'",
  '`panel.${remember}.open`',
  '`group.${remember}.open`',
  "'lower-third-template-favourites'",
  "'lower-third-template-recent'",
  "'lower-third-studio-backdrop'",
  "'editor.inspectorKept'",
  "'editor.ribbonKept'",
  "'pip.panelHint'",
  "'help.on'",
  "'stage.colours'",
  "'youtube.privacy'",
];
/**
 * The panels that remember being folded (ui/panels/Panel.tsx, remember="…"), as alpha.28 named them; not picture-in-picture,
 * whose panel is gone (the owner, 11 Dec 2026: "only keep on top"; its code in alpha.31).
 */
const ALPHA28_PANELS = [
  'audio',
  'chat',
  'lower-thirds',
  'messages',
  'midi',
  'osc',
  'qr-code',
  'stage',
  'timers',
  'video-inputs',
];

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.(ts|tsx)$/u.test(entry.name) && !/\.test\.tsx?$/u.test(entry.name) ? [path] : [];
  });
}

describe('alpha.28 -> alpha.29: what the operator window remembers (bh-upgrade)', () => {
  const all = sources(RENDERER).map((file) => readFileSync(file, 'utf8'));
  const text = all.join('\n');

  it('reads the renderer’s own code', () => {
    expect(all.length).toBeGreaterThan(200);
  });

  it('keeps the storage prefix and every name alpha.28 remembered things under', () => {
    expect(text.includes(ALPHA28_PREFIX), 'P_EVIDENCE_V1 bh-upgrade persist-prefix-changed').toBe(true);
    const lost = ALPHA28_NAMES.filter((name) => !text.includes(name));
    expect(lost, `P_EVIDENCE_V1 bh-upgrade window-keys-lost ${JSON.stringify(lost)}`).toEqual([]);
  });

  it('keeps every folded panel’s name', () => {
    const lost = ALPHA28_PANELS.filter((name) => !text.includes(`remember="${name}"`));
    expect(lost, `P_EVIDENCE_V1 bh-upgrade panel-names-lost ${JSON.stringify(lost)}`).toEqual([]);
  });
});
