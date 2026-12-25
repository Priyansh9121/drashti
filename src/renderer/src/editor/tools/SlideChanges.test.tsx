import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import type { Transition } from '../../../../shared/slides/model';
import type { EditDoc, EditSlide } from '../../../../shared/decks/slide-edit';
import type * as DialogModule from '../../ui/dialogs/Dialog';
import { SlideChanges } from './SlideChanges';

// A dialog is drawn into the page's body, and there is no page here.
vi.mock('../../ui/dialogs/Dialog', async (original) => ({
  ...(await original<typeof DialogModule>()),
  Dialog: ({ subtitle, children }: { subtitle: ReactNode; children: ReactNode }) => (
    <>
      <p>{subtitle}</p>
      {children}
    </>
  ),
}));

const FADE: Transition = { kind: 'dissolve', durationMs: 800 };
const slide = (id: string, has: Partial<EditSlide> = {}): EditSlide => ({
  id,
  label: '',
  notes: '',
  background: null,
  darken: null,
  enabled: true,
  transition: null,
  autoAdvanceMs: null,
  macroId: null,
  elements: [],
  cues: [],
  ...has,
});
const docOf = (...slides: EditSlide[]): EditDoc => ({
  presentationId: 'p',
  name: 'Placeholder',
  width: 1920,
  height: 1080,
  transition: null,
  loop: false,
  groups: [{ id: 'g', name: '', color: null, slides }],
});
const page = (id: string, has: Partial<EditSlide> = {}) =>
  slide(id, { documentPage: { sha256: 'a'.repeat(64), ext: 'pdf', page: 0 }, ...has });
const nothing = () => undefined;
const draw = (doc: EditDoc, one?: EditSlide) =>
  renderToStaticMarkup(<SlideChanges doc={doc} slide={one} onChange={nothing} onClose={nothing} />);

it('says whose change it is, in slides or pages, and names what is no movement of Drashti’s', () => {
  const a = slide('a');
  expect(draw(docOf(a, slide('b')))).toContain('For all 2 slides. Point at one');
  expect(draw(docOf(a))).toContain('For its one slide.');
  expect(draw(docOf(page('a'), page('b'), page('c')))).toContain('For all 3 pages.');
  expect(draw(docOf(a, slide('b')))).toContain('aria-label="Drashti’s default"');
  expect(draw(docOf(a, slide('b')), a)).toContain('For this slide.');
  expect(draw(docOf(a, slide('b')), a)).toContain('aria-label="As the presentation"');
  const deck = slide('d', { deck: { steps: [], media: [] } });
  expect(draw(docOf(deck))).toContain('aria-label="The PowerPoint’s own"');
  expect(draw(docOf(deck, a), deck)).toContain('aria-label="The PowerPoint’s own"');
  expect(draw(docOf(deck, a), a)).toContain('aria-label="As the presentation"');
});

it('asks at its foot for all of them, and for those with their own: neither ticked at first', () => {
  const own = slide('b', { transition: FADE });
  const main = draw(docOf(slide('a'), own, slide('c', { transition: FADE })));
  expect(main).toContain('2 slides have their own; use this for them too');
  expect(draw(docOf(slide('a'), own))).toContain('1 slide has its own; use this for it too');
  expect(main).not.toContain('For all 3 slides</span>');
  const here = draw(docOf(slide('a'), own), own);
  expect(here).toContain('<span>For all 2 slides</span>');
  expect(here, 'for one slide the others are not asked about').not.toContain('its own; use');
  expect(main + here).not.toContain('checked=""');
  // Nothing to ask: no foot.
  expect(draw(docOf(slide('a')), slide('a'))).not.toContain('type="checkbox"');
  expect(draw(docOf(slide('a'), slide('b')))).not.toContain('type="checkbox"');
});
