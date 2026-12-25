import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setDrawsWithoutChip } from './chipless';
import { useReviewedEnvironment } from './lower-third-environment';

/*
 * A screen's graphics chip, as a lower third reads it (useReviewedEnvironment().gpu). The operator's windows say so on
 * their root (data-chip); a page that draws the show (an output, the stream's page: body.output) never does, and is told
 * in its context instead (render/lower-third/chipless.ts), as its slide transitions read it.
 */
function page(classes: readonly string[], chip?: string) {
  vi.stubGlobal('document', {
    documentElement: { dataset: chip === undefined ? {} : { chip } },
    body: { classList: { contains: (name: string) => classes.includes(name) } },
    visibilityState: 'visible',
  });
}
function Probe() {
  const environment = useReviewedEnvironment(true, false, 'bold');
  return createElement('i', { 'data-gpu': String(environment.gpu), 'data-scope': environment.scope });
}
const read = () => {
  const html = renderToStaticMarkup(createElement(Probe));
  return { gpu: /data-gpu="(\w+)"/u.exec(html)?.[1], scope: /data-scope="(\w+)"/u.exec(html)?.[1] };
};

afterEach(() => {
  vi.unstubAllGlobals();
  setDrawsWithoutChip(false);
});

describe('a lower third’s graphics chip on each kind of page', () => {
  it('an audience screen with a chip draws with it (it never sets data-chip)', () => {
    page(['output']);
    setDrawsWithoutChip(false);
    expect(read()).toEqual({ gpu: 'true', scope: 'output' });
  });

  it('an audience screen told it draws without one does not', () => {
    page(['output']);
    setDrawsWithoutChip(true);
    expect(read()).toEqual({ gpu: 'false', scope: 'output' });
  });

  it('a root that says so keeps its own word', () => {
    page(['output'], 'no');
    expect(read().gpu).toBe('false');
    page(['output'], 'yes');
    setDrawsWithoutChip(true);
    expect(read().gpu).toBe('true');
  });

  it('every other page is as before: unknown until its root says, and never on the operator', () => {
    page([]);
    expect(read().gpu).toBe('false');
    page(['operator']);
    expect(read()).toEqual({ gpu: 'false', scope: 'operator' });
    page(['operator'], 'yes');
    expect(read()).toEqual({ gpu: 'false', scope: 'operator' });
  });
});
