import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { OrderedSlide } from '../../../shared/order';
import type { PlaylistItemInfo } from '../../../shared/playlists';
import { ItemBody } from '../playlists/OpenPlaylist';
import { SlideRow } from '../playlists/SlideRow';
import { LIVE_TOOLS } from './live-tools';
import { LayerBar } from './LayerBar';
import { ToolRail } from './ToolRail';

// Render the real components: a colour identity must retain the existing words, icons and show state.
const rail = () =>
  renderToStaticMarkup(
    createElement(ToolRail, {
      eligible: LIVE_TOOLS.map((tool) => tool.id),
      selected: 'messages',
      statuses: [],
      roving: 'audio',
      bodyId: (id) => `placeholder-${id}`,
      onFocusTool: () => undefined,
      onSelect: () => undefined,
      registerTrigger: () => undefined,
    }),
  );

const media = (kind: 'audio' | 'video' | 'image'): PlaylistItemInfo => ({
  id: `placeholder-${kind}`,
  kind: 'media',
  label: `Placeholder ${kind}`,
  mediaId: `placeholder-${kind}`,
  media: kind,
  missing: true,
  unplayable: null,
  timers: [],
});

const slideRow = (name: string, color: string | null, firstOfRun = true, live = false) => {
  const at: OrderedSlide = {
    position: 0,
    occurrence: 0,
    group: { id: 'placeholder-group', name, color },
    slide: {
      id: 'placeholder-slide',
      index: 0,
      label: '',
      notes: '',
      cues: [],
      transition: null,
      autoAdvanceMs: null,
      macroId: null,
      slide: { id: 'placeholder-slide', width: 1920, height: 1080, background: '#000000', elements: [] },
    },
  };
  return renderToStaticMarkup(
    createElement(SlideRow, {
      at,
      number: 1,
      label: 'Placeholder_1',
      line: 'Placeholder words',
      firstOfRun,
      live,
      onClick: () => undefined,
    }),
  );
};

describe('UI29 tool identity', () => {
  it('gives every tool its own decorative icon chip and keeps its name and roving stop', () => {
    const html = rail();
    expect(html.match(/data-tool-icon=/gu) ?? [], 'one chip per tool').toHaveLength(LIVE_TOOLS.length);
    for (const tool of LIVE_TOOLS) {
      expect(html).toContain(`data-tool-icon="${tool.id}"`);
      expect(html).toContain(`aria-label="${tool.name}"`);
      expect(html).toContain(`>${tool.name}</span>`);
    }
    expect(html.match(/tabindex="0"/gu)).toHaveLength(1);
    expect(html).toContain('aria-expanded="true"');
  });

  it('gives every existing clear its layer identity while keeping explicit names and empty state', () => {
    const html = renderToStaticMarkup(
      createElement(LayerBar, {
        platform: 'darwin',
        run: () => undefined,
      }),
    );
    for (const layer of ['slide', 'background', 'audio', 'messages']) {
      expect(html).toContain(`data-clear-identity="${layer}"`);
      expect(html).toContain(`aria-label="Clear ${layer}"`);
    }
    expect(html).toContain('data-dimmed="true"');
    expect(html).toContain('disabled=""');
    expect(html.match(/data-clear-identity-dot=/gu) ?? []).toHaveLength(4);
  });

  it.each([
    ['audio', 'audio'],
    ['video', 'video-inputs'],
    ['image', 'background'],
  ] as const)(
    'marks a playlist %s with the matching identity and retains its kind in words',
    (kind, identity) => {
      const html = renderToStaticMarkup(createElement(ItemBody, { item: media(kind), live: false }));
      expect(html).toContain(`data-playlist-identity="${identity}"`);
      expect(html).toContain('data-testid="item-what"');
      expect(html).toContain(`Placeholder ${kind}`);
    },
  );
});

describe('UI29 group bars', () => {
  it('shows a named colour bar even when a group has no saved colour', () => {
    const html = slideRow('Verse 2', null);
    const bar = /<span[^>]*data-testid="group-color"[^>]*>/u.exec(html)?.[0] ?? '';
    expect(bar).not.toContain('background:transparent');
    expect(bar).toContain('data-group-name="Verse 2"');
    expect(html).toContain('data-testid="slide-group"');
    expect(html).toContain('Verse 2');
  });

  it('keeps a presentation’s saved colour ahead of its name’s fallback and leaves LIVE explicit', () => {
    const html = slideRow('Chorus', '#467abc', true, true);
    expect(html).toContain('#467abc');
    expect(html).toContain('aria-current="true"');
    expect(html).toContain('Chorus (live)');
    expect(html).toContain('data-testid="group-color"');
  });

  it('names the group for every slide, including slides after the visible group heading', () => {
    const html = slideRow('Chorus', null, false);
    expect(html).toContain('aria-label="Placeholder_1: Placeholder words, Chorus"');
    expect(html).not.toContain('data-testid="slide-group"');
  });
});
