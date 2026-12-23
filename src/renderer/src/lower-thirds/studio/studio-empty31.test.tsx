import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { type LowerThird, NEW_LOWER_THIRD } from '../../../../shared/lower-thirds';
import { StudioApp } from './StudioApp';
import { inputOf } from './studio-store';

/*
 * alpha.31: the studio with nothing made yet is plain at a glance: its list says so with one lit key that makes the
 * first (New's own action), and Save and Show say why they cannot be pressed. With one made, it is as it was.
 * Placeholder words only.
 */

const studio = vi.hoisted((): { state: Record<string, unknown> } => ({ state: {} }));
vi.mock('./studio-store', async (original) => ({
  ...(await original<object>()),
  useStudio: (select: (s: Record<string, unknown>) => unknown) => select(studio.state),
}));
vi.mock('./StudioPreview', () => ({ StudioPreview: () => null }));

const made: LowerThird = { ...NEW_LOWER_THIRD, id: 'placeholder-1', lines: ['Placeholder name', '', ''] };
const blank = inputOf({ ...NEW_LOWER_THIRD, lines: [] });
const REASON = 'Type a first line to save it.';

beforeEach(() => {
  studio.state = {
    list: [],
    id: null,
    draft: blank,
    saved: null,
    saving: false,
    problem: null,
    tab: 'words',
    asking: null,
    deleted: null,
    play: 0,
    live: undefined,
  };
});

const draw = (state: Record<string, unknown> = {}): string => {
  Object.assign(studio.state, state);
  return renderToStaticMarkup(createElement(StudioApp));
};
/** The opening tag of what has this test id. */
const tag = (html: string, testId: string): string =>
  new RegExp(`<[a-z]+[^>]*data-testid="${testId}"[^>]*>`, 'u').exec(html)?.[0] ?? '';
const isOff = (button: string): boolean => / disabled=""/u.test(button);

describe('the Lower Thirds studio with nothing made yet', () => {
  it('its list says so, in the app’s one empty state, with one lit key that makes the first', () => {
    const html = draw();
    expect(html).toContain('No lower thirds yet');
    expect(html).toContain('Make your first one, or start from Templates.');
    expect(tag(html, 'studio-empty')).toContain('data-empty="compact"');
    const key = tag(html, 'studio-empty-new');
    expect(key).toContain('data-variant="primary"');
    expect(isOff(key)).toBe(false);
    // 32 px, the least a press needs.
    expect(key).toMatch(/\bh-8\b/u);
    expect(html).toContain('New lower third');
    expect(html).not.toContain('None yet');
  });

  it('Save and Show say why they cannot be pressed, in words and to a screen reader', () => {
    const html = draw();
    expect(tag(html, 'studio-save-waits')).toContain('id="studio-save-waits"');
    expect(tag(html, 'studio-save-waits')).not.toContain('sr-only');
    for (const id of ['studio-show', 'lower-third-save']) {
      expect(isOff(tag(html, id)), id).toBe(true);
      expect(tag(html, id), id).toContain('aria-describedby="studio-save-waits"');
      expect(tag(html, id), id).toContain(`title="${REASON}"`);
    }
  });

  it('its first line typed: Save is the one lit key, and the reason is gone', () => {
    const html = draw({ draft: { ...blank, lines: ['Placeholder name', '', ''] } });
    expect(tag(html, 'studio-empty-new')).toContain('data-variant="secondary"');
    expect(isOff(tag(html, 'lower-third-save'))).toBe(false);
    expect(isOff(tag(html, 'studio-show'))).toBe(false);
    expect(html).not.toContain(REASON);
  });

  it('under a notice the reason is still said, without taking its room', () => {
    const html = draw({ deleted: { ids: ['placeholder-1'], name: 'Placeholder name' } });
    expect(tag(html, 'studio-deleted')).not.toBe('');
    expect(tag(html, 'studio-save-waits')).toContain('sr-only');
    expect(tag(html, 'lower-third-save')).toContain(`title="${REASON}"`);
  });
});

describe('the studio with one made, or its list not read yet', () => {
  it('lists it, with no empty state and no reason', () => {
    const open = inputOf(made);
    const html = draw({ list: [made], id: made.id, draft: open, saved: open });
    expect(tag(html, 'studio-row')).not.toBe('');
    expect(tag(html, 'studio-list')).toMatch(/^<ul/u);
    expect(html).not.toContain('No lower thirds yet');
    expect(html).not.toContain(REASON);
  });

  it('never says there are none before it knows', () => {
    expect(draw({ list: null })).not.toContain('No lower thirds yet');
  });
});
