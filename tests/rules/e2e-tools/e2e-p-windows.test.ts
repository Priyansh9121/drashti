import { describe, expect, it } from 'vitest';
import {
  MAX_WINDOWS,
  powerSettings,
  windowRole,
  type WindowRead,
  windowsValues,
} from '../../e2e/screens/p-windows';

/*
 * macp9 (rc3's full native 48108904638): the P_EVIDENCE_V1 windows line for the held Mac groups P8, P9 and P10 says
 * whether each of Drashti's windows counts as seen, in values only. tests/e2e/screens/p-windows.ts turns Main's read into those
 * values; nothing is started here.
 */

const window = (over: Partial<WindowRead> = {}): WindowRead => ({
  url: 'file:///Applications/Drashti.app/Contents/Resources/app/out/renderer/index.html',
  visible: true,
  focused: false,
  minimized: false,
  onTop: false,
  throttled: true,
  bounds: [0, 25, 1024, 645],
  page: ['visible', false, false],
  ...over,
});

describe('windowRole', () => {
  it('names each page by a fixed word, never its address', () => {
    expect(windowRole('file:///x/out/renderer/index.html')).toBe('operator');
    expect(windowRole('http://localhost:5173/')).toBe('operator');
    expect(windowRole('file:///x/out/renderer/output.html?screen=abc')).toBe('output');
    expect(windowRole('file:///x/out/renderer/output.html?stagePreview=1')).toBe('stage-preview');
    expect(windowRole('file:///x/out/renderer/audio.html')).toBe('audio');
    expect(windowRole('file:///x/out/renderer/stream-sound.html')).toBe('stream-sound');
    expect(windowRole('about:blank')).toBe('other');
    expect(windowRole('not an address')).toBe('other');
  });
});

describe('windowsValues', () => {
  it('gives each window as values, the operator first, then the outputs, then the rest', () => {
    const values = windowsValues({
      idleS: 9123.6,
      idle: 'idle',
      appFocused: false,
      displays: 1,
      primary: [0, 0, 1024, 768, 0, 25, 1024, 743],
      windows: [
        window({ url: 'file:///x/audio.html', visible: false, throttled: false, bounds: [0, 0, 0, 0] }),
        window({
          url: 'file:///x/output.html?screen=s1',
          throttled: false,
          bounds: [40.4, 40, 944, 540],
          page: ['visible', false, false],
        }),
        window({ visible: false, page: ['hidden', true, false] }),
      ],
    });
    expect(values).toEqual({
      idleS: 9124,
      idle: 'idle',
      appFocused: 0,
      displays: 1,
      primary: [0, 0, 1024, 768, 0, 25, 1024, 743],
      windows: [
        ['operator', 0, 0, 0, 0, 1, [0, 25, 1024, 645], 'h', 1, 0],
        ['output', 1, 0, 0, 0, 0, [40, 40, 944, 540], 'v', 0, 0],
        ['audio', 0, 0, 0, 0, 0, [0, 0, 0, 0], 'v', 0, 0],
      ],
      more: 0,
    });
  });

  it('says a page that did not answer in time, or failed, with nulls, and a throttling it could not read as null', () => {
    const values = windowsValues({
      idleS: null,
      idle: null,
      appFocused: null,
      displays: null,
      primary: null,
      windows: [window({ page: 'late', throttled: null }), null, window({ page: 'failed' })],
    });
    expect(values['windows']).toEqual([
      ['operator', 1, 0, 0, 0, null, [0, 25, 1024, 645], 'late', null, null],
      ['operator', 1, 0, 0, 0, 1, [0, 25, 1024, 645], 'failed', null, null],
    ]);
    expect(values['idleS']).toBeNull();
    expect(values['primary']).toBeNull();
  });

  it('keeps no word it does not know, and no more than MAX_WINDOWS windows', () => {
    const many = Array.from({ length: MAX_WINDOWS + 3 }, () => window({ page: ['someday', 'yes', 1] }));
    const values = windowsValues({
      idleS: 1,
      idle: 'asleep at /Users/someone',
      appFocused: true,
      displays: 2,
      primary: null,
      windows: many,
    });
    expect(values['idle']).toBe('other');
    expect(values['more']).toBe(3);
    const rows = values['windows'] as unknown[][];
    expect(rows).toHaveLength(MAX_WINDOWS);
    expect(rows[0]?.slice(7)).toEqual(['other', 0, 0]);
    expect(JSON.stringify(values)).not.toContain('/Users');
  });
});

describe('powerSettings', () => {
  it('reads the minutes before the display and the computer sleep, and whether the display is held awake', () => {
    const text = [
      'System-wide power settings:',
      ' SleepDisabled\t\t1',
      'Currently in use:',
      ' standby              1',
      ' Sleep On Power Button 1',
      ' disksleep            10',
      ' sleep                1 (sleep prevented by powerd, caffeinate)',
      ' hibernatemode        3',
      ' displaysleep         10 (display sleep prevented by coreaudiod)',
      ' tcpkeepalive         1',
    ].join('\n');
    expect(powerSettings(text)).toEqual({ displaySleepMin: 10, displaySleepHeld: true, sleepMin: 1 });
  });

  it('reads never (0) with nothing holding it, and nulls where the text says nothing', () => {
    expect(powerSettings(' sleep                0\n displaysleep         0\n')).toEqual({
      displaySleepMin: 0,
      displaySleepHeld: false,
      sleepMin: 0,
    });
    expect(powerSettings('')).toEqual({ displaySleepMin: null, displaySleepHeld: null, sleepMin: null });
  });
});
