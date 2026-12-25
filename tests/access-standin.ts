import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { ACCESS_LIST_URL } from '../src/shared/access/access-config';
import type { AccessComputer, AccessGrant } from '../src/shared/access/access-protocol';
import {
  ACCESS_LIST_DIR,
  callBody,
  core,
  linkParams,
  PLACEHOLDER_APPROVER,
  readAnswer,
  TestList,
  type LinkPage,
  type TestListOptions,
} from './access-core';

/*
 * A stand-in for the access list (Session 54, E1), on 127.0.0.1 only, for every test that starts Drashti:
 * the list's own access-list/core.js behind Node's HTTP server, with the Sheet in memory, a mailbox the test
 * reads (a token, an Approve link), the list's clock that a test moves, and a signing key made for the test.
 * Drashti is pointed at it by a test switch that a packaged Drashti ignores (src/main/access/client.ts).
 *
 * It answers as Google's web app does: a POST to …/exec is answered with a redirect to a one-time address
 * (Google's is on script.googleusercontent.com), whose GET gives the answer, each with Google's
 * Access-Control-Allow-Origin: *, so a page on another site may read it. An Approve or Reject link opens the link page
 * (access-list/page/index.html, x38), served from a second address on 127.0.0.1 as GitHub Pages serves it, a site of
 * its own, with the stand-in's address in place of the list's: its calls reach the stand-in as they reach Google, and
 * `linkCalls` says whether each carried a cookie (a sign-in). A test can also make it say nothing, answer an error,
 * leave its answers unsigned, or change them on the way (`tamper`). `pageUrl` gives the page a link sent before x38
 * opened on the web app itself (access-list/Link.html, as Apps Script makes it), whose button reaches the list as
 * google.script.run does.
 */

const EXEC = '/macros/s/stand-in/exec';
const LINK = '/macros/s/stand-in/link';
const PAGE = '/macros/s/stand-in/page';
const RUN = '/macros/s/stand-in/run';
const ECHO = '/macros/echo';
/** The tag Code.js's page_ adds to Link.html's page (`addMetaTag('viewport', …)`), as Apps Script writes it. */
const VIEWPORT = '<meta name="viewport" content="width=device-width, initial-scale=1">';
/** Where GitHub Pages serves the link page (core.js's own address, https://priyansh9121.github.io/drashti/access/). */
const LINK_PAGE_PATH = '/drashti/access/';
/** Google's answers may be read by a page on any site (the link page's calls). */
const ANY_SITE = { 'access-control-allow-origin': '*' };

export type StandInMode = 'answer' | 'silent' | 'error' | 'unsigned';

export interface AccessStandIn {
  /** The web app's address, as Drashti calls it. */
  url: string;
  /** The stand-in's public key, SPKI in base64 (what Drashti has built in, for the real list). */
  publicKey: string;
  /** The owner's (the approver's) placeholder address. */
  approver: string;
  /** The list itself: its Sheet (a test may type in it), mailbox, clock and limits. */
  list: TestList;
  /** Every call's op, in order (as the list read it). */
  calls: string[];
  /** Every call that reached the stand-in, answered or not (a silent or error stand-in's too). */
  tries: number;
  /** As the list answers; never (Drashti hears nothing); 503; or unsigned. */
  mode: StandInMode;
  /** The list has heard, and its answer waits for this: Drashti as it stands while an answer is on the way. */
  wait: Promise<void> | null;
  /** Answer each POST with Google's redirect (the default), or at once. */
  redirect: boolean;
  /** Change each answer on its way (a forged or replayed answer). */
  tamper: ((answer: { payload: string; sig: string }) => { payload: string; sig: string }) | null;
  /** Each call from the link page (x38), in order: read or answer, and whether it carried a cookie. */
  linkCalls: { call: string; cookie: boolean }[];
  /**
   * The button on an Approve or Reject link's page, pressed (as the approver would), with a length and a mode
   * (Session 55: 'pro' or 'simple') when given; none given, the page's own first choices.
   */
  press(link: string, length?: string, mode?: string): LinkPage;
  /**
   * The page a link sent before x38 opens (to the web app itself: access-list/Link.html, as Apps Script makes it), for
   * this link's request. A link now opens the link page itself.
   */
  pageUrl(link: string): string;
  /**
   * A grant for this Gmail on this computer, made the real way (asked for, approved by the link, the
   * token from its email used; the approver's own through Let me in), for a test that starts Drashti let in: with Pro
   * access unless the test asks for Simple (Session 55), so every spec runs in Pro Mode as before.
   */
  grant(gmail: string, computer: AccessComputer, o?: { mode?: 'pro' | 'simple' }): AccessGrant;
  /** The owner gives a Gmail another mode (the Access List's Change the mode…): its computers hear it at their next check. */
  setMode(gmail: string, mode: 'pro' | 'simple'): void;
  close(): Promise<void>;
}

/**
 * An Apps Script HTML template made into its page, as far as Link.html uses one: `<? code ?>` run, and
 * `<?= value ?>` printed with HTML's special characters escaped. Its one variable is `page`.
 */
export function renderTemplate(template: string, page: unknown): string {
  let code = 'var out = "";\n';
  let last = 0;
  for (const m of template.matchAll(/<\?(=)?([\s\S]*?)\?>/gu)) {
    code += `out += ${JSON.stringify(template.slice(last, m.index))};\n`;
    code += m[1] ? `out += esc(${m[2] ?? ''});\n` : `${m[2] ?? ''}\n`;
    last = m.index + m[0].length;
  }
  code += `out += ${JSON.stringify(template.slice(last))};\nout;`;
  // A template prints the list's words and numbers only.
  const esc = (v: unknown) =>
    escapeHtml(typeof v === 'string' ? v : typeof v === 'number' || typeof v === 'boolean' ? String(v) : '');
  // The template's own code, from this repository (Link.html), run as Apps Script runs it (as list-code.test.ts
  // runs Code.js).
  const html: unknown = runInNewContext(code, { esc, page }, { filename: 'Link.html' });
  if (typeof html !== 'string') throw new Error('Link.html did not make a page.');
  return html;
}

/** google.script.run as a page the stand-in serves has it: answerLink reaches the list, as the web app's does. */
const scriptRun = (run: string) => `<script>
window.google = { script: { run: (function () {
  function runner(ok, fail) {
    return {
      withSuccessHandler: function (f) { return runner(f, fail); },
      withFailureHandler: function (f) { return runner(ok, f); },
      answerLink: function (params) {
        fetch(${JSON.stringify(run)}, { method: 'POST', body: JSON.stringify(params) })
          .then(function (r) { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
          .then(function (result) { if (ok) ok(result); }, function (e) { if (fail) fail(e); });
      },
    };
  }
  return runner(null, null);
})() } };
</script>`;

const escapeHtml = (text: string): string =>
  text.replace(
    /[&<>"']/gu,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c,
  );

/**
 * The link page (access-list/page/index.html) as the stand-in serves it: the stand-in's address in place of the list's
 * built-in one, and in its Content-Security-Policy in place of Google's two script hosts.
 */
function linkPageHtml(list: string, origin: string): string {
  const html = readFileSync(join(ACCESS_LIST_DIR, 'page', 'index.html'), 'utf8');
  const builtIn = `data-list="${ACCESS_LIST_URL}"`;
  const hosts = 'connect-src https://script.google.com https://script.googleusercontent.com;';
  if (!html.includes(builtIn) || !html.includes(hosts))
    throw new Error(
      'The link page does not have the list’s address, or Google’s hosts, as the stand-in expects.',
    );
  return html.replace(builtIn, `data-list="${list}"`).replace(hosts, `connect-src ${origin};`);
}

/** Whether a POST's text is the link page's call (x38: JSON with `link`, never a `v` or an `op`), and which. */
function linkCallOf(text: string): string | null {
  try {
    const raw = JSON.parse(text) as unknown;
    if (
      raw &&
      typeof raw === 'object' &&
      !Array.isArray(raw) &&
      !('op' in raw) &&
      !('v' in raw) &&
      'link' in raw
    )
      return String(raw.link);
  } catch {
    // Not JSON: not the page's.
  }
  return null;
}

function linkHtml(page: LinkPage): string {
  const lines = page.lines.map((l) => `<p>${escapeHtml(l)}</p>`).join('');
  // The page's own first choices go with its button, as the list's own page sends them (a length, and a mode).
  const chosen: Record<string, string> = {
    ...(page.lengths ? { length: String(page.lengths.chosen) } : {}),
    ...(page.modes ? { mode: page.modes.chosen } : {}),
  };
  const form =
    page.button && page.params
      ? `<form method="post" action="${LINK}">${Object.entries({ ...page.params, ...chosen })
          .map(([k, v]) => `<input type="hidden" name="${escapeHtml(k)}" value="${escapeHtml(v)}">`)
          .join('')}<button type="submit">${escapeHtml(page.button)}</button></form>`
      : '';
  return `<!doctype html><html><head><meta charset="utf-8"><title>Drashti access list</title></head><body data-kind="${escapeHtml(page.kind)}"><h1>${escapeHtml(page.title)}</h1>${lines}${form}</body></html>`;
}

/**
 * A request's text, read whole before it is decoded (a letter's bytes may fall across two parts of a large upload). As
 * Google's web app, it takes a report of megabytes (x49): up to what the list itself reads, and a little more.
 */
async function body(req: IncomingMessage): Promise<string> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > (core.PROTOCOL.report['textChars'] ?? 0) + 64 * 1024) throw new Error('Too long');
    parts.push(chunk);
  }
  return Buffer.concat(parts).toString('utf8');
}

/** Start a stand-in list on 127.0.0.1, set up as the owner's would be after Drashti › Set up…. */
export async function accessStandIn(o: TestListOptions = {}): Promise<AccessStandIn> {
  let base = '';
  const list = new TestList({ approver: PLACEHOLDER_APPROVER, ...o });
  const echoes = new Map<string, string>();
  const held = new Set<ServerResponse>();
  const ownerComputer: AccessComputer = {
    id: randomBytes(32).toString('hex'),
    name: 'Placeholder owner computer',
    version: '1.0.0-alpha.13',
    platform: 'darwin',
  };
  let ownerGrant: AccessGrant | null = null;

  const answer = (text: string): string => {
    let a = list.handle(text);
    try {
      const op = (JSON.parse(a.payload) as { op?: unknown }).op;
      standIn.calls.push(typeof op === 'string' ? op : '');
    } catch {
      standIn.calls.push('');
    }
    if (standIn.mode === 'unsigned') a = { ...a, sig: '' };
    if (standIn.tamper) a = standIn.tamper(a);
    return JSON.stringify(a);
  };

  const server = createServer((req, res) => {
    void (async () => {
      const url = new URL(req.url ?? '/', base);
      if (req.method === 'POST' && url.pathname === EXEC) standIn.tries += 1;
      if (standIn.mode === 'silent') {
        held.add(res);
        res.on('close', () => held.delete(res));
        return;
      }
      if (standIn.mode === 'error') {
        res.writeHead(503, { 'content-type': 'text/html' });
        res.end('<p>Placeholder: the service is unavailable.</p>');
        return;
      }
      if (req.method === 'POST' && url.pathname === EXEC) {
        const asked = await body(req);
        const call = linkCallOf(asked);
        if (call !== null) standIn.linkCalls.push({ call, cookie: Boolean(req.headers.cookie) });
        // The link page's calls are the page's, never Drashti's: not in `calls`, and never changed on the way.
        const text = call === null ? answer(asked) : JSON.stringify(list.handle(asked));
        await standIn.wait;
        if (!standIn.redirect) {
          res.writeHead(200, { 'content-type': 'application/json', ...ANY_SITE });
          res.end(text);
          return;
        }
        const key = randomBytes(12).toString('hex');
        echoes.set(key, text);
        res.writeHead(302, { location: `${base}${ECHO}?user_content_key=${key}`, ...ANY_SITE });
        res.end();
        return;
      }
      if (req.method === 'GET' && url.pathname === ECHO) {
        const key = url.searchParams.get('user_content_key') ?? '';
        const text = echoes.get(key);
        echoes.delete(key);
        res.writeHead(text === undefined ? 404 : 200, { 'content-type': 'application/json', ...ANY_SITE });
        res.end(text ?? '');
        return;
      }
      if (req.method === 'GET' && url.pathname === EXEC) {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        res.end(linkHtml(core.linkPage(list.env, Object.fromEntries(url.searchParams.entries()))));
        return;
      }
      if (req.method === 'GET' && url.pathname === PAGE) {
        const page = core.linkPage(list.env, Object.fromEntries(url.searchParams.entries()));
        const html = renderTemplate(readFileSync(join(ACCESS_LIST_DIR, 'Link.html'), 'utf8'), page);
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        // With the viewport tag Code.js's page_ adds (addMetaTag), as Apps Script serves it to a phone.
        res.end(html.replace('<head>', `<head>${VIEWPORT}${scriptRun(`${base}${RUN}`)}`));
        return;
      }
      if (req.method === 'POST' && url.pathname === RUN) {
        const params = JSON.parse(await body(req)) as Record<string, string>;
        const page = core.answerLink(list.env, params);
        res.writeHead(200, { 'content-type': 'application/json' });
        // As Code.js's answerLink hands it back to the page.
        res.end(JSON.stringify({ kind: page.kind, title: page.title, lines: page.lines }));
        return;
      }
      if (req.method === 'POST' && url.pathname === LINK) {
        const params = Object.fromEntries(new URLSearchParams(await body(req)).entries());
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        res.end(linkHtml(core.answerLink(list.env, params)));
        return;
      }
      res.writeHead(404);
      res.end();
    })().catch(() => {
      res.writeHead(500);
      res.end();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  list.props.webAppUrl = `${base}${EXEC}`;

  // The link page's own site (GitHub Pages for the real list): another address, so its calls cross sites as there.
  const pages = createServer((req, res) => {
    const path = new URL(req.url ?? '/', base).pathname;
    if (req.method === 'GET' && (path === LINK_PAGE_PATH || path === `${LINK_PAGE_PATH}index.html`)) {
      try {
        const html = linkPageHtml(`${base}${EXEC}`, base);
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        res.end(html);
      } catch {
        res.writeHead(500);
        res.end();
      }
      return;
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise<void>((resolve) => pages.listen(0, '127.0.0.1', resolve));
  list.props.linkPage = `http://127.0.0.1:${String((pages.address() as AddressInfo).port)}${LINK_PAGE_PATH}`;

  const call = (
    op: string,
    computer: AccessComputer,
    fields: Record<string, unknown>,
    grant?: AccessGrant,
  ) => {
    const { body: b } = callBody(op, computer, fields, grant);
    return readAnswer(list.handle(JSON.stringify(b)), list.keys.publicKey);
  };
  const redeem = (gmail: string, computer: AccessComputer): AccessGrant => {
    const token = list.tokenFor(gmail);
    const a = call('redeem', computer, { gmail, token: token ?? '' });
    if (!a.ok) throw new Error(`The stand-in could not let ${gmail} in: ${String(a.error)}`);
    return { gmail, grantId: String(a['grantId']), secret: String(a['secret']) };
  };

  /** One of the owner's calls, from the stand-in's own owner computer (let in the first time it is needed). */
  const ownerCallOf = (op: string, fields: Record<string, unknown>) => {
    ownerGrant ??= standIn.grant(list.props.approverEmail, ownerComputer);
    return call(op, ownerComputer, { at: Math.floor(list.t), ...fields }, ownerGrant);
  };

  const standIn: AccessStandIn = {
    url: `${base}${EXEC}`,
    publicKey: list.keys.publicKey,
    approver: list.props.approverEmail,
    list,
    calls: [],
    tries: 0,
    mode: 'answer',
    wait: null,
    redirect: true,
    tamper: null,
    linkCalls: [],
    press: (link, length, mode) =>
      core.answerLink(list.env, {
        ...linkParams(link),
        ...(length === undefined ? {} : { length }),
        ...(mode === undefined ? {} : { mode }),
      }),
    pageUrl: (link) => `${base}${PAGE}?${new URLSearchParams(linkParams(link)).toString()}`,
    grant: (gmail, computer, o = {}) => {
      if (core.gmailKey(gmail) === core.gmailKey(list.props.approverEmail)) {
        core.letOwnerIn(list.env);
        return redeem(gmail, computer);
      }
      const mode = o.mode ?? 'pro';
      const asked = call('request', computer, { gmail });
      if (asked.ok) {
        const links = list.linksFor(gmail);
        if (!links) throw new Error(`No Approve link for ${gmail}`);
        core.answerLink(list.env, { ...linkParams(links.approve), mode });
      } else {
        // Approved already, with a computer in: the owner gives access again.
        const a = ownerCallOf('regrant', { target: gmail, mode });
        if (!a.ok) throw new Error(`The stand-in could not give ${gmail} access again: ${String(a.error)}`);
      }
      return redeem(gmail, computer);
    },
    setMode: (gmail, mode) => {
      const a = ownerCallOf('mode', { target: gmail, mode });
      if (!a.ok) throw new Error(`The stand-in could not change ${gmail}'s mode: ${String(a.error)}`);
    },
    close: () =>
      new Promise((resolve) => {
        for (const res of held) res.destroy();
        pages.closeAllConnections();
        pages.close();
        server.closeAllConnections();
        server.close(() => {
          resolve();
        });
      }),
  };
  return standIn;
}
