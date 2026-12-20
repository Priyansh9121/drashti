import { expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { Button, IconButton } from './Button';
import { Play } from './icons';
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
