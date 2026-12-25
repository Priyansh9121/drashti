import type { IpcMainInvokeEvent, MessageBoxOptions } from 'electron';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IPC } from '../../shared/bridge/ipc';
import { scrubEntry } from '../logs/crash-journal';
import { anotherGmail, anotherGmailQuestion, NOT_SIGNED_OUT, NOTHING_TO_SIGN_OUT } from './another-gmail';
import { accessState, type AccessState, setAccessState } from './gate';

/*
 * Use Another Gmail… (alpha.31): what is asked, when it has to wait, and that nothing is forgotten before the quit it
 * asked for can no longer be refused. What the sign-out leaves, against the list's own rules: review-attacks.test.ts.
 */

const handlers = new Map<string, (event: IpcMainInvokeEvent) => unknown>();
vi.mock('../ipc/handle', () => ({
  handle: (channel: string, handler: (event: IpcMainInvokeEvent) => unknown) => {
    handlers.set(channel, handler);
  },
}));

const PERSON = 'placeholder.user@example.com';
const IN: AccessState = {
  phase: 'in',
  gmail: PERSON,
  owner: false,
  reason: null,
  stopsAt: null,
  mode: 'pro',
};
const before = accessState();
beforeEach(() => {
  setAccessState(IN);
});
afterEach(() => {
  setAccessState(before);
});

const OPERATOR = {} as IpcMainInvokeEvent;

function setUp(meanwhile: (now: { goesOn: string | null }) => void = () => undefined, answer = 1) {
  const now = { goesOn: null as string | null, listSays: null as string | null, unsaved: false, held: false };
  const did: string[] = [];
  const questions: MessageBoxOptions[] = [];
  /** What the quit does once nothing can refuse it. */
  let sure: (() => void) | null = null;
  const run = anotherGmail({
    fromOperator: (event) => event === OPERATOR,
    service: {
      whyNotForget: () => now.listSays,
      forget: () => {
        if (now.held) throw new Error('EBUSY: placeholder');
        did.push('forgotten');
      },
    },
    goesOn: () => now.goesOn,
    unsavedFirst: () => {
      if (now.unsaved) did.push('gone to what is not saved');
      return now.unsaved;
    },
    ask: async (question) => {
      questions.push(question);
      await Promise.resolve();
      meanwhile(now);
      return answer;
    },
    say: (text) => {
      did.push(text);
    },
    nextStart: (problem) => {
      did.push(`at the next start: ${problem}`);
    },
    restart: (then) => {
      did.push('quits');
      sure = then;
    },
  });
  return {
    now,
    did,
    questions,
    run,
    quitGoesThrough: () => {
      sure?.();
    },
  };
}

describe('Use Another Gmail…', () => {
  it('asks once, with Cancel as the safe key; on yes it quits, and forgets only when nothing can refuse the quit', async () => {
    const d = setUp();
    await d.run();
    expect(d.questions).toEqual([anotherGmailQuestion(PERSON, false)]);
    expect(d.questions[0]).toMatchObject({ buttons: ['Cancel', 'Sign out'], defaultId: 0, cancelId: 0 });
    expect(d.questions[0]?.detail).toContain(`signed out of ${PERSON}`);
    expect(d.questions[0]?.detail).toContain(
      'Until the new token comes, Drashti cannot be used on this computer.',
    );
    expect(d.did).toEqual(['quits']);
    d.quitGoesThrough();
    expect(d.did).toEqual(['quits', 'forgotten']);
  });

  it('a sign-out that fails as Drashti quits is said at the next start, in words with no Gmail in them', async () => {
    const d = setUp();
    await d.run();
    d.now.held = true;
    expect(d.quitGoesThrough).toThrow('EBUSY');
    expect(d.did).toEqual(['quits', `at the next start: ${NOT_SIGNED_OUT}`]);
    expect(scrubEntry(NOT_SIGNED_OUT), 'whole in the journal').toBe(NOT_SIGNED_OUT);
  });

  it('Cancel changes nothing', async () => {
    const d = setUp(undefined, 0);
    await d.run();
    expect(d.did).toEqual([]);
  });

  it('tells the owner their own way back', () => {
    expect(anotherGmailQuestion(PERSON, true).detail).toContain('Let me in (the owner)');
    expect(anotherGmailQuestion(PERSON, false).detail).not.toContain('Let me in (the owner)');
  });

  it('says why it has to wait, and asks nothing: something goes on, the list does not answer, or work is not saved', async () => {
    const d = setUp();
    d.now.goesOn = 'something is on the screens';
    await d.run();
    d.now.goesOn = null;
    d.now.listSays = 'the access list does not answer just now';
    await d.run();
    d.now.listSays = null;
    d.now.unsaved = true;
    await d.run();
    expect(d.did).toEqual([
      'Use Another Gmail… has to wait: something is on the screens.',
      'Use Another Gmail… has to wait: the access list does not answer just now.',
      'gone to what is not saved',
    ]);
    expect(d.questions).toEqual([]);
  });

  it('looks again after the yes: a show begun meanwhile (from a phone, say) keeps it', async () => {
    const d = setUp((now) => {
      now.goesOn = 'something is on the screens';
    });
    await d.run();
    expect(d.did).toEqual(['Use Another Gmail… has to wait: something is on the screens.']);
  });

  it('signs nobody out once Drashti has stopped, while the question is open or before, nor with no Gmail, and says so', async () => {
    const stops = () => {
      setAccessState({ ...IN, phase: 'stopped', reason: 'revoked' });
    };
    const d = setUp(stops);
    await d.run();
    expect(d.questions).toEqual([anotherGmailQuestion(PERSON, false), NOTHING_TO_SIGN_OUT]);
    await d.run();
    setAccessState({ ...IN, phase: 'locked', gmail: null });
    await d.run();
    expect(d.questions.slice(2)).toEqual([NOTHING_TO_SIGN_OUT, NOTHING_TO_SIGN_OUT]);
    expect(d.did).toEqual([]);
  });

  it('says nothing more to a Cancel though Drashti stopped while the question was open', async () => {
    const d = setUp(() => {
      setAccessState({ ...IN, phase: 'stopped', reason: 'revoked' });
    }, 0);
    await d.run();
    expect(d.questions).toHaveLength(1);
  });

  it('is asked once at a time, however often it is pressed', async () => {
    const d = setUp(undefined, 0);
    await Promise.all([d.run(), d.run()]);
    expect(d.questions).toHaveLength(1);
    await d.run();
    expect(d.questions, 'and again later').toHaveLength(2);
  });

  it('is heard from the operator window’s About Drashti only, and answers no page anything', async () => {
    const d = setUp();
    const call = handlers.get(IPC.app.anotherGmail);
    expect(call?.({} as IpcMainInvokeEvent)).toBeNull();
    await Promise.resolve();
    expect(d.questions).toEqual([]);
    expect(call?.(OPERATOR)).toBeNull();
    await vi.waitFor(() => {
      expect(d.did).toEqual(['quits']);
    });
  });
});
