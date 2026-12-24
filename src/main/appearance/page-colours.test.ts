import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { APPROVED_APPEARANCES_30 } from '../../shared/appearance/approved-appearance30';
import { PAGES } from '../../shared/bridge-page';
import { createConsoleAppearanceService } from './appearance-service';
import { ACCESS_PAGE_COLOUR, coloursFor } from './page-colours';

/*
 * What each page is told to draw in (alpha.31): the access page keeps to Eclipse Night and hears the one colour its sky
 * ends on; every other page's answer is the appearance chosen, untouched.
 */
const OPENS_IN = '--world-opens-in';
const at = (page: string) => `file:///Applications/Drashti.app/out/renderer/${page}.html`;
const service = () =>
  createConsoleAppearanceService({
    userData: mkdtempSync(join(tmpdir(), 'drashti-page-colours-')),
    say: () => undefined,
  });

describe('what a page is told to draw in', () => {
  it('the access page: Eclipse Night, and the window colour of the appearance chosen, for each there is', () => {
    const appearance = service();
    for (const { id, colours } of APPROVED_APPEARANCES_30) {
      expect(appearance.choose(id)).toBe(true);
      const now = coloursFor(appearance, null, at('lock'));
      expect(now.id, id).toBe(ACCESS_PAGE_COLOUR);
      expect(now.vars[OPENS_IN], id).toBe(colours.ink);
      // That one word more, and nothing else.
      const { [OPENS_IN]: _colour, ...vars } = now.vars;
      expect({ ...now, vars }, id).toEqual(appearance.nowFor(null, ACCESS_PAGE_COLOUR));
    }
    // Words a start adds to its address change nothing.
    expect(coloursFor(appearance, null, `${at('lock')}?warmUp=skip`).id).toBe(ACCESS_PAGE_COLOUR);
  });

  it('a colour that is no plain one, or cannot be read, is not said: the page is as without it', () => {
    const appearance = service();
    const nowFor = appearance.nowFor.bind(appearance);
    const plain = nowFor(null, ACCESS_PAGE_COLOUR);
    expect(plain.vars).not.toHaveProperty(OPENS_IN);
    for (const broken of [
      '',
      'red',
      '#fff',
      '#0605050a',
      '#06050g',
      ' #060505',
      '#060505\n',
      '#060505; background: url(https://example.com/a.png)',
      'var(--color-fg)',
      undefined,
      null,
      60505,
    ])
      expect(
        coloursFor({ nowFor, background: () => broken as string }, null, at('lock')),
        String(broken),
      ).toEqual(plain);
    const unreadable = () => {
      throw new Error('No approved colour for this computer.');
    };
    expect(coloursFor({ nowFor, background: unreadable }, null, at('lock'))).toEqual(plain);
  });

  it('every other page, and an address that is none, hears the appearance chosen and nothing more', () => {
    const appearance = service();
    for (const id of ['s82', 's75', ACCESS_PAGE_COLOUR]) {
      expect(appearance.choose(id)).toBe(true);
      const chosen = appearance.nowFor(null);
      expect(chosen.id).toBe(id);
      expect(chosen.vars).not.toHaveProperty(OPENS_IN);
      for (const url of [
        ...PAGES.filter((page) => page !== 'lock').map(at),
        `${at('lock')}?doing=order`,
        `${at('lock')}?warmUp=skip&doing=order`,
        'https://example.com/other.html',
        '',
      ])
        expect(coloursFor(appearance, null, url), `${id} ${url}`).toEqual(chosen);
    }
  });
});
