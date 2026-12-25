import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GUIDES, passagesHolding } from '../../../src/shared/help/guides';
import type { OperatorAction } from '../../../src/shared/controls/keymap';
import { shortcutText } from '../../../src/shared/controls/keymap';
import { parseMarkdown, passagesOf } from '../../../src/shared/words/markdown';
import type { PanelHelpId } from '../../../src/shared/help/panel-help';
import { PANEL_HELP } from '../../../src/shared/help/panel-help';

/*
 * "What is this?" on each operator panel (Session 25): every panel has its two or three sentences, each
 * follows one passage of a guide shipped with Drashti (Read more opened it, Sessions 31–36, until x37's Open the manual), and
 * every text is used by a panel. A key a card names is the keymap's (Session 50).
 */

/**
 * The cards that name a key, and whose key it is (Session 50: F5 and F6, and F7 and F8, changed places to the
 * keys the operators already press). Every other card names none.
 */
const KEY_NAMED: Partial<Record<PanelHelpId, OperatorAction>> = {
  // Session 55: Oops beside Next and Back.
  nextback: 'oops',
  audio: 'clearAudio',
};

const app = join(__dirname, '..', '..', '..');
const renderer = join(app, 'src', 'renderer', 'src');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === 'gallery' ? [] : files(path);
    return name.endsWith('.tsx') && !name.endsWith('.test.tsx') ? [path] : [];
  });
}

/** Each `<Panel …>` opening tag in a file that uses the shared Panel. */
function panelTags(source: string): string[] {
  if (!/import \{[^}]*\bPanel\b[^}]*\} from '[./]*ui\/panels\/Panel'/u.test(source)) return [];
  const tags: string[] = [];
  for (const start of [...source.matchAll(/<Panel\s/gu)].map((m) => m.index)) {
    let depth = 0;
    let end = start;
    for (; end < source.length; end++) {
      const c = source[end];
      if (c === '{') depth++;
      else if (c === '}') depth--;
      else if (c === '>' && depth === 0) break;
    }
    tags.push(source.slice(start, end + 1));
  }
  return tags;
}

describe('"What is this?" on the operator panels', () => {
  const passages = Object.fromEntries(
    GUIDES.map((g) => [g.id, passagesOf(parseMarkdown(readFileSync(join(app, 'docs', g.file), 'utf8')))]),
  );
  const sources = files(renderer).map((path) => ({ path, text: readFileSync(path, 'utf8') }));

  it('every panel has its words', () => {
    const without = sources.flatMap(({ path, text }) =>
      panelTags(text)
        .filter((tag) => !/\bhelp="[a-z]+"/u.test(tag))
        .map(
          (tag) => `${relative(renderer, path)}: ${/title="([^"]+)"/u.exec(tag)?.[1] ?? tag.slice(0, 40)}`,
        ),
    );
    expect(without).toEqual([]);
    // The Arti's and the Macros' panels left, and Lower Thirds came in Macros' place (Session 44); Props, Looks,
    // Masks and the Idle rotation went, and Music's own heading in Audio (Session 55).
    expect(sources.reduce((n, s) => n + panelTags(s.text).length, 0)).toBeGreaterThanOrEqual(4);
  });

  it('two or three plain sentences each, following exactly one passage of a shipped guide', () => {
    for (const [id, help] of Object.entries(PANEL_HELP)) {
      // A sentence ends in a full stop, or on a menu name's "…" with none after it (the owner, 10 Dec 2026).
      const sentences = help.text.split(/(?<=[.:;])\s+(?=[A-Z“])/u).filter((s) => /[.…]$/u.test(s.trim()));
      expect(sentences.length, `${id}: ${help.text}`).toBeGreaterThanOrEqual(2);
      expect(sentences.length, `${id}: ${help.text}`).toBeLessThanOrEqual(3);
      const found = passagesHolding(passages[help.doc] ?? [], help.guide);
      expect(found.length, `${id}'s passage in the ${help.doc} guide: ${help.guide}`).toBe(1);
      expect(found[0]?.heading, `${id} opens a passage, not a heading`).toBe(false);
    }
  });

  it('names a key as the keymap has it: its action’s, on the cards that name one, and none on the others (Session 50)', () => {
    for (const [id, help] of Object.entries(PANEL_HELP)) {
      const action = KEY_NAMED[id as PanelHelpId];
      // F-keys are written the same on the Mac and on Windows.
      expect(help.text.match(/\bF\d{1,2}\b/gu) ?? [], `${id}: ${help.text}`).toEqual(
        action ? [shortcutText(action, 'darwin')] : [],
      );
    }
  });

  it('has a ? where the guides were asked for: the open playlist, the show controls, Next and Back, Stream and Phones (their panels’ headers since alpha.27, the header’s until then), and the Audio group (the status bar’s went with the bar in alpha.28.1)', () => {
    expect(Object.keys(PANEL_HELP)).toEqual(
      expect.arrayContaining(['playlist', 'controls', 'nextback', 'stream', 'phones', 'audio']),
    );
    expect(Object.keys(PANEL_HELP)).not.toContain('statusbar');
  });

  it('has a ? of its own for each tool’s section under LIVE, and none for More tools, which went (alpha.22)', () => {
    expect(Object.keys(PANEL_HELP)).toEqual(
      expect.arrayContaining(['lowerthirds', 'videoinputs', 'pip', 'qrcode', 'midi', 'osc']),
    );
    expect(Object.keys(PANEL_HELP)).not.toContain('tools');
    // Show a Window and Show a Stream Link (removed after alpha.25, the owner's items 4 and 5) have none any more.
    expect(Object.keys(PANEL_HELP)).not.toContain('showwindow');
    expect(Object.keys(PANEL_HELP)).not.toContain('streamlink');
    for (const [id, help] of Object.entries(PANEL_HELP)) {
      expect(`${help.title} ${help.feature} ${help.text}`, id).not.toMatch(/more tools/iu);
    }
  });

  it('every text is used by a panel or a column heading', () => {
    const used = new Set(
      sources.flatMap(({ text }) =>
        // A panel dialog's ? (DialogAsk, alpha.27: Stream's and Phones' left the top bar for their panels) too, and
        // Picture in Picture's own window's (PipAsk: the only place it has, alpha.31).
        [
          ...text.matchAll(
            /\bhelp="([a-z]+)"|useWhatIsThis\('([a-z]+)'[,)]|<DialogAsk topic="([a-z]+)"|PANEL_HELP\.([a-z]+)/gu,
          ),
        ].map((m) => m[1] ?? m[2] ?? m[3] ?? m[4]),
      ),
    );
    expect(Object.keys(PANEL_HELP).filter((id) => !used.has(id))).toEqual([]);
  });
});
