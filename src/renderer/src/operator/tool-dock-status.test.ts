import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { canonicalAudioFacts, iconFits, IDLE_LINE, ToolDockStatus as StatusRooms } from './ToolDockStatus';
import { initialEngineState } from '../../../shared/engine/state';
import { BUILT_IN } from '../../../shared/appearance/appearances';
import { contrastRatio, over } from '../../../shared/contrast';
import { TOOL_BY_ID } from './live-tools';
import { TOOL_IDS, type ToolId } from './tool-dock-state';
import type { ToolDockStatus, ToolDockStatusFacts } from './tool-dock-status';
import { emptyToolDockFacts, projectToolStatuses } from './tool-dock-status';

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

describe('fixed tool status rooms', () => {
  const markup = (statuses: readonly ToolDockStatus[]) =>
    renderToStaticMarkup(
      createElement(StatusRooms, { statuses, eligible: TOOL_IDS, onSelect: () => undefined }),
    );
  const rooms = (html: string) =>
    [...html.matchAll(/data-tool-status-room="([^"]+)"/gu)].map((match) => match[1]);

  it('keeps the same ordered rooms with no activity and with every running-capable tool active', () => {
    const inactive = markup([]);
    const active = markup(projectToolStatuses(allRunningFacts()));
    const expected = TOOL_IDS.filter((id) => id !== 'qr-code');
    expect(rooms(inactive)).toEqual(expected);
    expect(rooms(active)).toEqual(expected);
    expect(inactive).not.toContain('<button');
    expect(active.match(/<button\b/gu)).toHaveLength(expected.length);
    expect(active).not.toContain('tool-status-qr-code');
    // These are rendering contracts, not a claim that native geometry has been measured: each room an even share of
    // one line, 40 px at most (alpha.27, the owner's review of 8 Dec, item 1), with or without a status.
    const fixedRoom =
      /class="@container\/status-room inline-flex h-\[24px\] max-w-\[40px\] min-w-0 flex-1 items-center justify-center"/gu;
    expect(inactive.match(fixedRoom)).toHaveLength(expected.length);
    expect(active.match(fixedRoom)).toHaveLength(expected.length);
  });

  it('names Chat with the complete unread count, shows only its short badge, and masks the actual target', () => {
    const html = markup(projectToolStatuses(allRunningFacts()));
    const button = /<button[^>]*data-testid="tool-status-chat"[^>]*>/u.exec(html)?.[0];
    expect(button).toContain('aria-label="Chat: 130 new messages"');
    expect(button).toContain('data-report-private=""');
    expect(html).toContain('>99+</span>');
    expect(html).toContain('data-space-next=""');
  });

  it('reserves only eligible non-QR rooms and never renders a status from an unavailable tool', () => {
    const html = renderToStaticMarkup(
      createElement(StatusRooms, {
        statuses: projectToolStatuses(allRunningFacts()),
        eligible: ['chat', 'audio', 'qr-code', 'chat'],
        onSelect: () => undefined,
      }),
    );
    expect(rooms(html)).toEqual(['audio', 'chat']);
    expect(html.match(/<button\b/gu)).toHaveLength(2);
    expect(html).not.toContain('tool-status-osc');
  });
});

describe("the running tools on one line (alpha.27, the owner's review of 8 Dec, item 1)", () => {
  const html = renderToStaticMarkup(
    createElement(StatusRooms, {
      statuses: projectToolStatuses(allRunningFacts()),
      eligible: TOOL_IDS,
      onSelect: () => undefined,
    }),
  );
  const rowClass = /<div[^>]*data-testid="tool-dock-status"[^>]*>/u.exec(html)?.[0] ?? '';

  it('never wraps: a second line of empty rooms was the empty box under the sliders', () => {
    // relative since alpha.27 (ui-live11, item 7): the place "Nothing running" is laid over, out of the flow.
    expect(rowClass).toContain('class="relative flex shrink-0 gap-0.5"');
    expect(rowClass).not.toContain('flex-wrap');
  });

  it('says "Nothing running", quietly, while nothing runs, as tall as with a running tool, and never out loud', () => {
    const idle = renderToStaticMarkup(
      createElement(StatusRooms, { statuses: [], eligible: TOOL_IDS, onSelect: () => undefined }),
    );
    const line = /<p data-testid="tool-dock-idle" class="([^"]*)">Nothing running<\/p>/u.exec(idle);
    expect(line?.[1]).toBe(IDLE_LINE);
    // Out of the flow over the rooms, so the line's height is the rooms' 24 px with it as without it.
    expect(IDLE_LINE.split(' ')).toEqual(
      expect.arrayContaining(['absolute', 'inset-0', 'pointer-events-none', 'text-muted']),
    );
    expect(IDLE_LINE).not.toMatch(/\b(?:h|min-h|py|pt|pb|my|mt|mb|leading)-/u);
    // Outside the live region: it comes and goes unsaid.
    const region = /<span role="status"[^>]*>(.*?)<\/span>$/u.exec(idle.slice(0, idle.lastIndexOf('</div>')));
    expect(region?.[1] ?? '').not.toContain('Nothing running');
    expect(idle.indexOf('tool-dock-idle')).toBeLessThan(idle.indexOf('role="status"'));
    // A running tool: no such line.
    expect(html).not.toContain('tool-dock-idle');
  });

  it("gives Pro Mode's ten rooms a share of the live column at its least that holds a tone's icon", () => {
    // The live column at its least (Layout.tsx's RIGHT.min, 300), less Depth's 4 px each side and a classic scrollbar's
    // 17 px (Windows), shared by the ten rooms and their nine 2 px gaps.
    const rooms = TOOL_IDS.filter((id) => id !== 'qr-code').length;
    expect(rooms).toBe(10);
    const share = (300 - 2 * 4 - 17 - (rooms - 1) * 2) / rooms;
    // A tone's icon: the tool's 12 px icon, a 2 px gap, the tone's 10 px icon and the 1 px edges, less a third of a
    // pixel (rounding the box, never a cut glyph).
    expect(share).toBeGreaterThanOrEqual(12 + 2 + 10 + 2 - 0.35);
    // And no room past 40 px, so the rooms stay where they were from the column's first width on.
    expect(html.match(/max-w-\[40px\]/gu)).toHaveLength(rooms);
  });

  it("fills each room with its status button, through the tooltip's own box", () => {
    const buttons = [...html.matchAll(/<button[^>]*data-testid="tool-status-[^"]+"[^>]*>/gu)].map(
      (m) => m[0],
    );
    expect(buttons.length).toBeGreaterThan(0);
    for (const button of buttons) expect(button, button).toContain('w-[100cqw]');
  });

  it("drops a count's tool icon only where the count and the icon do not both fit", () => {
    expect(iconFits(undefined)).toBe('');
    expect(iconFits('7')).toBe('');
    expect(iconFits('42')).toBe('@max-[1.875rem]/status-room:hidden');
    expect(iconFits('99+')).toBe('@max-[2.375rem]/status-room:hidden');
    const chat = /<button[^>]*data-testid="tool-status-chat"[^>]*>.*?<\/button>/su.exec(html)?.[0] ?? '';
    expect(chat).toContain('@max-[2.375rem]/status-room:hidden');
    expect(chat).toContain('>99+</span>');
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

describe("the empty rooms' faint icons (alpha.28, the owner on 10 Dec: the pills read as one row)", () => {
  const draw = (statuses: readonly ToolDockStatus[]) =>
    renderToStaticMarkup(
      createElement(StatusRooms, { statuses, eligible: TOOL_IDS, onSelect: () => undefined }),
    );
  /** One room's own markup, up to the next room (or the line's own end). */
  const roomOf = (html: string, id: ToolId): string => {
    const start = html.indexOf(`data-tool-status-room="${id}"`);
    if (start < 0) throw new Error(`No room for ${id}`);
    const rest = html.slice(start + 1);
    const ends = [rest.indexOf('data-tool-status-room='), rest.indexOf('data-testid="tool-dock-idle"')]
      .concat(rest.indexOf('role="status"'))
      .filter((at) => at >= 0);
    return html.slice(start, start + 1 + Math.min(...ends));
  };
  /** The tool's own icon, by Lucide's class for it (lucide-timer, …). */
  const iconClass = (id: ToolId): string => {
    const drawn = renderToStaticMarkup(createElement(TOOL_BY_ID[id].icon, { size: 12 }));
    const own = /class="[^"]*\b(lucide-(?!icon\b)[a-z0-9-]+)/u.exec(drawn)?.[1];
    if (!own) throw new Error(`No Lucide class for ${id}'s icon`);
    return own;
  };
  const rooms = TOOL_IDS.filter((id) => id !== 'qr-code');
  const timerRunning = (): readonly ToolDockStatus[] => {
    const facts = readyFacts();
    facts.timers.runningCount = 1;
    return projectToolStatuses(facts);
  };

  it("with a tool running, every empty room shows its tool's icon, faint, hidden from screen readers, never a button", () => {
    const html = draw(timerRunning());
    expect(roomOf(html, 'timers')).toContain('data-testid="tool-status-timers"');
    const empty = rooms.filter((id) => id !== 'timers');
    expect(empty).toHaveLength(9);
    for (const id of empty) {
      const room = roomOf(html, id);
      // Inside the room's one unseen, inert place: no button, no tooltip, nothing a pointer or Tab can reach.
      const place =
        /<span aria-hidden="true" inert=""[^>]*data-tool-status-faint=""[^>]*>([\s\S]*?)<\/span>/u.exec(room);
      expect(place, `${id}: its faint place`).not.toBeNull();
      const icon = /<svg[^>]*>/u.exec(place?.[1] ?? '')?.[0] ?? '';
      expect(icon, `${id}: its own icon`).toContain(iconClass(id));
      expect(icon, id).toContain('aria-hidden="true"');
      // Faint: the quietest words' colour at half strength (2:1 to 3:1, below); in forced colours the system's
      // colour for what cannot be used, whole.
      for (const c of [
        'text-faint',
        'opacity-50',
        'forced-colors:text-[GrayText]',
        'forced-colors:opacity-100',
      ])
        expect(icon.split('class="')[1]?.split('"')[0]?.split(' '), `${id}: ${c}`).toContain(c);
      expect(room, id).not.toContain('<button');
      expect(room, id).not.toContain('tabindex');
      expect(room, id).not.toContain('aria-label');
    }
    // Still one button: the running timer's.
    expect(html.match(/<button\b/gu)).toHaveLength(1);
  });

  it('keeps every room its size and place: the faint icon is inside the room, which has no class of its own for it', () => {
    const fixedRoom =
      /class="@container\/status-room inline-flex h-\[24px\] max-w-\[40px\] min-w-0 flex-1 items-center justify-center"/gu;
    for (const html of [draw([]), draw(timerRunning()), draw(projectToolStatuses(allRunningFacts()))])
      expect(html.match(fixedRoom)).toHaveLength(rooms.length);
    // The faint place fills the room as the empty one did (24 px tall, its whole width), its icon in the middle.
    const room = roomOf(draw(timerRunning()), 'audio');
    expect(room).toMatch(
      /data-tool-status-faint="" class="flex h-\[24px\] w-full items-center justify-center"/u,
    );
  });

  it('while nothing runs the rooms stay empty under "Nothing running" (its words over them, nothing behind)', () => {
    const idle = draw([]);
    expect(idle).toContain('Nothing running');
    expect(idle).not.toContain('data-tool-status-faint');
    expect(idle).not.toContain('<svg');
  });

  it('reads as a place, not a control, in every built-in appearance: 2:1 to under 3:1 on the live column', () => {
    // opacity-50 over the right column's panel (Layout.tsx: bg-panel in its zone; Depth draws the line on the
    // column). At least 2:1 is seen (more than most appearances' dividers that must be seen); under 3:1 is less than
    // any control's edge (WCAG 1.4.11's 3:1), so no empty room is taken for a button.
    const ratios = BUILT_IN.map((a) => {
      const panel = a.zones.right.panel;
      return { id: a.id, ratio: contrastRatio(over(a.colours.faint, 0.5, panel), panel) };
    });
    expect(ratios.length).toBeGreaterThan(2);
    for (const { id, ratio } of ratios) {
      expect(ratio, id).toBeGreaterThanOrEqual(2);
      expect(ratio, id).toBeLessThan(3);
    }
  });
});
