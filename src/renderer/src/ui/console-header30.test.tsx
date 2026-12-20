import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { ConsoleBrandTile, ConsoleModeGroup } from './ConsoleHeaderParts';

it('draws the approved Gujarati letter tile as decoration beside the existing name', () => {
  const html = renderToStaticMarkup(createElement(ConsoleBrandTile));
  expect(html).toContain('data-console-brand-tile=""');
  expect(html).toContain('aria-hidden="true"');
  expect(html).toContain('>દ</span>');
});

it.each(['pro', 'simple'] as const)('keeps one native mode action beside the current %s segment', (mode) => {
  const action = mode === 'pro' ? 'Simple Mode' : 'Pro Mode';
  const html = renderToStaticMarkup(
    createElement(ConsoleModeGroup, {
      mode,
      children: createElement('button', { 'aria-label': action }, action),
    }),
  );
  expect(html).toContain(`data-console-mode="${mode}"`);
  expect(html).toContain(`aria-label="Interface mode: ${mode === 'pro' ? 'Pro' : 'Simple'}"`);
  expect(html.match(/<button\b/gu)).toHaveLength(1);
  expect(html).toContain(`aria-label="${action}"`);
  const current = html.indexOf('data-console-mode-current');
  const button = html.indexOf('<button');
  expect(mode === 'pro' ? current < button : button < current).toBe(true);
});
