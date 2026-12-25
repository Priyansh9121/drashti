import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { initialEngineState } from '../../../../shared/engine/state';
import type { EngineState } from '../../../../shared/engine/state';
import type { TimerState } from '../../../../shared/messages-and-timers/timers';
import { TOOL_GROUPS } from '../live/live-tools';
import { TOOL_IDS } from './tool-dock-state';
import { toolDeed } from './tool-deeds';
import { panelPlace } from './tool-panel-place';
import { ToolPanel, toolAnswers } from './ToolPanel';
import { timerWords, toolWords } from './ToolWords';

const timer = (over: Partial<TimerState>): TimerState => ({
  id: 't1',
  name: 'Break',
  kind: 'countdown',
  durationMs: 300_000,
  targetTime: null,
  allowsOverrun: true,
  startedAt: null,
  elapsedMs: 0,
  ...over,
});
const with_ = (over: Partial<EngineState>): EngineState => ({ ...initialEngineState(), ...over });

describe('the tools’ panel', () => {
  it('has every tool once, in its groups', () => {
    expect(TOOL_GROUPS.flatMap((group) => group.tools)).toEqual([...TOOL_IDS]);
  });

  it('finds a tool by the start of any word of it, and by what else it is called', () => {
    const found = (typed: string) => TOOL_IDS.filter((id) => toolAnswers(id, typed));
    expect(found('')).toEqual([...TOOL_IDS]);
    expect(found(' THIRDS ')).toEqual(['lower-thirds']);
    expect(found('countdown')).toEqual(['timers']);
    expect(found('camera')).toEqual(['video-inputs']);
    expect(found('video in')).toEqual(['video-inputs']);
    expect(found('zebra')).toEqual([]);
  });

  it('has the envelope of Chat’s key beside how many are new, and none where nothing is', () => {
    const chat = (badge?: string) => {
      const label = badge ? `Chat: ${badge} new messages` : 'Chat: needs attention';
      return renderToStaticMarkup(
        createElement(ToolPanel, {
          eligible: ['chat', 'timers'],
          selected: null,
          statuses: [
            { toolId: 'chat', tone: 'attention', label, private: true, ...(badge ? { badge } : {}) },
          ],
          onSelect: () => undefined,
        }),
      );
    };
    expect(chat('3')).toMatch(/data-envelope="".*3 new/u);
    expect(chat()).not.toContain('data-envelope');
  });

  describe('where it stands', () => {
    const column = { left: 1366, top: 64, width: 66, height: 660 };
    const middle = { left: 280, top: 56, width: 704, height: 790 };
    const needs = { roomy: 510, close: 390 };

    it('is the column grown wide under Next where every row has room, close together before it goes elsewhere', () => {
      const at = (bottom: number) => panelPlace(column, { top: 430, bottom }, middle, needs);
      expect(at(960)).toMatchObject({ left: 1152, top: 436, height: 510, room: 'roomy', joined: true });
      expect(at(840)).toMatchObject({ left: 1152, top: 436, height: 390, room: 'close', joined: true });
      expect(at(800)).toMatchObject({ left: 698, top: 62, height: 510, room: 'roomy', joined: false });
    });

    it('is never over LIVE, Next or the levels, at any height', () => {
      for (let bottom = 440; bottom < 1200; bottom += 7) {
        const place = panelPlace(column, { top: 430, bottom }, middle, needs);
        if (place.joined) {
          expect(place.top).toBeGreaterThan(430);
          expect(place.top + place.height).toBeLessThan(bottom);
        } else expect(place.left + place.width).toBeLessThan(middle.left + middle.width);
      }
    });

    it('is no taller than the middle', () => {
      const place = panelPlace(column, { top: 400, bottom: 500 }, { ...middle, height: 300 }, needs);
      expect(place.top + place.height).toBeLessThanOrEqual(middle.top + 300);
    });
  });

  describe('a tool’s small key', () => {
    it('is none where nothing is up, and before the show is known', () => {
      for (const id of TOOL_IDS) {
        expect(toolDeed(id, initialEngineState(), 0)).toBeNull();
        expect(toolDeed(id, null, 0)).toBeNull();
      }
    });

    it('takes down what is up', () => {
      expect(toolDeed('stage', with_({ stageMessage: 'Placeholder' }), 0)).toMatchObject({
        label: 'Hide',
        command: { type: 'clearStageMessage' },
      });
    });

    it('pauses the timer that is named, and starts one only where it is plain which', () => {
      const deed = (...timers: TimerState[]) => toolDeed('timers', with_({ timers }), 60_000);
      expect(deed(timer({ startedAt: 0 }))).toMatchObject({
        label: 'Pause',
        says: 'Pause Break',
        command: { type: 'pauseTimer', timerId: 't1' },
      });
      expect(deed(timer({ kind: 'countdown_to_time', targetTime: '10:00', startedAt: 0 }))).toMatchObject({
        label: 'Stop',
        command: { type: 'resetTimer', timerId: 't1' },
      });
      expect(deed(timer({}))).toMatchObject({ label: 'Start', command: { type: 'startTimer' } });
      expect(deed(timer({}), timer({ id: 't2' }))).toBeNull();
      expect(deed(timer({}), timer({ id: 't2', elapsedMs: 5 }))).toMatchObject({
        command: { type: 'startTimer', timerId: 't2' },
      });
      expect(deed(timer({ kind: 'clock' }))).toBeNull();
    });
  });

  describe('what is said of a tool', () => {
    it('is short enough to stand under its icon', () => {
      const tones = ['running', 'paused', 'attention', 'pending'] as const;
      for (const toolId of TOOL_IDS)
        for (const tone of tones)
          expect(toolWords(toolId, { toolId, tone, label: '', private: false }).length).toBeLessThanOrEqual(
            10,
          );
    });

    it('has the number of what is counted', () => {
      const says = (toolId: 'messages' | 'chat' | 'audio', tone: 'running' | 'attention', label: string) =>
        toolWords(toolId, { toolId, tone, label, private: false });
      expect(says('messages', 'running', 'Messages: 2 messages shown')).toBe('2 up');
      expect(says('chat', 'attention', 'Chat: 3 new messages')).toBe('3 new');
      expect(says('audio', 'running', 'Audio: music playing')).toBe('playing');
    });

    it('says which way a timer’s time goes', () => {
      expect(timerWords(timer({ startedAt: 0 }), 48_000)).toBe('4:12 left');
      expect(timerWords(timer({ startedAt: 0 }), 312_000)).toBe('0:12 over');
      expect(timerWords(timer({ kind: 'countup', startedAt: 0 }), 12_000)).toBe('0:12');
      expect(timerWords(timer({ durationMs: 7_200_000, startedAt: 0 }), 0)).toBe('2:00:00');
    });
  });
});
