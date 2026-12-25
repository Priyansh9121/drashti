import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import { endWindow, freshWindow } from './fresh-window';

/*
 * Every "What is this?" a target of at least 24 × 24 px (WCAG 2.5.8, the redesign's rule; qtargets, alpha.24): the
 * compact ?, the sabha flow's (and the top bar's beside Stream and Phones until alpha.27), was 20 × 20 px until then. It
 * is now 24 px square in the 20 px room it had (its margin gives 2 px back on each side), so no bar grows
 * (help-targets.spec.ts measures it in the window). Drawn to markup: unit tests run without a page.
 */

/** A ?'s class names, drawn with Help on in Pro Mode, compact or not. */
async function classesOf(compact: boolean): Promise<string[]> {
  freshWindow('pro', true);
  const { useWhatIsThis } = await import('./WhatIsThis');
  function Asker() {
    return useWhatIsThis('stream', { compact }).button;
  }
  const markup = renderToStaticMarkup(createElement(Asker));
  return /<button[^>]*class="([^"]*)"/u.exec(markup)?.[1]?.split(' ') ?? [];
}

/** The top bar as a new start of the window draws it in Pro Mode, Help on or off: each ? or ?'s room in it. */
async function topBarAsks(helpOn: boolean): Promise<string[]> {
  freshWindow('pro', helpOn);
  const { Header } = await import('../operator/top-bar/Header');
  const markup = renderToStaticMarkup(
    createElement(Header, { platform: 'win32', onOpenScreens: () => undefined }),
  );
  return [...markup.matchAll(/data-what-is-this(?:-room)?=""|data-testid="what-is-this-[^"]*"/gu)].map(
    (m) => m[0],
  );
}

/** A panel dialog's ? (Stream's) as a new start of the window draws it: its element, test id and class names. */
async function dialogAsk(
  mode: 'pro' | 'simple',
  helpOn: boolean,
): Promise<{ tag: string; id: string | null; classes: string[] } | null> {
  freshWindow(mode, helpOn);
  const { DialogAsk } = await import('./WhatIsThis');
  const markup = renderToStaticMarkup(createElement(DialogAsk, { topic: 'stream' }));
  // The ? itself (its tooltip's span round it), or its room.
  const m = /<(button)([^>]*)>/u.exec(markup) ?? /<(span)([^>]*data-what-is-this-room[^>]*)>/u.exec(markup);
  if (!m) return null;
  return {
    tag: m[1] ?? '',
    id: /data-testid="([^"]*)"/u.exec(m[2] ?? '')?.[1] ?? null,
    classes: (/class="([^"]*)"/u.exec(m[2] ?? '')?.[1] ?? '').split(' '),
  };
}

afterEach(endWindow);

describe('every What is this? is a target of at least 24 × 24 px', () => {
  it('the compact ? (the sabha flow’s; the top bar’s too until alpha.27) is 24 px square, in the 20 px room it had', async () => {
    const classes = await classesOf(true);
    expect(classes).toEqual(expect.arrayContaining(['h-6', 'w-6', '-m-0.5']));
    expect(classes).not.toContain('h-5');
    expect(classes).not.toContain('w-5');
  });

  it('every other ? is 24 px square, as before, taking its own room', async () => {
    const classes = await classesOf(false);
    expect(classes).toEqual(expect.arrayContaining(['h-6', 'w-6']));
    expect(classes).not.toContain('-m-0.5');
  });

  it('the top bar has no ? and no ?’s room, Help on or off: since alpha.27 (ui-top11, the lead’s call A) Stream’s and Phones’ are in their panels', async () => {
    expect(await topBarAsks(false)).toEqual([]);
    expect(await topBarAsks(true)).toEqual([]);
  });

  it('a panel dialog’s ? (Stream’s, Phones’) is 24 px square with Help on, its room held at that size with Help off, and there is none in Simple Mode', async () => {
    const on = await dialogAsk('pro', true);
    expect(on?.tag).toBe('button');
    expect(on?.id).toBe('what-is-this-stream');
    expect(on?.classes).toEqual(expect.arrayContaining(['h-6', 'w-6']));
    expect(on?.classes).not.toContain('-m-0.5');
    const off = await dialogAsk('pro', false);
    expect(off?.tag).toBe('span');
    expect(off?.classes).toEqual(expect.arrayContaining(['h-6', 'w-6']));
    expect(await dialogAsk('simple', true)).toBeNull();
  });
});
