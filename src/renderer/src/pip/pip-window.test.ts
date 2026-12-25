import { describe, expect, it } from 'vitest';
import { engineCommandSchema } from '../../../shared/engine/commands';
import { DEFAULT_PIP_PLACE } from '../../../shared/pip/pip';
import { goLive, lastKindFrom, showCommand } from './pip-window';

/*
 * The pip/pipl join (alpha.28): every way the Picture in Picture window goes live sends the layout it shows chosen
 * (the engine's layoutId), so the box comes up in that layout even while the window's choice is still on its way to
 * the library. Slides big is sent by its id too: the engine draws it as the classic box.
 */

describe('the Picture in Picture window’s Go live', () => {
  it('sends the chosen layout with the box, as one command the engine takes', () => {
    for (const layoutId of ['slides-big', 'side-by-side', 'own-1']) {
      const command = showCommand({ kind: 'slides' }, DEFAULT_PIP_PLACE, layoutId);
      expect(command).toEqual({
        type: 'showPip',
        source: { kind: 'slides' },
        place: DEFAULT_PIP_PLACE,
        layoutId,
      });
      expect(engineCommandSchema.safeParse(command).success, layoutId).toBe(true);
    }
  });
});

describe('the line under Go live with nothing of the chosen kind to put in', () => {
  const line = (kind: 'input' | 'media', simple: boolean) =>
    goLive({ ready: true, box: null, kind, choice: null, inputs: 0, media: 0, simple });

  it('says where one comes from: Media and the Library in Pro Mode; Pro Mode and the playlist in Simple Mode, which has neither', () => {
    expect(line('input', false).line).toBe(
      'No camera yet: add one in Drashti’s main window (Media, Video inputs), or choose a picture or video.',
    );
    expect(line('media', false).line).toBe('No pictures or videos yet: import some in the Library first.');
    expect(line('input', true).line).toBe(
      'No camera yet: one is added in Pro Mode. Or choose a picture or video.',
    );
    expect(line('media', true).line).toBe('No pictures or videos yet: add some to the playlist first.');
    for (const kind of ['input', 'media'] as const)
      for (const simple of [false, true]) expect(line(kind, simple).enabled).toBe(false);
  });
});

describe('the Picture in Picture window’s first choice', () => {
  it('is the kind last put in, as the main process gives it in the page’s address; anything else is none', () => {
    expect(lastKindFrom('?last=slides')).toBe('slides');
    expect(lastKindFrom('?last=media')).toBe('media');
    expect(lastKindFrom('?last=input&warmUp=skip')).toBe('input');
    expect(lastKindFrom('?warmUp=skip&last=media')).toBe('media');
    for (const search of [
      '',
      '?',
      '?last=',
      '?last=camera',
      '?last=SLIDES',
      '?last=slides%20',
      '?other=slides',
    ])
      expect(lastKindFrom(search), search).toBeNull();
  });
});
