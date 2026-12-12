import { createElement } from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { INSET_CARD, LIST_CARD, TOOL_ROW } from '../ui/cards';
import { LIVE_SECTION, Panel, PanelGroup, PANEL_HEADING, SectionTitle } from '../ui/Panel';
import { Toggle } from '../ui/Toggle';
import { trackRowClass } from '../music/track-row';
import { ToolDock } from './ToolDock';
import type { ToolId } from './tool-dock-state';
import { createToolDockStore } from './tool-dock-store';

/*
 * The alpha.28 UI pass, package P5 (the tools under LIVE; reports/ui29/audit/tools.md). What each item changes in the
 * tools' markup, before any Layout's CSS draws it (operator/tools-layout.css):
 * - TL1: the open tool's panel no longer says its name twice. Its button in the grid says "Audio" with the gold bar; in
 *   the drawer the panel's own header is an action strip: its fold button stays (Panel.tsx's admitted-root check needs it
 *   mounted, and the specs press it), drawn as its chevron alone, the name kept for a screen reader.
 * - TL3: Panel's and PanelGroup's headings are one class, and every section title carries data-section-title, the hook a
 *   Layout styles (never h3.uppercase: the tools' headings are h2).
 * - TL5 and O4: rows in the tools answer the pointer.
 * - X1, X2, X7, TL4, TL6–TL13: as each test says.
 */

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'wbr']);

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
  createElement(
    Panel,
    { ...LIVE_SECTION, title: 'Timers', remember: 'timers', help: 'timers', actions: ACTION, badge },
    createElement('p', {}, 'body'),
  );
const audio = () =>
  createElement(
    PanelGroup,
    { title: 'Audio', remember: 'audio', help: 'audio', actions: ACTION, keep: LIVE_SECTION.keep },
    createElement('p', {}, 'body'),
  );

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

const SRC = join(__dirname, '..');
const source = (path: string) => readFileSync(join(SRC, path), 'utf8');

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
      // Its name is there for a screen reader only: not drawn a second time under the button that says it.
      const words = element(toggle, `>${name}<`);
      expect(words, 'its name inside it').not.toBe('');
      expect(classesOf(toggle, `>${name}<`)).toContain('sr-only');
      // The actions and the ? stay, at the strip's end.
      expect(header).toContain('data-testid="strip-action"');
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
    const header = openingTag(element(inDock('timers', () => timers()), 'data-tool-slot="timers"'), 'data-tool-strip');
    expect(header).not.toContain('flex-wrap');
    expect(element(inDock('timers', () => timers()), 'data-tool-strip')).not.toContain('basis-40');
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

  it('every section title carries data-section-title', () => {
    expect(openingTag(renderToStaticMarkup(timers()), '<h2')).toContain('data-section-title');
    expect(openingTag(renderToStaticMarkup(audio()), '<h2')).toContain('data-section-title');
    expect(renderToStaticMarkup(createElement(SectionTitle, {}, 'Message'))).toContain('data-section-title');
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

describe('X2: the cards inside tools and dialogs are one idea, drawn once', () => {
  it('names an inset card, a list card and a tool row, each on the look’s radius tokens', () => {
    expect(INSET_CARD).toMatch(/\brounded-lg\b/u);
    expect(INSET_CARD).toContain('border-line');
    expect(INSET_CARD).toContain('bg-panel-2');
    expect(LIST_CARD).toContain('divide-y');
    expect(LIST_CARD).toMatch(/\brounded-lg\b/u);
    expect(TOOL_ROW).toMatch(/\brounded-md\b/u);
  });

  it('the tools use them: messages, timers, chat people (rows); the countdown (inset); MIDI’s mappings (list)', () => {
    expect(source('operator/MessagesPanel.tsx')).toContain('TOOL_ROW');
    expect(source('operator/TimersPanel.tsx')).toContain('TOOL_ROW');
    expect(source('operator/TimersPanel.tsx')).toContain('INSET_CARD');
    expect(source('chat/ChatSection.tsx')).toContain('TOOL_ROW');
    expect(source('midi/MidiDialog.tsx')).toContain('LIST_CARD');
  });
});

describe('O4 and TL5: rows in the tools answer the pointer', () => {
  it('a tool row is marked for its Layout’s hover (data-tool-row), in every tool that lists things', () => {
    for (const path of [
      'operator/MessagesPanel.tsx',
      'operator/TimersPanel.tsx',
      'chat/ChatSection.tsx',
      'lower-thirds/LowerThirdsPanel.tsx',
      'midi/MidiDialog.tsx',
      'music/MusicPanel.tsx',
    ])
      expect(source(path), path).toContain('data-tool-row');
  });

  it('TL5: a track at rest lights its edge and ground under the pointer; found and marked keep theirs', () => {
    const rest = trackRowClass({ found: false, marked: false }).split(' ');
    expect(rest).toContain('hover:border-field');
    expect(rest).toContain('hover:bg-panel-3');
    expect(rest).toContain('transition-colors');
    for (const state of [
      { found: true, marked: false },
      { found: false, marked: true },
    ])
      expect(trackRowClass(state).split(' ')).not.toContain('hover:bg-panel-3');
  });
});

describe('X7: a switch answers the pointer before it flips', () => {
  const html = (checked: boolean) =>
    renderToStaticMarkup(createElement(Toggle, { checked, onChange: () => undefined, label: 'OSC on' }));
  it('its track lights its edge under the pointer, off and on', () => {
    expect(classesOf(html(false), 'data-toggle-track')).toContain('group-hover:border-muted');
    expect(classesOf(html(true), 'data-toggle-track')).toContain('group-hover:border-primary-edge');
    expect(classesOf(html(false), 'role="switch"')).toContain('group');
  });
  it('its knob takes the pressed shade while held; nothing moves but its own travel', () => {
    const knob = classesOf(html(false), 'data-toggle-knob');
    expect(knob.some((c) => c.startsWith('group-active:'))).toBe(true);
    expect(knob.filter((c) => /translate|scale/u.test(c) && c.includes(':'))).toEqual([]);
  });
});

describe('X1: no bare `rounded` (a fixed 4 px that ignores the look) in the tools', () => {
  const BARE = /(^|["'`\s{])rounded(["'`\s}]|$)/mu;
  for (const path of [
    'chat/ChatList.tsx',
    'chat/ChatPop.tsx',
    'chat/ChatSection.tsx',
    'operator/StageControls.tsx',
    'operator/MessagesPanel.tsx',
    'operator/TimersPanel.tsx',
    'operator/SetupTools.tsx',
    'operator/ToolDock.tsx',
    'operator/ToolRail.tsx',
    'operator/MessageLook.tsx',
    'music/MusicPanel.tsx',
    'lower-thirds/LowerThirdsPanel.tsx',
    'midi/MidiDialog.tsx',
    'osc/OscControl.tsx',
    'ui/Panel.tsx',
    'ui/Toggle.tsx',
  ])
    it(path, () => {
      const lines = source(path)
        .split('\n')
        .filter((line) => !/^\s*(\/\/|\*|\/\*)/u.test(line) && BARE.test(line));
      expect(lines).toEqual([]);
    });
});

describe('TL6: the tools’ empty states are one pattern, with the way to fill them', () => {
  it('Lower Thirds: an EmptyState whose action is New…, its always-on line gone into its ?', () => {
    const lt = source('lower-thirds/LowerThirdsPanel.tsx');
    expect(lt).toContain('<EmptyState');
    expect(lt).not.toContain('A lower third shows a name, a title or a place across the bottom of the picture.');
    expect(lt).not.toContain('<strong>New…</strong>');
  });
  it('Audio: Create playlist is the one strong way in, the other two ghost', () => {
    const music = source('music/MusicPanel.tsx');
    const empty = music.slice(music.indexOf('data-testid="music-empty"'), music.indexOf('</AudioDrop>'));
    expect(empty).toContain('<EmptyState');
    expect(empty).toMatch(/variant="strong"[^>]*icon=\{ListPlus\}|icon=\{ListPlus\}[^>]*variant="strong"/su);
    expect((empty.match(/variant="ghost"/gu) ?? []).length).toBe(2);
  });
  it('Simple Mode’s Video inputs with none: an EmptyState, not a bare line', () => {
    const setup = source('operator/SetupTools.tsx');
    const none = setup.slice(setup.indexOf('function VideoInputsOperate'), setup.indexOf('export function VideoInputsSection'));
    expect(none).toContain('<EmptyState');
  });
});

describe('TL7: a launcher-only tool is one card, the whole of it the button', () => {
  it('ToolLine draws one button holding its icon tile, its name and its line (the testid and description kept)', () => {
    const setup = source('operator/SetupTools.tsx');
    const line = setup.slice(setup.indexOf('function ToolLine'), setup.indexOf('function SetupToolLine'));
    expect(line).toContain('data-tool-launcher');
    expect(line).toContain('data-testid={testId}');
    expect(line).toContain('aria-describedby={lineId}');
    expect(line).toContain('aria-label={label}');
    expect(line).not.toContain('<Button');
  });
});

describe('TL8–TL13', () => {
  it('TL8: Stage screen’s nine blocks sit under three section titles; its shown row’s edge is solid', () => {
    const stage = source('operator/StageControls.tsx');
    for (const title of ['Preview and layout', 'Message', 'Timers'])
      expect(stage).toContain(`<SectionTitle>${title}</SectionTitle>`);
    expect(stage).not.toContain('border-warning/60');
  });
  it('TL9: a person without a name is never drawn in italic (Gujarati and Hindi names)', () => {
    expect(source('chat/ChatSection.tsx')).not.toMatch(/\bitalic\b/u);
  });
  it('TL10: my chat messages’ edge is the solid accent, never a see-through one', () => {
    expect(source('chat/ChatList.tsx')).not.toContain('border-accent/60');
  });
  it('TL11: the MIDI row that is listening is tinted, colour only', () => {
    expect(source('midi/MidiDialog.tsx')).toMatch(/learning\s*&&\s*'bg-warning-bg'/u);
  });
  it('TL12: OSC loads with the shared Loading, and its Save and Turn off sit in the dialog’s footer', () => {
    const osc = source('osc/OscControl.tsx');
    expect(osc).toContain('<Loading immediate label="Loading OSC settings…" />');
    expect(osc).not.toContain('<p role="status">Loading OSC settings…</p>');
    expect(osc).toMatch(/footer=\{[\s\S]*data-testid="osc-save"/u);
  });
  it('TL13: the message’s place drag shows a grabbing hand while held', () => {
    expect(source('operator/MessageLook.tsx')).toContain('cursor-grab active:cursor-grabbing');
  });
});
