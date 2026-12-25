import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LIVE_SECTION, Panel, PanelGroup, PANEL_HEADING } from '../ui/panels/Panel';
import { trackRowClass } from '../music/track-row';
import { ToolDock } from './tools/ToolDock';
import type { ToolId } from './tools/tool-dock-state';
import { createToolDockStore } from './tools/tool-dock-store';
import { TOOL_ROW } from './tools/tool-row';

/*
 * The alpha.28 UI pass, package P5 (the tools under LIVE; reports/ui29/audit/tools.md). What each item changes in the
 * tools' markup, before any Layout's CSS draws it (tools/layout-tools.css):
 * - TL1: the open tool's panel no longer says its name twice. Its button in the grid says "Audio" with the gold bar; in
 *   the drawer the panel's own header is an action strip: its fold button stays (Panel.tsx's admitted-root check needs it
 *   mounted, and the specs press it), drawn as its chevron alone, named by its aria-label alone.
 * - TL3: Panel's and PanelGroup's headings are one class, and every section title carries data-section-title, the hook a
 *   Layout styles (never h3.uppercase: the tools' headings are h2).
 * - TL5 and O4: rows in the tools answer the pointer.
 * - X1, X2, TL4, TL6–TL13: as each test says. The shared parts (ui/lists/cards.ts, ui/buttons/Toggle.tsx's X7) are P6's, tested
 *   there (tests/rules/look/top-bar-and-tools/dialog-parts.test.ts, ui/buttons/choice.test.ts); here, that the tools use them.
 */

const VOID = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'source',
  'wbr',
]);

/** The whole element (its opening tag to its closing tag) whose opening tag holds `marker`. */
function element(html: string, marker: string): string {
  const at = html.indexOf(marker);
  if (at < 0) return '';
  const start = html.lastIndexOf('<', at);
  const tags = /<(\/?)([a-zA-Z][\w-]*)[^>]*?(\/?)>/gu;
  tags.lastIndex = start;
  let depth = 0;
  for (let m = tags.exec(html); m; m = tags.exec(html)) {
    const name = (m[2] ?? '').toLowerCase();
    if (m[1] === '/') depth--;
    else if (m[3] !== '/' && !VOID.has(name)) depth++;
    if (depth === 0) return html.slice(start, m.index + m[0].length);
  }
  return '';
}

/** The opening tag of the element whose opening tag holds `marker`. */
function openingTag(html: string, marker: string): string {
  const at = html.indexOf(marker);
  if (at < 0) return '';
  const start = html.lastIndexOf('<', at);
  return html.slice(start, html.indexOf('>', at) + 1);
}

/** The class attribute's words of the element whose opening tag holds `marker`. */
function classesOf(html: string, marker: string): string[] {
  return (/class="([^"]*)"/u.exec(openingTag(html, marker))?.[1] ?? '').split(/\s+/u).filter(Boolean);
}

const ACTION = createElement('button', { type: 'button', 'data-testid': 'strip-action' }, 'New timer');

/** A tool's real panel (Timers-like) or group (Audio-like), opened in a dock, or drawn alone outside one. */
const timers = (badge?: string) =>
  createElement(Panel, {
    ...LIVE_SECTION,
    title: 'Timers',
    remember: 'timers',
    help: 'timers',
    actions: ACTION,
    badge,
    children: createElement('p', {}, 'body'),
  });
const audio = () =>
  createElement(PanelGroup, {
    title: 'Audio',
    remember: 'audio',
    help: 'audio',
    actions: ACTION,
    keep: LIVE_SECTION.keep,
    children: createElement('p', {}, 'body'),
  });

const inDock = (open: ToolId, tool: () => ReturnType<typeof createElement>) => {
  const controller = createToolDockStore();
  const detach = controller.attach({
    hasModal: () => false,
    afterModalFocusReturn: () => () => undefined,
    beforeChange: () => undefined,
  });
  controller.request(open, 'rail', true);
  const html = renderToStaticMarkup(
    createElement(ToolDock, {
      controller,
      modalBoundary: { hasModal: () => false, afterModalFocusReturn: () => () => undefined },
      renderTool: (id) => (id === open ? tool() : createElement('section', {}, id)),
    }),
  );
  detach();
  return html;
};

/** The tools' code as text (as ui/dialog-footers.test.ts reads it: no Node in a renderer's test). */
const sources = import.meta.glob<string>(['../**/*.tsx', '!../**/*.test.tsx'], {
  query: '?raw',
  import: 'default',
  eager: true,
});
const source = (path: string): string => {
  // Vite names this folder's own files ./X, the rest ../folder/X.
  const text = sources[path.startsWith('operator/') ? `./${path.slice('operator/'.length)}` : `../${path}`];
  if (text === undefined) throw new Error(`no source ${path}`);
  return text;
};

describe('TL1: in the drawer, a tool’s own header is an action strip, never its name a second time', () => {
  for (const [kind, id, tool, name] of [
    ['a panel (Timers)', 'timers', () => timers(), 'Timers'],
    ['a group (Audio)', 'audio', audio, 'Audio'],
  ] as const) {
    it(`${kind}: its fold button stays, named and pressable, drawn as its chevron alone`, () => {
      const slot = element(inDock(id, tool), `data-tool-slot="${id}"`);
      const header = element(slot, 'data-tool-strip');
      expect(header, 'the header is the action strip').not.toBe('');
      const toggle = element(header, `data-testid="group-${id}-toggle"`);
      expect(toggle, 'its fold button is still mounted in its own header').not.toBe('');
      expect(openingTag(header, `data-testid="group-${id}-toggle"`)).toContain(`aria-label="${name}"`);
      expect(openingTag(header, `data-testid="group-${id}-toggle"`)).toContain('aria-expanded="true"');
      expect(toggle, 'its chevron').toContain('data-fold-chevron');
      // Its name is its aria-label alone (above): no words inside it, not even hidden ones, whose unseen line ran from
      // the chevron's middle across the ? and the actions beside it (GA28c's small-window :75).
      expect(element(toggle, `>${name}<`), 'no words of its own inside it').toBe('');
      expect(toggle, 'no hidden name inside it').not.toContain('sr-only');
      // The ? keeps its room at the strip's end (the actions join it once the drawer has prepared the panel, after a
      // static render: the e2e specs press them).
      expect(header).toContain('data-what-is-this-room');
    });

    it(`${kind}: drawn alone (outside the dock), its header is as before, its name shown`, () => {
      const html = renderToStaticMarkup(tool());
      expect(html).not.toContain('data-tool-strip');
      const toggle = element(html, `data-testid="group-${id}-toggle"`);
      expect(toggle).toContain(`>${name}<`);
      expect(classesOf(toggle, `>${name}<`)).not.toContain('sr-only');
    });
  }

  it('a badge beside the name stays seen in the strip (Chat’s new messages, PiP’s On)', () => {
    const slot = element(
      inDock('timers', () => timers('3 new')),
      'data-tool-slot="timers"',
    );
    const header = element(slot, 'data-tool-strip');
    const badge = element(header, '-badge"');
    expect(badge).toContain('3 new');
    expect(classesOf(header, '-badge"')).not.toContain('sr-only');
  });

  it('TL2: the strip never wraps its actions under a title (no flex-wrap, no basis-40)', () => {
    const header = openingTag(
      element(
        inDock('timers', () => timers()),
        'data-tool-slot="timers"',
      ),
      'data-tool-strip',
    );
    expect(header).not.toContain('flex-wrap');
    expect(
      element(
        inDock('timers', () => timers()),
        'data-tool-strip',
      ),
    ).not.toContain('basis-40');
  });
});

describe('TL2 on Windows: a short strip gives its actions’ room, never its fold button’s (rehearsal 2, operator-fit:293)', () => {
  // CI Windows' scrollbars take room (the drawer's own and LIVE's kept gutter, about 11 px each) beside a live column at
  // its least: Timers' strip was short, its heading (min-w-0) gave way, and the fold button ran under the ? (axe
  // target-size: 10.5 px of it left). The heading holds only the fold button, so it never gives way; the actions do.
  for (const [kind, id, tool] of [
    ['a panel (Timers)', 'timers', () => timers()],
    ['a group (Audio)', 'audio', audio],
  ] as const) {
    it(`${kind}: the strip's heading never shrinks below its fold button`, () => {
      const header = element(element(inDock(id, tool), `data-tool-slot="${id}"`), 'data-tool-strip');
      const heading = classesOf(header, '<h2');
      expect(heading).toContain('shrink-0');
      expect(heading).not.toContain('min-w-0');
    });
  }

  it('a panel’s actions in the strip give way instead: narrower than all of them, they go onto a second line', () => {
    // Only after the drawer has prepared the panel are the actions there (a static render has none), so its code.
    const panel = source('ui/panels/Panel.tsx');
    const actions = /const STRIP_ACTIONS =\s*'([^']*)'/u.exec(panel)?.[1]?.split(' ') ?? [];
    expect(actions).toEqual(expect.arrayContaining(['min-w-0', 'flex-wrap', 'justify-end']));
    expect(actions).not.toContain('shrink-0');
    expect(panel).toContain('strip ? STRIP_ACTIONS');
  });
});

describe('TL3 and X3: one heading for every section, with the hook a Layout styles', () => {
  it('Panel and PanelGroup draw their headings with the one class', () => {
    const panel = renderToStaticMarkup(timers());
    const group = renderToStaticMarkup(audio());
    const heading = (html: string) => classesOf(html, '<h2');
    for (const word of PANEL_HEADING.split(' ')) {
      expect(heading(panel)).toContain(word);
      expect(heading(group)).toContain(word);
    }
    expect(heading(group), 'Audio is no bigger or darker than the rest').not.toContain('text-xs');
    expect(heading(group)).not.toContain('text-fg');
  });

  it('every tool panel’s heading (h2, a small capitals label) carries data-section-title', () => {
    // SectionTitle's own hook is P0's one-word change (P0-contract.md §5), tested there.
    expect(openingTag(renderToStaticMarkup(timers()), '<h2')).toContain('data-section-title');
    expect(openingTag(renderToStaticMarkup(audio()), '<h2')).toContain('data-section-title');
  });

  it('their fold buttons answer the pointer alike (the words’ colour), never Audio’s accent alone', () => {
    const group = element(renderToStaticMarkup(audio()), 'data-testid="group-audio-toggle"');
    const panel = element(renderToStaticMarkup(timers()), 'data-testid="group-timers-toggle"');
    expect(classesOf(group, 'data-testid="group-audio-toggle"')).toContain('hover:text-fg');
    expect(classesOf(group, 'data-testid="group-audio-toggle"')).not.toContain('hover:text-accent');
    expect(classesOf(panel, 'data-testid="group-timers-toggle"')).toContain('hover:text-fg');
  });
});

describe('TL4: the open tool’s gold bar clears its button’s corners in every Layout', () => {
  it('is inset by the corner’s own radius, not a fixed 4 px', () => {
    const bar = classesOf(inDock('audio', audio), 'data-tool-open-bar');
    expect(bar).toContain('inset-x-[var(--radius-md)]');
    expect(bar).not.toContain('inset-x-1');
  });
});

describe('X2: the cards inside the tools are the one inset card, list card and tool row', () => {
  it('a tool row is its own small card on the look’s corner', () => {
    expect(TOOL_ROW).toMatch(/\brounded-md\b/u);
    expect(TOOL_ROW).toContain('border-line');
  });

  it('the tools use them: messages, timers, chat people (rows); the countdown (inset); MIDI’s mappings (list)', () => {
    expect(source('operator/messages/MessagesPanel.tsx')).toContain('TOOL_ROW');
    expect(source('operator/timers/TimersPanel.tsx')).toContain('TOOL_ROW');
    expect(source('operator/timers/TimersPanel.tsx')).toContain('{...insetCard(');
    expect(source('chat/ChatSection.tsx')).toContain('TOOL_ROW');
    expect(source('midi/MidiDialog.tsx')).toContain('{...listCard(');
  });
});

describe('O4 and TL5: rows in the tools answer the pointer', () => {
  /*
   * A row with no show control in it is a d-row (P0's contract §3: the pointed-at fill, lit edge and rail, the chosen
   * rail). A row holding one (a message's Show, a timer's Start) is never set moving (nothing holding a show control
   * moves), so it is a data-tool-row: its Layout draws its pointed-at state in colour alone, at once
   * (tools/layout-tools.css). Lower Thirds' rows are ListRow's rowClass, a d-row from P0.
   */
  it('rows holding a show control are data-tool-rows, never d-rows', () => {
    for (const path of ['operator/messages/MessagesPanel.tsx', 'operator/timers/TimersPanel.tsx']) {
      expect(source(path), path).toContain('data-tool-row');
      expect(source(path), path).not.toMatch(/\bd-row\b/u);
    }
  });
  it('rows with none are d-rows: chat people, MIDI mappings, audio tracks', () => {
    expect(source('chat/ChatSection.tsx')).toMatch(/\bd-row\b/u);
    expect(source('midi/MidiDialog.tsx')).toMatch(/\bd-row\b/u);
    expect(trackRowClass({ found: false, marked: false }).split(' ')).toContain('d-row');
  });

  it('TL5: a track at rest lights its edge under the pointer; found and marked keep theirs', () => {
    const rest = trackRowClass({ found: false, marked: false }).split(' ');
    expect(rest).toContain('hover:border-field');
    expect(rest).toContain('transition-colors');
    for (const state of [
      { found: true, marked: false },
      { found: false, marked: true },
    ])
      expect(trackRowClass(state).split(' ')).not.toContain('hover:border-field');
  });

  it('new pointed-at fills are the Layout’s (--d-hover), never panel-2 or panel-3 (White’s are its panel)', () => {
    const strip = element(
      element(inDock('audio', audio), 'data-tool-strip'),
      'data-testid="group-audio-toggle"',
    );
    expect(classesOf(strip, 'data-testid="group-audio-toggle"')).toContain('hover:bg-(--d-hover)');
    expect(source('operator/start/SetupTools.tsx')).not.toMatch(/hover:bg-panel-[23]/u);
  });
});

describe('TL7 and O3: the launcher card answers as a secondary button', () => {
  it('carries data-variant="secondary" (P0’s Sutra hover and press)', () => {
    expect(source('operator/start/SetupTools.tsx')).toContain(
      "import { ToolLine } from '../../ui/panels/ToolLauncherLine';",
    );
    expect(source('ui/panels/ToolLauncherLine.tsx')).toContain('data-variant="secondary"');
  });
});

describe('X1: no bare `rounded` (a fixed 4 px that ignores the look) in the tools', () => {
  const BARE = /(^|["'`\s{])rounded(["'`\s}]|$)/mu;
  for (const path of [
    'chat/ChatList.tsx',
    'chat/ChatPop.tsx',
    'chat/ChatSection.tsx',
    'operator/tools/StageControls.tsx',
    'operator/messages/MessagesPanel.tsx',
    'operator/timers/TimersPanel.tsx',
    'operator/start/SetupTools.tsx',
    'operator/tools/ToolDock.tsx',
    'operator/tools/ToolRail.tsx',
    'operator/messages/MessageLook.tsx',
    'music/MusicPanel.tsx',
    'lower-thirds/LowerThirdsPanel.tsx',
    'midi/MidiDialog.tsx',
    'osc/OscControl.tsx',
    'ui/panels/Panel.tsx',
  ])
    it(path, () => {
      const lines = source(path)
        .split('\n')
        .filter((line) => !/^\s*(\/\/|\*|\/\*)/u.test(line) && BARE.test(line));
      expect(lines).toEqual([]);
    });
});

describe('TL6: the tools’ empty states are one pattern, with the way to fill them', () => {
  it('Lower Thirds: an EmptyState with no second New… (the strip’s is the way in: focus-keeper :410), its line said only while there is none', () => {
    const lt = source('lower-thirds/LowerThirdsPanel.tsx');
    const empty = lt.slice(lt.indexOf('<EmptyState'), lt.indexOf('</EmptyState>'));
    expect(empty).not.toBe('');
    expect(empty).not.toContain('New…');
    const line = 'A lower third shows a name, a title or a place across the bottom of the picture.';
    expect(empty).toContain(line);
    expect(lt.split(line).length - 1, 'said once, in the empty state alone').toBe(1);
    expect(lt).not.toContain('<strong>New…</strong>');
  });
  it('Audio: Create playlist is the one strong way in, the other two ghost', () => {
    const music = source('music/MusicPanel.tsx');
    const empty = music.slice(
      music.lastIndexOf('<EmptyState', music.indexOf('data-testid="music-empty"')),
      music.indexOf('</EmptyState>', music.indexOf('data-testid="music-empty"')),
    );
    expect(empty).toContain('<EmptyState');
    expect(empty).toMatch(/variant="strong"[^>]*icon=\{ListPlus\}|icon=\{ListPlus\}[^>]*variant="strong"/su);
    expect((empty.match(/variant="ghost"/gu) ?? []).length).toBe(2);
    // Where one row is too short for the three, those two go under it together: From a Link… never alone (alpha.31).
    const both =
      /Create playlist\s*<\/Button>\s*<div className="flex flex-wrap[^"]*">([\s\S]*?)<\/div>/u.exec(empty);
    expect((both?.[1]?.match(/variant="ghost"/gu) ?? []).length).toBe(2);
  });
  it('Simple Mode’s Video inputs with none: an EmptyState, not a bare line', () => {
    const setup = source('operator/start/SetupTools.tsx');
    const none = setup.slice(
      setup.indexOf('function VideoInputsOperate'),
      setup.indexOf('export function VideoInputsSection'),
    );
    expect(none).toContain('<EmptyState');
  });
});

describe('TL7: a launcher-only tool is one card, the whole of it the button', () => {
  it('ToolLine draws one button holding its icon tile, its name and its line (the testid and description kept)', () => {
    const line = source('ui/panels/ToolLauncherLine.tsx');
    expect(source('operator/start/SetupTools.tsx')).toContain(
      "import { ToolLine } from '../../ui/panels/ToolLauncherLine';",
    );
    expect(line).toContain("const Host = warm ? 'span' : 'button'");
    expect(line).toContain("type={warm ? undefined : 'button'}");
    expect(line).toContain('data-tool-launcher');
    expect(line).toContain('data-testid={warm ? undefined : testId}');
    expect(line).toContain('aria-describedby={lineId}');
    expect(line).toContain('aria-label={label}');
    expect(line).not.toContain('<Button');
  });
});

describe('TL8–TL13', () => {
  it('TL8: Stage screen’s nine blocks sit under three section titles; its shown row’s edge is solid', () => {
    const stage = source('operator/tools/StageControls.tsx');
    for (const title of ['Preview and layout', 'Message', 'Timers'])
      expect(stage).toContain(`<SectionTitle>${title}</SectionTitle>`);
    expect(stage).not.toContain('border-warning/60');
  });
  it('TL9: a person without a name is never drawn in italic (Gujarati and Hindi names)', () => {
    const code = source('chat/ChatSection.tsx')
      .split('\n')
      .filter((line) => !/^\s*(\/\/|\*|\/\*)/u.test(line));
    expect(code.filter((line) => /\bitalic\b/u.test(line))).toEqual([]);
  });
  it('TL10: my chat messages’ edge is the solid accent, never a see-through one', () => {
    expect(source('chat/ChatList.tsx')).not.toContain('border-accent/60');
  });
  it('TL11: the MIDI row that is listening is tinted, colour only (the others answer the pointer as d-rows)', () => {
    expect(source('midi/MidiDialog.tsx')).toMatch(/learning\s*\?\s*'bg-warning-bg'\s*:\s*'d-row'/u);
  });
  it('TL12: OSC loads with the shared Loading, and its Save and Turn off sit in the dialog’s footer', () => {
    const osc = source('osc/OscControl.tsx');
    expect(osc).toContain('<Loading immediate label="Loading OSC settings…" />');
    expect(osc).not.toContain('<p role="status">Loading OSC settings…</p>');
    expect(osc).toMatch(/footer=\{[\s\S]*data-testid="osc-save"/u);
  });
  it('TL13: the message’s place drag shows a grabbing hand while held', () => {
    expect(source('operator/messages/MessageLook.tsx')).toContain('cursor-grab active:cursor-grabbing');
  });
});

describe('a panel’s heading in the appearance’s heading colour (GA28, appearance-decoration.spec.ts)', () => {
  it('every panel’s own heading (a panel’s, a nested one’s, a group’s) carries its own hook beside the section title’s', () => {
    const panel = source('ui/panels/Panel.tsx');
    expect(panel.match(/data-section-title="" {0,1}\n?\s*data-panel-heading=""/gu)?.length).toBe(3);
    // How Saral draws it: tests/rules/look/top-bar-and-tools/panel-heading-colour.test.ts (a renderer's test reads no stylesheet).
  });
});
