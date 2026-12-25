import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { PHONE_REFUSAL, type PhoneWords } from '../../../../src/shared/phones/phone-rule';
import type { EngineState } from '../../../../src/shared/engine/state';
import { apiCall } from './devices';
import type { PageGlobals } from '../helpers';
import { inTime } from '../in-time';

/*
 * The phone rule (alpha.23, QA23-PHONE-1, src/shared/phones/phone-rule.ts), as the end-to-end tests prove it: a phone that
 * asks for something it may no longer do is refused (403, {ok: false}, in its group's exact words) and the show on
 * Drashti's computer is as it was. The owner's words: "no video access in either of simple or pro mode in phone, they
 * cant change videos, only ppts an pdfs, that also in pro mode, in simple mode only show the flow, whats running in
 * live, and chat".
 */

/**
 * Who asks: a Remote token, as a script (Companion, a Stream Deck) or a test makes the request; or a paired phone's own
 * page, with the token it keeps. `win` is the operator window, whose show is read before and after.
 */
export type RefusingPhone = { win: Page; port: number; token: string } | { win: Page; page: Page };

/**
 * What Drashti learns by itself as screens play, never a phone's change, left out of the comparison (and nothing
 * more: the review's narrowing): a whole-state field kept only as bookkeeping (each video's file as the time bar shows
 * it, whether a picture can draw a see-through pixel, the captions heard, today's calendar and quote); a layer's own
 * `durationMs` (the file's length, learned as a screen plays it); and of the sound, `gains` (even loudness, measured)
 * and `silent` (files found to have no sound). Everything else is compared: the operator's sound settings (Music steps
 * aside, the levels and mutes, tones, delays), a timer's length, Repeat Slides' timing and every fade.
 */
const LEARNED: readonly string[] = [
  'videoFiles',
  'opaquePictures',
  'captions',
  'videoCaptions',
  'calendar',
  'quote',
];
const LEARNED_IN_LAYER: readonly string[] = ['durationMs'];
const LEARNED_IN_SOUND: readonly string[] = ['gains', 'silent'];

/** An object without these keys (anything else as it is). */
const without = (value: unknown, keys: readonly string[]): unknown =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).filter(([key]) => !keys.includes(key)))
    : value;

/** The show as the engine has it, without what it learns by itself meanwhile. */
function showOf(state: EngineState): unknown {
  return {
    ...(without(state, LEARNED) as Record<string, unknown>),
    layers: Object.fromEntries(
      Object.entries(state.layers).map(([name, layer]) => [name, without(layer, LEARNED_IN_LAYER)]),
    ),
    ...(state.sound === undefined ? {} : { sound: without(state.sound, LEARNED_IN_SOUND) }),
  };
}

const deskShow = async (win: Page): Promise<unknown> =>
  showOf(
    await inTime(
      'the show in the window',
      win.evaluate(async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state),
    ),
  );

/**
 * The request as the phone's own page makes it (src/renderer/src/web/device.ts api(): the token it keeps), or a failure
 * by its method and path once `ms` (15 s unless given) pass unanswered.
 */
export function fromPage(
  page: Page,
  method: string,
  path: string,
  body: unknown,
  ms = 15_000,
): Promise<{ status: number; json: Record<string, unknown> }> {
  return page.evaluate(
    async ({ method, path, body, ms }) => {
      let token = '';
      try {
        token =
          (JSON.parse(localStorage.getItem('drashti.device') ?? '{}') as { token?: string }).token ?? '';
      } catch {
        // Nothing kept: asked without a token (and refused as unpaired, which the check then shows).
      }
      // A request nobody answers fails by its method and path, not at the test's timeout (pairsafe27 858-A).
      const signal = AbortSignal.timeout(ms);
      const noAnswer = () => new Error(`${method} ${path}: no answer from Drashti in ${ms / 1000} s`);
      let response: Response;
      try {
        response = await fetch(path, {
          method,
          headers: {
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          },
          body: body === undefined ? undefined : JSON.stringify(body),
          cache: 'no-store',
          signal,
        });
      } catch (error) {
        throw signal.aborted ? noAnswer() : error;
      }
      let json: Record<string, unknown> = {};
      try {
        json = (await response.json()) as Record<string, unknown>;
      } catch {
        if (signal.aborted) throw noAnswer();
        // Not JSON.
      }
      return { status: response.status, json };
    },
    { method, path, body, ms },
  );
}

/**
 * A phone asks for what the phone rule takes away: Drashti answers 403, {ok: false}, in exactly `words`' sentence
 * (PHONE_REFUSAL), and the show on the computer (the engine's state, and whatever `also` reads: the library, the
 * music, the wallpapers) is the same after as before. `body` undefined sends none (a GET).
 */
export async function expectPhoneRefuses(
  phone: RefusingPhone,
  method: 'GET' | 'POST',
  path: string,
  body: unknown,
  words: PhoneWords,
  also?: () => Promise<unknown>,
): Promise<void> {
  await test.step(`a phone is refused: ${method} ${path} (${words})`, async () => {
    const before = await deskShow(phone.win);
    const alsoBefore = also ? await inTime('the desk in the window', also()) : undefined;
    const answer =
      'page' in phone
        ? await fromPage(phone.page, method, path, body)
        : await apiCall(phone.port, path, { method, token: phone.token, body });
    expect(answer.status, `${method} ${path}`).toBe(403);
    expect(answer.json, `${method} ${path}`).toEqual({ ok: false, message: PHONE_REFUSAL[words] });
    expect(await deskShow(phone.win), `the show after ${method} ${path}`).toEqual(before);
    if (also) {
      const alsoAfter = await inTime('the desk in the window', also());
      expect(alsoAfter, `the desk after ${method} ${path}`).toEqual(alsoBefore);
    }
  });
}

/** One row written in the library beside the running Drashti, which reads it there each time. */
function inLibrary(userData: string, sql: string, ...values: string[]): void {
  const db = new DatabaseSync(join(userData, 'drashti.sqlite'), { timeout: 10_000 });
  try {
    const { changes } = db.prepare(sql).run(...values);
    if (Number(changes) !== 1) throw new Error(`one row was expected, not ${String(changes)}`);
  } finally {
    db.close();
  }
}

/**
 * "Phones and tablets may add files" on, as an earlier Drashti left it (the switch went from the window in alpha.31).
 * Before the network is turned on, whose own process is told it as it starts.
 */
export const addFilesLeftOn = (userData: string): void =>
  inLibrary(userData, "INSERT INTO app_meta (key, value) VALUES ('setting.network.addFiles', 'true')");

/** A playlist shared with phones, as an earlier Drashti left it (its menu for it went from the window in alpha.31). */
export const leftShared = (userData: string, playlistId: string): void =>
  inLibrary(
    userData,
    "UPDATE playlists SET shared_at = '2026-10-20T10:00:00.000Z' WHERE id = ? AND shared_at IS NULL",
    playlistId,
  );
