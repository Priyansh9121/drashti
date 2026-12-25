import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { initialEngineState, readsEngineVersion } from '../../shared/engine/state';
import { ENGINE_STATE_VERSION } from '../../shared/engine/state';
import { recoveryText, type RecoveryNotice } from '../../shared/library/recovery';
import { isNewInstall, readAppearance } from '../appearance/appearance-file';
import { CrashJournal, JOURNAL_FILE } from '../logs/crash-journal';
import { ShowEngine } from '../engine/show/show-engine';
import { makeSource, RecordingTransport } from '../engine/show/testing';
import { NodeStore } from '../node-mode/node-state';
import { startupRecovery, type RecoveryFiles } from '../recovery/live-state';
import { readRole } from '../app/role';
import {
  ALPHA25_ENGINE,
  ALPHA25_SESSION,
  alpha25LiveState,
  alpha25TakenOut,
  writeAlpha25DataFiles,
} from './testing/alpha25';

/*
 * What alpha.25 left in the data folder besides the library, read by this build after the update: the live state it
 * saved (put back after a crash, nothing put back after the clean quit an update takes), the role, the appearance,
 * the crash journal, and a node's last picture. What was taken out after alpha.25 (the ticker; Show a Window…, Show
 * a Stream Link…) is read and left out; nothing else is lost. Placeholder words only.
 */

let dir: string;
let files: RecoveryFiles;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-a25-data-'));
  files = { state: join(dir, 'live-state.json'), cleanMark: join(dir, 'live-state.clean') };
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

/** The library's ids the saved state names (the engine's test source has presentation p1). */
const lib = { presentations: ['p1'], media: { picture: 'a25-picture', clip: 'a25-clip' } };
const savedAt = new Date('2026-12-02T10:00:00.000Z');
const fiveMinutesOn = new Date(savedAt.getTime() + 5 * 60_000);

describe('the data folder alpha.25 left', () => {
  it('reads alpha.25’s engine state whole: its layers are this build’s', () => {
    expect(readsEngineVersion(ALPHA25_ENGINE)).toBe(true);
  });

  it('after a clean quit (as an update installs), puts nothing back and says nothing', () => {
    writeFileSync(files.state, JSON.stringify(alpha25LiveState(lib, savedAt)));
    writeFileSync(files.cleanMark, JSON.stringify({ session: ALPHA25_SESSION }));
    expect(startupRecovery(files, { now: fiveMinutesOn })).toEqual({
      cleanQuit: true,
      recentStop: false,
      putBack: null,
      tooOld: null,
    });
  });

  it('after a crash, puts back everything alpha.25 had up but the ticker, and says so', () => {
    writeFileSync(files.state, JSON.stringify(alpha25LiveState(lib, savedAt)));
    writeFileSync(files.cleanMark, JSON.stringify({ session: 'a25-run-0000' }));
    const startup = startupRecovery(files, { now: fiveMinutesOn });
    expect(startup).toMatchObject({ cleanQuit: false, recentStop: true, tooOld: null });
    const saved = startup.putBack;
    if (!saved) throw new Error('nothing to put back');
    expect(saved).not.toHaveProperty('ticker');
    expect(JSON.stringify(saved)).not.toContain('Placeholder words');

    const clock = fiveMinutesOn.getTime();
    const engine = new ShowEngine(makeSource(), new RecordingTransport(), () => clock);
    engine.setTimers([
      {
        id: 'a25-t1',
        name: 'Placeholder',
        kind: 'countdown',
        durationMs: 3_600_000,
        targetTime: null,
        allowsOverrun: false,
      },
    ]);
    const put = engine.restore(saved);
    expect(put).toMatchObject({
      slide: true,
      background: true,
      blackout: false,
      wallpaper: false,
      audio: true,
      messages: 1,
      lowerThird: true,
      pip: true,
      stageMessage: true,
      timers: 1,
      audienceTimer: true,
    });
    const layers = engine.current.layers;
    expect(layers.slide).toMatchObject({ presentationId: 'p1', slideIndex: 1 });
    expect(layers.background).toMatchObject({ kind: 'media', mediaId: lib.media.clip });
    expect(layers.pip?.source).toEqual({ kind: 'media', mediaId: lib.media.picture, media: 'image' });
    // Nothing in the ticker's place: it stays on the wire, always empty, for an alpha.25 node or page (state.ts).
    expect(layers.ticker).toBeNull();
    expect(engine.current.stageMessage).toBe('Placeholder stage words');

    // The notice, as the app makes it from what came back (index.ts): nothing of the ticker, windows or links.
    const notice: RecoveryNotice = {
      savedAt: saved.savedAt,
      slide: { presentationName: 'Placeholder', slideNumber: 2 },
      slideGone: false,
      background: put.background,
      blackout: put.blackout,
      wallpaper: put.wallpaper,
      audio: put.audio,
      messages: put.messages,
      lowerThird: put.lowerThird,
      pip: put.pip,
      stageMessage: put.stageMessage,
      timers: put.timers,
      input: put.input,
      inputGone: put.inputGone,
      pipInputGone: put.pipInputGone ?? null,
    };
    const text = recoveryText(notice);
    expect(text).toMatch(/^Drashti stopped unexpectedly and has put back what was live: /u);
    expect(text).toContain('the lower third');
    expect(text).toContain('the picture-in-picture box');
    expect(text).not.toMatch(/ticker|window|stream link/iu);
  });

  // What was taken out after alpha.25 and saved up at the crash (review N2): left out, and nothing else lost.
  const takenOut = {
    window: 'another app’s window as the background and in the box (Show a Window…)',
    link: 'a stream link as the background (Show a Stream Link…)',
  } as const;
  for (const taken of ['window', 'link'] as const)
    it(`after a crash with ${takenOut[taken]}, puts back the rest and leaves it out`, () => {
      const out = alpha25TakenOut(savedAt);
      const was = alpha25LiveState(lib, savedAt);
      writeFileSync(
        files.state,
        JSON.stringify(
          taken === 'window'
            ? { ...was, background: out.window, pip: out.windowBox }
            : { ...was, background: out.link },
        ),
      );
      writeFileSync(files.cleanMark, JSON.stringify({ session: 'a25-run-0000' }));
      const saved = startupRecovery(files, { now: fiveMinutesOn }).putBack;
      if (!saved) throw new Error('nothing to put back');
      expect(saved.background).toBeNull();
      expect(saved.pip?.source ?? null).toEqual(
        taken === 'window' ? null : { kind: 'media', mediaId: lib.media.picture, media: 'image' },
      );
      expect(JSON.stringify(saved)).not.toMatch(/Placeholder meeting|Placeholder stream link/u);

      const engine = new ShowEngine(makeSource(), new RecordingTransport(), () => fiveMinutesOn.getTime());
      engine.setTimers([
        {
          id: 'a25-t1',
          name: 'Placeholder',
          kind: 'countdown',
          durationMs: 3_600_000,
          targetTime: null,
          allowsOverrun: false,
        },
      ]);
      expect(engine.restore(saved)).toMatchObject({
        slide: true,
        background: false,
        blackout: false,
        wallpaper: false,
        audio: true,
        messages: 1,
        lowerThird: true,
        pip: taken === 'link',
        stageMessage: true,
        timers: 1,
        audienceTimer: true,
      });
      expect(engine.current.layers.background).toBeNull();
    });

  it('keeps role, custom recipe and journal entry while migrating the legacy colour choice', () => {
    writeAlpha25DataFiles(dir);
    expect(readRole(dir)).toBe('main');
    expect(isNewInstall(dir)).toBe(false);
    const said: string[] = [];
    expect(readAppearance(dir, (line) => said.push(line))).toEqual({
      // Its own appearance, still in its own list, stays chosen (lead ruling 22:04, bh-upgrade BH-UP-1).
      choice: 'own-a25place',
      arrangement: 'console',
      colourState: { version: 1, selections: { console: { mode: 'chosen', id: 'own-a25place' } } },
      motion: 'lively',
      // alpha.25 knew no Layout: its folder reads as the first, Saral (alpha.28 UI pass, P0).
      layout: 'saral',
      moving: false,
      favourites: ['sandalwood', 'own-a25place'],
      own: [
        { id: 'own-a25place', name: 'Placeholder own', base: 'dark', accent: '#5aa2ff', second: '#e0a040' },
      ],
    });
    expect(said).toEqual([]);
    expect(new CrashJournal(join(dir, JOURNAL_FILE)).takeUnshown().map((e) => e.n)).toEqual([2]);
  });

  it('a node keeps the last picture alpha.25 showed, to show it again until Main answers', () => {
    const state = initialEngineState();
    // As alpha.25's node kept it: engine 32, the ticker among its layers.
    const kept = {
      savedAt: savedAt.toISOString(),
      offsetMs: 12,
      snapshot: {
        kind: 'snapshot',
        version: ALPHA25_ENGINE,
        rev: 41,
        sentAt: savedAt.getTime(),
        state: {
          ...state,
          version: ALPHA25_ENGINE,
          layers: {
            ...state.layers,
            background: { kind: 'color', color: '#203040' },
            ticker: { items: [{ id: 'a25-a1', text: 'Placeholder words' }], startedAt: 5, shownAt: 5 },
          },
        },
      },
    };
    writeFileSync(join(dir, 'node-show.json'), JSON.stringify(kept));
    const read = new NodeStore(dir).readShow();
    expect(read).not.toBeNull();
    expect(read?.offsetMs).toBe(12);
    expect(read?.snapshot.version).toBe(ENGINE_STATE_VERSION);
    expect(read?.snapshot.state.layers.background).toEqual({ kind: 'color', color: '#203040' });
  });
});
