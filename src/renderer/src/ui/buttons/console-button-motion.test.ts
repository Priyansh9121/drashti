import { expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { Button, IconButton } from './Button';
import { Play } from '../drawing/icons';
import { MenuButton } from '../dialogs/Menu';
it('reserves original and Done words together from idle, without announcing a fictional completion', () => {
  const html = renderToStaticMarkup(
    createElement(Button, { workState: 'idle', children: 'Import', 'aria-label': 'Import files' }),
  );
  expect(html).toContain('data-console-work-label30=""');
  expect(html).toContain('<span aria-hidden="true">Done</span>');
  expect(html).not.toContain('data-done');
  expect(html).not.toContain('data-console-ring30');
  expect(html).toContain('aria-label="Import files"');
});
it('unknown busy paint differs from a measured real zero, while icon controls keep their own accessible name', () => {
  const unknown = renderToStaticMarkup(createElement(Button, { workState: 'busy', children: 'Export' }));
  const zero = renderToStaticMarkup(
    createElement(Button, { workState: 'busy', workProgress: 0, children: 'Export' }),
  );
  expect(unknown).toContain('data-console-work30="unknown"');
  expect(zero).toContain('data-console-work30="known"');
  expect(zero).toContain('transform:scaleX(0)');
  const icon = renderToStaticMarkup(
    createElement(IconButton, { icon: Play, label: 'Play', workState: 'busy' }),
  );
  expect(icon).toContain('aria-label="Play"');
  expect(icon).toContain('aria-busy="true"');
  expect(icon).not.toContain('data-console-ring30');
});

it('keeps an icon-only native menu origin connected to real work paint', () => {
  const html = renderToStaticMarkup(
    createElement(MenuButton, {
      icon: Play,
      label: 'Import',
      entries: [],
      workState: 'busy',
      workProgress: 0,
    }),
  );
  expect(html).toContain('aria-label="Import"');
  expect(html).toContain('aria-busy="true"');
  expect(html).toContain('data-console-work30="known"');
  expect(html).toContain('transform:scaleX(0)');
});

it('shows a known count to everyone: with nothing moving it is a bar at the button’s foot, an unknown one the light', () => {
  const drawn = (work: object) =>
    renderToStaticMarkup(createElement(Button, { children: 'Import…', ...work }));
  expect(drawn({ workState: 'busy', workProgress: 0.4 })).toContain('data-console-work-morph30="count"');
  expect(drawn({ workState: 'busy', workProgress: 0.4 })).toContain('transform:scaleX(0.4)');
  // Its own colour stays: the face that becomes the bar paints a ground only where it moves.
  expect(drawn({ workState: 'busy', workProgress: 0.4 })).not.toContain('--console-work-face-ground30');
  for (const work of [{ workState: 'busy' }, { workState: 'done' }, { workState: 'idle' }, {}])
    expect(drawn(work)).not.toContain('data-console-work-morph30');
});
