import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { canonicalAudioFacts, TONE_MARK } from './ToolDockStatus';
import { ToolRail } from './ToolRail';
import { initialEngineState } from '../../../shared/engine/state';
import { BUILT_IN } from '../../../shared/appearance/appearances';
import { contrastRatio } from '../../../shared/contrast';
import { TOOL_BY_ID } from './live-tools';
import { TOOL_IDS, type ToolId } from './tool-dock-state';
import type { ToolDockStatus, ToolDockStatusFacts } from './tool-dock-status';
import { emptyToolDockFacts, projectToolStatuses, statusWords } from './tool-dock-status';

/*
 * Canonical running facts only: the production wiring remains a separate claim. These tests do not start a tool,
 * read a store, mark Chat seen, or certify native output. Names, URLs and private content never enter this API.
 */

type Configure = (facts: ToolDockStatusFacts) => void;

function readyFacts(): ToolDockStatusFacts {
  const facts = emptyToolDockFacts();
  facts.engineAvailable = true;
  return facts;
}

function onlyStatus(configure: Configure): ToolDockStatus {
  const facts = readyFacts();
  configure(facts);
  const statuses = projectToolStatuses(facts);
  expect(statuses).toHaveLength(1);
  const status = statuses[0];
  if (!status) throw new Error('Expected the configured tool status');
  return status;
}

function allRunningFacts(): ToolDockStatusFacts {
  const facts = readyFacts();
  Object.assign(facts.audio, { present: true, music: true });
  facts.stageMessageShown = true;
  facts.messageCount = 2;
  Object.assign(facts.chat, { available: true, unreadCount: 130 });
  facts.timers.runningCount = 2;
  facts.lowerThirdShown = true;
  facts.input.onAudience = true;
  facts.pipShown = true;
  Object.assign(facts.midi, { access: 'on', configured: true, connected: true });
  Object.assign(facts.osc, { available: true, enabled: true, state: 'listening' });
  return facts;
}

function freeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}

describe('tool status facts without content or commands', () => {
  it('starts without invented running or attention states and returns independent empty facts', () => {
    const first = emptyToolDockFacts();
    const second = emptyToolDockFacts();
    expect(projectToolStatuses(first)).toEqual([]);
    Object.assign(first.audio, { present: true, music: true });
    first.chat.unreadCount = 3;
    first.timers.runningCount = 2;
    expect(second.audio.present).toBe(false);
    expect(second.chat.unreadCount).toBe(0);
    expect(second.timers.runningCount).toBe(0);
    expect(projectToolStatuses(second)).toEqual([]);
  });

  it('keeps music, an ordinary sound, and a paused audio layer distinct', () => {
    const sound = onlyStatus((facts) => {
      facts.audio.present = true;
    });
    expect(sound).toMatchObject({ toolId: 'audio', tone: 'running', private: false });
    expect(sound.label).toMatch(/Audio.*playing/iu);
    expect(sound.label).not.toMatch(/music/iu);

    const music = onlyStatus((facts) => {
      Object.assign(facts.audio, { present: true, music: true });
    });
    expect(music.label).toMatch(/Audio.*music.*playing/iu);

    const paused = onlyStatus((facts) => {
      // The later canonical mapper must use pausedAtMs !== undefined: a pause at zero is still paused.
      Object.assign(facts.audio, { present: true, music: true, paused: true, over: true });
    });
    expect(paused).toMatchObject({ toolId: 'audio', tone: 'paused' });
    expect(paused.label).toMatch(/Audio.*music.*paused/iu);
  });

  it('does not label never-started or reset timers paused, and retains running plus paused counts', () => {
    const stopped = readyFacts();
    stopped.timers.stoppedCount = 3;
    expect(projectToolStatuses(stopped)).toEqual([]);

    const mixed = onlyStatus((facts) => {
      Object.assign(facts.timers, {
        runningCount: 2,
        stoppedCount: 3,
        stoppedCountingWithElapsedCount: 1,
      });
    });
    expect(mixed).toMatchObject({ toolId: 'timers', tone: 'running' });
    expect(mixed.label).toMatch(/Timers.*2.*running/iu);
    expect(mixed.label).toMatch(/1.*paused/iu);
    expect(mixed.label).not.toMatch(/3.*paused/iu);

    const paused = onlyStatus((facts) => {
      Object.assign(facts.timers, { stoppedCount: 1, stoppedCountingWithElapsedCount: 1 });
    });
    expect(paused).toMatchObject({ toolId: 'timers', tone: 'paused' });
    expect(paused.label).toMatch(/Timers.*1.*paused/iu);
  });

  it('keeps a stopped timer visible when shown as an audience overlay or alone through the legacy API', () => {
    for (const shown of ['audienceOverlayShown', 'timerAloneShown'] as const) {
      const status = onlyStatus((facts) => {
        facts.timers.stoppedCount = 1;
        facts.timers[shown] = true;
      });
      expect(status.toolId).toBe('timers');
      expect(status.label).toMatch(/Timers.*shown/iu);
      expect(status.label).not.toMatch(/1.*running/iu);
    }
  });

  it('does not turn an unavailable engine drawing snapshot into a positive output claim', () => {
    const facts = allRunningFacts();
    facts.engineAvailable = false;
    expect(projectToolStatuses(facts).map((status) => status.toolId)).toEqual(['chat', 'midi', 'osc']);
    // A refused camera, known without the engine, is still no running tool: no input is known to be on the audience,
    // so Video inputs says nothing here (its body says a refusal where an input is added or stops).
    facts.input.access = 'denied';
    expect(projectToolStatuses(facts).map((status) => status.toolId)).toEqual(['chat', 'midi', 'osc']);
  });

  it('retains a failed read or setup attention without accepting its private error message', () => {
    const facts = readyFacts();
    facts.chat.hasError = true;
    facts.midi.hasProblem = true;
    facts.osc.hasError = true;
    expect(projectToolStatuses(facts).map((status) => [status.toolId, status.tone, status.private])).toEqual([
      ['chat', 'attention', true],
      ['midi', 'attention', false],
      ['osc', 'attention', false],
    ]);
  });

  it('shows a retained input with stopped-picture attention without calling unknown permission a refusal', () => {
    const stopped = onlyStatus((facts) => {
      Object.assign(facts.input, { onAudience: true, stoppedCurrentInput: true, access: 'unknown' });
    });
    expect(stopped).toMatchObject({ toolId: 'video-inputs', tone: 'attention' });
    expect(stopped.label).toMatch(/Video inputs.*last picture.*held/iu);

    for (const access of ['unknown', 'not-determined', 'unread'] as const) {
      const facts = readyFacts();
      facts.input.access = access;
      expect(projectToolStatuses(facts)).toEqual([]);
    }
    for (const access of ['denied', 'restricted'] as const) {
      const status = onlyStatus((facts) => {
        Object.assign(facts.input, { onAudience: true, access });
      });
      expect(status).toMatchObject({ toolId: 'video-inputs', tone: 'attention' });
      expect(status.label).toMatch(/Video inputs.*(?:denied|restricted|permission)/iu);
    }
  });

  it('says nothing of a refused camera while no input is on the audience: nothing runs, so it is no running tool', () => {
    // The Windows CI runner refuses the camera to desktop apps (run 46808692068): its status button was then a Tab stop
    // in every window, though nothing ran. The Video inputs body says a refusal where an input is added or stops.
    for (const access of ['denied', 'restricted'] as const) {
      const facts = readyFacts();
      facts.input.access = access;
      expect(projectToolStatuses(facts), `camera ${access}, no input on the audience`).toEqual([]);
      const offline = emptyToolDockFacts();
      offline.input.access = access;
      expect(projectToolStatuses(offline), `camera ${access}, no engine yet`).toEqual([]);
    }
  });

  it('does not equate MIDI access with a configured, connected controller', () => {
    const granted = readyFacts();
    granted.midi.access = 'on';
    expect(projectToolStatuses(granted)).toEqual([]);

    const disconnected = onlyStatus((facts) => {
      Object.assign(facts.midi, { access: 'on', configured: true, connected: false });
    });
    expect(disconnected).toMatchObject({ toolId: 'midi', tone: 'attention' });
    expect(disconnected.label).toMatch(/MIDI controller.*(?:disconnected|not connected)/iu);

    const learning = onlyStatus((facts) => {
      Object.assign(facts.midi, { access: 'on', configured: true, connected: true, learning: true });
    });
    expect(learning).toMatchObject({ toolId: 'midi', tone: 'pending' });
    expect(learning.label).toMatch(/MIDI controller.*learning/iu);
  });

  it.each([
    ['asking', 'pending', /MIDI controller.*(?:asking|permission)/iu],
    ['refused', 'attention', /MIDI controller.*refused/iu],
    ['unsupported', 'attention', /MIDI controller.*(?:unsupported|not supported)/iu],
  ] as const)('retains MIDI access %s', (access, tone, words) => {
    const status = onlyStatus((facts) => {
      facts.midi.access = access;
    });
    expect(status).toMatchObject({ toolId: 'midi', tone });
    expect(status.label).toMatch(words);
  });

  it.each([
    ['off', 'attention', /OSC control.*(?:not listening|attention)/iu],
    ['starting', 'pending', /OSC control.*starting/iu],
    ['listening', 'running', /OSC control.*listening/iu],
    ['failed', 'attention', /OSC control.*(?:failed|could not listen)/iu],
  ] as const)('retains enabled OSC state %s', (state, tone, words) => {
    const status = onlyStatus((facts) => {
      Object.assign(facts.osc, { available: true, enabled: true, state });
    });
    expect(status).toMatchObject({ toolId: 'osc', tone });
    expect(status.label).toMatch(words);
  });

  it('keeps all simultaneous tool identities in the original order, with no invented QR activity', () => {
    const statuses = projectToolStatuses(allRunningFacts());
    expect(statuses.map((status) => status.toolId)).toEqual([
      'audio',
      'stage',
      'messages',
      'chat',
      'timers',
      'lower-thirds',
      'video-inputs',
      'picture-in-picture',
      'midi',
      'osc',
    ]);
    expect(statuses.find((status) => status.toolId === 'stage')?.label).toMatch(/Stage screen.*message/iu);
    expect(statuses.find((status) => status.toolId === 'messages')?.label).toMatch(/Messages.*2/iu);
    expect(statuses.find((status) => status.toolId === 'lower-thirds')?.label).toMatch(
      /Lower Thirds.*shown/iu,
    );
    expect(statuses.find((status) => status.toolId === 'picture-in-picture')?.label).toMatch(
      /Picture in Picture.*shown/iu,
    );
  });

  it('filters by explicit eligibility without reordering, duplicates, writes, or silently available tools', () => {
    const facts = freeze(allRunningFacts());
    const eligible = freeze(['chat', 'audio', 'chat', 'qr-code'] as const);
    expect(projectToolStatuses(facts, eligible).map((status) => status.toolId)).toEqual(['audio', 'chat']);
    expect(projectToolStatuses(facts, [])).toEqual([]);
    expect(eligible).toEqual(['chat', 'audio', 'chat', 'qr-code']);
    expect(facts.chat.unreadCount).toBe(130);
  });

  it('retains the exact unread count in words and masks the copied Chat indicator', () => {
    const status = onlyStatus((facts) => {
      Object.assign(facts.chat, { available: true, unreadCount: 130 });
    });
    expect(status).toMatchObject({ toolId: 'chat', tone: 'attention', badge: '99+', private: true });
    expect(status.label).toMatch(/Chat.*130.*new messages/iu);
    expect(
      projectToolStatuses(allRunningFacts())
        .filter((entry) => entry.private)
        .map((entry) => entry.toolId),
    ).toEqual(['chat']);
  });

  it('copies only approved status fields, never arbitrary private payloads, and leaves frozen facts untouched', () => {
    const sentinel = 'Placeholder private status sentinel';
    const facts = allRunningFacts();
    Object.assign(facts, { name: sentinel, url: sentinel, note: sentinel, qrCode: { running: true } });
    Object.assign(facts.chat, { text: sentinel, draft: sentinel, invite: sentinel });
    Object.assign(facts.midi, { deviceName: sentinel, mappings: [sentinel], last: sentinel });
    Object.assign(facts.input, { name: sentinel, device: sentinel, inputId: sentinel });
    const before = JSON.stringify(facts);
    freeze(facts);
    const statuses = projectToolStatuses(facts);
    expect(JSON.stringify(statuses)).not.toContain(sentinel);
    for (const status of statuses) {
      expect(
        Object.keys(status).every((key) => ['toolId', 'tone', 'label', 'badge', 'private'].includes(key)),
      ).toBe(true);
      expect(status.label.trim().length).toBeGreaterThan(0);
    }
    expect(JSON.stringify(facts)).toBe(before);
    expect(projectToolStatuses(facts)).toEqual(statuses);
  });
});

/*
 * alpha.28 (ui29 P4c, Direction A): each tool shows its own status in its button, in place of alpha.27's line of rooms
 * above the tools (its fixed rooms, "Nothing running" and the faint icons went with it). What the line's tests held
 * holds here of the buttons: every eligible tool keeps its one place whatever runs; a status never wraps or changes a
 * button's size; Chat's count is short and masked; nothing a pointer, Tab or a screen reader meets is added.
 */
const drawRail = (statuses: readonly ToolDockStatus[], eligible: readonly ToolId[] = TOOL_IDS) =>
  renderToStaticMarkup(
    createElement(ToolRail, {
      eligible,
      selected: null,
      statuses,
      roving: eligible[0] ?? 'audio',
      bodyId: (id: ToolId) => `body-${id}`,
      onFocusTool: () => undefined,
      onSelect: () => undefined,
      registerTrigger: () => undefined,
    }),
  );
/** Each tool's button, whole, by its testid. */
const buttonsOf = (html: string) =>
  new Map(
    [...html.matchAll(/<button[^>]*data-testid="tool-rail-([^"]+)"[^>]*>.*?<\/button>/gsu)].map(
      (m) => [m[1] as ToolId, m[0]] as const,
    ),
  );
const openTag = (html: string) => /^<button[^>]*>/u.exec(html)?.[0] ?? '';
/** A mark's own markup: its outer span, to the end of its words. */
const markOf = (html: string, id: ToolId) =>
  new RegExp(
    `<span[^>]*data-testid="tool-status-${id}"[^>]*>.*?data-tool-status-words=""[^>]*>[^<]*</span></span>`,
    'su',
  ).exec(
    // Rolling-number wrappers change paint, not the exact status words checked below.
    html.replace(/<span data-roll-number30=""[^>]*><span[^>]*>([^<]*)<\/span><\/span>/gu, '$1'),
  )?.[0] ?? '';

describe("each tool's status in its own button (alpha.28, ui29 P4c)", () => {
  const running = projectToolStatuses(allRunningFacts());

  it("shows the status's words without the tool's name beside them, the same words it says", () => {
    expect(running.map((status) => [status.toolId, statusWords(status)])).toEqual([
      ['audio', 'Music playing'],
      ['stage', 'Message shown'],
      ['messages', '2 messages shown'],
      ['chat', '130 new messages'],
      ['timers', '2 running'],
      ['lower-thirds', 'Shown'],
      ['video-inputs', 'On the audience'],
      ['picture-in-picture', 'Shown'],
      ['midi', 'Connected'],
      ['osc', 'Listening'],
    ]);
    // Every label is the tool's own name, then the words: so the words are its label, and nothing is lost.
    for (const status of running) {
      const words = statusWords(status);
      expect(status.label).toBe(
        `${TOOL_BY_ID[status.toolId].name}: ${words.charAt(0).toLowerCase()}${words.slice(1)}`,
      );
    }
  });

  it('keeps every eligible tool its one button, in order, whatever runs: nothing comes, goes or is added', () => {
    const idle = buttonsOf(drawRail([]));
    const busy = buttonsOf(drawRail(running));
    expect([...idle.keys()]).toEqual([...TOOL_IDS]);
    expect([...busy.keys()]).toEqual([...TOOL_IDS]);
    // The same button, its name the tool's, whatever runs: one control a tool, and no other.
    for (const id of TOOL_IDS) {
      expect(openTag(idle.get(id) ?? ''), id).toContain(`aria-label="${TOOL_BY_ID[id].name}"`);
      expect(openTag(busy.get(id) ?? ''), id).toContain(`aria-label="${TOOL_BY_ID[id].name}"`);
      expect((busy.get(id) ?? '').match(/<button\b/gu), id).toHaveLength(1);
    }
    expect(drawRail(running).match(/<button\b/gu)).toHaveLength(TOOL_IDS.length);
    expect(drawRail([])).not.toContain('tool-status-');
  });

  it("holds a running tool's mark in its button, unseen by screen readers; its description the whole status", () => {
    const busy = buttonsOf(drawRail(running));
    for (const status of running) {
      const button = busy.get(status.toolId) ?? '';
      const id = `body-${status.toolId}-status`;
      expect(openTag(button), status.toolId).toContain(`aria-describedby="${id}"`);
      expect(button, status.toolId).toMatch(
        new RegExp(`<span id="${id}" hidden=""[^>]*>${status.label}</span>`, 'u'),
      );
      const mark = markOf(button, status.toolId);
      expect(mark, status.toolId).toContain('aria-hidden="true"');
      expect(mark, status.toolId).toContain(`data-tool-status="${status.tone}"`);
      expect(mark, status.toolId).toContain(`>${statusWords(status)}</span>`);
    }
    // QR code never runs: its button holds no mark and names no description.
    const qr = busy.get('qr-code') ?? '';
    expect(qr).not.toContain('tool-status-');
    expect(openTag(qr)).not.toContain('aria-describedby');
  });

  it("masks Chat's mark and description, shows its short count two a row and its words one a row", () => {
    const chat = buttonsOf(drawRail(running)).get('chat') ?? '';
    const mark = markOf(chat, 'chat');
    expect(/<span[^>]*data-testid="tool-status-chat"[^>]*>/u.exec(mark)?.[0]).toContain(
      'data-report-private=""',
    );
    expect(chat).toMatch(
      /<span id="body-chat-status" hidden="" data-report-private="">Chat: 130 new messages<\/span>/u,
    );
    expect(mark).toMatch(
      /<span data-tool-status-badge="" class="[^"]*\bmin-\[1360px\]:hidden\b[^"]*">99\+<\/span>/u,
    );
    expect(mark).toMatch(
      /<span data-tool-status-words="" class="hidden min-w-0 truncate min-\[1360px\]:inline">130 new messages<\/span>/u,
    );
    // No other tool's is masked.
    for (const status of running.filter((s) => s.toolId !== 'chat'))
      expect(buttonsOf(drawRail(running)).get(status.toolId), status.toolId).not.toContain(
        'data-report-private',
      );
  });

  it("never wraps or changes a button's size: one line, its words giving way first, its icon and count never", () => {
    const busy = buttonsOf(drawRail(running));
    const idle = buttonsOf(drawRail([]));
    for (const status of running) {
      const id = status.toolId;
      const mark = markOf(busy.get(id) ?? '', id);
      const outer = /^<span[^>]*class="([^"]*)"/u.exec(mark)?.[1]?.split(' ') ?? [];
      expect(outer, id).toEqual(expect.arrayContaining(['ml-auto', 'flex', 'shrink-[100]', 'items-center']));
      expect(
        outer.filter((c) => /^(flex-wrap|flex-col|h-|min-h-|py-|my-|block)/u.test(c)),
        id,
      ).toEqual([]);
      expect(mark, id).toMatch(/<svg[^>]*class="[^"]*\bshrink-0\b/u);
      expect(mark, id).not.toContain('<br');
      // The button's own box is the same with its status as without: the sm button's 28 px, its classes unchanged.
      expect(openTag(busy.get(id) ?? '').replace(/ aria-describedby="[^"]*"/u, ''), id).toBe(
        openTag(idle.get(id) ?? ''),
      );
      expect(openTag(busy.get(id) ?? ''), id).toMatch(/class="[^"]*\bh-7\b/u);
    }
  });

  it('draws only eligible tools, and never a status for a tool not on offer', () => {
    const html = drawRail(running, ['chat', 'audio', 'qr-code']);
    expect([...buttonsOf(html).keys()]).toEqual(['chat', 'audio', 'qr-code']);
    expect([...html.matchAll(/data-testid="tool-status-([^"]+)"/gu)].map((m) => m[1])).toEqual([
      'chat',
      'audio',
    ]);
  });
});

describe('canonical drawing snapshots in the running strip', () => {
  it('reports ordinary sound time-bar pauses and playlist pauses from their actual engine representations', () => {
    const ordinary = initialEngineState();
    ordinary.layers.audio = {
      id: 'placeholder-sound',
      title: 'Placeholder sound',
      mediaId: 'placeholder-sound',
      startedAt: 0,
      loop: false,
      volume: 1,
      seek: { toMs: 0, at: 1000, paused: true },
    };
    const facts = readyFacts();
    facts.audio = canonicalAudioFacts(ordinary);
    expect(projectToolStatuses(facts)).toMatchObject([
      { toolId: 'audio', tone: 'paused', label: 'Audio: paused' },
    ]);
    const track = initialEngineState();
    track.layers.audio = {
      id: 'placeholder-track',
      title: 'Placeholder track',
      mediaId: 'placeholder-track',
      startedAt: 0,
      loop: false,
      volume: 1,
      music: {
        playlistId: 'placeholder-list',
        name: 'Placeholder list',
        tracks: [{ mediaId: 'placeholder-track', title: 'Placeholder track' }],
        index: 0,
        loop: false,
        shuffle: false,
      },
      pausedAtMs: 0,
    };
    facts.audio = canonicalAudioFacts(track);
    expect(projectToolStatuses(facts)).toMatchObject([
      { toolId: 'audio', tone: 'paused', label: 'Audio: music paused' },
    ]);
  });
});

describe("each status's mark reads in every built-in appearance (alpha.28, ui29 P4c)", () => {
  it("words 4.5:1 and the tone's mark 3:1, on the live column and on the open button", () => {
    // The live column's panel (Layout.tsx: bg-panel in its zone) under a closed (ghost) button, and its panel-2 under the
    // open (secondary) one and any button's hover. The words are the quiet words' colour; the tone's icon a mark
    // (WCAG 1.4.11's 3:1, as LIVE's lit dots and the warning marks).
    const token = {
      'text-live-edge': 'live-edge',
      'text-muted': 'muted',
      'text-warning': 'warning',
    } as const;
    expect(Object.keys(TONE_MARK).sort()).toEqual(['attention', 'paused', 'pending', 'running']);
    expect(BUILT_IN.length).toBeGreaterThan(2);
    for (const a of BUILT_IN) {
      for (const ground of [a.zones.right.panel, a.zones.right['panel-2']]) {
        expect(contrastRatio(a.colours.muted, ground), `${a.id}: words`).toBeGreaterThanOrEqual(4.5);
        for (const [tone, mark] of Object.entries(TONE_MARK)) {
          const colour = a.colours[token[mark as keyof typeof token]];
          expect(contrastRatio(colour, ground), `${a.id}: ${tone}'s mark`).toBeGreaterThanOrEqual(3);
        }
      }
    }
  });
});
