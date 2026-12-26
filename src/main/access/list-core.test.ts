import { createHash, createHmac } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  callBody,
  COMPUTERS,
  core,
  linkCall,
  linkParams,
  makeTestKeys,
  NO_ACTIVITY,
  PEOPLE,
  PLACEHOLDER_APPROVER,
  placeholderComputer,
  readAnswer,
  TestList,
  type AnswerPayload,
  type TestKeys,
} from '../../../tests/access-core';
import type { AccessActivity, AccessComputer, AccessGrant } from '../../shared/access/access-protocol';

/*
 * The access list's rules (Session 54, E1): access-list/core.js, the same file the owner pastes into their
 * Google account, run here with a Sheet, a mailbox, a cache and a clock in memory (tests/access-core.ts).
 * Placeholder addresses and computers only.
 */

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** A secret only as a short fingerprint (equal secrets, equal fingerprints): a failing row never prints one. */
const fingerprint = (secret: unknown): string =>
  typeof secret === 'string'
    ? createHash('sha256').update(secret, 'utf8').digest('hex').slice(0, 12)
    : String(secret);

const PERSON = 'placeholder.user@example.com';
const OTHER = 'placeholder.other@example.com';

let keys: TestKeys;
beforeAll(() => {
  keys = makeTestKeys();
});

const newList = (o: { mailQuota?: number } = {}) => new TestList({ keys, ...o });

/** A placeholder computer calling the list, every answer's signature, op, nonce and computer id checked. */
class Computer {
  at = Date.UTC(2026, 9, 27, 10, 0, 0);

  constructor(
    readonly list: TestList,
    readonly computer: AccessComputer,
  ) {}

  call(op: string, fields: Record<string, unknown>, grant?: AccessGrant): AnswerPayload {
    const { body, nonce } = callBody(op, this.computer, fields, grant);
    const answer = readAnswer(this.list.handle(JSON.stringify(body)), this.list.keys.publicKey);
    expect(answer).toMatchObject({ v: 1, op, nonce, computerId: this.computer.id, serverTime: this.list.t });
    return answer;
  }

  request(gmail: string, name?: string): AnswerPayload {
    return this.call('request', { gmail, ...(name === undefined ? {} : { name }) });
  }

  /** The request of a computer asked to sign in again (alpha.32): signed with the way in it has. */
  requestAgain(grant: AccessGrant): AnswerPayload {
    this.at += SECOND;
    return this.call('request', { at: this.at }, grant);
  }

  status(gmail: string): AnswerPayload {
    return this.call('status', { gmail });
  }

  redeem(gmail: string, token: string): AnswerPayload {
    return this.call('redeem', { gmail, token });
  }

  /** Redeem a token that must work: the grant to sign checks with. */
  letIn(gmail: string, token: string): AccessGrant {
    const a = this.redeem(gmail, token);
    expect(a).toMatchObject({ ok: true });
    return { gmail, grantId: String(a['grantId']), secret: String(a['secret']) };
  }

  check(grant: AccessGrant, activity: AccessActivity = NO_ACTIVITY): AnswerPayload {
    this.at += SECOND;
    return this.call('check', { at: this.at, activity }, grant);
  }

  owner(op: string, grant: AccessGrant, fields: Record<string, unknown> = {}): AnswerPayload {
    this.at += SECOND;
    return this.call(op, { at: this.at, ...fields }, grant);
  }
}

const mac = (n: number) => new Computer(new TestList({ keys }), placeholderComputer(`mac-${String(n)}`));

/** Ask, approve by the link in the approver's email, and come in with the token: the grant. */
function approved(list: TestList, computer: Computer, gmail = PERSON): AccessGrant {
  expect(computer.request(gmail, 'Placeholder Person')).toMatchObject({ ok: true, status: 'requested' });
  const links = list.linksFor(gmail);
  if (!links) throw new Error('No links');
  expect(core.answerLink(list.env, linkParams(links.approve))).toMatchObject({
    kind: 'done',
    title: 'Approved',
  });
  const token = list.tokenFor(gmail);
  if (!token) throw new Error('No token');
  return computer.letIn(gmail, token);
}

/** The owner let in through Let me in (the owner) on the Sheet's menu. */
function ownerIn(list: TestList, computer: Computer): AccessGrant {
  core.letOwnerIn(list.env);
  const token = list.tokenFor(PLACEHOLDER_APPROVER);
  if (!token) throw new Error('No token');
  return computer.letIn(PLACEHOLDER_APPROVER, token);
}

const row = (list: TestList, gmail: string) => list.sheet.find(PEOPLE, 'Gmail', gmail);

/**
 * Time passes on the list's clock, each computer given checking in at the start, at least every 14 days, and at the end
 * (Session 55: a computer with no check for 15 days has its grant ended).
 */
function passChecking(list: TestList, ms: number, ...checks: (() => unknown)[]): void {
  for (let left = ms; left > 0; left -= 14 * DAY) {
    for (const check of checks) check();
    list.move(Math.min(14 * DAY, left));
  }
  for (const check of checks) check();
}

describe('every answer', () => {
  it('is signed, and echoes the op, the nonce and the computer id (ASCII only, whatever was typed)', () => {
    const list = newList();
    const c = new Computer(list, { ...placeholderComputer('mac-ascii'), name: 'Placeholderी Mac ✓' });
    const a = c.request(PERSON, 'Placeholder નામ 😀');
    expect(a).toMatchObject({ ok: true, status: 'requested' });
    const { payload } = list.handle(JSON.stringify(callBody('status', c.computer, { gmail: PERSON }).body));
    expect(/^[\x20-\x7e]*$/u.test(payload)).toBe(true);
    expect(row(list, PERSON)?.['Name']).toBe('Placeholder નામ 😀');
  });

  it('says bad-request for what is not a call, still signed, echoing what it could', () => {
    const list = newList();
    for (const text of ['', 'not json', '[]', JSON.stringify({ v: 2, op: 'status' }), 'x'.repeat(20_000)]) {
      const a = readAnswer(list.handle(text), keys.publicKey);
      expect(a).toMatchObject({ ok: false, error: 'bad-request' });
    }
    const c = placeholderComputer('mac-version');
    const { body, nonce } = callBody('status', c, { gmail: PERSON });
    const a = readAnswer(list.handle(JSON.stringify({ ...body, v: 2 })), keys.publicKey);
    expect(a).toMatchObject({ ok: false, error: 'bad-request', nonce, computerId: c.id, op: 'status' });
    const noNonce = readAnswer(list.handle(JSON.stringify({ ...body, nonce: 'short' })), keys.publicKey);
    expect(noNonce).toMatchObject({ ok: false, error: 'bad-request', nonce: '' });
  });

  it('says bad-gmail for an address the list does not take', () => {
    const c = mac(1);
    for (const gmail of [
      '',
      'no-at-sign',
      '@example.com',
      'a@b',
      'pläce@example.com',
      `${'a'.repeat(250)}@example.com`,
    ])
      expect(c.request(gmail)).toMatchObject({ ok: false, error: 'bad-gmail' });
  });

  it('is not signed before the list is set up (so Drashti believes none of it)', () => {
    const list = newList();
    list.props.hasSigningKey = false;
    const answer = list.handle(
      JSON.stringify(callBody('status', placeholderComputer('m'), { gmail: PERSON }).body),
    );
    expect(answer.sig).toBe('');
    expect(JSON.parse(answer.payload)).toMatchObject({ ok: false, error: 'not-set-up' });
  });

  it('says server, with what to do, when a tab or a column of the Sheet is missing', () => {
    const list = newList();
    list.sheet.tabs.delete(COMPUTERS);
    const c = new Computer(list, placeholderComputer('mac-broken'));
    expect(c.request(PERSON)).toMatchObject({
      ok: false,
      error: 'server',
      message: expect.stringContaining('Set up') as unknown,
    });
    list.sheet.tabs.set(COMPUTERS, [['Gmail']]);
    expect(c.request(OTHER)).toMatchObject({
      ok: false,
      error: 'server',
      message: expect.stringContaining('Set up') as unknown,
    });
  });

  it('says server, and logs what failed, when something inside throws', () => {
    const list = newList();
    list.env.sheet.read = () => {
      throw new Error('Placeholder Sheet failure');
    };
    expect(new Computer(list, placeholderComputer('mac-throws')).request(PERSON)).toMatchObject({
      ok: false,
      error: 'server',
      message: core.MESSAGES['server'],
    });
    expect(list.logs.join('\n')).toContain('Placeholder Sheet failure');
  });

  it('says busy when the list’s lock is held too long', () => {
    const c = mac(2);
    c.list.lockBusy = true;
    expect(c.request(PERSON)).toMatchObject({ ok: false, error: 'busy' });
  });
});

describe('a request', () => {
  it('makes a requested row and emails the approver the Gmail, name, computer and both links', () => {
    const c = mac(3);
    const list = c.list;
    expect(c.request(`  ${PERSON}  `, '  Placeholder   Person ')).toMatchObject({
      ok: true,
      status: 'requested',
      mailed: true,
    });
    expect(row(list, PERSON)).toMatchObject({
      Gmail: PERSON,
      Name: 'Placeholder Person',
      Status: 'requested',
    });
    expect(row(list, PERSON)?.['Requested']).toEqual(new Date(list.t));
    const [mail] = list.mailTo(PLACEHOLDER_APPROVER);
    expect(mail?.subject).toBe(`Drashti: ${PERSON} asks for access`);
    expect(mail?.body).toContain('Name they typed: Placeholder Person');
    expect(mail?.body).toContain('Computer: Placeholder Mac (Drashti 1.0.0-alpha.13, Mac)');
    // Each link opens the link page, outside Google (x38): its details after the #.
    expect(mail?.body).toMatch(
      /Approve: https:\/\/priyansh9121\.github\.io\/drashti\/access\/#a=approve&r=[0-9a-f]{32}&x=\d+&s=[0-9a-f]{64}\n/u,
    );
    expect(mail?.body).toMatch(/Reject: https:\/\/priyansh9121\.github\.io\/drashti\/access\/#a=reject&/u);
    expect(list.mailbox).toHaveLength(1);
  });

  it('keeps names one plain line: no hidden characters, no formula, at most 60 letters', () => {
    const c = mac(4);
    c.request(PERSON, '=HYPERLINK("http://placeholder.example")\u202e\n\tPlaceholder');
    expect(row(c.list, PERSON)?.['Name']).toBe('HYPERLINK("http://placeholder.example") Placeholder');
    c.list.move(DAY);
    c.request(PERSON, 'ક્ષ'.repeat(40));
    const name = String(row(c.list, PERSON)?.['Name']);
    expect(name.length).toBeLessThanOrEqual(60);
    expect(name).toBe('ક્ષ'.repeat(20));
  });

  it('asked again replaces the request: the first email’s links say so, the newest work', () => {
    const c = mac(5);
    c.request(PERSON);
    const first = c.list.linksFor(PERSON);
    c.list.move(MINUTE);
    c.request(PERSON);
    const second = c.list.linksFor(PERSON);
    expect(second?.approve).not.toBe(first?.approve);
    expect(core.linkPage(c.list.env, linkParams(first?.approve ?? ''))).toMatchObject({
      kind: 'replaced',
      button: null,
    });
    expect(core.answerLink(c.list.env, linkParams(first?.approve ?? ''))).toMatchObject({ kind: 'replaced' });
    expect(core.linkPage(c.list.env, linkParams(second?.approve ?? ''))).toMatchObject({
      kind: 'ready',
      button: 'Approve',
    });
  });

  it('for a Gmail approved, with a computer in or a token waiting, answers already-approved and emails nobody', () => {
    const c = mac(6);
    approved(c.list, c);
    const before = c.list.mailbox.length;
    expect(new Computer(c.list, placeholderComputer('mac-6b')).request(PERSON)).toMatchObject({
      ok: false,
      error: 'already-approved',
    });
    expect(c.list.mailbox).toHaveLength(before);
  });

  it('for a Gmail approved whose token ran out unused, is made like any other', () => {
    const c = mac(7);
    c.request(PERSON);
    core.answerLink(c.list.env, linkParams(c.list.linksFor(PERSON)?.approve ?? ''));
    expect(c.request(PERSON)).toMatchObject({ ok: false, error: 'already-approved' });
    c.list.move(3 * DAY + MINUTE);
    expect(c.request(PERSON)).toMatchObject({ ok: true, status: 'requested' });
    expect(row(c.list, PERSON)?.['Status']).toBe('requested');
  });

  it('is limited: 3 a day for one Gmail, 10 from one computer, 50 in all', () => {
    const c = mac(8);
    for (let i = 0; i < 3; i++) expect(c.request(PERSON)).toMatchObject({ ok: true });
    expect(c.request(PERSON)).toMatchObject({ ok: false, error: 'too-many' });
    for (let i = 0; i < 7; i++)
      expect(c.request(`placeholder.${String(i)}@example.com`)).toMatchObject({ ok: true });
    expect(c.request('placeholder.more@example.com')).toMatchObject({ ok: false, error: 'too-many' });
    c.list.move(DAY);
    expect(c.request(PERSON)).toMatchObject({ ok: true });

    const all = newList();
    for (let i = 0; i < 50; i++)
      expect(
        new Computer(all, placeholderComputer(`mac-all-${String(i)}`)).request(
          `placeholder.all${String(i)}@example.com`,
        ),
      ).toMatchObject({ ok: true });
    expect(
      new Computer(all, placeholderComputer('mac-all-x')).request('placeholder.x@example.com'),
    ).toMatchObject({
      ok: false,
      error: 'too-many',
    });
  });

  it('naming the owner’s own Gmail is refused, and never demotes the owner’s row (Let me in is its way in)', () => {
    const c = mac(30);
    const list = c.list;
    // No row yet: none is made, and the approver is not emailed.
    expect(c.request(PLACEHOLDER_APPROVER)).toMatchObject({ ok: false, error: 'owner-row' });
    expect(row(list, PLACEHOLDER_APPROVER)).toBeUndefined();
    // Approved, its token run out unused and no computer in: still approved, nothing asked, nobody emailed.
    core.letOwnerIn(list.env);
    list.move(3 * DAY + MINUTE);
    const before = row(list, PLACEHOLDER_APPROVER);
    const mails = list.mailbox.length;
    expect(c.request(PLACEHOLDER_APPROVER.toUpperCase(), 'Placeholder Stranger')).toMatchObject({
      ok: false,
      error: 'owner-row',
    });
    expect(row(list, PLACEHOLDER_APPROVER)).toEqual(before);
    expect(list.mailbox).toHaveLength(mails);
    expect(c.status(PLACEHOLDER_APPROVER)).toMatchObject({ ok: true, status: 'unknown' });
  });

  it('keeps the day’s limits all day: in the script’s settings, never in the cache (which keeps nothing 6 hours)', () => {
    const c = mac(31);
    for (let i = 0; i < 3; i++) expect(c.request(PERSON)).toMatchObject({ ok: true });
    c.list.cache.clear();
    c.list.move(7 * HOUR);
    expect(c.request(PERSON)).toMatchObject({ ok: false, error: 'too-many' });
    expect(new Computer(c.list, placeholderComputer('mac-31b')).request(PERSON)).toMatchObject({
      ok: false,
      error: 'too-many',
    });
    const kept = JSON.parse(c.list.properties.get('REQUESTS_TODAY') ?? '{}') as { n?: number };
    expect(kept.n).toBe(3);
    // The next day (by the list's clock, UTC): asked again.
    c.list.move(DAY);
    expect(c.request(PERSON)).toMatchObject({ ok: true });
    expect((JSON.parse(c.list.properties.get('REQUESTS_TODAY') ?? '{}') as { n?: number }).n).toBe(1);
  });

  it('counts only the requests it takes, so its count stays small whoever sends what', () => {
    const c = mac(32);
    for (let i = 0; i < 10; i++) c.request(`placeholder.${String(i)}@example.com`);
    // From this computer, refused: nothing more counted, for any Gmail.
    for (let i = 10; i < 40; i++)
      expect(c.request(`placeholder.${String(i)}@example.com`)).toMatchObject({ error: 'too-many' });
    const kept = JSON.parse(c.list.properties.get('REQUESTS_TODAY') ?? '{}') as {
      n: number;
      g: Record<string, number>;
      c: Record<string, number>;
    };
    expect(kept.n).toBe(10);
    expect(Object.keys(kept.g)).toHaveLength(10);
    expect(Object.values(kept.c)).toEqual([10]);
  });

  it('is kept even when the day’s emails are used up (mailed: false), so the owner still sees it', () => {
    const c = new Computer(newList({ mailQuota: 0 }), placeholderComputer('mac-quota'));
    expect(c.request(PERSON)).toMatchObject({ ok: true, status: 'requested', mailed: false });
    expect(row(c.list, PERSON)?.['Status']).toBe('requested');
  });

  it('matches a Gmail however it is written: dots, +words and googlemail.com are one mailbox, one row', () => {
    const c = mac(9);
    c.request('Placeholder.User+drashti@GoogleMail.com');
    c.list.move(MINUTE);
    c.request('placeholderuser@gmail.com');
    expect(c.list.sheet.records(PEOPLE)).toHaveLength(1);
    expect(row(c.list, 'Placeholder.User+drashti@GoogleMail.com')?.['Status']).toBe('requested');
  });
});

describe('the Approve and Reject links', () => {
  it('open a page with one button that changes nothing; pressing Approve emails the token and approves', () => {
    const c = mac(10);
    c.request(PERSON, 'Placeholder Person');
    const links = c.list.linksFor(PERSON);
    const page = core.linkPage(c.list.env, linkParams(links?.approve ?? ''));
    expect(page).toMatchObject({ kind: 'ready', title: `Approve ${PERSON}?`, button: 'Approve' });
    expect(page.lines.join('\n')).toContain('Placeholder Person');
    // Opened again (an email scanner): still nothing done.
    core.linkPage(c.list.env, linkParams(links?.approve ?? ''));
    expect(row(c.list, PERSON)?.['Status']).toBe('requested');
    expect(c.list.tokenFor(PERSON)).toBeNull();
    expect(core.answerLink(c.list.env, linkParams(links?.approve ?? ''))).toMatchObject({
      kind: 'done',
      title: 'Approved',
    });
    expect(row(c.list, PERSON)).toMatchObject({ Status: 'approved', Approved: new Date(c.list.t) });
    expect(c.list.tokenFor(PERSON)).toMatch(/^[0-9A-Z]{4}(-[0-9A-Z]{4}){6}$/u);
    expect(c.status(PERSON)).toMatchObject({ ok: true, status: 'approved', tokenWaiting: true });
  });

  it('work once: Approve or Reject pressed again says it was answered, and sends nothing more', () => {
    const c = mac(11);
    c.request(PERSON);
    const links = c.list.linksFor(PERSON);
    core.answerLink(c.list.env, linkParams(links?.approve ?? ''));
    const mails = c.list.mailbox.length;
    expect(core.answerLink(c.list.env, linkParams(links?.approve ?? ''))).toMatchObject({ kind: 'used' });
    expect(core.answerLink(c.list.env, linkParams(links?.reject ?? ''))).toMatchObject({ kind: 'used' });
    expect(core.linkPage(c.list.env, linkParams(links?.reject ?? ''))).toMatchObject({
      kind: 'used',
      button: null,
    });
    expect(c.list.mailbox).toHaveLength(mails);
    expect(row(c.list, PERSON)?.['Status']).toBe('approved');
  });

  it('refuse one that is forged: its signature, request, action or date changed', () => {
    const c = mac(12);
    c.request(PERSON);
    const p = linkParams(c.list.linksFor(PERSON)?.reject ?? '');
    const flip = (s: string) => `${s.slice(0, -1)}${s.endsWith('0') ? '1' : '0'}`;
    for (const forged of [
      { ...p, s: flip(p['s'] ?? '') },
      { ...p, r: flip(p['r'] ?? '') },
      { ...p, a: 'approve' },
      { ...p, x: String(Number(p['x']) + DAY) },
      { a: 'approve' },
      {},
    ]) {
      expect(core.linkPage(c.list.env, forged)).toMatchObject({ kind: 'forged', button: null });
      expect(core.answerLink(c.list.env, forged)).toMatchObject({ kind: 'forged' });
    }
    expect(row(c.list, PERSON)?.['Status']).toBe('requested');
  });

  it('run out after 7 days', () => {
    const c = mac(13);
    c.request(PERSON);
    const p = linkParams(c.list.linksFor(PERSON)?.approve ?? '');
    c.list.move(7 * DAY - MINUTE);
    expect(core.linkPage(c.list.env, p)).toMatchObject({ kind: 'ready' });
    c.list.move(2 * MINUTE);
    expect(core.linkPage(c.list.env, p)).toMatchObject({ kind: 'out-of-date', button: null });
    expect(core.answerLink(c.list.env, p)).toMatchObject({ kind: 'out-of-date' });
    expect(c.list.tokenFor(PERSON)).toBeNull();
  });

  it('Reject marks the row rejected, tells the person plainly, and status says so to the computer that asked', () => {
    const c = mac(14);
    c.request(PERSON);
    expect(core.answerLink(c.list.env, linkParams(c.list.linksFor(PERSON)?.reject ?? ''))).toMatchObject({
      kind: 'done',
      title: 'Rejected',
    });
    expect(row(c.list, PERSON)).toMatchObject({ Status: 'rejected', Rejected: new Date(c.list.t) });
    expect(c.list.mailTo(PERSON).at(-1)).toMatchObject({ subject: 'Your Drashti request' });
    expect(c.list.mailTo(PERSON).at(-1)?.body).toContain('was not approved');
    expect(c.status(PERSON)).toMatchObject({ ok: true, status: 'rejected' });
    expect(c.list.tokenFor(PERSON)).toBeNull();
  });

  it('never reject the owner’s own row, even a request on it typed in the Sheet', () => {
    const list = newList();
    core.letOwnerIn(list.env);
    // A request on the owner's row, as only a hand in the Sheet can make one now.
    const r = '7'.repeat(32);
    list.sheet.type(PEOPLE, 'Gmail', PLACEHOLDER_APPROVER, 'Request', r);
    list.sheet.type(PEOPLE, 'Gmail', PLACEHOLDER_APPROVER, 'Request at', new Date(list.t));
    const x = String(list.t + DAY);
    const s = createHmac('sha256', Buffer.from(list.props.linkKey, 'utf8'))
      .update(`drashti-link\nreject\n${r}\n${x}`, 'utf8')
      .digest('hex');
    expect(core.answerLink(list.env, { a: 'reject', r, x, s })).toMatchObject({
      kind: 'refused',
      lines: [core.MESSAGES['owner-row']],
    });
    expect(row(list, PLACEHOLDER_APPROVER)?.['Status']).toBe('approved');
  });

  it('say so when the day’s emails are used up, and change nothing', () => {
    const c = new Computer(newList({ mailQuota: 1 }), placeholderComputer('mac-limit'));
    c.request(PERSON);
    expect(core.answerLink(c.list.env, linkParams(c.list.linksFor(PERSON)?.approve ?? ''))).toMatchObject({
      kind: 'refused',
      lines: [core.MESSAGES['mail-limit']],
    });
    expect(row(c.list, PERSON)?.['Status']).toBe('requested');
    expect(c.list.sheet.records(COMPUTERS)).toHaveLength(0);
  });
});

/*
 * The link page (x38, the owner's words of 19 Nov 2026: the admin may open the email's link on a phone or any browser,
 * signed in to Google or not). Google's own script pages do not open in a browser signed in to another Google account,
 * or to several, so each link opens access-list/page/index.html (GitHub Pages), whose two calls reach the list as JSON
 * text with no Google sign-in, as Drashti's own do: `read` (what the link is for: nothing changes) and `answer` (its
 * one button). Every protection is the list's, as before: the signature, one use, 7 days.
 */
describe('the link page’s calls', () => {
  const LINK_PAGE = 'https://priyansh9121.github.io/drashti/access/';

  it('the emailed links open the list’s own link page, with the link’s details after the # (which no web server is sent); a stand-in names its own', () => {
    const c = mac(15);
    c.request(PERSON, 'Placeholder Person');
    const links = c.list.linksFor(PERSON);
    for (const [link, a] of [
      [links?.approve ?? '', 'approve'],
      [links?.reject ?? '', 'reject'],
    ] as const) {
      expect(link.startsWith(`${LINK_PAGE}#a=${a}&r=`)).toBe(true);
      const u = new URL(link);
      expect(u.search).toBe('');
      expect([...new URLSearchParams(u.hash.slice(1)).keys()]).toEqual(['a', 'r', 'x', 's']);
    }
    const own = new TestList({ keys, linkPage: 'http://127.0.0.1:9/drashti/access/' });
    new Computer(own, placeholderComputer('mac-stand-in-page')).request(PERSON);
    expect(own.linksFor(PERSON)?.approve.startsWith('http://127.0.0.1:9/drashti/access/#a=approve&r=')).toBe(
      true,
    );
  });

  it('read: says what the link is for, signed, with the Approve page’s lengths and modes, and changes nothing however often it is read (an email scanner)', () => {
    const c = mac(16);
    c.request(PERSON, 'Placeholder Person');
    const approve = c.list.linksFor(PERSON)?.approve ?? '';
    const mails = c.list.mailbox.length;
    const read = linkCall(c.list, approve, 'read');
    expect(read).toEqual({
      v: 1,
      link: 'read',
      serverTime: c.list.t,
      page: {
        kind: 'ready',
        title: `Approve ${PERSON}?`,
        lines: expect.arrayContaining(['Name they typed: Placeholder Person']) as unknown,
        button: 'Approve',
        lengths: { days: [1, 7, 30, 60, 90, 120, 180, 365], maxDays: 730, chosen: 'unlimited' },
        modes: { chosen: 'simple' },
      },
    });
    linkCall(c.list, approve, 'read');
    expect(linkCall(c.list, c.list.linksFor(PERSON)?.reject ?? '', 'read').page).toMatchObject({
      kind: 'ready',
      title: `Reject ${PERSON}?`,
      button: 'Reject',
      lengths: null,
      modes: null,
    });
    expect(row(c.list, PERSON)?.['Status']).toBe('requested');
    expect(c.list.tokenFor(PERSON)).toBeNull();
    expect(c.list.mailbox).toHaveLength(mails);
  });

  it('answer: approves once, for the length and mode chosen on the page; pressed again, or Reject after it, says it was answered and sends nothing more', () => {
    const c = mac(17);
    c.request(PERSON);
    const links = c.list.linksFor(PERSON);
    const approve = links?.approve ?? '';
    const done = linkCall(c.list, approve, 'answer', { length: '30', mode: 'pro' });
    expect(done).toMatchObject({ v: 1, link: 'answer', serverTime: c.list.t });
    expect(done.page).toMatchObject({ kind: 'done', title: 'Approved', button: null });
    expect(done.page.lines).toEqual([
      expect.stringContaining(`${PERSON} was emailed a one-time token.`) as unknown,
      expect.stringContaining('Their access lasts until') as unknown,
      'They may use Pro Mode and Simple Mode.',
    ]);
    expect(row(c.list, PERSON)).toMatchObject({
      Status: 'approved',
      Mode: 'Pro',
      'Access ends': new Date(c.list.t + 30 * DAY),
    });
    expect(c.list.tokenFor(PERSON)).toMatch(/^[0-9A-Z]{4}(-[0-9A-Z]{4}){6}$/u);
    const mails = c.list.mailbox.length;
    expect(linkCall(c.list, approve, 'answer', { length: '30', mode: 'pro' }).page).toMatchObject({
      kind: 'used',
    });
    expect(linkCall(c.list, links?.reject ?? '', 'answer').page).toMatchObject({ kind: 'used' });
    expect(linkCall(c.list, approve, 'read').page).toMatchObject({ kind: 'used', button: null });
    expect(c.list.mailbox).toHaveLength(mails);
    // Reject, by its own page, for another request.
    c.request(OTHER);
    expect(linkCall(c.list, c.list.linksFor(OTHER)?.reject ?? '', 'answer').page).toMatchObject({
      kind: 'done',
      title: 'Rejected',
    });
    expect(row(c.list, OTHER)?.['Status']).toBe('rejected');
  });

  it('refuses a forged, replaced or out-of-date link, and a length or mode the list does not give, changing nothing', () => {
    const c = mac(18);
    c.request(PERSON);
    const approve = c.list.linksFor(PERSON)?.approve ?? '';
    const flip = (s: string) => `${s.slice(0, -1)}${s.endsWith('0') ? '1' : '0'}`;
    const p = linkParams(approve);
    for (const forged of [
      { ...p, s: flip(p['s'] ?? '') },
      { ...p, r: flip(p['r'] ?? '') },
      { ...p, a: 'reject' },
      { ...p, x: String(Number(p['x']) + DAY) },
      { a: 'approve' },
      {},
    ])
      for (const call of ['read', 'answer'])
        expect(
          (
            readAnswer(
              c.list.handle(JSON.stringify({ link: call, ...forged })),
              keys.publicKey,
            ) as unknown as {
              page: unknown;
            }
          ).page,
        ).toMatchObject({ kind: 'forged', button: null });
    expect(linkCall(c.list, approve, 'answer', { length: '0' }).page).toMatchObject({
      kind: 'refused',
      title: 'Not done',
      lines: [core.MESSAGES['bad-length']],
    });
    expect(linkCall(c.list, approve, 'answer', { mode: 'admin' }).page).toMatchObject({
      kind: 'refused',
      title: 'Not done',
    });
    expect(row(c.list, PERSON)?.['Status']).toBe('requested');
    // Asked again: the first email's links were replaced; the newest run out after 7 days.
    c.request(PERSON);
    expect(linkCall(c.list, approve, 'read').page).toMatchObject({ kind: 'replaced', button: null });
    const newest = c.list.linksFor(PERSON)?.approve ?? '';
    c.list.move(7 * DAY + MINUTE);
    expect(linkCall(c.list, newest, 'answer').page).toMatchObject({ kind: 'out-of-date' });
    expect(c.list.tokenFor(PERSON)).toBeNull();
    expect(row(c.list, PERSON)?.['Status']).toBe('requested');
  });

  it('answers with nothing secret: no key, no approver address, no link’s signature; a failure inside says Not done and logs it without the link', () => {
    const c = mac(19);
    c.request(PERSON);
    const approve = c.list.linksFor(PERSON)?.approve ?? '';
    const s = linkParams(approve)['s'] ?? '';
    for (const call of ['read', 'answer'] as const) {
      const { payload } = c.list.handle(JSON.stringify({ link: call, ...linkParams(approve) }));
      for (const secret of [c.list.props.linkKey, c.list.props.secretKey, PLACEHOLDER_APPROVER, s])
        expect(payload).not.toContain(secret);
      expect(/^[\x20-\x7e]*$/u.test(payload)).toBe(true);
    }
    const broken = mac(20);
    broken.request(PERSON);
    const link = broken.list.linksFor(PERSON)?.approve ?? '';
    broken.list.env.sheet.read = () => {
      throw new Error('Placeholder Sheet failure');
    };
    broken.list.cache.clear();
    expect(linkCall(broken.list, link, 'read').page).toEqual({
      kind: 'error',
      title: 'Not done',
      lines: [core.MESSAGES['server']],
      button: null,
      lengths: null,
      modes: null,
    });
    expect(broken.list.logs.join('\n')).toContain('Placeholder Sheet failure');
    expect(broken.list.logs.join('\n')).not.toContain(linkParams(link)['s'] ?? '');
  });

  it('never takes one of Drashti’s own calls for the page’s: they are answered as before, whatever else they carry', () => {
    const c = mac(21);
    c.request(PERSON);
    const approve = c.list.linksFor(PERSON)?.approve ?? '';
    // A call of Drashti's (it has an op) carrying a link's fields is still Drashti's.
    const { body, nonce } = callBody('status', c.computer, {
      gmail: PERSON,
      link: 'answer',
      ...linkParams(approve),
    });
    expect(readAnswer(c.list.handle(JSON.stringify(body)), keys.publicKey)).toMatchObject({
      v: 1,
      op: 'status',
      nonce,
      ok: true,
      status: 'requested',
    });
    expect(row(c.list, PERSON)?.['Status']).toBe('requested');
    // Text that is not the page's call (another word, a version, or too long) is answered as any call that is not one.
    for (const text of [
      JSON.stringify({ link: 'approve', ...linkParams(approve) }),
      JSON.stringify({ v: 1, link: 'read', ...linkParams(approve) }),
      JSON.stringify({ link: 'read', ...linkParams(approve), pad: 'x'.repeat(5000) }),
    ])
      expect(readAnswer(c.list.handle(text), keys.publicKey)).toMatchObject({
        ok: false,
        error: 'bad-request',
      });
    expect(row(c.list, PERSON)?.['Status']).toBe('requested');
  });
});

describe('status', () => {
  it('answers only the computer that asked', () => {
    const c = mac(16);
    c.request(PERSON);
    expect(c.status(PERSON)).toMatchObject({ ok: true, status: 'requested', tokenWaiting: false });
    expect(new Computer(c.list, placeholderComputer('mac-16b')).status(PERSON)).toMatchObject({
      ok: true,
      status: 'unknown',
    });
    expect(c.status(OTHER)).toMatchObject({ ok: true, status: 'unknown' });
  });
});

describe('a token', () => {
  it('lets one computer in, and only that one', () => {
    const c = mac(17);
    c.request(PERSON);
    core.answerLink(c.list.env, linkParams(c.list.linksFor(PERSON)?.approve ?? ''));
    const token = c.list.tokenFor(PERSON) ?? '';
    const a = c.redeem(PERSON, token);
    // With what a check would say now (alpha.32), so that Drashti opens without asking twice.
    expect(a).toMatchObject({ ok: true, owner: false, status: 'in', endsAt: null, mode: 'simple' });
    expect(a['grantId']).toMatch(/^[0-9a-f]{32}$/u);
    expect(a['secret']).toMatch(/^[0-9a-f]{64}$/u);
    // Again from that computer (Drashti stopped before keeping it, statesafe27 PS3): the same grant, never a new one.
    const again = c.redeem(PERSON, token);
    expect({ ok: again.ok, grantId: again['grantId'], secret: fingerprint(again['secret']) }).toEqual({
      ok: true,
      grantId: a['grantId'],
      secret: fingerprint(a['secret']),
    });
    expect(new Computer(c.list, placeholderComputer('mac-17b')).redeem(PERSON, token)).toMatchObject({
      ok: false,
      error: 'bad-token',
    });
    expect(c.list.sheet.find(COMPUTERS, 'Gmail', PERSON)).toMatchObject({
      Computer: 'Placeholder Mac',
      Version: '1.0.0-alpha.13',
      Platform: 'darwin',
      'Token used': new Date(c.list.t),
      'Computer id': c.computer.id,
    });
    // After the token's own 3 days, that computer too is answered bad-token.
    c.list.move(3 * DAY + 1);
    expect(c.redeem(PERSON, token)).toMatchObject({ ok: false, error: 'bad-token' });
  });

  it('works only for its own Gmail', () => {
    const list = newList();
    const a = new Computer(list, placeholderComputer('mac-a'));
    const b = new Computer(list, placeholderComputer('mac-b'));
    approved(list, a, OTHER);
    b.request(PERSON);
    core.answerLink(list.env, linkParams(list.linksFor(PERSON)?.approve ?? ''));
    expect(b.redeem(OTHER, list.tokenFor(PERSON) ?? '')).toMatchObject({ ok: false, error: 'bad-token' });
    expect(b.redeem(PERSON, list.tokenFor(PERSON) ?? '')).toMatchObject({ ok: true });
  });

  it('never works after a revoke, nor after a newer grant', () => {
    const list = newList();
    const owner = new Computer(list, placeholderComputer('mac-owner'));
    const me = ownerIn(list, owner);
    const c = new Computer(list, placeholderComputer('mac-person'));
    c.request(PERSON);
    core.answerLink(list.env, linkParams(list.linksFor(PERSON)?.approve ?? ''));
    const first = list.tokenFor(PERSON) ?? '';
    expect(owner.owner('regrant', me, { target: PERSON })).toMatchObject({ ok: true, status: 'approved' });
    const second = list.tokenFor(PERSON) ?? '';
    expect(second).not.toBe(first);
    expect(c.redeem(PERSON, first)).toMatchObject({ ok: false, error: 'bad-token' });
    expect(list.sheet.records(COMPUTERS).find((r) => r['Why ended'] === 'replaced')).toBeDefined();
    expect(owner.owner('revoke', me, { target: PERSON })).toMatchObject({ ok: true, status: 'revoked' });
    expect(c.redeem(PERSON, second)).toMatchObject({ ok: false, error: 'bad-token' });
  });

  it('runs out 3 days after it is sent', () => {
    const c = mac(18);
    c.request(PERSON);
    core.answerLink(c.list.env, linkParams(c.list.linksFor(PERSON)?.approve ?? ''));
    const token = c.list.tokenFor(PERSON) ?? '';
    c.list.move(3 * DAY + SECOND);
    expect(c.redeem(PERSON, token)).toMatchObject({ ok: false, error: 'bad-token' });

    const d = mac(19);
    d.request(PERSON);
    core.answerLink(d.list.env, linkParams(d.list.linksFor(PERSON)?.approve ?? ''));
    d.list.move(3 * DAY - SECOND);
    expect(d.redeem(PERSON, d.list.tokenFor(PERSON) ?? '')).toMatchObject({ ok: true });
  });

  it('is taken as typed by a person: lower case, spaces for dashes, O for 0, I or L for 1', () => {
    const c = mac(20);
    c.request(PERSON);
    core.answerLink(c.list.env, linkParams(c.list.linksFor(PERSON)?.approve ?? ''));
    const token = c.list.tokenFor(PERSON) ?? '';
    const typed = ` ${token.toLowerCase().replace(/-/gu, ' ').replace(/0/gu, 'o').replace(/1/gu, 'l')} `;
    expect(c.redeem(PERSON, typed)).toMatchObject({ ok: true });
  });

  it('is never kept in the Sheet: only its hash is', () => {
    const c = mac(21);
    approved(c.list, c);
    const token = c.list.tokenFor(PERSON) ?? '';
    const cells = JSON.stringify([...c.list.sheet.tabs.values()]);
    expect(cells).not.toContain(token);
    expect(cells).not.toContain(token.replace(/-/gu, ''));
    expect(c.list.sheet.find(COMPUTERS, 'Gmail', PERSON)?.['Token hash']).toMatch(/^[0-9a-f]{64}$/u);
  });

  it('answers the same bad-token whatever was wrong, and allows 10 tries an hour for a Gmail and a computer', () => {
    const c = mac(22);
    c.request(PERSON);
    const wrongs = ['', 'not a token', '0000-0000-0000-0000-0000-0000-0000', 'x'.repeat(100)];
    for (const w of wrongs)
      expect(c.redeem(PERSON, w)).toMatchObject({
        ok: false,
        error: 'bad-token',
        message: core.MESSAGES['bad-token'],
      });
    for (let i = wrongs.length; i < 10; i++) c.redeem(PERSON, wrongs[0] ?? '');
    expect(c.redeem(PERSON, '')).toMatchObject({ ok: false, error: 'too-many' });
    // Another computer, the same Gmail: the Gmail's 10 are used too.
    expect(new Computer(c.list, placeholderComputer('mac-22b')).redeem(PERSON, '')).toMatchObject({
      error: 'too-many',
    });
    // The same computer, another Gmail: the computer's 10 are used.
    expect(c.redeem(OTHER, '')).toMatchObject({ error: 'too-many' });
    c.list.move(HOUR);
    expect(c.redeem(PERSON, '')).toMatchObject({ error: 'bad-token' });
  });

  it('two computers of one Gmail each need their own grant; a new grant never ends a computer already in', () => {
    const list = newList();
    const owner = new Computer(list, placeholderComputer('mac-owner-2'));
    const me = ownerIn(list, owner);
    const first = new Computer(list, placeholderComputer('mac-first'));
    const grant1 = approved(list, first);
    const second = new Computer(list, placeholderComputer('mac-second'));
    expect(second.request(PERSON)).toMatchObject({ ok: false, error: 'already-approved' });
    owner.owner('regrant', me, { target: PERSON });
    const grant2 = second.letIn(PERSON, list.tokenFor(PERSON) ?? '');
    expect(first.check(grant1)).toMatchObject({ status: 'in' });
    expect(second.check(grant2)).toMatchObject({ status: 'in' });
    expect(row(list, PERSON)?.['Computers']).toBe('Placeholder Mac, Placeholder Mac');
  });
});

describe('a check', () => {
  it('answers in to the computer let in, and owner only to the owner’s', () => {
    const list = newList();
    const c = new Computer(list, placeholderComputer('mac-check'));
    const grant = approved(list, c);
    expect(c.check(grant)).toMatchObject({ ok: true, status: 'in', owner: false });
    const o = new Computer(list, placeholderComputer('mac-check-owner'));
    expect(o.check(ownerIn(list, o))).toMatchObject({ ok: true, status: 'in', owner: true });
  });

  it('answers unknown to a wrong mac, another computer (a copied data folder), another Gmail or a grant not known', () => {
    const list = newList();
    const c = new Computer(list, placeholderComputer('mac-real'));
    const grant = approved(list, c);
    const copy = new Computer(list, placeholderComputer('mac-copy'));
    expect(copy.check(grant)).toMatchObject({ ok: true, status: 'unknown', owner: false });
    expect(
      c.check({ ...grant, secret: grant.secret.replace(/^./u, (x) => (x === 'a' ? 'b' : 'a')) }),
    ).toMatchObject({
      status: 'unknown',
    });
    expect(c.check({ ...grant, gmail: OTHER })).toMatchObject({ status: 'unknown' });
    expect(c.check({ ...grant, grantId: '0'.repeat(32) })).toMatchObject({ status: 'unknown' });
    // The mac covers the whole call: the activity changed after signing is refused.
    const { body } = callBody('check', c.computer, { at: c.at + 5 * SECOND, activity: NO_ACTIVITY }, grant);
    const changed = { ...body, activity: { ...NO_ACTIVITY, shows: 99 } };
    expect(readAnswer(list.handle(JSON.stringify(changed)), keys.publicKey)).toMatchObject({
      status: 'unknown',
    });
    list.move(10 * SECOND);
    expect(c.check(grant)).toMatchObject({ status: 'in' });
  });

  it('answers revoked at the next check after the owner revokes, and rejected or unknown as the Sheet says', () => {
    const list = newList();
    const owner = new Computer(list, placeholderComputer('mac-o'));
    const me = ownerIn(list, owner);
    const c = new Computer(list, placeholderComputer('mac-r'));
    const grant = approved(list, c);
    expect(c.check(grant)).toMatchObject({ status: 'in' });
    owner.owner('revoke', me, { target: PERSON });
    list.move(6 * SECOND);
    // At once: the list's write drops what it had read before.
    expect(c.check(grant)).toMatchObject({ status: 'revoked', owner: false });
    expect(row(list, PERSON)).toMatchObject({
      Status: 'revoked',
      Revoked: expect.any(Date) as unknown,
      Computers: '',
    });
    expect(list.sheet.find(COMPUTERS, 'Gmail', PERSON)).toMatchObject({ 'Why ended': 'revoked' });
  });

  it('reads a status typed in the Sheet within 10 seconds; typed revoked ends the computers for good', () => {
    const list = newList();
    const c = new Computer(list, placeholderComputer('mac-typed'));
    const grant = approved(list, c);
    expect(c.check(grant)).toMatchObject({ status: 'in' });
    list.sheet.type(PEOPLE, 'Gmail', PERSON, 'Status', ' Revoked ');
    list.move(6 * SECOND);
    // Still what the list read 6 s ago…
    expect(c.check(grant)).toMatchObject({ status: 'in' });
    list.move(6 * SECOND);
    // …and the edit 12 s later.
    expect(c.check(grant)).toMatchObject({ status: 'revoked' });
    expect(row(list, PERSON)).toMatchObject({ 'Status seen': 'revoked', Revoked: new Date(list.t) });
    expect(list.sheet.find(COMPUTERS, 'Gmail', PERSON)).toMatchObject({ 'Why ended': 'revoked' });
    // Typed approved again: the computers ended stay out (Give access again lets one back in).
    list.sheet.type(PEOPLE, 'Gmail', PERSON, 'Status', 'approved');
    list.move(11 * SECOND);
    expect(c.check(grant)).toMatchObject({ status: 'revoked' });
  });

  it('reads rejected, a removed row and a changed Gmail as stopping too', () => {
    const list = newList();
    const c = new Computer(list, placeholderComputer('mac-rej'));
    const grant = approved(list, c);
    list.sheet.type(PEOPLE, 'Gmail', PERSON, 'Status', 'rejected');
    list.move(11 * SECOND);
    expect(c.check(grant)).toMatchObject({ status: 'rejected' });

    const list2 = newList();
    const d = new Computer(list2, placeholderComputer('mac-gone'));
    const grant2 = approved(list2, d);
    list2.sheet.type(PEOPLE, 'Gmail', PERSON, 'Gmail', 'placeholder.renamed@example.com');
    list2.move(11 * SECOND);
    expect(d.check(grant2)).toMatchObject({ status: 'unknown' });
  });

  it('a status typed that the list does not know stops the computers, without ending them', () => {
    const list = newList();
    const c = new Computer(list, placeholderComputer('mac-typo'));
    const grant = approved(list, c);
    list.sheet.type(PEOPLE, 'Gmail', PERSON, 'Status', 'paused');
    list.move(11 * SECOND);
    expect(c.check(grant)).toMatchObject({ status: 'unknown' });
    list.sheet.type(PEOPLE, 'Gmail', PERSON, 'Status', 'approved');
    list.move(11 * SECOND);
    expect(c.check(grant)).toMatchObject({ status: 'in' });
  });

  it('records last seen, the version and the totals at most once a minute, and never an older call again', () => {
    const list = newList();
    const c = new Computer(list, placeholderComputer('mac-record'));
    const grant = approved(list, c);
    list.move(MINUTE);
    expect(c.check(grant, { minutes: 5, shows: 2, streams: 1, recordings: 1, imports: 3 })).toMatchObject({
      status: 'in',
      recorded: true,
    });
    const seen = list.t;
    list.move(15 * SECOND);
    expect(c.check(grant, { minutes: 6, shows: 2, streams: 1, recordings: 1, imports: 3 })).toMatchObject({
      recorded: false,
    });
    list.move(46 * SECOND);
    // A call made before the last one recorded (a replay) records nothing.
    c.at -= 10 * SECOND;
    expect(c.check(grant, { minutes: 1, shows: 0, streams: 0, recordings: 0, imports: 0 })).toMatchObject({
      status: 'in',
      recorded: false,
    });
    c.at += 20 * SECOND;
    list.move(5 * SECOND);
    expect(c.check(grant, { minutes: 7, shows: 3, streams: 1, recordings: 1, imports: 3 })).toMatchObject({
      recorded: true,
    });
    expect(list.sheet.find(COMPUTERS, 'Gmail', PERSON)).toMatchObject({
      'Last seen': new Date(list.t),
      'Minutes used': 7,
      Shows: 3,
      Streams: 1,
      Recordings: 1,
      Imports: 3,
      'Last at': c.at,
    });
    expect(row(list, PERSON)).toMatchObject({
      'Last seen': new Date(list.t),
      Version: '1.0.0-alpha.13',
      'Minutes used': 7,
      Shows: 3,
      Computers: 'Placeholder Mac',
    });
    expect(seen).toBeLessThan(list.t);
  });

  it('answers a check soon after the last as any other (a quick restart), counting one in 5 seconds', () => {
    const list = newList();
    const c = new Computer(list, placeholderComputer('mac-gap'));
    const grant = approved(list, c);
    list.move(59 * SECOND);
    expect(c.check(grant, { ...NO_ACTIVITY, shows: 1 })).toMatchObject({ status: 'in', recorded: false });
    // Drashti quit and started again within 5 s: answered at once, though its minute is up, nothing recorded.
    list.move(2 * SECOND);
    expect(c.check(grant, { ...NO_ACTIVITY, shows: 2 })).toMatchObject({
      ok: true,
      status: 'in',
      recorded: false,
    });
    expect(list.sheet.find(COMPUTERS, 'Gmail', PERSON)?.['Shows']).toBe(0);
    // Someone else, with this computer's id but not its secret: unknown, and never counted.
    list.move(5 * SECOND);
    expect(c.check({ ...grant, secret: '0'.repeat(64) })).toMatchObject({ status: 'unknown' });
    expect(c.check(grant, { ...NO_ACTIVITY, shows: 3 })).toMatchObject({ status: 'in', recorded: true });
    expect(list.sheet.find(COMPUTERS, 'Gmail', PERSON)?.['Shows']).toBe(3);
    // A revoke is answered at once all the same, however soon the next check comes.
    const o = new Computer(list, placeholderComputer('mac-gap-owner'));
    o.owner('revoke', ownerIn(list, o), { target: PERSON });
    list.move(SECOND);
    expect(c.check(grant)).toMatchObject({ ok: true, status: 'revoked' });
  });

  it('works the same when Google empties the cache at any moment', () => {
    const list = newList();
    const c = new Computer(list, placeholderComputer('mac-cache'));
    const grant = approved(list, c);
    for (let i = 0; i < 5; i++) {
      list.cache.clear();
      list.move(6 * SECOND);
      expect(c.check(grant)).toMatchObject({ status: 'in' });
    }
    list.sheet.type(PEOPLE, 'Gmail', PERSON, 'Status', 'revoked');
    list.cache.clear();
    list.move(6 * SECOND);
    expect(c.check(grant)).toMatchObject({ status: 'revoked' });
  });

  it('writes the right rows after the owner sorts the Sheet or puts a column of their own first', () => {
    const list = newList();
    const a = new Computer(list, placeholderComputer('mac-sort-a'));
    const b = new Computer(list, placeholderComputer('mac-sort-b'));
    const ga = approved(list, a, 'placeholder.a@example.com');
    const gb = approved(list, b, 'placeholder.z@example.com');
    list.move(MINUTE);
    a.check(ga, { ...NO_ACTIVITY, shows: 1 });
    b.check(gb, { ...NO_ACTIVITY, shows: 2 });
    list.sheet.sortBy(PEOPLE, 'Gmail');
    list.sheet.sortBy(COMPUTERS, 'Gmail');
    list.sheet.insertFirstColumn(COMPUTERS, 'My own column');
    list.move(MINUTE);
    expect(a.check(ga, { ...NO_ACTIVITY, shows: 10 })).toMatchObject({ status: 'in', recorded: true });
    expect(b.check(gb, { ...NO_ACTIVITY, shows: 20 })).toMatchObject({ status: 'in', recorded: true });
    expect(list.sheet.find(COMPUTERS, 'Gmail', 'placeholder.a@example.com')?.['Shows']).toBe(10);
    expect(list.sheet.find(COMPUTERS, 'Gmail', 'placeholder.z@example.com')?.['Shows']).toBe(20);
    expect(row(list, 'placeholder.a@example.com')?.['Shows']).toBe(10);
    expect(row(list, 'placeholder.z@example.com')?.['Shows']).toBe(20);
    expect(list.sheet.find(COMPUTERS, 'Gmail', 'placeholder.a@example.com')?.['My own column']).toBe('');
  });

  it('reads the Sheet at most every 10 seconds while nothing is written', () => {
    const list = newList();
    const c = new Computer(list, placeholderComputer('mac-reads'));
    const grant = approved(list, c);
    let reads = 0;
    const read = list.env.sheet.read.bind(list.env.sheet);
    list.env.sheet.read = (tab) => {
      reads++;
      return read(tab);
    };
    for (let i = 0; i < 4; i++) {
      list.move(6 * SECOND);
      c.check(grant);
    }
    // Two tabs, read at 6 s and again at 18 s (the read from 6 s is 12 s old by then).
    expect(reads).toBe(4);
  });
});

describe('the owner', () => {
  function setUp() {
    const list = newList();
    const owner = new Computer(list, placeholderComputer('mac-owner-ops'));
    const me = ownerIn(list, owner);
    return { list, owner, me };
  }

  it('is the only one who may call the owner’s calls (not-owner for anyone else)', () => {
    const { list, owner, me } = setUp();
    const c = new Computer(list, placeholderComputer('mac-not-owner'));
    const grant = approved(list, c);
    for (const op of ['list', 'add', 'approve', 'reject', 'revoke', 'regrant', 'note'])
      expect(c.owner(op, grant, { target: OTHER, note: 'x' })).toMatchObject({
        ok: false,
        error: 'not-owner',
      });
    expect(owner.owner('list', { ...me, secret: '1'.repeat(64) })).toMatchObject({
      ok: false,
      error: 'not-owner',
    });
    expect(new Computer(list, placeholderComputer('mac-owner-copy')).owner('list', me)).toMatchObject({
      ok: false,
      error: 'not-owner',
    });
  });

  it('lists every Gmail: status, dates, computers, totals, a token waiting and a request', () => {
    const { list, owner, me } = setUp();
    const c = new Computer(list, placeholderComputer('mac-listed', 'Placeholder Hall PC'));
    const grant = approved(list, c);
    list.move(MINUTE);
    c.check(grant, { minutes: 12, shows: 1, streams: 0, recordings: 0, imports: 2 });
    new Computer(list, placeholderComputer('mac-asking')).request(OTHER, 'Placeholder Other');
    const a = owner.owner('list', me);
    expect(a).toMatchObject({ ok: true });
    const people = a['people'] as Record<string, unknown>[];
    expect(people.map((p) => p['gmail'])).toEqual([PLACEHOLDER_APPROVER, PERSON, OTHER]);
    expect(people[0]).toMatchObject({ owner: true, status: 'approved' });
    expect(people[1]).toMatchObject({
      owner: false,
      status: 'approved',
      minutes: 12,
      shows: 1,
      imports: 2,
      version: '1.0.0-alpha.13',
      token: null,
      request: null,
      computers: [
        { name: 'Placeholder Hall PC', version: '1.0.0-alpha.13', platform: 'darwin', ended: false },
      ],
    });
    expect(people[2]).toMatchObject({
      status: 'requested',
      name: 'Placeholder Other',
      computers: [],
      request: { computer: 'Placeholder Mac (Drashti 1.0.0-alpha.13, Mac)' },
    });
  });

  it('adds a Gmail (a request, and the approver’s email), approves it, notes it', () => {
    const { list, owner, me } = setUp();
    expect(
      owner.owner('add', me, { target: PERSON, name: 'Placeholder Added', note: 'Hall team' }),
    ).toMatchObject({
      ok: true,
      status: 'requested',
      mailed: true,
    });
    expect(list.mailTo(PLACEHOLDER_APPROVER).at(-1)?.subject).toBe(`Drashti: ${PERSON} added`);
    expect(row(list, PERSON)).toMatchObject({
      Status: 'requested',
      Name: 'Placeholder Added',
      Note: 'Hall team',
    });
    expect(owner.owner('approve', me, { target: PERSON })).toMatchObject({ ok: true, status: 'approved' });
    expect(list.tokenFor(PERSON)).not.toBeNull();
    expect(owner.owner('approve', me, { target: PERSON })).toMatchObject({
      ok: false,
      error: 'already-approved',
    });
    expect(owner.owner('add', me, { target: PERSON })).toMatchObject({
      ok: false,
      error: 'already-approved',
    });
    expect(owner.owner('note', me, { target: PERSON, note: '=Placeholder note' })).toMatchObject({
      ok: true,
    });
    expect(row(list, PERSON)?.['Note']).toBe('Placeholder note');
    for (const op of ['approve', 'regrant', 'reject', 'revoke', 'note'])
      expect(owner.owner(op, me, { target: OTHER, note: 'x' })).toMatchObject({
        ok: false,
        error: 'not-found',
      });
  });

  it('rejects a request; never one that is approved, and never the owner’s own row', () => {
    const { list, owner, me } = setUp();
    owner.owner('add', me, { target: PERSON });
    expect(owner.owner('reject', me, { target: PERSON })).toMatchObject({
      ok: true,
      status: 'rejected',
      mailed: true,
    });
    expect(row(list, PERSON)?.['Status']).toBe('rejected');
    expect(owner.owner('reject', me, { target: PERSON })).toMatchObject({ ok: false, error: 'wrong-status' });
    expect(owner.owner('reject', me, { target: PLACEHOLDER_APPROVER })).toMatchObject({
      ok: false,
      error: 'owner-row',
    });
    expect(owner.owner('revoke', me, { target: PLACEHOLDER_APPROVER })).toMatchObject({
      ok: false,
      error: 'owner-row',
    });
    expect(owner.check(me)).toMatchObject({ status: 'in', owner: true });
  });

  it('revokes every computer of a Gmail at once; gives access again with a new token and no computer in', () => {
    const { list, owner, me } = setUp();
    const a = new Computer(list, placeholderComputer('mac-rv-a'));
    const b = new Computer(list, placeholderComputer('mac-rv-b'));
    const ga = approved(list, a);
    owner.owner('regrant', me, { target: PERSON });
    const gb = b.letIn(PERSON, list.tokenFor(PERSON) ?? '');
    owner.owner('regrant', me, { target: PERSON });
    const unused = list.tokenFor(PERSON) ?? '';
    expect(owner.owner('revoke', me, { target: PERSON })).toMatchObject({ ok: true, status: 'revoked' });
    expect(owner.owner('revoke', me, { target: PERSON })).toMatchObject({ ok: false, error: 'wrong-status' });
    list.move(6 * SECOND);
    expect(a.check(ga)).toMatchObject({ status: 'revoked' });
    expect(b.check(gb)).toMatchObject({ status: 'revoked' });
    expect(new Computer(list, placeholderComputer('mac-rv-c')).redeem(PERSON, unused)).toMatchObject({
      error: 'bad-token',
    });
    expect(owner.owner('regrant', me, { target: PERSON })).toMatchObject({ ok: true, status: 'approved' });
    expect(row(list, PERSON)).toMatchObject({ Status: 'approved', Computers: '' });
    list.move(6 * SECOND);
    expect(a.check(ga)).toMatchObject({ status: 'revoked' });
    const again = a.letIn(PERSON, list.tokenFor(PERSON) ?? '');
    list.move(6 * SECOND);
    expect(a.check(again)).toMatchObject({ status: 'in' });
  });

  it('changes nothing when the email cannot go: the day’s emails used up, or the email failing', () => {
    const { list, owner, me } = setUp();
    owner.owner('add', me, { target: PERSON });
    list.mailQuota = list.mailbox.length;
    expect(owner.owner('approve', me, { target: PERSON })).toMatchObject({ ok: false, error: 'mail-limit' });
    expect(row(list, PERSON)?.['Status']).toBe('requested');
    list.mailQuota = 100;
    list.failNextMail = true;
    expect(owner.owner('approve', me, { target: PERSON })).toMatchObject({ ok: false, error: 'mail-failed' });
    expect(row(list, PERSON)?.['Status']).toBe('requested');
    expect(list.sheet.records(COMPUTERS).filter((r) => r['Gmail'] === PERSON)).toHaveLength(0);
    // Said in the list's own log without the Gmail, even where Google's words name it (Session 55 review).
    expect(list.logs.join('\n')).toContain('Mail to a Gmail failed');
    expect(list.logs.join('\n')).not.toContain(PERSON);
    expect(owner.owner('approve', me, { target: PERSON })).toMatchObject({ ok: true });
  });

  it('a failed email for a new token leaves the token sent before working', () => {
    const { list, owner, me } = setUp();
    owner.owner('add', me, { target: PERSON });
    owner.owner('approve', me, { target: PERSON });
    const first = list.tokenFor(PERSON) ?? '';
    list.failNextMail = true;
    expect(owner.owner('regrant', me, { target: PERSON })).toMatchObject({ ok: false, error: 'mail-failed' });
    expect(new Computer(list, placeholderComputer('mac-first-token')).redeem(PERSON, first)).toMatchObject({
      ok: true,
    });
  });
});

describe('the owner’s first way in (Let me in)', () => {
  it('makes the owner’s row approved and emails a token to the approver’s own address', () => {
    const list = newList();
    expect(core.letOwnerIn(list.env)).toMatchObject({ ok: true, to: PLACEHOLDER_APPROVER });
    expect(row(list, PLACEHOLDER_APPROVER)).toMatchObject({ Status: 'approved', Name: 'Owner' });
    const c = new Computer(list, placeholderComputer('mac-first-owner'));
    const a = c.redeem(PLACEHOLDER_APPROVER, list.tokenFor(PLACEHOLDER_APPROVER) ?? '');
    expect(a).toMatchObject({ ok: true, owner: true });
  });

  it('again: a new token, the unused one ended, the owner’s computers already in kept in', () => {
    const list = newList();
    const c = new Computer(list, placeholderComputer('mac-owner-again'));
    const grant = ownerIn(list, c);
    core.letOwnerIn(list.env);
    const unused = list.tokenFor(PLACEHOLDER_APPROVER) ?? '';
    core.letOwnerIn(list.env);
    expect(
      new Computer(list, placeholderComputer('mac-x')).redeem(PLACEHOLDER_APPROVER, unused),
    ).toMatchObject({
      error: 'bad-token',
    });
    list.move(6 * SECOND);
    expect(c.check(grant)).toMatchObject({ status: 'in', owner: true });
    expect(list.sheet.records(PEOPLE)).toHaveLength(1);
  });

  it('refuses before the list is set up', () => {
    const list = newList();
    list.props.secretKey = '';
    expect(() => core.letOwnerIn(list.env)).toThrow();
  });
});

describe('access lengths (the owner’s decision of 28 Oct 2026)', () => {
  function setUp() {
    const list = newList();
    const owner = new Computer(list, placeholderComputer('mac-lengths-owner'));
    const me = ownerIn(list, owner);
    return { list, owner, me };
  }

  /** Someone asks, the owner approves them (with `length` when given), and their computer comes in: its grant. */
  function letInFor(
    list: TestList,
    owner: Computer,
    me: AccessGrant,
    c: Computer,
    length?: unknown,
    gmail = PERSON,
  ): AccessGrant {
    expect(c.request(gmail, 'Placeholder Person')).toMatchObject({ ok: true, status: 'requested' });
    expect(
      owner.owner('approve', me, { target: gmail, ...(length === undefined ? {} : { length }) }),
    ).toMatchObject({ ok: true, status: 'approved' });
    return c.letIn(gmail, list.tokenFor(gmail) ?? '');
  }

  /** A Gmail's Access ends cell, as the Sheet shows it. */
  const ends = (list: TestList, gmail = PERSON) => row(list, gmail)?.['Access ends'];

  it('gives every length: 1 day, 7 to 365 days and a typed number of days, from the approval by the list’s clock; Unlimited when none is chosen', () => {
    for (const days of [1, 7, 30, 60, 90, 120, 180, 365, 45, 730]) {
      const { list, owner, me } = setUp();
      const c = new Computer(list, placeholderComputer(`mac-length-${String(days)}`));
      list.move(HOUR);
      const end = list.t + days * DAY;
      c.request(PERSON);
      expect(owner.owner('approve', me, { target: PERSON, length: days })).toMatchObject({
        ok: true,
        status: 'approved',
        endsAt: end,
      });
      expect(ends(list)).toEqual(new Date(end));
      const grant = c.letIn(PERSON, list.tokenFor(PERSON) ?? '');
      list.move(6 * SECOND);
      expect(c.check(grant)).toMatchObject({ status: 'in', endsAt: end });
    }
    const { list, owner, me } = setUp();
    const c = new Computer(list, placeholderComputer('mac-length-none'));
    const grant = letInFor(list, owner, me, c);
    expect(ends(list)).toBe('Unlimited');
    new Computer(list, placeholderComputer('mac-length-unlimited')).request(OTHER);
    expect(owner.owner('approve', me, { target: OTHER, length: 'unlimited' })).toMatchObject({
      ok: true,
      endsAt: null,
    });
    expect(ends(list, OTHER)).toBe('Unlimited');
    // Unlimited never ends, however long, while the computer checks in (15 days with no check end it, Session 55).
    passChecking(list, 1000 * DAY, () =>
      expect(c.check(grant)).toMatchObject({ status: 'in', endsAt: null }),
    );
    expect(c.check(grant)).toMatchObject({ status: 'in', endsAt: null });
  });

  it('refuses a length not in its list (bad-length) for every call that takes one, changing nothing', () => {
    const { list, owner, me } = setUp();
    new Computer(list, placeholderComputer('mac-bad-length')).request(PERSON);
    for (const length of [0, -1, 731, 1.5, 1e9, '30', 'forever', 'Unlimited', null, true, { days: 30 }, [30]])
      for (const op of ['approve', 'regrant', 'add', 'length'])
        expect(owner.owner(op, me, { target: PERSON, length })).toMatchObject({
          ok: false,
          error: 'bad-length',
        });
    expect(row(list, PERSON)).toMatchObject({ Status: 'requested', 'Access ends': '' });
    expect(list.tokenFor(PERSON)).toBeNull();
    // A change of length always says which.
    expect(owner.owner('length', me, { target: PERSON })).toMatchObject({ ok: false, error: 'bad-request' });
  });

  it('ends at its time by the list’s clock: the computers stop (expired) without being ended, whatever their own clocks say', () => {
    const { list, owner, me } = setUp();
    const c = new Computer(list, placeholderComputer('mac-ends'));
    const grant = letInFor(list, owner, me, c, 7);
    const end = list.t + 7 * DAY;
    list.move(7 * DAY - SECOND);
    expect(c.check(grant)).toMatchObject({ status: 'in', endsAt: end });
    list.move(SECOND);
    expect(c.check(grant)).toMatchObject({ status: 'expired', owner: false, endsAt: end });
    // The computer's own clock (each call's `at`) a year back changes nothing: the list's clock decides.
    c.at -= 365 * DAY;
    expect(c.check(grant)).toMatchObject({ status: 'expired', endsAt: end });
    // Nothing is ended: the computer's grant stays bound and the row approved, for a new length to bring it back.
    expect(list.sheet.find(COMPUTERS, 'Gmail', PERSON)?.['Ended']).toBe('');
    expect(row(list, PERSON)?.['Status']).toBe('approved');
    // Asked for again from that computer: taken, as a new request the owner may approve with a new length.
    expect(c.request(PERSON)).toMatchObject({ ok: true, status: 'requested' });
  });

  it('a change of length counts from when it is set: a longer one brings the computers back, Unlimited takes the end away', () => {
    const { list, owner, me } = setUp();
    const c = new Computer(list, placeholderComputer('mac-change-length'));
    const grant = letInFor(list, owner, me, c, 1);
    list.move(2 * DAY);
    expect(c.check(grant)).toMatchObject({ status: 'expired' });
    const longer = list.t + 30 * DAY;
    expect(owner.owner('length', me, { target: PERSON, length: 30 })).toMatchObject({
      ok: true,
      status: 'approved',
      endsAt: longer,
    });
    expect(ends(list)).toEqual(new Date(longer));
    list.move(6 * SECOND);
    expect(c.check(grant)).toMatchObject({ status: 'in', endsAt: longer });
    expect(owner.owner('length', me, { target: PERSON, length: 1 })).toMatchObject({ endsAt: list.t + DAY });
    expect(owner.owner('length', me, { target: PERSON, length: 'unlimited' })).toMatchObject({
      ok: true,
      endsAt: null,
    });
    expect(ends(list)).toBe('Unlimited');
    // Unlimited never ends, however long, while the computers check in (15 days with no check end them, Session 55).
    passChecking(
      list,
      1000 * DAY,
      () => expect(c.check(grant)).toMatchObject({ status: 'in', endsAt: null }),
      () => owner.check(me),
    );
    expect(c.check(grant)).toMatchObject({ status: 'in', endsAt: null });
    // Only for a Gmail on the list and approved.
    new Computer(list, placeholderComputer('mac-change-asks')).request(OTHER);
    expect(owner.owner('length', me, { target: OTHER, length: 30 })).toMatchObject({
      ok: false,
      error: 'wrong-status',
    });
    expect(owner.owner('length', me, { target: 'nobody.placeholder@example.com', length: 30 })).toMatchObject(
      { ok: false, error: 'not-found' },
    );
    owner.owner('revoke', me, { target: PERSON });
    expect(owner.owner('length', me, { target: PERSON, length: 30 })).toMatchObject({
      ok: false,
      error: 'wrong-status',
    });
  });

  it('never gives the owner’s own row a length: refused, and an end typed on it by hand never stops the owner', () => {
    const { list, owner, me } = setUp();
    expect(ends(list, PLACEHOLDER_APPROVER)).toBe('Unlimited');
    for (const length of [30, 'unlimited'])
      expect(owner.owner('length', me, { target: PLACEHOLDER_APPROVER, length })).toMatchObject({
        ok: false,
        error: 'owner-row',
      });
    expect(owner.owner('regrant', me, { target: PLACEHOLDER_APPROVER, length: 7 })).toMatchObject({
      ok: false,
      error: 'owner-row',
    });
    expect(owner.owner('regrant', me, { target: PLACEHOLDER_APPROVER, length: 'unlimited' })).toMatchObject({
      ok: true,
      endsAt: null,
    });
    list.sheet.type(PEOPLE, 'Gmail', PLACEHOLDER_APPROVER, 'Access ends', new Date(list.t - DAY));
    list.move(11 * SECOND);
    expect(owner.check(me)).toMatchObject({ status: 'in', owner: true, endsAt: null });
    const people = owner.owner('list', me)['people'] as Record<string, unknown>[];
    expect(people[0]).toMatchObject({ owner: true, endsAt: null, ended: false });
  });

  it('Give access again with a length: a new token, and the end counted from now', () => {
    const { list, owner, me } = setUp();
    const c = new Computer(list, placeholderComputer('mac-regrant-length'));
    const first = letInFor(list, owner, me, c, 7);
    owner.owner('revoke', me, { target: PERSON });
    list.move(DAY);
    const end = list.t + 90 * DAY;
    expect(owner.owner('regrant', me, { target: PERSON, length: 90 })).toMatchObject({
      ok: true,
      status: 'approved',
      endsAt: end,
    });
    expect(ends(list)).toEqual(new Date(end));
    const again = c.letIn(PERSON, list.tokenFor(PERSON) ?? '');
    list.move(6 * SECOND);
    expect(c.check(again)).toMatchObject({ status: 'in', endsAt: end });
    expect(c.check(first)).toMatchObject({ status: 'revoked' });
  });

  it('Add keeps the length chosen for the approval, which the Approve page offers first; a person’s own request offers Unlimited first', () => {
    const { list, owner, me } = setUp();
    expect(owner.owner('add', me, { target: PERSON, name: 'Placeholder Added', length: 30 })).toMatchObject({
      ok: true,
      status: 'requested',
    });
    expect(ends(list)).toBe('');
    const links = list.linksFor(PERSON);
    if (!links) throw new Error('No links');
    expect(core.linkPage(list.env, linkParams(links.approve)).lengths).toEqual({
      days: [1, 7, 30, 60, 90, 120, 180, 365],
      maxDays: 730,
      chosen: 30,
    });
    expect(core.linkPage(list.env, linkParams(links.reject)).lengths).toBeNull();
    new Computer(list, placeholderComputer('mac-own-request')).request(OTHER);
    const theirs = list.linksFor(OTHER);
    if (!theirs) throw new Error('No links');
    expect(core.linkPage(list.env, linkParams(theirs.approve)).lengths).toMatchObject({
      chosen: 'unlimited',
    });
    // Approved in the Access List with another length: that one.
    expect(owner.owner('approve', me, { target: PERSON, length: 60 })).toMatchObject({
      endsAt: list.t + 60 * DAY,
    });
  });

  it('the Approve page approves with the length chosen on it, says until when, and refuses one not in its list', () => {
    const { list } = setUp();
    new Computer(list, placeholderComputer('mac-page-length')).request(PERSON);
    const links = list.linksFor(PERSON);
    if (!links) throw new Error('No links');
    const params = linkParams(links.approve);
    for (const length of ['0', '731', '2.5', 'soon', 'Unlimited'])
      expect(core.answerLink(list.env, { ...params, length })).toMatchObject({
        kind: 'refused',
        title: 'Not done',
        lines: [core.MESSAGES['bad-length']],
      });
    expect(row(list, PERSON)?.['Status']).toBe('requested');
    expect(list.tokenFor(PERSON)).toBeNull();
    const end = list.t + 120 * DAY;
    const done = core.answerLink(list.env, { ...params, length: '120' });
    expect(done).toMatchObject({ kind: 'done', title: 'Approved' });
    expect(done.lines.join(' ')).toContain(list.env.formatTime(end));
    expect(ends(list)).toEqual(new Date(end));
    // The person's email says until when.
    expect(list.mailTo(PERSON).at(-1)?.body).toContain(`until ${list.env.formatTime(end)}`);
    // Unlimited, chosen on the page.
    new Computer(list, placeholderComputer('mac-page-unlimited')).request(OTHER);
    const theirs = list.linksFor(OTHER);
    if (!theirs) throw new Error('No links');
    const open = core.answerLink(list.env, { ...linkParams(theirs.approve), length: 'unlimited' });
    expect(open).toMatchObject({ kind: 'done', title: 'Approved' });
    expect(open.lines.join(' ')).toContain('no end');
    expect(ends(list, OTHER)).toBe('Unlimited');
  });

  it('adds its two columns to a Sheet set up before lengths came, by itself: Access ends (Unlimited for each Gmail approved) and the hidden Length', () => {
    const { list, owner, me } = setUp();
    const c = new Computer(list, placeholderComputer('mac-old-sheet'));
    const grant = letInFor(list, owner, me, c);
    new Computer(list, placeholderComputer('mac-old-sheet-asks')).request(OTHER);
    // The Sheet as Drashti › Set up… made it before: neither column.
    list.sheet.removeColumn(PEOPLE, 'Access ends');
    list.sheet.removeColumn(PEOPLE, 'Length');
    list.cache.clear();
    list.move(6 * SECOND);
    expect(c.check(grant)).toMatchObject({ status: 'in', endsAt: null });
    expect(list.sheet.read(PEOPLE)[0]?.slice(-2)).toEqual(['Access ends', 'Length']);
    expect(list.sheet.added).toEqual([
      { tab: PEOPLE, header: 'Access ends', hidden: false, date: true },
      { tab: PEOPLE, header: 'Length', hidden: true, date: false },
    ]);
    expect(ends(list, PLACEHOLDER_APPROVER)).toBe('Unlimited');
    expect(ends(list)).toBe('Unlimited');
    expect(ends(list, OTHER)).toBe('');
    // Added once: every call after finds them.
    list.cache.clear();
    list.move(6 * SECOND);
    expect(c.check(grant)).toMatchObject({ status: 'in' });
    expect(owner.owner('length', me, { target: PERSON, length: 7 })).toMatchObject({ ok: true });
    expect(list.sheet.added).toHaveLength(2);
    expect(list.sheet.read(PEOPLE)[0]?.filter((h) => h === 'Access ends')).toHaveLength(1);
  });

  it('reads an end typed in the Sheet: a date counts, empty or Unlimited is no end, and one it cannot read stops the computers until it is put right', () => {
    const { list, owner, me } = setUp();
    const c = new Computer(list, placeholderComputer('mac-typed-end'));
    const grant = letInFor(list, owner, me, c, 30);
    const soon = list.t + HOUR;
    list.sheet.type(PEOPLE, 'Gmail', PERSON, 'Access ends', new Date(soon));
    list.move(11 * SECOND);
    expect(c.check(grant)).toMatchObject({ status: 'in', endsAt: soon });
    list.move(HOUR);
    expect(c.check(grant)).toMatchObject({ status: 'expired', endsAt: soon });
    for (const none of ['', 'Unlimited', ' unlimited ']) {
      list.sheet.type(PEOPLE, 'Gmail', PERSON, 'Access ends', none);
      list.move(11 * SECOND);
      expect(c.check(grant)).toMatchObject({ status: 'in', endsAt: null });
    }
    list.sheet.type(PEOPLE, 'Gmail', PERSON, 'Access ends', 'next Tuesday');
    list.move(11 * SECOND);
    expect(c.check(grant)).toMatchObject({ status: 'expired', endsAt: null });
    const people = owner.owner('list', me)['people'] as Record<string, unknown>[];
    expect(people.find((p) => p['gmail'] === PERSON)).toMatchObject({ ended: true, endsUnreadable: true });
    list.sheet.type(PEOPLE, 'Gmail', PERSON, 'Access ends', new Date(list.t + DAY));
    list.move(11 * SECOND);
    expect(c.check(grant)).toMatchObject({ status: 'in', endsAt: list.t - 11 * SECOND + DAY });
  });

  it('lists each Gmail’s length and end, and whether it has ended, by the list’s clock', () => {
    const { list, owner, me } = setUp();
    letInFor(list, owner, me, new Computer(list, placeholderComputer('mac-listed-7')), 7);
    const end = list.t + 7 * DAY;
    letInFor(list, owner, me, new Computer(list, placeholderComputer('mac-listed-u')), 'unlimited', OTHER);
    owner.owner('add', me, { target: 'added.placeholder@example.com', length: 90 });
    list.move(8 * DAY);
    const people = owner.owner('list', me)['people'] as Record<string, unknown>[];
    expect(people).toMatchObject([
      { owner: true, length: 'unlimited', endsAt: null, ended: false, endsUnreadable: false },
      { gmail: PERSON, length: 7, endsAt: end, ended: true, endsUnreadable: false },
      { gmail: OTHER, length: 'unlimited', endsAt: null, ended: false },
      { status: 'requested', length: 90, endsAt: null, ended: false },
    ]);
  });
});

describe('a check’s answer once access has ended: a status, never a refusal (28 Oct 2026)', () => {
  /** A Gmail let in on its computer, the owner's computer beside it: the check's grant. */
  function letInOne(length?: number) {
    const list = newList();
    const owner = new Computer(list, placeholderComputer('mac-ended-owner'));
    const me = ownerIn(list, owner);
    const c = new Computer(list, placeholderComputer('mac-ended'));
    expect(c.request(PERSON)).toMatchObject({ ok: true });
    owner.owner('approve', me, { target: PERSON, ...(length === undefined ? {} : { length }) });
    const grant = c.letIn(PERSON, list.tokenFor(PERSON) ?? '');
    return { list, owner, me, c, grant };
  }

  it('answers revoked, rejected, unknown or expired for every way a computer’s access can end', () => {
    const ways: [string, (o: ReturnType<typeof letInOne>) => void, string][] = [
      ['revoked in the Access List', (o) => o.owner.owner('revoke', o.me, { target: PERSON }), 'revoked'],
      [
        'revoked typed in the Sheet',
        (o) => o.list.sheet.type(PEOPLE, 'Gmail', PERSON, 'Status', 'revoked'),
        'revoked',
      ],
      [
        'rejected typed in the Sheet',
        (o) => o.list.sheet.type(PEOPLE, 'Gmail', PERSON, 'Status', 'rejected'),
        'rejected',
      ],
      [
        'a status the list does not know',
        (o) => o.list.sheet.type(PEOPLE, 'Gmail', PERSON, 'Status', 'paused'),
        'unknown',
      ],
      [
        'its row taken out of the Sheet',
        (o) => o.list.sheet.type(PEOPLE, 'Gmail', PERSON, 'Gmail', ''),
        'unknown',
      ],
      [
        'its computer’s row taken out',
        (o) => o.list.sheet.type(COMPUTERS, 'Gmail', PERSON, 'Grant', ''),
        'unknown',
      ],
      ['its length ended', (o) => o.owner.owner('length', o.me, { target: PERSON, length: 1 }), 'expired'],
      [
        'an end it cannot read typed in',
        (o) => o.list.sheet.type(PEOPLE, 'Gmail', PERSON, 'Access ends', 'soon'),
        'expired',
      ],
    ];
    for (const [what, end, status] of ways) {
      const o = letInOne();
      end(o);
      o.list.move(2 * DAY);
      const a = o.c.check(o.grant);
      expect(a, what).toMatchObject({ ok: true, status });
      expect(['revoked', 'rejected', 'unknown', 'expired'], what).toContain(a['status']);
    }
  });

  it('refuses a check only when it is no call of this version, or the list cannot answer it now: never because access ended', () => {
    // Not a call of this version: Drashti's own calls never are.
    const o = letInOne();
    const bad = readAnswer(
      o.list.handle(JSON.stringify({ v: 2, op: 'check', nonce: '0'.repeat(32), computer: o.c.computer })),
      o.list.keys.publicKey,
    );
    expect(bad).toMatchObject({ ok: false, error: 'bad-request' });
    // The list not set up (its keys gone), busy (its lock held elsewhere while a status typed by hand is taken in),
    // or failing inside (its Sheet unreadable): no answer for now, each.
    const notSetUp = letInOne();
    notSetUp.list.props.secretKey = '';
    expect(notSetUp.c.check(notSetUp.grant)).toMatchObject({ ok: false, error: 'not-set-up' });
    const busy = letInOne();
    busy.list.sheet.type(PEOPLE, 'Gmail', PERSON, 'Note', 'Placeholder');
    busy.list.sheet.type(PEOPLE, 'Gmail', PERSON, 'Status', 'revoked');
    busy.list.move(11 * SECOND);
    busy.list.lockBusy = true;
    expect(busy.c.check(busy.grant)).toMatchObject({ ok: false, error: 'busy' });
    // Once it can answer, the revoke typed in is the answer.
    busy.list.lockBusy = false;
    expect(busy.c.check(busy.grant)).toMatchObject({ ok: true, status: 'revoked' });
    const failing = letInOne();
    failing.list.move(11 * SECOND);
    failing.list.env.sheet.read = () => {
      throw new Error('Placeholder Sheet failure');
    };
    expect(failing.c.check(failing.grant)).toMatchObject({ ok: false, error: 'server' });
  });
});

describe('access by mode, and 15 days with no check (the owner’s decisions of 29 Oct 2026)', () => {
  function setUp() {
    const list = newList();
    const owner = new Computer(list, placeholderComputer('mac-mode-owner'));
    const me = ownerIn(list, owner);
    return { list, owner, me };
  }

  /** A Gmail's Mode cell, as the Sheet shows it. */
  const modeCell = (list: TestList, gmail = PERSON) => row(list, gmail)?.['Mode'];
  /** The Approve page's way of using Drashti, chosen at first. */
  const pageMode = (list: TestList, gmail = PERSON) => {
    const links = list.linksFor(gmail);
    if (!links) throw new Error('No links');
    return core.linkPage(list.env, linkParams(links.approve)).modes;
  };

  it('a request is Simple until the owner chooses: the Approve page offers Pro or Simple, Simple chosen first, and approves with the one chosen; each check says it', () => {
    const { list } = setUp();
    const c = new Computer(list, placeholderComputer('mac-mode-page'));
    c.request(PERSON);
    expect(modeCell(list)).toBe('Simple');
    expect(pageMode(list)).toEqual({ chosen: 'simple' });
    const links = list.linksFor(PERSON);
    if (!links) throw new Error('No links');
    expect(core.linkPage(list.env, linkParams(links.reject)).modes).toBeNull();
    // A way the list does not give is refused, changing nothing.
    for (const mode of ['admin', 'PRO ', ''])
      expect(core.answerLink(list.env, { ...linkParams(links.approve), mode })).toMatchObject({
        kind: 'refused',
        title: 'Not done',
      });
    expect(row(list, PERSON)?.['Status']).toBe('requested');
    const done = core.answerLink(list.env, { ...linkParams(links.approve), mode: 'pro' });
    expect(done).toMatchObject({ kind: 'done', title: 'Approved' });
    expect(done.lines.join(' ')).toContain('Pro Mode and Simple Mode');
    expect(modeCell(list)).toBe('Pro');
    const grant = c.letIn(PERSON, list.tokenFor(PERSON) ?? '');
    expect(c.check(grant)).toMatchObject({ status: 'in', mode: 'pro' });
    // Approved with no way sent (a page from before): the one the request has, Simple.
    const o = new Computer(list, placeholderComputer('mac-mode-page-2'));
    o.request(OTHER);
    const theirs = list.linksFor(OTHER);
    if (!theirs) throw new Error('No links');
    const simple = core.answerLink(list.env, linkParams(theirs.approve));
    expect(simple.lines.join(' ')).toContain('Simple Mode only');
    expect(modeCell(list, OTHER)).toBe('Simple');
    expect(o.check(o.letIn(OTHER, list.tokenFor(OTHER) ?? ''))).toMatchObject({
      status: 'in',
      mode: 'simple',
    });
  });

  it('the owner adds a Gmail with a mode, approves with one, and changes a row’s mode; never the owner’s own, always Pro', () => {
    const { list, owner, me } = setUp();
    expect(owner.owner('add', me, { target: PERSON, mode: 'pro' })).toMatchObject({ ok: true });
    expect(modeCell(list)).toBe('Pro');
    expect(pageMode(list)).toEqual({ chosen: 'pro' });
    owner.owner('add', me, { target: OTHER });
    expect(modeCell(list, OTHER)).toBe('Simple');
    expect(owner.owner('approve', me, { target: OTHER, mode: 'pro' })).toMatchObject({ ok: true });
    expect(modeCell(list, OTHER)).toBe('Pro');
    // Approve with none said keeps the row's.
    expect(owner.owner('approve', me, { target: PERSON })).toMatchObject({ ok: true });
    expect(modeCell(list)).toBe('Pro');
    const c = new Computer(list, placeholderComputer('mac-mode-change'));
    const grant = c.letIn(PERSON, list.tokenFor(PERSON) ?? '');
    expect(c.check(grant)).toMatchObject({ status: 'in', mode: 'pro' });
    expect(owner.owner('mode', me, { target: PERSON, mode: 'simple' })).toMatchObject({
      ok: true,
      mode: 'simple',
    });
    expect(modeCell(list)).toBe('Simple');
    list.move(6 * SECOND);
    expect(c.check(grant)).toMatchObject({ status: 'in', mode: 'simple' });
    // Give access again keeps the row's mode.
    expect(owner.owner('regrant', me, { target: PERSON })).toMatchObject({ ok: true });
    expect(modeCell(list)).toBe('Simple');
    for (const mode of ['admin', 1, null, undefined])
      expect(owner.owner('mode', me, { target: PERSON, mode })).toMatchObject({
        ok: false,
        error: 'bad-request',
      });
    expect(owner.owner('add', me, { target: 'new.placeholder@example.com', mode: 'admin' })).toMatchObject({
      ok: false,
      error: 'bad-request',
    });
    expect(owner.owner('mode', me, { target: 'nobody.placeholder@example.com', mode: 'pro' })).toMatchObject({
      ok: false,
      error: 'not-found',
    });
    expect(owner.owner('mode', me, { target: PLACEHOLDER_APPROVER, mode: 'simple' })).toMatchObject({
      ok: false,
      error: 'owner-row',
    });
    expect(owner.owner('mode', me, { target: PLACEHOLDER_APPROVER, mode: 'pro' })).toMatchObject({
      ok: true,
    });
    // Typed Simple on the owner's own row: still Pro.
    list.sheet.type(PEOPLE, 'Gmail', PLACEHOLDER_APPROVER, 'Mode', 'Simple');
    list.move(11 * SECOND);
    expect(owner.check(me)).toMatchObject({ status: 'in', owner: true, mode: 'pro' });
    const people = owner.owner('list', me)['people'] as Record<string, unknown>[];
    expect(people.map((p) => [p['gmail'], p['mode']])).toEqual([
      [PLACEHOLDER_APPROVER, 'pro'],
      [PERSON, 'simple'],
      [OTHER, 'pro'],
    ]);
  });

  it('reads a mode typed in the Sheet: only Pro is Pro; empty, or anything it cannot read, is Simple (it fails closed, Session 55 review); the owner’s own always Pro', () => {
    const { list, owner, me } = setUp();
    const c = new Computer(list, placeholderComputer('mac-mode-typed'));
    const grant = approved(list, c);
    for (const [typed, mode] of [
      ['Simple', 'simple'],
      ['Pro', 'pro'],
      [' simple ', 'simple'],
      [' PRO ', 'pro'],
      ['', 'simple'],
      ['Simpl', 'simple'],
      ['Admin', 'simple'],
    ] as const) {
      list.sheet.type(PEOPLE, 'Gmail', PERSON, 'Mode', typed);
      list.move(11 * SECOND);
      expect(c.check(grant), typed).toMatchObject({ status: 'in', mode });
    }
    list.sheet.type(PEOPLE, 'Gmail', PLACEHOLDER_APPROVER, 'Mode', '');
    list.move(11 * SECOND);
    expect(owner.check(me)).toMatchObject({ status: 'in', owner: true, mode: 'pro' });
  });

  it('adds the Mode column to a Sheet set up before it came, by itself: Pro for every Gmail but a request waiting, whose Approve page offers Simple first', () => {
    const { list, owner, me } = setUp();
    const c = new Computer(list, placeholderComputer('mac-mode-old-sheet'));
    expect(c.request(PERSON)).toMatchObject({ ok: true });
    owner.owner('approve', me, { target: PERSON });
    const grant = c.letIn(PERSON, list.tokenFor(PERSON) ?? '');
    new Computer(list, placeholderComputer('mac-mode-old-asks')).request(OTHER);
    // A Sheet from before: no Mode column, and never one made.
    list.sheet.removeColumn(PEOPLE, 'Mode');
    list.properties.delete(core.MODE_MADE_PROPERTY);
    list.cache.clear();
    list.move(6 * SECOND);
    // Approved before modes came: Pro.
    expect(c.check(grant)).toMatchObject({ status: 'in', mode: 'pro' });
    expect(list.sheet.read(PEOPLE)[0]?.at(-1)).toBe('Mode');
    expect(list.sheet.added).toEqual([
      { tab: PEOPLE, header: 'Mode', hidden: false, date: false, choices: ['Pro', 'Simple'] },
    ]);
    expect(modeCell(list, PLACEHOLDER_APPROVER)).toBe('Pro');
    expect(modeCell(list)).toBe('Pro');
    expect(modeCell(list, OTHER)).toBe('');
    expect(pageMode(list, OTHER)).toEqual({ chosen: 'simple' });
    list.cache.clear();
    list.move(6 * SECOND);
    c.check(grant);
    expect(list.sheet.added).toHaveLength(1);
  });

  it('the Mode column deleted or renamed after it was made comes back empty: every Gmail but the owner’s is Simple until its Mode is set again (Session 55 review: it fails closed)', () => {
    const { list, owner, me } = setUp();
    expect(list.properties.get(core.MODE_MADE_PROPERTY)).toBe('1');
    const pro = new Computer(list, placeholderComputer('mac-slip-pro'));
    const proGrant = approved(list, pro);
    expect(owner.owner('mode', me, { target: PERSON, mode: 'pro' })).toMatchObject({ ok: true, mode: 'pro' });
    const simple = new Computer(list, placeholderComputer('mac-slip-simple'));
    const simpleGrant = approved(list, simple, OTHER);
    list.move(6 * SECOND);
    expect(simple.check(simpleGrant)).toMatchObject({ status: 'in', mode: 'simple' });
    list.sheet.removeColumn(PEOPLE, 'Mode');
    list.cache.clear();
    list.move(6 * SECOND);
    expect(simple.check(simpleGrant)).toMatchObject({ status: 'in', mode: 'simple' });
    expect(pro.check(proGrant)).toMatchObject({ status: 'in', mode: 'simple' });
    expect(owner.check(me)).toMatchObject({ status: 'in', owner: true, mode: 'pro' });
    expect(modeCell(list)).toBe('');
    expect(modeCell(list, OTHER)).toBe('');
    expect(list.logs.join('\n')).toContain('The Mode column');
    // The owner types Pro again: Pro.
    list.sheet.type(PEOPLE, 'Gmail', PERSON, 'Mode', 'Pro');
    list.move(11 * SECOND);
    expect(pro.check(proGrant)).toMatchObject({ status: 'in', mode: 'pro' });
  });

  it('a request for a Gmail that has a mode keeps it (anyone may ask for any Gmail); Give access again takes a mode as Approve does, and keeps the row’s when none is said', () => {
    const { list, owner, me } = setUp();
    const c = new Computer(list, placeholderComputer('mac-mode-kept'));
    expect(c.request(PERSON)).toMatchObject({ ok: true });
    expect(owner.owner('approve', me, { target: PERSON, mode: 'pro' })).toMatchObject({ ok: true });
    const grant = c.letIn(PERSON, list.tokenFor(PERSON) ?? '');
    expect(c.check(grant)).toMatchObject({ status: 'in', mode: 'pro' });
    // Its computer quiet for 16 days (the owner's own checking): anyone may ask for that Gmail again.
    passChecking(list, 16 * DAY, () => owner.check(me));
    const stranger = new Computer(list, placeholderComputer('mac-mode-stranger'));
    expect(stranger.request(PERSON)).toMatchObject({ ok: true, status: 'requested' });
    expect(modeCell(list)).toBe('Pro');
    // Its Approve page still starts on Simple (the owner's rule; Session 55 review, N2).
    expect(pageMode(list)).toEqual({ chosen: 'simple' });
    // Give access again, Simple said: Simple, and its email says so.
    expect(owner.owner('regrant', me, { target: PERSON, mode: 'simple' })).toMatchObject({ ok: true });
    expect(modeCell(list)).toBe('Simple');
    expect(list.mailTo(PERSON).at(-1)?.body).toContain('Simple Mode only');
    // None said (a Drashti from before): the row's.
    expect(owner.owner('regrant', me, { target: PERSON })).toMatchObject({ ok: true });
    expect(modeCell(list)).toBe('Simple');
    expect(list.mailTo(PERSON).at(-1)?.body).toContain('Simple Mode only');
  });

  it('a Gmail that had Pro and asks again starts on Simple: its Approve page ticks Simple first, Approve… in the Access List offers Simple, and an approval with no mode gives Simple; Pro first only when the owner chose it adding the Gmail (Session 55 review, N2)', () => {
    const { list, owner, me } = setUp();
    const c = new Computer(list, placeholderComputer('mac-returning'));
    expect(c.request(PERSON)).toMatchObject({ ok: true });
    const first = list.linksFor(PERSON);
    if (!first) throw new Error('No links');
    expect(core.answerLink(list.env, { ...linkParams(first.approve), mode: 'pro' })).toMatchObject({
      kind: 'done',
    });
    expect(modeCell(list)).toBe('Pro');
    expect(owner.owner('revoke', me, { target: PERSON })).toMatchObject({ ok: true });
    list.move(DAY);
    expect(c.request(PERSON)).toMatchObject({ ok: true, status: 'requested' });
    // The row keeps its mode (nobody but the owner changes one)…
    expect(modeCell(list)).toBe('Pro');
    // …but its Approve page, and the Access List's Approve…, start on Simple.
    expect(pageMode(list)).toEqual({ chosen: 'simple' });
    const people = owner.owner('list', me)['people'] as Record<string, unknown>[];
    expect(people.find((p) => p['gmail'] === PERSON)).toMatchObject({ status: 'requested', mode: 'simple' });
    // Approved on a page from before the update (no mode sent): Simple.
    const again = list.linksFor(PERSON);
    if (!again) throw new Error('No links');
    const done = core.answerLink(list.env, linkParams(again.approve));
    expect(done.lines.join(' ')).toContain('Simple Mode only');
    expect(modeCell(list)).toBe('Simple');
    // The owner's own Approve with no mode (a Drashti from before): Simple too.
    expect(c.request(OTHER)).toMatchObject({ ok: true });
    expect(owner.owner('approve', me, { target: OTHER, mode: 'pro' })).toMatchObject({ ok: true });
    expect(owner.owner('revoke', me, { target: OTHER })).toMatchObject({ ok: true });
    list.move(DAY);
    expect(c.request(OTHER)).toMatchObject({ ok: true });
    expect(owner.owner('approve', me, { target: OTHER })).toMatchObject({ ok: true });
    expect(modeCell(list, OTHER)).toBe('Simple');
    // The owner adding a Gmail with Pro chosen: Pro first; added with none (a Drashti from before): Simple.
    const added = 'placeholder.added@example.com';
    expect(owner.owner('add', me, { target: added, mode: 'pro' })).toMatchObject({ ok: true });
    expect(pageMode(list, added)).toEqual({ chosen: 'pro' });
    const plain = 'placeholder.plain@example.com';
    expect(owner.owner('add', me, { target: plain })).toMatchObject({ ok: true });
    expect(pageMode(list, plain)).toEqual({ chosen: 'simple' });
  });

  it('a check’s answer names its grant, and echoes its time never later than the list’s clock and 5 minutes (Session 55 review)', () => {
    const { list } = setUp();
    const c = new Computer(list, placeholderComputer('mac-at-echo'));
    const grant = approved(list, c);
    list.move(6 * SECOND);
    // This computer's clock ten years ahead: echoed as the list's own time and 5 minutes.
    const ahead = c.call('check', { at: list.t + 3650 * DAY, activity: NO_ACTIVITY }, grant);
    expect(ahead).toMatchObject({ status: 'in', grantId: grant.grantId, at: list.t + 5 * MINUTE });
    list.move(6 * SECOND);
    // Behind the list's clock: echoed as it was sent.
    const behind = list.t - HOUR;
    expect(c.call('check', { at: behind, activity: NO_ACTIVITY }, grant)).toMatchObject({
      status: 'in',
      grantId: grant.grantId,
      at: behind,
    });
  });

  it('ends a computer with no check for 15 days at its next check (unknown, why: no-contact), as the Access List shows; Give access again lets it in on a new token', () => {
    const { list, owner, me } = setUp();
    const c = new Computer(list, placeholderComputer('mac-quiet'));
    const grant = approved(list, c);
    // Checking now and then, never 15 days apart: never ended, however long (the owner's own computer checking too).
    passChecking(
      list,
      60 * DAY,
      () => expect(c.check(grant)).toMatchObject({ status: 'in' }),
      () => owner.check(me),
    );
    list.move(15 * DAY - MINUTE);
    expect(c.check(grant)).toMatchObject({ status: 'in' });
    owner.check(me);
    list.move(14 * DAY);
    owner.check(me);
    list.move(DAY);
    expect(c.check(grant)).toMatchObject({ ok: true, status: 'unknown', why: 'no-contact', owner: false });
    expect(list.sheet.find(COMPUTERS, 'Gmail', PERSON)).toMatchObject({ 'Why ended': 'no-contact' });
    // Ended for good: the next check too, and a check of a grant ended otherwise says no why.
    list.move(6 * SECOND);
    expect(c.check(grant)).toMatchObject({ status: 'unknown', why: 'no-contact' });
    const people = owner.owner('list', me)['people'] as Record<string, unknown>[];
    expect(people.find((p) => p['gmail'] === PERSON)).toMatchObject({
      status: 'approved',
      computers: [{ ended: true, endedWhy: 'no-contact' }],
    });
    expect(owner.owner('regrant', me, { target: PERSON })).toMatchObject({ ok: true, status: 'approved' });
    const again = c.letIn(PERSON, list.tokenFor(PERSON) ?? '');
    list.move(6 * SECOND);
    expect(c.check(again)).toMatchObject({ status: 'in' });
    expect(c.check(again)['why']).toBeUndefined();
  });

  it('a computer whose length has ended keeps checking, so it is never ended for no contact: a new length lets it back in', () => {
    const { list, owner, me } = setUp();
    const c = new Computer(list, placeholderComputer('mac-ended-length'));
    expect(c.request(PERSON)).toMatchObject({ ok: true });
    owner.owner('approve', me, { target: PERSON, length: 1 });
    const grant = c.letIn(PERSON, list.tokenFor(PERSON) ?? '');
    list.move(2 * DAY);
    owner.check(me);
    passChecking(
      list,
      40 * DAY,
      () => expect(c.check(grant)).toMatchObject({ status: 'expired' }),
      () => owner.check(me),
    );
    expect(owner.owner('length', me, { target: PERSON, length: 30 })).toMatchObject({ ok: true });
    list.move(6 * SECOND);
    expect(c.check(grant)).toMatchObject({ status: 'in' });
  });

  it('a person whose computers had no check for 15 days may ask again (not already-approved)', () => {
    const { list } = setUp();
    const c = new Computer(list, placeholderComputer('mac-quiet-asks'));
    approved(list, c);
    expect(c.request(PERSON)).toMatchObject({ ok: false, error: 'already-approved' });
    list.move(16 * DAY);
    expect(c.request(PERSON)).toMatchObject({ ok: true, status: 'requested' });
  });

  it('the daily check ends every computer with no check for 15 days, the owner’s own too, at most once in 10 minutes; the Access List ends them itself as it is asked', () => {
    const { list, owner, me } = setUp();
    const a = new Computer(list, placeholderComputer('mac-daily-a'));
    const b = new Computer(list, placeholderComputer('mac-daily-b'));
    const ga = approved(list, a);
    const gb = approved(list, b, OTHER);
    list.move(10 * DAY);
    b.check(gb);
    owner.check(me);
    list.move(5 * DAY);
    // a: 15 days with none; b and the owner's: 5 days.
    expect(core.dailyCheck(list.env)).toEqual({ ran: true, ended: 1 });
    expect(list.sheet.find(COMPUTERS, 'Gmail', PERSON)).toMatchObject({ 'Why ended': 'no-contact' });
    expect(list.sheet.find(COMPUTERS, 'Gmail', OTHER)?.['Why ended']).toBe('');
    // Again within 10 minutes (a page calling it by name, say): nothing done at all.
    list.move(9 * MINUTE);
    expect(core.dailyCheck(list.env)).toEqual({ ran: false, ended: 0 });
    list.move(11 * DAY);
    expect(core.dailyCheck(list.env)).toEqual({ ran: true, ended: 2 });
    expect(list.sheet.find(COMPUTERS, 'Gmail', OTHER)).toMatchObject({ 'Why ended': 'no-contact' });
    expect(list.sheet.find(COMPUTERS, 'Gmail', PLACEHOLDER_APPROVER)).toMatchObject({
      'Why ended': 'no-contact',
    });
    // The owner's computer, ended: its calls refused until Let me in lets it in again.
    expect(owner.owner('list', me)).toMatchObject({ ok: false, error: 'not-owner' });
    expect(a.check(ga)).toMatchObject({ status: 'unknown', why: 'no-contact' });
    const meAgain = ownerIn(list, owner);
    expect(owner.check(meAgain)).toMatchObject({ status: 'in', owner: true });
    // The Access List, asked, ends those due by itself, before the daily check comes.
    const c = new Computer(list, placeholderComputer('mac-daily-c'));
    approved(list, c, 'third.placeholder@example.com');
    list.move(14 * DAY);
    owner.check(meAgain);
    list.move(DAY);
    const people = owner.owner('list', meAgain)['people'] as Record<string, unknown>[];
    expect(people.find((p) => p['gmail'] === 'third.placeholder@example.com')).toMatchObject({
      computers: [{ ended: true, endedWhy: 'no-contact' }],
    });
  });
});

describe('a token used again by the computer it let in (statesafe27, pairsafe27 PS3; the owner’s approval of 3 Dec 2026)', () => {
  /*
   * Drashti stops (a crash, a power cut, Quit) or never hears the answer after the list has used a token, before it
   * keeps its access. The computer the token is bound to may use it again within the token's own 3 days, and is
   * answered the same grant (its secret is worked out again from the grant and the computer, never kept), with nothing
   * written. Anyone else, or later, is answered as a token that never was. Each call counts toward the hour's limits.
   */
  // A token of the right shape that was never sent, made at run time (written whole it reads as a secret).
  const NEVER = ['BCDE', 'FGHJ', 'KMNP', 'QRST', 'VWXY', 'Z234', '5678'].join('-');
  /**
   * An answer without what every answer carries for its own call (the call's nonce and the list's time), its secret
   * only as a fingerprint: equal secrets give equal fingerprints, and a failing row never prints a secret.
   */
  const body = (a: AnswerPayload): string => {
    const { nonce: _nonce, serverTime: _time, secret, ...rest } = a;
    return JSON.stringify(secret === undefined ? rest : { ...rest, secret: fingerprint(secret) });
  };
  /** All the list keeps or sends: its Sheet (and how often it was written), its settings, its emails. */
  const kept = (list: TestList): string =>
    JSON.stringify({
      tabs: [...list.sheet.tabs],
      writes: list.sheet.writes,
      properties: [...list.properties],
      mail: list.mailbox.length,
    });

  function used(n: number) {
    const c = mac(n);
    c.request(PERSON);
    core.answerLink(c.list.env, linkParams(c.list.linksFor(PERSON)?.approve ?? ''));
    const token = c.list.tokenFor(PERSON) ?? '';
    const first = c.redeem(PERSON, token);
    expect(first).toMatchObject({ ok: true });
    return { c, list: c.list, token, first };
  }

  it('answers the same grant again, byte for byte, writing nothing, until the token’s 3 days are up', () => {
    const { c, list, token, first } = used(301);
    const before = kept(list);
    list.move(3 * DAY - HOUR);
    const again = c.redeem(PERSON, token);
    expect(body(again)).toBe(body(first));
    expect(kept(list), 'nothing written, nothing sent').toBe(before);
    // The grant it gives is the one the list knows: its checks are let in.
    expect(
      c.check({ gmail: PERSON, grantId: String(again['grantId']), secret: String(again['secret']) }),
    ).toMatchObject({ ok: true, status: 'in' });
    list.move(HOUR + 1);
    expect(body(c.redeem(PERSON, token))).toBe(body(c.redeem(PERSON, NEVER)));
  });

  it('answers anyone else, or later, as a token that never was: the same refusal, the same lock, nothing written', () => {
    /** The answer to the used token and to one never sent, from the same computer, and the lock each took. */
    const both = (list: TestList, who: Computer, token: string) => {
      const before = kept(list);
      const locks = list.locks;
      const used = who.redeem(PERSON, token);
      const usedLocks = list.locks - locks;
      const never = who.redeem(PERSON, NEVER);
      expect(kept(list), 'nothing written').toBe(before);
      return { used: body(used), never: body(never), usedLocks, neverLocks: list.locks - locks - usedLocks };
    };
    const refused = (o: ReturnType<typeof both>) => {
      expect(o.used).toBe(o.never);
      expect(o.used).toContain('"error":"bad-token"');
      expect(o.usedLocks).toBe(o.neverLocks);
    };
    // Another computer.
    const a = used(302);
    refused(both(a.list, new Computer(a.list, placeholderComputer('mac-302b')), a.token));
    // The same computer after the token's 3 days.
    const b = used(303);
    b.list.move(3 * DAY + 1);
    refused(both(b.list, b.c, b.token));
    // The same computer once its grant has ended (revoked, then given access again: the row approved, the grant not).
    const d = used(304);
    const owner = new Computer(d.list, placeholderComputer('mac-304-owner'));
    const me = ownerIn(d.list, owner);
    expect(owner.owner('revoke', me, { target: PERSON })).toMatchObject({ ok: true, status: 'revoked' });
    refused(both(d.list, d.c, d.token));
    expect(owner.owner('regrant', me, { target: PERSON })).toMatchObject({ ok: true, status: 'approved' });
    refused(both(d.list, d.c, d.token));
  });

  it('counts each time toward the hour’s limits, as any redeem', () => {
    const { c, token } = used(305);
    for (let i = 2; i <= 10; i++) expect(c.redeem(PERSON, token)).toMatchObject({ ok: true });
    expect(c.redeem(PERSON, token)).toMatchObject({ ok: false, error: 'too-many' });
  });

  it('tells that computer its token still waits within its 3 days (the lock screen says to type it), and not after', () => {
    const { c, list } = used(306);
    expect(c.status(PERSON)).toMatchObject({ ok: true, status: 'approved', tokenWaiting: true });
    list.move(3 * DAY + 1);
    expect(c.status(PERSON)).toMatchObject({ ok: true, status: 'approved', tokenWaiting: false });
  });

  it('refuses that computer once it has checked in with what it was given, as a token that never was, nothing written (reviewer27’s NEEDS-LEAD-3)', () => {
    // A computer that has checked in has its secret: it was not stopped before keeping it. The repeat is only for one
    // that never did, so a token email and a claimed computer id are worth nothing once the computer is in.
    const { c, list, token, first } = used(307);
    list.move(2 * MINUTE);
    const grant = { gmail: PERSON, grantId: String(first['grantId']), secret: String(first['secret']) };
    expect(c.check(grant)).toMatchObject({ ok: true, status: 'in' });
    const before = kept(list);
    const locks = list.locks;
    const again = body(c.redeem(PERSON, token));
    const againLocks = list.locks - locks;
    expect(again).toBe(body(c.redeem(PERSON, NEVER)));
    expect(again).toContain('"error":"bad-token"');
    expect(againLocks).toBe(list.locks - locks - againLocks);
    expect(kept(list), 'nothing written').toBe(before);
    expect(c.status(PERSON)).toMatchObject({ ok: true, status: 'approved', tokenWaiting: false });
  });
});

describe('asked to sign in again (alpha.32)', () => {
  /** The owner and one person let in, and the owner's ask. */
  function asked() {
    const list = newList();
    const owner = new Computer(list, placeholderComputer('mac-owner-again'));
    const me = ownerIn(list, owner);
    const c = new Computer(list, placeholderComputer('mac-again', 'Placeholder Hall PC'));
    const grant = approved(list, c);
    list.move(MINUTE);
    expect(owner.owner('again', me, { targets: [PERSON] })).toMatchObject({ ok: true, asked: 1 });
    const computers = () => {
      const people = owner.owner('list', me)['people'] as Record<string, unknown>[];
      return people.find((p) => p['gmail'] === PERSON)?.['computers'];
    };
    return { list, owner, me, c, grant, computers };
  }

  it('the computer stays in, and its check says so; the list shows it until it is done', () => {
    const { c, grant, computers } = asked();
    expect(c.check(grant)).toMatchObject({ status: 'in', again: true });
    expect(computers()).toMatchObject([{ name: 'Placeholder Hall PC', ended: false, again: true }]);
  });

  it('its request brings a token at once: the approver is asked nothing, and its mode and end stay', () => {
    const { list, owner, me, c, grant, computers } = asked();
    owner.owner('length', me, { target: PERSON, length: 30 });
    const before = row(list, PERSON);
    const mails = list.mailbox.length;
    expect(c.requestAgain(grant)).toMatchObject({ ok: true, status: 'requested', mailed: true });
    expect(list.mailbox).toHaveLength(mails + 1);
    expect(list.mailbox.at(-1)?.to).toBe(PERSON);
    expect(list.mailbox.at(-1)?.body).toContain('Placeholder Hall PC');
    expect(c.status(PERSON)).toMatchObject({ status: 'approved', tokenWaiting: true });
    // Still in with the old one until the new one is in.
    expect(c.check(grant)).toMatchObject({ status: 'in', again: true });
    list.move(MINUTE);
    const fresh = c.letIn(PERSON, list.tokenFor(PERSON) ?? '');
    const a = c.check(fresh);
    expect(a).toMatchObject({ status: 'in' });
    expect(a).not.toHaveProperty('again');
    expect(row(list, PERSON)).toMatchObject({
      Status: 'approved',
      Mode: before?.['Mode'],
      'Access ends': before?.['Access ends'],
    });
    expect(computers()).toMatchObject([{ name: 'Placeholder Hall PC', ended: false, again: false }]);
  });

  it('a mailbox and a claimed computer id bring no token: the request is signed with the way in it has', () => {
    const { list, c, grant } = asked();
    const mails = list.mailbox.length;
    expect(c.request(PERSON)).toMatchObject({ ok: false, error: 'already-approved' });
    expect(c.requestAgain({ ...grant, secret: 'a'.repeat(64) })).toMatchObject({ error: 'already-approved' });
    // The next day, for a Gmail's requests are counted.
    list.move(24 * HOUR);
    const another = new Computer(list, placeholderComputer('mac-again-thief'));
    expect(another.requestAgain(grant)).toMatchObject({ ok: false, error: 'already-approved' });
    expect(list.mailbox).toHaveLength(mails);
    // Half signed: not read at all.
    expect(c.call('request', { gmail: PERSON, grantId: grant.grantId })).toMatchObject({
      error: 'bad-request',
    });
  });

  it('the way in it had ends once the new one has checked in, never sooner, and is shown until then', () => {
    const { list, c, grant, computers } = asked();
    c.requestAgain(grant);
    list.move(MINUTE);
    const fresh = c.letIn(PERSON, list.tokenFor(PERSON) ?? '');
    // The answer to the token may have been lost: the old one still works, and is still asked.
    expect(c.check(grant)).toMatchObject({ status: 'in', again: true });
    expect(computers()).toHaveLength(2);
    expect(c.check(fresh)).toMatchObject({ status: 'in' });
    expect(c.check(grant)).toMatchObject({ status: 'unknown' });
    expect(computers()).toMatchObject([{ ended: false, again: false }]);
    expect(row(list, PERSON)?.['Computers']).toBe('Placeholder Hall PC');
  });

  it('a token whose answer was lost, and a second one used instead: both ways in from before end', () => {
    const { list, c, grant, computers } = asked();
    c.requestAgain(grant);
    list.move(MINUTE);
    const lost = c.letIn(PERSON, list.tokenFor(PERSON) ?? '');
    c.requestAgain(grant);
    list.move(MINUTE);
    const fresh = c.letIn(PERSON, list.tokenFor(PERSON) ?? '');
    expect(c.check(fresh)).toMatchObject({ status: 'in' });
    expect(c.check(grant)).toMatchObject({ status: 'unknown' });
    expect(c.check(lost)).toMatchObject({ status: 'unknown' });
    expect(c.check(fresh)).toMatchObject({ status: 'in' });
    expect(computers()).toHaveLength(1);
  });

  it('two computers of one Gmail each sign in with their own token, and one the owner sends for a third works too', () => {
    const { list, owner, me, c, grant } = asked();
    owner.owner('regrant', me, { target: PERSON });
    const second = new Computer(list, placeholderComputer('mac-again-second'));
    const its = second.letIn(PERSON, list.tokenFor(PERSON) ?? '');
    list.move(MINUTE);
    owner.owner('again', me, { targets: [PERSON] });
    c.requestAgain(grant);
    const first = list.tokenFor(PERSON) ?? '';
    second.requestAgain(its);
    const other = list.tokenFor(PERSON) ?? '';
    owner.owner('regrant', me, { target: PERSON });
    const third = list.tokenFor(PERSON) ?? '';
    expect(c.status(PERSON)).toMatchObject({ status: 'approved', tokenWaiting: true });
    expect(second.status(PERSON)).toMatchObject({ status: 'approved', tokenWaiting: true });
    c.letIn(PERSON, first);
    second.letIn(PERSON, other);
    new Computer(list, placeholderComputer('mac-again-third')).letIn(PERSON, third);
  });

  it('a computer that waits for its first token still hears of it while another signs in again', () => {
    const { list, owner, me, c, grant } = asked();
    owner.owner('revoke', me, { target: PERSON });
    const fresh = new Computer(list, placeholderComputer('mac-again-new'));
    fresh.request(PERSON);
    owner.owner('approve', me, { target: PERSON });
    const token = list.tokenFor(PERSON) ?? '';
    // Revoked, its way in is over: no token to sign in again.
    expect(c.requestAgain(grant)).toMatchObject({ ok: false, error: 'already-approved' });
    expect(fresh.status(PERSON)).toMatchObject({ status: 'approved', tokenWaiting: true });
    fresh.letIn(PERSON, token);
  });

  it('the token lets in that computer alone', () => {
    const { list, c, grant } = asked();
    c.requestAgain(grant);
    const token = list.tokenFor(PERSON) ?? '';
    const another = new Computer(list, placeholderComputer('mac-again-other'));
    expect(another.redeem(PERSON, token)).toMatchObject({ ok: false, error: 'bad-token' });
    c.letIn(PERSON, token);
  });

  it('a computer never let in, or one let in since, is asked for as ever: approved already, and nobody is emailed', () => {
    const { list, c, grant } = asked();
    const another = new Computer(list, placeholderComputer('mac-again-stranger'));
    const mails = list.mailbox.length;
    expect(another.request(PERSON)).toMatchObject({ ok: false, error: 'already-approved' });
    expect(list.mailbox).toHaveLength(mails);
    c.requestAgain(grant);
    list.move(MINUTE);
    const fresh = c.letIn(PERSON, list.tokenFor(PERSON) ?? '');
    expect(c.requestAgain(fresh)).toMatchObject({ ok: false, error: 'already-approved' });
  });

  it('a Gmail revoked, or ended, since is let in by nobody’s own request', () => {
    const { list, owner, me, c, grant } = asked();
    owner.owner('revoke', me, { target: PERSON });
    c.requestAgain(grant);
    expect(row(list, PERSON)?.['Status']).toBe('requested');
    expect(c.status(PERSON)).toMatchObject({ tokenWaiting: false });
  });

  it('three tokens an hour for one computer, and none of the day’s requests', () => {
    const { c, list, grant } = asked();
    for (let i = 0; i < 3; i++) expect(c.requestAgain(grant)).toMatchObject({ ok: true });
    expect(c.requestAgain(grant)).toMatchObject({ ok: false, error: 'too-many' });
    list.move(HOUR);
    expect(c.requestAgain(grant)).toMatchObject({ ok: true });
  });

  it('is the owner’s to ask, of Gmails approved, several at once, and never of the owner', () => {
    const { list, owner, me, c, grant } = asked();
    expect(c.owner('again', grant, { targets: [PLACEHOLDER_APPROVER] })).toMatchObject({
      ok: false,
      error: 'not-owner',
    });
    new Computer(list, placeholderComputer('mac-again-asking')).request(OTHER);
    expect(
      owner.owner('again', me, { targets: [PLACEHOLDER_APPROVER, PERSON, OTHER, 'nobody@example.com'] }),
    ).toMatchObject({ ok: true, asked: 1 });
    expect(owner.check(me)).not.toHaveProperty('again');
    for (const targets of [undefined, PERSON, [], [42], Array<string>(26).fill(PERSON)])
      expect(owner.owner('again', me, { targets })).toMatchObject({ ok: false });
    expect(
      owner.owner('again', me, {
        targets: Array.from({ length: 25 }, (_, i) => `p${String(i)}@example.com`),
      }),
    ).toMatchObject({ ok: true, asked: 0 });
  });

  it('leaves the last of the day’s emails to approvals: it says so, and the computer is in as before', () => {
    const list = newList({ mailQuota: 34 });
    const owner = new Computer(list, placeholderComputer('mac-owner-quota'));
    const me = ownerIn(list, owner);
    const c = new Computer(list, placeholderComputer('mac-again-quota'));
    const grant = approved(list, c);
    owner.owner('again', me, { targets: [PERSON] });
    // The day's fourth email leaves 30 (PROTOCOL.report.mailReserve): no fifth of these.
    expect(c.requestAgain(grant)).toMatchObject({ ok: true });
    expect(c.requestAgain(grant)).toMatchObject({ ok: false, error: 'mail-limit' });
    expect(c.check(grant)).toMatchObject({ status: 'in', again: true });
    expect(owner.owner('regrant', me, { target: PERSON })).toMatchObject({ ok: true });
  });

  it('a time typed ahead in the hidden column, or on the owner’s own row, asks nobody', () => {
    const { list, owner, me, c, grant } = asked();
    list.sheet.type(PEOPLE, 'Gmail', PERSON, 'Sign in again', new Date(list.t + 24 * HOUR));
    list.sheet.type(PEOPLE, 'Gmail', PLACEHOLDER_APPROVER, 'Sign in again', new Date(list.t));
    list.move(MINUTE);
    expect(c.check(grant)).not.toHaveProperty('again');
    expect(owner.check(me)).not.toHaveProperty('again');
  });
});
