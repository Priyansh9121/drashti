import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PdfTools, type PdfToolsProps } from './PdfTools';

const PAGE_ACTIONS = [
  'Cut edges…',
  'Swap this page…',
  'Copy pages out…',
  'Split in two…',
  'Words on every page…',
];
const GO_ON = [
  'Highlight',
  'Underline',
  'Circle',
  'Draw',
  'Write',
  'Cross out',
  'Cover',
  'Turn page',
  'Add pages…',
  'All pages…',
  'Make a slide…',
  'Save as PDF…',
];

function tools(change: Partial<PdfToolsProps> = {}): string {
  const act = () => undefined;
  return renderToStaticMarkup(
    createElement(PdfTools, {
      all: true,
      tool: null,
      underlined: false,
      struckThrough: false,
      pages: 1,
      blocked: false,
      saving: false,
      copied: 0,
      canTurn: true,
      canSplit: true,
      onTool: act,
      onTurn: act,
      onCut: act,
      onAdd: act,
      onAllPages: act,
      onMakeSlide: act,
      onSave: act,
      onSwap: act,
      onCopyOut: act,
      onSplit: act,
      onEveryPage: act,
      ...change,
    }),
  );
}

/** Whether the button with exactly this name is disabled in the markup (undefined: no such button). */
function disabled(markup: string, name: string): boolean | undefined {
  for (const match of markup.matchAll(/<button([^>]*)>(.*?)<\/button>/gsu)) {
    const label = (match[2] ?? '').replace(/<[^>]*>/gu, '').trim();
    if (label === name) return /\sdisabled=""/u.test(match[1] ?? '');
  }
  return undefined;
}

// x85's page actions (alpha.21, taken from alpha.22): only they wait while the stream is on air or recording; every
// PDF control alpha.21 already had goes on during a show (the lead's 19:19 ruling on x82's guard).
describe('PDF pages while the stream is on air or recording', () => {
  it('waits with cutting, swapping, copying out, splitting and words on every page only, and says why', () => {
    const onAir = tools({ pagesWait: true });
    for (const name of PAGE_ACTIONS) expect(disabled(onAir, name), name).toBe(true);
    for (const name of GO_ON) expect(disabled(onAir, name), name).toBe(false);
    expect(onAir).toContain('data-testid="pdf-pages-wait"');
    expect(onAir).toContain('Cut edges waits until the stream and recording are off.');
    expect(onAir).toContain(
      'Swap, Copy out, Split and Words on every page wait until the stream and recording are off.',
    );
  });

  it('offers every page action once both are off, with no waiting note', () => {
    const offAir = tools({ pagesWait: false });
    for (const name of [...PAGE_ACTIONS, ...GO_ON]) expect(disabled(offAir, name), name).toBe(false);
    expect(offAir).not.toContain('data-testid="pdf-pages-wait"');
  });

  it('has the few things people do most in front, and says what is done to the pages ticked', () => {
    const few = tools({ all: false, pages: 3 });
    for (const name of ['Swap this page…', 'Split in two…', 'Cover'])
      expect(disabled(few, name)).toBeUndefined();
    expect(disabled(few, 'Turn 3 pages')).toBe(false);
    expect(disabled(few, 'Turn page')).toBeUndefined();
  });
});
