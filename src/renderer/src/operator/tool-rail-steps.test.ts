import { createElement, isValidElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { IconButtonProps } from '../ui/Button';
import { TOOL_IDS } from './tool-dock-state';
import { RAIL_STEP, RailStep, railSteps, stepTop, ToolRail, toolsInView } from './ToolRail';

/*
 * A route to the rail's tools for a mouse without a wheel (alpha.27, N02, the lead's option B). While LIVE stands the
 * rail scrolls with no bar of its own (tool-rail-fit.test.ts), so a short rail gets two step buttons, one at each end,
 * only while its tools are taller than its room, and only where they leave a whole tool between them (the least rails
 * LIVE stands in keep what they had: ui3-help-rail's M1). Each step moves it one tool, never past an end, and at an
 * end its step is disabled, not taken away, so nothing under the pointer moves. The steps stay out of the Tab order
 * (tabindex -1), and pressing one keeps the keyboard where it was, so the tools' own Tab stop and arrow keys are
 * unchanged.
 * Read with no layout: the pure rules, and what React draws.
 */

const PX: Record<string, number> = { 'py-1': 4, 'h-8': 32, 'gap-0.5': 2, 'h-7': 28, 'w-7': 28 };

/** The classes of the first element in `html` matching `tag`. */
const classesOf = (tag: RegExp, html: string): string[] =>
  (/class="([^"]*)"/u.exec(tag.exec(html)?.[0] ?? '')?.[1] ?? '').split(/\s+/u);

const railHtml = (standing: boolean) =>
  renderToStaticMarkup(
    createElement(ToolRail, {
      eligible: TOOL_IDS,
      selected: null,
      roving: 'stage',
      standing,
      bodyId: (id) => `body-${id}`,
      onFocusTool: () => undefined,
      onSelect: () => undefined,
      registerTrigger: () => undefined,
    }),
  );

// The rail's geometry as it draws it: its padding above the first tool, a tool's height, and the gap between two.
const scroller = classesOf(/<div[^>]*data-testid="tool-rail-scroll"[^>]*>/u, railHtml(true));
const tool = classesOf(/<button[^>]*data-testid="tool-rail-audio"[^>]*>/u, railHtml(true));
const PAD = scroller.includes('py-1') ? (PX['py-1'] ?? 0) : 0;
const TOOL = tool.includes('h-8') ? (PX['h-8'] ?? 0) : 0;
const GAP = scroller.includes('gap-0.5') ? (PX['gap-0.5'] ?? 0) : 0;
const TOOLS = TOOL_IDS.length;
/** All of the rail's tools, from its top padding to its bottom padding (scrollHeight when they overflow). */
const CONTENT = 2 * PAD + TOOLS * TOOL + (TOOLS - 1) * GAP;

const step = (way: 'up' | 'down', enabled = true, onStep = vi.fn()) => {
  const el: unknown = RailStep({ way, enabled, onStep });
  if (!isValidElement(el)) throw new Error('RailStep draws one element');
  return { el: el as ReactElement<IconButtonProps>, onStep };
};
/** The room the two steps take from the rail's tools while they are drawn: each as tall as it draws. */
const steps = () =>
  2 *
  (classesOf(/<button[^>]*>/u, renderToStaticMarkup(step('up').el)).includes('h-7') ? (PX['h-7'] ?? 0) : 0);

describe('the rail’s steps: only while it overflows, one tool at a time, never past an end', () => {
  it('reads the rail as it draws: 11 tools of 32 px, 2 px apart, inside 4 px; one step is one tool and its gap', () => {
    expect([PAD, TOOL, GAP, TOOLS, CONTENT]).toEqual([4, 32, 2, 11, 380]);
    expect(RAIL_STEP).toBe(TOOL + GAP);
  });

  it('shows no steps unless LIVE stands and its tools are taller than their room', () => {
    const at = (standing: boolean, room: number) =>
      railSteps({ standing, tools: CONTENT, room, top: 0, seen: room });
    expect(at(false, 200), 'the whole column scrolls, with its own bar').toEqual({
      show: false,
      up: false,
      down: false,
    });
    expect(at(true, CONTENT), 'every tool fits').toEqual({ show: false, up: false, down: false });
    expect(at(true, CONTENT + 40).show).toBe(false);
    expect(at(true, CONTENT - 1).show, 'one pixel short').toBe(true);
  });

  it('shows no steps where they would leave no whole tool between them: the least rails LIVE stands in are as they were', () => {
    // LIVE stands at a 140 px rest, where the rail has 65 px (Depth, the status line on two rows) or 77 px (Flat): two
    // steps there would leave 9 or 21 px, no tool ever whole, and reveal could no longer show a focused tool whole.
    const floor = steps() + PAD + TOOL;
    expect(floor, 'two steps and one whole tool with the padding above it').toBe(92);
    const at = (room: number) => railSteps({ standing: true, tools: CONTENT, room, top: 0, seen: room });
    expect(at(65).show, 'Depth, the least rest, two rows of rooms').toBe(false);
    expect(at(77).show, 'Flat, the least rest, two rows of rooms').toBe(false);
    expect(at(floor - 1).show, 'one pixel short of a whole tool').toBe(false);
    expect(at(floor)).toEqual({ show: true, up: false, down: true });
  });

  it('at each end its step is disabled, not taken away; in between both work', () => {
    const room = 200;
    const seen = room - steps();
    const end = CONTENT - seen;
    const at = (top: number) => railSteps({ standing: true, tools: CONTENT, room, top, seen });
    expect(at(0)).toEqual({ show: true, up: false, down: true });
    expect(at(RAIL_STEP)).toEqual({ show: true, up: true, down: true });
    expect(at(end)).toEqual({ show: true, up: true, down: false });
  });

  it('a step moves the rail one tool, and stops at either end', () => {
    const seen = 200 - steps();
    const end = CONTENT - seen;
    expect(stepTop({ top: 0, tools: CONTENT, seen }, 'down')).toBe(RAIL_STEP);
    expect(stepTop({ top: RAIL_STEP, tools: CONTENT, seen }, 'up')).toBe(0);
    expect(stepTop({ top: 10, tools: CONTENT, seen }, 'up'), 'never above the top').toBe(0);
    expect(stepTop({ top: end - 10, tools: CONTENT, seen }, 'down'), 'never past the end').toBe(end);
    expect(stepTop({ top: end, tools: CONTENT, seen }, 'down')).toBe(end);
  });

  it('with the steps alone, every tool comes wholly into view, at every room they show in', () => {
    // Every room the rules draw the steps in, not a range of our own: the title holds for each one of them.
    const shownIn: number[] = [];
    for (let room = 1; room < CONTENT; room += 1) {
      if (!railSteps({ standing: true, tools: CONTENT, room, top: 0, seen: room }).show) continue;
      shownIn.push(room);
      const seen = room - steps();
      const reached = new Set<number>(toolsInView(TOOLS, 0, seen));
      let top = 0;
      let clicks = 0;
      for (;;) {
        const next = stepTop({ top, tools: CONTENT, seen }, 'down');
        if (next === top) break;
        top = next;
        clicks += 1;
        for (const i of toolsInView(TOOLS, top, seen)) reached.add(i);
      }
      expect(
        [...reached].sort((a, b) => a - b),
        `room ${String(room)} px`,
      ).toEqual(TOOL_IDS.map((_, i) => i));
      expect(clicks, `room ${String(room)} px: at most one click a tool`).toBeLessThanOrEqual(TOOLS);
      expect(railSteps({ standing: true, tools: CONTENT, room, top, seen }).down).toBe(false);
    }
    // They show from one whole tool between them to one pixel short of every tool, and in each of those rooms.
    expect(shownIn[0]).toBe(steps() + PAD + TOOL);
    expect(shownIn).toHaveLength(CONTENT - (steps() + PAD + TOOL));
  });

  it('a tool is in view only when the whole of it is', () => {
    expect(toolsInView(TOOLS, 0, PAD + TOOL)).toEqual([0]);
    expect(toolsInView(TOOLS, 0, PAD + TOOL - 1)).toEqual([]);
    expect(toolsInView(TOOLS, RAIL_STEP, PAD + TOOL)).toEqual([1]);
    expect(toolsInView(TOOLS, 0, CONTENT)).toEqual(TOOL_IDS.map((_, i) => i));
  });
});

describe('the steps never change the Tab order of the tools, and draw in every appearance', () => {
  it('the rail starts with no steps (it shows them only once it has measured an overflow)', () => {
    for (const standing of [true, false]) {
      const html = railHtml(standing);
      expect(html).not.toContain('tool-steps-');
      const stops = [...html.matchAll(/<button[^>]*data-testid="tool-rail-([a-z-]+)"[^>]*>/gu)].map((m) => ({
        id: m[1],
        tab: /tabindex="(-?\d+)"/u.exec(m[0])?.[1],
      }));
      expect(
        stops.filter((s) => s.tab === '0').map((s) => s.id),
        'one Tab stop: the roving tool',
      ).toEqual(['stage']);
      expect(stops.filter((s) => s.tab !== '0' && s.tab !== '-1')).toEqual([]);
    }
  });

  it('a step is out of the Tab order, and pressing it keeps the keyboard where it was', () => {
    for (const way of ['up', 'down'] as const) {
      const { el, onStep } = step(way);
      expect(el.props.tabIndex, `${way}: never a Tab stop`).toBe(-1);
      const preventDefault = vi.fn();
      el.props.onMouseDown?.({ preventDefault } as never);
      expect(preventDefault, `${way}: a press takes no focus`).toHaveBeenCalledOnce();
      el.props.onClick?.({} as never);
      expect(onStep).toHaveBeenCalledWith(way);
    }
  });

  it('names what it does (OWNER-CONFIRM words) and is disabled at its end', () => {
    const up = renderToStaticMarkup(step('up', false).el);
    const down = renderToStaticMarkup(step('down').el);
    expect(up).toContain('aria-label="Scroll tools up"');
    expect(up).toContain('data-testid="tool-steps-up"');
    expect(up).toMatch(/<button[^>]*disabled=""/u);
    expect(down).toContain('aria-label="Scroll tools down"');
    expect(down).toContain('data-testid="tool-steps-down"');
    expect(down).not.toMatch(/<button[^>]*disabled=""/u);
  });

  it('fits across the 40 px rail and is a 24 px target at least, drawn as the tools are, with an edge in forced colours', () => {
    const classes = classesOf(/<button[^>]*>/u, renderToStaticMarkup(step('down').el));
    const across = 40 - 2 * 3 - 1; // the rail's w-10, less its px-[3px] and its border (tool-rail-fit.test.ts)
    expect(classes).toEqual(expect.arrayContaining(['h-7', 'w-7']));
    expect(PX['w-7']).toBeLessThanOrEqual(across);
    expect(Math.min(PX['h-7'] ?? 0, PX['w-7'] ?? 0)).toBeGreaterThanOrEqual(24);
    expect(renderToStaticMarkup(step('down').el)).toContain('data-variant="ghost"');
    expect(tool).toEqual(expect.arrayContaining(['text-muted']));
    expect(classes, 'muted like the tools in every appearance').toContain('text-muted');
    expect(classes, 'an edge the system draws in forced colours').toContain(
      'forced-colors:border-[ButtonText]',
    );
    expect(classes, 'disabled in the system’s own colour').toEqual(
      expect.arrayContaining([
        'forced-colors:disabled:border-[GrayText]',
        'forced-colors:disabled:text-[GrayText]',
      ]),
    );
  });
});
