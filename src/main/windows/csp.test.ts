import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CHAT_PAGE } from '../../shared/phones/chat';
import { pageOf } from '../../shared/bridge/bridge-page';
import { WEB_PAGES } from '../network/server/web-files';

/*
 * Every page's Content Security Policy: scripts only from the app, nothing
 * fetched from anywhere, and library media (drashti-media:) allowed only as
 * images and media, except the display copies' worker's own granted source.
 * The pages phones and tablets open over the local network
 * connect to Drashti's own feed (ws:, which the server's own header narrows
 * to this computer's address) and never name drashti-media: (they get
 * previews over HTTP, by id).
 */

const NETWORK_PAGES = new Set(Object.values(WEB_PAGES));

const RENDERER = join(__dirname, '..', '..', 'renderer');
const pages = readdirSync(RENDERER).filter((f) => f.endsWith('.html'));

function policyOf(html: string): Map<string, string[]> {
  const m = /http-equiv="Content-Security-Policy"\s+content="([^"]+)"/.exec(html);
  if (!m?.[1]) throw new Error('no Content-Security-Policy meta tag');
  return new Map(
    m[1].split(';').map((d) => {
      const [name = '', ...values] = d.trim().split(/\s+/);
      return [name, values] as const;
    }),
  );
}

describe('page security policies', () => {
  it('finds the pages', () => {
    expect(pages).toEqual(expect.arrayContaining(['index.html', 'output.html']));
  });

  it('serves the chat page to phones (alpha.23, QA23-CHAT-1) at the address the pairing gives a chat-only phone', () => {
    expect(WEB_PAGES[CHAT_PAGE]).toBe('chat.html');
    expect(pages).toContain('chat.html');
  });

  for (const page of pages.filter((p) => NETWORK_PAGES.has(p))) {
    it(`${page} (for phones): app scripts only, only Drashti's feed, no library media by scheme`, () => {
      const policy = policyOf(readFileSync(join(RENDERER, page), 'utf8'));
      expect(policy.get('default-src')).toEqual(["'self'"]);
      expect(policy.get('script-src')).toEqual(["'self'"]);
      expect(policy.get('connect-src')).toEqual(["'self'", 'ws:']);
      expect(policy.get('object-src')).toEqual(["'none'"]);
      expect(policy.get('base-uri')).toEqual(["'none'"]);
      expect(policy.get('form-action')).toEqual(["'none'"]);
      for (const [name, values] of policy) expect(values, name).not.toContain('drashti-media:');
    });
  }

  // The hidden window that draws a PDF's pages (Session 15): pdf.js's image decoders are
  // WebAssembly, and it plays no media at all.
  it('pdf.html (pictures): app scripts and WebAssembly only, no fetching, no media', () => {
    const policy = policyOf(readFileSync(join(RENDERER, 'pdf.html'), 'utf8'));
    expect(policy.get('default-src')).toEqual(["'self'"]);
    expect(policy.get('script-src')).toEqual(["'self'", "'wasm-unsafe-eval'"]);
    expect(policy.get('connect-src')).toEqual(["'self'"]);
    expect(policy.get('media-src')).toEqual(["'none'"]);
    expect(policy.get('object-src')).toEqual(["'none'"]);
    expect(policy.get('base-uri')).toEqual(["'none'"]);
    expect(policy.get('form-action')).toEqual(["'none'"]);
    for (const [name, values] of policy) expect(values, name).not.toContain('drashti-media:');
  });

  // The hidden window that makes pictures' sharpened copies (Session 26f): the pictures come through the
  // bridge, so it names no library media and plays none (QA22-L8-2: the display copies' worker has a page of its own).
  it('sharpen.html (sharpened copies): app scripts only, no fetching, no media', () => {
    const policy = policyOf(readFileSync(join(RENDERER, 'sharpen.html'), 'utf8'));
    expect(policy.get('default-src')).toEqual(["'self'"]);
    expect(policy.get('script-src')).toEqual(["'self'"]);
    expect(policy.get('connect-src')).toEqual(["'self'"]);
    expect(policy.get('img-src')).toEqual(["'self'", 'blob:']);
    expect(policy.get('font-src')).toEqual(["'none'"]);
    expect(policy.get('media-src')).toEqual(["'none'"]);
    expect(policy.get('object-src')).toEqual(["'none'"]);
    expect(policy.get('base-uri')).toEqual(["'none'"]);
    expect(policy.get('form-action')).toEqual(["'none'"]);
    for (const [name, values] of policy) expect(values, name).not.toContain('drashti-media:');
  });

  // The display copies' hidden worker (alpha.22, QA22-L8-2): it streams only its currently granted original through
  // its private Session, so it alone connects to the local media scheme, never the network, and plays no media.
  it('display-copy.html (display copies): app scripts and the private local source only, no media playback', () => {
    const policy = policyOf(readFileSync(join(RENDERER, 'display-copy.html'), 'utf8'));
    expect(policy.get('default-src')).toEqual(["'self'"]);
    expect(policy.get('script-src')).toEqual(["'self'"]);
    expect(policy.get('connect-src')).toEqual(["'self'", 'drashti-media:']);
    expect(policy.get('style-src')).toEqual(["'self'"]);
    expect(policy.get('img-src')).toEqual(["'self'", 'blob:']);
    expect(policy.get('font-src')).toEqual(["'none'"]);
    expect(policy.get('media-src')).toEqual(["'none'"]);
    expect(policy.get('object-src')).toEqual(["'none'"]);
    expect(policy.get('base-uri')).toEqual(["'none'"]);
    expect(policy.get('form-action')).toEqual(["'none'"]);
    for (const [name, values] of policy) {
      if (name !== 'connect-src') expect(values, name).not.toContain('drashti-media:');
    }
  });

  // The window for Zoom (Session 48): the stream's picture is a capture, set on its video directly, so it
  // loads no media at all.
  it('zoom.html (the window for Zoom): app scripts only, no fetching, no media by address', () => {
    const policy = policyOf(readFileSync(join(RENDERER, 'zoom.html'), 'utf8'));
    expect(policy.get('default-src')).toEqual(["'self'"]);
    expect(policy.get('script-src')).toEqual(["'self'"]);
    expect(policy.get('connect-src')).toEqual(["'self'"]);
    expect(policy.get('media-src')).toEqual(["'none'"]);
    expect(policy.get('object-src')).toEqual(["'none'"]);
    expect(policy.get('base-uri')).toEqual(["'none'"]);
    expect(policy.get('form-action')).toEqual(["'none'"]);
    for (const [name, values] of policy) expect(values, name).not.toContain('drashti-media:');
  });

  // The lock screen (Session 54, access by Gmail), before this computer is let in: nothing of the library.
  it('lock.html (the lock screen): app scripts only, no fetching, no media but the film among its own files', () => {
    const policy = policyOf(readFileSync(join(RENDERER, 'lock.html'), 'utf8'));
    expect(policy.get('default-src')).toEqual(["'self'"]);
    expect(policy.get('script-src')).toEqual(["'self'"]);
    expect(policy.get('connect-src')).toEqual(["'self'"]);
    expect(policy.get('media-src')).toEqual(["'self'"]);
    expect(policy.get('object-src')).toEqual(["'none'"]);
    expect(policy.get('base-uri')).toEqual(["'none'"]);
    expect(policy.get('form-action')).toEqual(["'none'"]);
    for (const [name, values] of policy) expect(values, name).not.toContain('drashti-media:');
  });

  // The Access List (Session 54, E4): the owner's list comes through the bridge, from the main process only, so
  // the page fetches nothing and shows no media.
  it('access-list.html (the Access List): app scripts only, no fetching, no media', () => {
    const policy = policyOf(readFileSync(join(RENDERER, 'access-list.html'), 'utf8'));
    expect(policy.get('default-src')).toEqual(["'self'"]);
    expect(policy.get('script-src')).toEqual(["'self'"]);
    expect(policy.get('connect-src')).toEqual(["'self'"]);
    expect(policy.get('media-src')).toEqual(["'none'"]);
    expect(policy.get('object-src')).toEqual(["'none'"]);
    expect(policy.get('base-uri')).toEqual(["'none'"]);
    expect(policy.get('form-action')).toEqual(["'none'"]);
    for (const [name, values] of policy) expect(values, name).not.toContain('drashti-media:');
  });

  // The Lower Thirds studio (Session 55, Part 16): the lower thirds come through the bridge, its preview draws them
  // over a plain backdrop, so the page fetches nothing and shows no media.
  // alpha.22: the library's pictures as images only (the hall's wallpaper behind its preview), never a video or a
  // sound: Live behind it is a still the main process sends (main/lower-thirds/studio-live.ts).
  // alpha.28 (the lead, 10 Dec 2026): media from the app's own files only ('self'), so its preview plays a Max
  // template's Blender light as the screens do; no blob:, data:, drashti-media: or remote media, nothing else loosened.
  it('lower-thirds.html (the Lower Thirds studio): app scripts only, no fetching, the library only as pictures, only its own media', () => {
    const html = readFileSync(join(RENDERER, 'lower-thirds.html'), 'utf8');
    const policy = policyOf(html);
    expect([...policy.keys()]).toEqual([
      'default-src',
      'script-src',
      'style-src',
      'img-src',
      'font-src',
      'media-src',
      'connect-src',
      'object-src',
      'base-uri',
      'form-action',
    ]);
    expect(policy.get('default-src')).toEqual(["'self'"]);
    expect(policy.get('script-src')).toEqual(["'self'"]);
    expect(policy.get('style-src')).toEqual(["'self'", "'unsafe-inline'"]);
    expect(policy.get('font-src')).toEqual(["'self'", 'data:']);
    expect(policy.get('connect-src')).toEqual(["'self'"]);
    expect(policy.get('media-src')).toEqual(["'self'"]);
    expect(policy.get('img-src')).toEqual(["'self'", 'data:', 'drashti-media:']);
    expect(policy.get('object-src')).toEqual(["'none'"]);
    expect(policy.get('base-uri')).toEqual(["'none'"]);
    expect(policy.get('form-action')).toEqual(["'none'"]);
    for (const [name, values] of policy)
      if (name !== 'img-src') expect(values, name).not.toContain('drashti-media:');
  });

  it('tools.html: app scripts only, no fetching or media playback', () => {
    const policy = policyOf(readFileSync(join(RENDERER, 'tools.html'), 'utf8'));
    expect(policy.get('default-src')).toEqual(["'self'"]);
    expect(policy.get('script-src')).toEqual(["'self'"]);
    expect(policy.get('connect-src')).toEqual(["'self'"]);
    expect(policy.get('media-src')).toEqual(["'none'"]);
    expect(policy.get('img-src')).toEqual(["'self'", 'data:', 'drashti-media:']);
    expect(policy.get('object-src')).toEqual(["'none'"]);
    expect(policy.get('base-uri')).toEqual(["'none'"]);
    expect(policy.get('form-action')).toEqual(["'none'"]);
    for (const [name, values] of policy)
      if (name !== 'img-src') expect(values, name).not.toContain('drashti-media:');
  });

  // Picture in Picture's window (alpha.28 P8): it draws its preview as plain boxes and words, never a picture of the
  // library's, so it names no drashti-media: at all, plays nothing and fetches nothing.
  it('pip.html (the Picture in Picture window): app scripts only, no fetching, no library media, no playback', () => {
    const policy = policyOf(readFileSync(join(RENDERER, 'pip.html'), 'utf8'));
    expect(policy.get('default-src')).toEqual(["'self'"]);
    expect(policy.get('script-src')).toEqual(["'self'"]);
    expect(policy.get('style-src')).toEqual(["'self'", "'unsafe-inline'"]);
    expect(policy.get('connect-src')).toEqual(["'self'"]);
    expect(policy.get('img-src')).toEqual(["'self'", 'data:']);
    expect(policy.get('media-src')).toEqual(["'none'"]);
    expect(policy.get('font-src')).toEqual(["'self'", 'data:']);
    expect(policy.get('object-src')).toEqual(["'none'"]);
    expect(policy.get('base-uri')).toEqual(["'none'"]);
    expect(policy.get('form-action')).toEqual(["'none'"]);
    expect([...policy.keys()].sort()).toEqual([
      'base-uri',
      'connect-src',
      'default-src',
      'font-src',
      'form-action',
      'img-src',
      'media-src',
      'object-src',
      'script-src',
      'style-src',
    ]);
    for (const [name, values] of policy) expect(values, name).not.toContain('drashti-media:');
  });

  const ownRules = new Set([
    'camera.html',
    'pdf.html',
    'sharpen.html',
    'display-copy.html',
    'zoom.html',
    'lock.html',
    'access-list.html',
    'lower-thirds.html',
    'tools.html',
    'pip.html',
  ]);
  it('camera.html is camera-only, outside the ordinary HTTP pages and Electron bridge, with its WSS scheme narrowed by the server header', () => {
    expect(NETWORK_PAGES.has('camera.html')).toBe(false);
    expect(pageOf('file:///placeholder/out/renderer/camera.html')).toBeNull();
    const policy = policyOf(readFileSync(join(RENDERER, 'camera.html'), 'utf8'));
    expect(policy.get('default-src')).toEqual(["'self'"]);
    expect(policy.get('script-src')).toEqual(["'self'"]);
    expect(policy.get('style-src')).toEqual(["'self'", "'unsafe-inline'"]);
    expect(policy.get('connect-src')).toEqual(["'self'", 'wss:']);
    expect(policy.get('img-src')).toEqual(["'self'", 'data:', 'blob:']);
    expect(policy.get('media-src')).toEqual(["'self'", 'blob:']);
    expect(policy.get('font-src')).toEqual(["'self'", 'data:']);
    expect(policy.get('object-src')).toEqual(["'none'"]);
    expect(policy.get('base-uri')).toEqual(["'none'"]);
    expect(policy.get('form-action')).toEqual(["'none'"]);
    expect([...policy.keys()].sort()).toEqual([
      'base-uri',
      'connect-src',
      'default-src',
      'font-src',
      'form-action',
      'img-src',
      'media-src',
      'object-src',
      'script-src',
      'style-src',
    ]);
    for (const [name, values] of policy) expect(values, name).not.toContain('drashti-media:');
  });
  for (const page of pages.filter((p) => !NETWORK_PAGES.has(p) && !ownRules.has(p))) {
    it(`${page}: app scripts only, no fetching, media only as images and media`, () => {
      const policy = policyOf(readFileSync(join(RENDERER, page), 'utf8'));
      expect(policy.get('default-src')).toEqual(["'self'"]);
      expect(policy.get('script-src')).toEqual(["'self'"]);
      expect(policy.get('connect-src')).toEqual(["'self'"]);
      expect(policy.get('object-src')).toEqual(["'none'"]);
      expect(policy.get('base-uri')).toEqual(["'none'"]);
      expect(policy.get('form-action')).toEqual(["'none'"]);
      for (const [name, values] of policy) {
        if (name === 'img-src' || name === 'media-src') continue;
        expect(values, name).not.toContain('drashti-media:');
      }
      expect(policy.get('media-src')).toContain('drashti-media:');
    });
  }
});
