import { createElement } from 'react';
import type { ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EngineState } from '../../../shared/engine/state';
import { initialEngineState } from '../../../shared/engine/state';
import { LayerBar } from './LayerBar';

const show = vi.hoisted(() => ({ state: undefined as EngineState | undefined, singleKeys: true }));

vi.mock('../practice/practice-store', () => ({
  useShowState: () => show.state,
  practiceKey: () => false,
}));

vi.mock('./single-keys-store', async () => {
  const { KEYMAP, withoutSingleKeys } = await import('../../../shared/keymap');
  return {
    useKeymapNow: (keymap = KEYMAP) => (show.singleKeys ? keymap : withoutSingleKeys(keymap)),
  };
});

type Props = ComponentProps<typeof LayerBar> & { arranged?: boolean };
const bar = (props: Partial<Props> = {}): string =>
  renderToStaticMarkup(createElement(LayerBar, { platform: 'darwin', run: () => undefined, ...props }));
const button = (markup: string, attribute: string): string =>
  new RegExp(`<button[^>]*${attribute}[^>]*>.*?</button>`, 'su').exec(markup)?.[0] ?? '';

beforeEach(() => {
  show.state = initialEngineState();
  show.singleKeys = true;
});

describe('the arranged bottom strip, with Wallpaper hosted above it', () => {
  it('opts Pro Mode into its scoped bar without changing the legacy default', () => {
    expect(bar({ arranged: true })).toContain('data-arrangement-bottom="true"');
    expect(bar()).not.toContain('data-arrangement-bottom');
    expect(bar({ arranged: false })).toBe(bar());
  });

  it('leaves Wallpaper to its external row while retaining its legacy and Simple access', () => {
    expect(bar({ arranged: true })).not.toContain('data-testid="wallpaper-button"');
    expect(bar()).toContain('data-testid="wallpaper-button"');
    const simple = bar({ simple: true, arranged: true });
    expect(simple).toContain('data-testid="simple-wallpaper"');
    expect(simple).not.toContain('data-arrangement-bottom');
    expect(simple).not.toContain('bar-lower-thirds');
  });

  it('keeps the full Lower Thirds name, inherited identity and studio-opener cue', () => {
    const lower = button(bar({ arranged: true }), 'data-testid="bar-lower-thirds"');
    expect(lower).toContain(
      '<span data-console-label30="" data-console-motion-paint30="">Lower Thirds</span>',
    );
    expect(lower).toContain('data-clear-identity="lower-thirds"');
    expect(lower).toContain('--identity-clear-edge:var(--clear-lower-thirds-edge)');
    expect(lower).toContain('data-opener=""');
    expect(lower).toContain('data-opens-window=""');
    expect(lower).not.toContain('data-show-control');
    expect(lower).not.toContain('aria-keyshortcuts');
  });

  it('keeps the Help switch after the local question mark and before Black-out, in both modes', () => {
    for (const simple of [false, true]) {
      const markup = bar({ simple, arranged: true });
      const help = button(markup, 'data-testid="help-toggle"');
      expect(help).toContain('h-8');
      expect(help).toContain('aria-pressed="false"');
      expect(markup.indexOf('data-testid="help-toggle"')).toBeLessThan(
        markup.indexOf(`data-testid="${simple ? 'simple-blackout' : 'blackout-button'}"`),
      );
      expect(markup).toContain('aria-label="Show controls"');
      expect(markup).not.toContain('aria-label="Status"');
    }
  });

  it.each([
    { simple: false, arranged: false },
    { simple: false, arranged: true },
    { simple: true, arranged: false },
    { simple: true, arranged: true },
  ])('puts Help and Black-out in the final cell for %j', ({ simple, arranged }) => {
    const markup = bar({ simple, arranged });
    const help = markup.indexOf('data-testid="help-toggle"');
    const black = markup.indexOf(`data-testid="${simple ? 'simple-blackout' : 'blackout-button'}"`);
    if (simple || !arranged) {
      const wallpaper = markup.indexOf(`data-testid="${simple ? 'simple-wallpaper' : 'wallpaper-button'}"`);
      expect(wallpaper).toBeGreaterThan(-1);
      expect(wallpaper).toBeLessThan(help);
    }
    const end = markup.indexOf('data-bar-end=""');
    expect(end).toBeGreaterThan(-1);
    expect(end).toBeLessThan(help);
    expect(help).toBeLessThan(black);
    expect(markup.slice(black)).not.toMatch(/<button/gu);
  });

  it('retains complete clear words, identity and keys while the empty layers are disabled', () => {
    const markup = bar({ arranged: true });
    for (const [layer, label, key] of [
      ['slide', 'Slide', 'F2'],
      ['background', 'Background', 'F3'],
      ['audio', 'Audio', 'F5'],
      ['messages', 'Messages', 'F6'],
    ] as const) {
      const clear = button(markup, `aria-label="Clear ${layer}"`);
      expect(clear).toContain(`<span data-console-label30="" data-console-motion-paint30="">${label}</span>`);
      expect(clear).toContain('disabled=""');
      expect(clear).toContain('data-dimmed="true"');
      expect(clear).toContain(`aria-keyshortcuts="${key}"`);
      expect(clear).toContain(`data-clear-identity="${layer}"`);
      expect(clear).not.toContain('<kbd');
    }
  });

  it('shows an active audio clear immediately and still counts audience timers for Clear all', () => {
    const state = initialEngineState();
    state.layers.audio = {
      id: 'placeholder',
      title: 'Placeholder',
      mediaId: null,
      volume: 1,
      loop: false,
      startedAt: 0,
    };
    show.state = state;
    const audio = button(bar({ arranged: true }), 'aria-label="Clear audio \\(on screen\\)"');
    expect(audio).toContain('data-lit="true"');
    expect(audio).not.toContain('disabled=""');
    expect(audio).toContain('<span data-console-label30="" data-console-motion-paint30="">Audio</span>');
    expect(audio).toContain('F5');
    state.layers.audio = null;
    state.layers.timer = { timerId: 'placeholder', shownAt: 0 };
    const all = button(bar({ arranged: true }), 'data-variant="strong"');
    expect(all).not.toContain('disabled=""');
    expect(all).toContain('Clear all');
  });

  it('keeps Put it back inside the same Clear all room, with Simple Undo shortcuts preserved', () => {
    show.state = { ...initialEngineState(), canPutBack: true };
    for (const simple of [false, true]) {
      const markup = bar({ simple, arranged: true });
      const putBack = button(markup, `data-testid="${simple ? 'simple-put-back' : 'put-back'}"`);
      expect(putBack).toContain('Put it back');
      expect(putBack).toContain('data-show-control="true"');
      expect(markup.indexOf('data-bar-room="clear-all"')).toBeLessThan(markup.indexOf(putBack));
      expect(markup.indexOf(putBack)).toBeLessThan(markup.indexOf('aria-label="Clear one layer"'));
      if (simple) expect(putBack).toContain('aria-keyshortcuts="Meta+Z"');
      else expect(putBack).not.toContain('aria-keyshortcuts');
    }
  });

  it('retains Black-out on words and secondary key, and respects disabled single-letter keys', () => {
    show.state = { ...initialEngineState(), blackout: true };
    const on = button(bar({ arranged: true }), 'data-testid="blackout-button"');
    expect(on).toContain('Black-out is on');
    expect(on).toContain('data-lit="true"');
    expect(on).toContain('aria-keyshortcuts="."');
    expect(on).not.toContain('aria-pressed');
    show.singleKeys = false;
    const noKeys = button(bar({ arranged: true }), 'data-testid="blackout-button"');
    expect(noKeys).not.toContain('<kbd');
    expect(noKeys).not.toContain('aria-keyshortcuts');
    expect(noKeys).toContain('Black-out is on');
  });
});
