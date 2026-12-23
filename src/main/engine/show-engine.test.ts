import { describe, expect, it } from 'vitest';
import type { EngineCommand } from '../../shared/engine/commands';
import { parseEngineCommand } from '../../shared/engine/commands';
import { EngineMirror } from '../../shared/engine/mirror';
import type { EnginePatchMessage } from '../../shared/engine/protocol';
import type { MediaBackground } from '../../shared/engine/state';
import { ENGINE_STATE_VERSION, LAYER_NAMES } from '../../shared/engine/state';
import type { SlideCue } from '../../shared/library';
import type { LowerThird } from '../../shared/lower-thirds';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../shared/lower-thirds';
import { SIMPLE_MODE_REFUSAL, SIMPLE_MODE_REFUSED_COMMANDS, simpleModeRefuses } from '../../shared/mode';
import { REMOTE_COMMANDS } from '../../shared/network-api';
import { INPUT_FADE_MS, type VideoInput } from '../../shared/video-inputs';
import { MemoryPlaylistSource } from './playlist-source';
import { ShowEngine } from './show-engine';
import { makeSource, RecordingTransport, textSlide } from './testing';

function setup() {
  const source = makeSource();
  const transport = new RecordingTransport();
  let clock = 1000;
  const engine = new ShowEngine(source, transport, () => ++clock);
  return { source, transport, engine };
}

/** A placeholder lower third, as the library keeps one (Session 44). */
const PLACEHOLDER_LOWER_THIRD: LowerThird = {
  id: 'lt',
  lines: ['Placeholder name', 'Placeholder title'],
  look: DEFAULT_LOWER_THIRD_LOOK,
  where: 'both',
  animation: 'fade-steady',
};

const goLive = (presentationId: string, slideIndex: number): EngineCommand => ({
  type: 'goLive',
  presentationId,
  slideIndex,
});

describe('ShowEngine', () => {
  it('starts at revision 0 with an empty snapshot', () => {
    const { engine, transport } = setup();
    const snap = engine.snapshot();
    expect(snap).toMatchObject({ kind: 'snapshot', version: ENGINE_STATE_VERSION, rev: 0 });
    expect(snap.state.layers.slide).toBeNull();
    expect(transport.messages).toHaveLength(0);
  });

  describe('a Next with the revision it saw (Sessions 31–36, TST-11)', () => {
    it('moves on when the show has not moved since, and does nothing when it has', () => {
      const { engine } = setup();
      engine.dispatch(goLive('p1', 0));
      const seen = engine.rev;
      // Two people press Next at once, each having seen the same revision: one slide.
      expect(engine.dispatch({ type: 'next', rev: seen })).toMatchObject({ ok: true, changed: true });
      expect(engine.dispatch({ type: 'next', rev: seen })).toEqual({
        ok: true,
        changed: false,
        rev: engine.rev,
      });
      expect(engine.current.live.slideIndex).toBe(1);
    });

    it('a Next without one (the operator’s own, Companion, an older phone) always acts', () => {
      const { engine } = setup();
      engine.dispatch(goLive('p1', 0));
      expect(engine.dispatch({ type: 'next' })).toMatchObject({ changed: true });
      expect(engine.dispatch({ type: 'next' })).toMatchObject({ changed: true });
      expect(engine.current.live.slideIndex).toBe(2);
      // A revision is a whole number, never below 0.
      expect(parseEngineCommand({ type: 'next', rev: -1 }).ok).toBe(false);
      expect(parseEngineCommand({ type: 'next', rev: 2.5 }).ok).toBe(false);
      expect(parseEngineCommand({ type: 'next', rev: 7 })).toEqual({
        ok: true,
        command: { type: 'next', rev: 7 },
      });
    });

    it('no other press of a phone that comes late, over a Wi-Fi that broke, undoes what the show has done since (alpha.31)', () => {
      let clock = 1000;
      const engine = new ShowEngine(makeSource(), new RecordingTransport(), () => clock);
      engine.dispatch(goLive('p1', 1));
      const seen = { rev: engine.rev, session: engine.session };
      engine.dispatch(goLive('p1', 2));
      // Late: past the 2 s that Clear slide alone is given (below).
      clock += 2001;
      const now = engine.current;
      for (const late of ['back', 'previous'] as const)
        expect(engine.dispatch({ type: late, ...seen })).toEqual({
          ok: true,
          changed: false,
          rev: engine.rev,
        });
      for (const late of [
        { ...goLive('p1', 0), ...seen },
        { type: 'playItem', playlistId: 'l1', itemId: 'i1', ...seen },
        { type: 'clearLayer', layer: 'slide', ...seen },
      ] as const)
        expect(engine.dispatch(late)).toMatchObject({ ok: false, error: 'moved-on' });
      expect(engine.current).toBe(now);
      // Seen as it is now, or sent without a revision (Companion, an older phone): done.
      expect(engine.dispatch({ type: 'back', rev: engine.rev, session: engine.session })).toMatchObject({
        changed: true,
      });
      expect(engine.dispatch({ type: 'clearLayer', layer: 'slide' })).toMatchObject({ changed: true });
    });

    describe('is weighed by what it acts on alone (alpha.31): what else went up or came off meanwhile never refuses it', () => {
      const lowerThird: EngineCommand = { type: 'showLowerThird', lowerThird: PLACEHOLDER_LOWER_THIRD };
      const message: EngineCommand = { type: 'showMessage', message: { id: 'm', text: 'Placeholder words' } };
      const meanwhile: readonly EngineCommand[] = [
        lowerThird,
        { type: 'clearLayer', layer: 'lowerThird' },
        message,
        { type: 'hideMessage', messageId: 'm' },
        { type: 'startTimer', timerId: 't1' },
        { type: 'showAudienceTimer', timerId: 't1' },
        { type: 'setBlackout', on: true },
        { type: 'setBlackout', on: false },
      ];
      const pressed: Record<string, EngineCommand> = {
        previous: { type: 'previous' },
        back: { type: 'back' },
        'a tapped slide': goLive('p1', 0),
        'an item': { type: 'playItem', playlistId: 'sunday', itemId: 'i-p1' },
        'Clear slide': { type: 'clearLayer', layer: 'slide' },
      };
      it.each(Object.keys(pressed))('%s', (name) => {
        const playlists = new MemoryPlaylistSource();
        playlists.set('sunday', [
          { id: 'i-p1', kind: 'presentation', presentationId: 'p1', arrangementId: undefined },
        ]);
        let clock = 1000;
        const engine = new ShowEngine(makeSource(), new RecordingTransport(), () => ++clock, playlists);
        engine.setTimers([
          {
            id: 't1',
            name: 'Placeholder timer',
            kind: 'countdown',
            durationMs: 60_000,
            targetTime: null,
            allowsOverrun: false,
          },
        ]);
        engine.dispatch(goLive('p1', 1));
        const seen = { rev: engine.rev, session: engine.session };
        for (const other of meanwhile) expect(engine.dispatch(other)).toMatchObject({ changed: true });
        const press = { ...pressed[name], ...seen } as EngineCommand;
        expect(engine.dispatch(press)).toMatchObject({ ok: true, changed: true });
      });

      it('Clear of a layer, the operator having pressed Next: done, and not once that layer itself is another', () => {
        const { engine } = setup();
        engine.dispatch(goLive('p1', 0));
        engine.dispatch(lowerThird);
        engine.dispatch(message);
        const seen = { rev: engine.rev, session: engine.session };
        engine.dispatch({ type: 'next' });
        for (const layer of ['lowerThird', 'messages'] as const)
          expect(engine.dispatch({ type: 'clearLayer', layer, ...seen }), layer).toMatchObject({
            ok: true,
            changed: true,
          });
        engine.dispatch(lowerThird);
        expect(engine.dispatch({ type: 'clearLayer', layer: 'lowerThird', ...seen })).toMatchObject({
          ok: false,
          error: 'moved-on',
        });
        expect(engine.current.layers.lowerThird).not.toBeNull();
      });

      it('Clear of what the operator took off in the same moment: nothing to do, and no word of the show moving on', () => {
        const { engine } = setup();
        engine.dispatch(goLive('p1', 0));
        engine.dispatch(message);
        const seen = { rev: engine.rev, session: engine.session };
        for (const layer of ['slide', 'messages'] as const) {
          engine.dispatch({ type: 'clearLayer', layer });
          expect(engine.dispatch({ type: 'clearLayer', layer, ...seen }), layer).toEqual({
            ok: true,
            changed: false,
            rev: engine.rev,
          });
        }
      });
    });

    // One tap is enough where the operator went on in the very moment the phone pressed.
    describe('Clear slide of a phone whose page is a moment behind (alpha.31): done up to 2 s behind, refused past that', () => {
      const clear = { type: 'clearLayer', layer: 'slide' } as const;
      const DONE = { ok: true, changed: true };
      const REFUSED = { ok: false, error: 'moved-on' };
      /** The phone has seen the first slide; then the operator puts others up, each so long (ms) before its Clear comes. */
      const after = (...ago: number[]) => {
        let clock = 1_000_000;
        const engine = new ShowEngine(makeSource(), new RecordingTransport(), () => clock);
        engine.dispatch(goLive('p1', 0));
        const seen = { rev: engine.rev, session: engine.session };
        const came = clock + 60_000;
        ago.forEach((ms, i) => {
          clock = came - ms;
          expect(engine.dispatch(goLive('p1', 1 + (i % 2)))).toMatchObject({ changed: true });
        });
        clock = came;
        return { engine, seen, clockTo: (ms: number) => (clock = came + ms) };
      };
      it.each([
        { ago: [1000], is: DONE },
        { ago: [2000], is: DONE },
        { ago: [1900, 1000, 100], is: DONE },
        { ago: [2001], is: REFUSED },
        { ago: [3000], is: REFUSED },
        // Every change it missed is young, not only the last one.
        { ago: [15_000, 1000], is: REFUSED },
        { ago: [30_000, 15_000, 1500, 1000], is: REFUSED },
      ])('the slide was changed $ago ms before', ({ ago, is }) => {
        const { engine, seen } = after(...ago);
        expect(engine.dispatch({ ...clear, ...seen })).toMatchObject(is);
        expect(engine.current.layers.slide === null).toBe(is === DONE);
      });

      it('a page that has seen the older change is behind by the younger one alone', () => {
        const { engine } = after(15_000);
        const seen = { rev: engine.rev, session: engine.session };
        engine.dispatch(goLive('p1', 2));
        expect(engine.dispatch({ ...clear, ...seen })).toMatchObject(DONE);
      });

      it('never from another run of the engine, nor from a revision that has not been', () => {
        const { engine, seen } = after(1000);
        expect(engine.dispatch({ ...clear, ...seen, session: 'placeholder-earlier-run' })).toMatchObject(
          REFUSED,
        );
        expect(engine.dispatch({ ...clear, ...seen, rev: engine.rev + 1 })).toMatchObject(REFUSED);
        expect(engine.current.layers.slide).not.toBeNull();
      });

      it('an old change is not taken for a young one when the computer’s clock is set back', () => {
        const { engine, seen, clockTo } = after(15_000);
        clockTo(-60_000);
        expect(engine.dispatch({ ...clear, ...seen })).toMatchObject(REFUSED);
      });

      it('is Clear slide’s alone: a tapped slide, an item, Back and Clear of another layer keep the stricter rule', () => {
        const { engine, seen } = after(1000);
        const now = engine.current;
        expect(engine.dispatch({ ...goLive('p1', 0), ...seen })).toMatchObject(REFUSED);
        expect(engine.dispatch({ type: 'playItem', playlistId: 'l1', itemId: 'i1', ...seen })).toMatchObject(
          REFUSED,
        );
        expect(engine.dispatch({ type: 'back', ...seen })).toMatchObject({ ok: true, changed: false });
        engine.dispatch({ type: 'showLowerThird', lowerThird: PLACEHOLDER_LOWER_THIRD });
        expect(engine.dispatch({ type: 'clearLayer', layer: 'lowerThird', ...seen })).toMatchObject(REFUSED);
        expect(engine.current.layers.slide).toBe(now.layers.slide);
      });
    });

    // Session 53: a page left open while Drashti restarted can press Next before its copy has the new run (its feed
    // connects again a few seconds after the server is back). The new run counts from 0 again, so the last run's
    // revision may by chance be this run's.
    it('does nothing when the revision it saw is from another run of the engine, even the same number (Session 53)', () => {
      const { engine } = setup();
      engine.dispatch(goLive('p1', 0));
      const seen = engine.rev;
      expect(engine.dispatch({ type: 'next', rev: seen, session: 'placeholder-earlier-run' })).toEqual({
        ok: true,
        changed: false,
        rev: seen,
      });
      expect(engine.current.live.slideIndex).toBe(0);
      // Seen in this run: Next acts, and two at once still move one slide.
      expect(engine.dispatch({ type: 'next', rev: seen, session: engine.session })).toMatchObject({
        changed: true,
      });
      expect(engine.dispatch({ type: 'next', rev: seen, session: engine.session })).toMatchObject({
        changed: false,
      });
      expect(engine.current.live.slideIndex).toBe(1);
      // The run is kept from what was sent; it is never empty.
      expect(parseEngineCommand({ type: 'next', rev: 7, session: 'run-1' })).toEqual({
        ok: true,
        command: { type: 'next', rev: 7, session: 'run-1' },
      });
      expect(parseEngineCommand({ type: 'next', rev: 7, session: '' }).ok).toBe(false);
    });
  });

  describe('goLive', () => {
    it('shows the slide and broadcasts one patch', () => {
      const { engine, transport } = setup();
      expect(engine.dispatch(goLive('p1', 1))).toEqual({ ok: true, changed: true, rev: 1 });
      expect(engine.current.live).toEqual({
        presentationId: 'p1',
        slideIndex: 1,
        slideCount: 3,
        arrangementId: null,
        playlist: null,
      });
      expect(engine.current.layers.slide?.slide).toEqual(textSlide('p1s2', 'Two'));
      const patch = transport.last as EnginePatchMessage;
      expect(patch).toMatchObject({ kind: 'patch', version: ENGINE_STATE_VERSION, baseRev: 0, rev: 1 });
      // What Next shows comes in the same patch, and (Session 55) that Oops can now take it back.
      expect(patch.ops.map((o) => o.path.join('.')).sort()).toEqual([
        'canOops',
        'layers.slide',
        'live',
        'next',
      ]);
      expect(patch.ops.find((o) => o.path[0] === 'live')?.value).toEqual(engine.current.live);
      expect(engine.current.next).toMatchObject({ kind: 'slide', presentationId: 'p1', slideIndex: 2 });
    });

    it("carries the live slide's notes and the next slide's, for a presenter's remote (Session 18)", () => {
      const { source, engine } = setup();
      source.set('pn', [textSlide('pn1', 'One'), textSlide('pn2', 'Two'), textSlide('pn3', 'Three')], [], {
        notes: ['Placeholder note one', 'Placeholder note two', ''],
      });
      engine.dispatch(goLive('pn', 0));
      expect(engine.current.layers.slide?.notes).toBe('Placeholder note one');
      expect(engine.current.next).toMatchObject({
        kind: 'slide',
        slideIndex: 1,
        notes: 'Placeholder note two',
      });
      engine.dispatch({ type: 'next' });
      expect(engine.current.next).toMatchObject({ kind: 'slide', slideIndex: 2, notes: '' });
    });

    it('rejects an unknown presentation without broadcasting', () => {
      const { engine, transport } = setup();
      expect(engine.dispatch(goLive('nope', 0))).toMatchObject({ ok: false, error: 'unknown-presentation' });
      expect(transport.messages).toHaveLength(0);
      expect(engine.rev).toBe(0);
    });

    it('rejects a slide index past the end', () => {
      const { engine } = setup();
      expect(engine.dispatch(goLive('p1', 3))).toMatchObject({ ok: false, error: 'slide-out-of-range' });
      expect(engine.dispatch(goLive('empty', 0))).toMatchObject({ ok: false, error: 'slide-out-of-range' });
    });

    it('does not broadcast when the same slide is already live', () => {
      const { engine, transport } = setup();
      engine.dispatch(goLive('p1', 0));
      expect(engine.dispatch(goLive('p1', 0))).toEqual({ ok: true, changed: false, rev: 1 });
      expect(transport.messages).toHaveLength(1);
    });

    it('switches presentations', () => {
      const { engine } = setup();
      engine.dispatch(goLive('p1', 2));
      engine.dispatch(goLive('p2', 0));
      expect(engine.current.live).toEqual({
        presentationId: 'p2',
        slideIndex: 0,
        slideCount: 1,
        arrangementId: null,
        playlist: null,
      });
    });
  });

  describe('next and previous', () => {
    it('need something live', () => {
      const { engine } = setup();
      expect(engine.dispatch({ type: 'next' })).toMatchObject({ ok: false, error: 'nothing-live' });
      expect(engine.dispatch({ type: 'previous' })).toMatchObject({ ok: false, error: 'nothing-live' });
    });

    it('move one slide at a time', () => {
      const { engine } = setup();
      engine.dispatch(goLive('p1', 0));
      engine.dispatch({ type: 'next' });
      expect(engine.current.live.slideIndex).toBe(1);
      engine.dispatch({ type: 'next' });
      expect(engine.current.layers.slide?.slide.id).toBe('p1s3');
      engine.dispatch({ type: 'previous' });
      expect(engine.current.live.slideIndex).toBe(1);
    });

    it('stay put at either end', () => {
      const { engine, transport } = setup();
      engine.dispatch(goLive('p1', 2));
      expect(engine.dispatch({ type: 'next' })).toEqual({ ok: true, changed: false, rev: 1 });
      engine.dispatch(goLive('p1', 0));
      expect(engine.dispatch({ type: 'previous' })).toEqual({ ok: true, changed: false, rev: 2 });
      expect(transport.messages).toHaveLength(2);
    });

    it('continue from the cursor after the slide was cleared', () => {
      const { engine } = setup();
      engine.dispatch(goLive('p1', 0));
      engine.dispatch({ type: 'clearLayer', layer: 'slide' });
      expect(engine.current.layers.slide).toBeNull();
      engine.dispatch({ type: 'next' });
      expect(engine.current.layers.slide?.slideIndex).toBe(1);
    });

    it('cope with a presentation that got shorter', () => {
      const { engine, source } = setup();
      engine.dispatch(goLive('p1', 2));
      source.set('p1', [textSlide('a', 'A')]);
      expect(engine.dispatch({ type: 'next' })).toMatchObject({ ok: true, changed: false });
      engine.dispatch({ type: 'previous' });
      expect(engine.current.live).toEqual({
        presentationId: 'p1',
        slideIndex: 0,
        slideCount: 1,
        arrangementId: null,
        playlist: null,
      });
    });

    it('report a presentation that was deleted', () => {
      const { engine, source, transport } = setup();
      engine.dispatch(goLive('p2', 0));
      source.delete('p2');
      expect(engine.dispatch({ type: 'next' })).toMatchObject({ ok: false, error: 'unknown-presentation' });
      expect(engine.dispatch({ type: 'previous' })).toMatchObject({
        ok: false,
        error: 'unknown-presentation',
      });
      expect(transport.messages).toHaveLength(1);
    });

    it('do nothing on an empty presentation', () => {
      const { engine, source } = setup();
      engine.dispatch(goLive('p2', 0));
      source.set('p2', []);
      expect(engine.dispatch({ type: 'next' })).toMatchObject({ ok: true, changed: false });
    });
  });

  describe('clear actions', () => {
    function populated() {
      const s = setup();
      const commands: EngineCommand[] = [
        goLive('p1', 0),
        { type: 'playAudio', audio: { id: 'a', title: 'Dhun', mediaId: null, volume: 1, loop: false } },
        { type: 'setBackground', background: { kind: 'color', color: '#202020' } },
        { type: 'showMessage', message: { id: 'm', text: 'Welcome' } },
      ];
      for (const c of commands) s.engine.dispatch(c);
      s.engine.dispatch({ type: 'showLowerThird', lowerThird: PLACEHOLDER_LOWER_THIRD });
      // The picture-in-picture box (Session 50), with the slides in it.
      s.engine.dispatch({ type: 'showPip', source: { kind: 'slides' } });
      return s;
    }

    it.each(LAYER_NAMES)('clearLayer %s empties that layer only, in one patch', (layer) => {
      const { engine, transport } = populated();
      const before = engine.current;
      const result = engine.dispatch({ type: 'clearLayer', layer });
      expect(result).toMatchObject({ ok: true, changed: true });
      const value = engine.current.layers[layer];
      expect(Array.isArray(value) ? value : value === null ? [] : ['not cleared']).toEqual([]);
      for (const other of LAYER_NAMES)
        if (other !== layer) expect(engine.current.layers[other]).toBe(before.layers[other]);
      const patch = transport.last as EnginePatchMessage;
      const emptied = { path: ['layers', layer], value: Array.isArray(value) ? [] : null };
      if (layer === 'slide') {
        // The slide taken off on its own, and when (Session 27): a lower third leaves with a fade from then.
        const off = engine.current.slideOff;
        expect(off?.layer).toBe(before.layers.slide);
        expect(typeof off?.at).toBe('number');
        expect(patch.ops).toEqual([emptied, { path: ['slideOff'], value: off }]);
      } else if (layer === 'lowerThird') {
        // A lower third taken off on its own (Session 44): its out plays from then.
        const off = engine.current.lowerThirdOff;
        expect(off?.layer).toBe(before.layers.lowerThird);
        expect(typeof off?.at).toBe('number');
        expect(patch.ops).toEqual([emptied, { path: ['lowerThirdOff'], value: off }]);
      } else if (layer === 'pip') {
        // The box taken off on its own (Session 50): its out plays from then, as Take off's does.
        const off = engine.current.pipOff;
        expect(off?.layer).toBe(before.layers.pip);
        expect(typeof off?.at).toBe('number');
        expect(patch.ops).toEqual([emptied, { path: ['pipOff'], value: off }]);
      } else if (layer === 'messages') {
        // The standard messages' band taken off (alpha.27): when, so a lower third on air moves back down from then.
        const off = engine.current.standardBandOff;
        expect(typeof off).toBe('number');
        expect(patch.ops).toEqual([emptied, { path: ['standardBandOff'], value: off }]);
      } else expect(patch.ops).toEqual([emptied]);
    });

    it.each(LAYER_NAMES)('clearLayer %s on an empty layer changes nothing', (layer) => {
      const { engine, transport } = setup();
      expect(engine.dispatch({ type: 'clearLayer', layer })).toEqual({ ok: true, changed: false, rev: 0 });
      expect(transport.messages).toHaveLength(0);
    });

    it('clearAll empties every layer, keeps the cursor, and sends one patch', () => {
      const { engine, transport } = populated();
      const count = transport.messages.length;
      expect(engine.current.layers.lowerThird?.id).toBe(PLACEHOLDER_LOWER_THIRD.id);
      engine.dispatch({ type: 'clearAll' });
      expect(engine.current.layers).toEqual({
        audio: null,
        background: null,
        slide: null,
        messages: [],
        ticker: null,
        pip: null,
        lowerThird: null,
      });
      expect(engine.current.live.presentationId).toBe('p1');
      expect(transport.messages).toHaveLength(count + 1);
    });
  });

  describe('arrangements (the order slides play in)', () => {
    /** Slides: 0 verse, 1 chorus, 2 verse two. "usual" repeats the chorus; the presentation is set to "usual". */
    function arranged() {
      const s = setup();
      s.source.set(
        'song',
        [textSlide('v1', 'Verse'), textSlide('ch', 'Chorus'), textSlide('v2', 'Verse two')],
        [],
        { arrangements: { usual: [0, 1, 2, 1], short: [1] }, selected: 'usual' },
      );
      return s;
    }
    const texts = (engine: ShowEngine) => {
      const el = engine.current.layers.slide?.slide.elements[0];
      return el?.kind === 'text' ? el.text : '';
    };

    it("plays the presentation's own order, the repeated chorus included, when none is named", () => {
      const { engine } = arranged();
      engine.dispatch(goLive('song', 0));
      expect(engine.current.live).toMatchObject({ slideCount: 4, arrangementId: 'usual' });
      const seen = [texts(engine)];
      for (let i = 0; i < 4; i++) {
        engine.dispatch({ type: 'next' });
        seen.push(texts(engine));
      }
      // The last Next stays put.
      expect(seen).toEqual(['Verse', 'Chorus', 'Verse two', 'Chorus', 'Chorus']);
      engine.dispatch({ type: 'previous' });
      expect([texts(engine), engine.current.live.slideIndex]).toEqual(['Verse two', 2]);
    });

    it('plays the order it is given: another arrangement, or every slide', () => {
      const { engine } = arranged();
      engine.dispatch({ type: 'goLive', presentationId: 'song', slideIndex: 0, arrangementId: null });
      expect(engine.current.live).toMatchObject({ slideCount: 3, arrangementId: null });
      engine.dispatch({ type: 'goLive', presentationId: 'song', slideIndex: 0, arrangementId: 'short' });
      expect([texts(engine), engine.current.live.slideCount]).toEqual(['Chorus', 1]);
      // An arrangement it does not have: every slide.
      engine.dispatch({ type: 'goLive', presentationId: 'song', slideIndex: 2, arrangementId: 'gone' });
      expect(engine.current.live).toMatchObject({ slideIndex: 2, slideCount: 3, arrangementId: null });
    });

    it('keeps the slide on screen when the operator changes the order, and Next follows the new one', () => {
      const { engine, source, transport } = arranged();
      engine.dispatch(goLive('song', 3)); // the second chorus
      const shownAt = engine.current.layers.slide?.shownAt;
      source.set(
        'song',
        [textSlide('v1', 'Verse'), textSlide('ch', 'Chorus'), textSlide('v2', 'Verse two')],
        [],
        {
          arrangements: { usual: [0, 1, 2, 1], short: [1] },
          selected: null,
        },
      );
      const before = transport.messages.length;
      engine.reorderLive('song');
      expect(engine.current.live).toMatchObject({ slideIndex: 1, slideCount: 3, arrangementId: null });
      // Same slide, same playback: only the position moved.
      expect(engine.current.layers.slide?.shownAt).toBe(shownAt);
      expect(transport.messages).toHaveLength(before + 1);
      engine.dispatch({ type: 'next' });
      expect(texts(engine)).toBe('Verse two');
      // Another presentation's change does nothing.
      expect(engine.reorderLive('other')).toMatchObject({ changed: false });
    });

    it('comes back after a restart in the order it was played', () => {
      const { engine } = arranged();
      engine.restore({
        slide: { presentationId: 'song', slideIndex: 3, arrangementId: 'usual' },
        background: null,
        blackout: false,
      });
      expect([texts(engine), engine.current.live.arrangementId]).toEqual(['Chorus', 'usual']);
      engine.dispatch({ type: 'previous' });
      expect(texts(engine)).toBe('Verse two');
    });
  });

  describe('background cues (PLAN.md 4.3)', () => {
    const video = (mediaId: string, extra: Partial<MediaBackground> = {}): MediaBackground => ({
      kind: 'media',
      mediaId,
      media: 'video',
      fit: 'fill',
      loop: true,
      ...extra,
    });
    const cue = (background: MediaBackground): SlideCue => ({
      kind: 'background',
      label: '',
      name: `${background.mediaId}.mp4`,
      missing: false,
      unplayable: null,
      background,
    });

    /** bg: 0 video A, 1 text only, 2 video A again (drawn to fit), 3 image B, 4 text only. The clock moves on 1 s per command. */
    function withBackgrounds() {
      const source = makeSource();
      const transport = new RecordingTransport();
      const clock = { now: 1000 };
      const engine = new ShowEngine(source, transport, () => clock.now);
      const s = {
        source,
        transport,
        engine: {
          get current() {
            return engine.current;
          },
          dispatch(command: EngineCommand) {
            clock.now += 1000;
            return engine.dispatch(command);
          },
        },
      };
      s.source.set(
        'bg',
        ['a', 'b', 'c', 'd', 'e'].map((n) => textSlide(`bg-${n}`, n)),
        [
          [cue(video('A'))],
          [],
          [cue(video('A', { fit: 'fit' }))],
          [cue({ kind: 'media', mediaId: 'B', media: 'image', fit: 'fit', loop: false })],
          [],
        ],
      );
      return s;
    }

    it('puts a slide background on the background layer, with its start time, in the same patch as the slide', () => {
      const { engine, transport } = withBackgrounds();
      engine.dispatch(goLive('bg', 0));
      expect(engine.current.layers.background).toEqual({
        ...video('A'),
        startedAt: 2000,
        sourceItemId: null,
      });
      const patch = transport.last as EnginePatchMessage;
      // The first change: Oops can take it back (Session 55).
      expect(patch.ops.map((o) => o.path.join('.')).sort()).toEqual([
        'canOops',
        'layers.background',
        'layers.slide',
        'live',
        'next',
      ]);
    });

    it('keeps the background (and its start time) through slides without one of their own', () => {
      const { engine, transport } = withBackgrounds();
      engine.dispatch(goLive('bg', 0));
      const background = engine.current.layers.background;
      engine.dispatch({ type: 'next' });
      expect(engine.current.layers.background).toBe(background);
      const patch = transport.last as EnginePatchMessage;
      expect(patch.ops.some((o) => o.path[1] === 'background')).toBe(false);
      // Another presentation's text slide keeps it too.
      engine.dispatch(goLive('p1', 2));
      expect(engine.current.layers.background).toBe(background);
    });

    it('lets the same file carry on instead of restarting, even when it is drawn differently', () => {
      const { engine } = withBackgrounds();
      engine.dispatch(goLive('bg', 0));
      engine.dispatch({ type: 'next' });
      engine.dispatch({ type: 'next' });
      expect(engine.current.layers.background).toEqual({
        ...video('A', { fit: 'fit' }),
        startedAt: 2000,
        sourceItemId: null,
      });
      // Going live on its first slide again changes nothing but the fit: still the same playback.
      engine.dispatch(goLive('bg', 0));
      expect(engine.current.layers.background).toEqual({
        ...video('A'),
        startedAt: 2000,
        sourceItemId: null,
      });
    });

    it('replaces the background when a slide brings a different file', () => {
      const { engine } = withBackgrounds();
      engine.dispatch(goLive('bg', 0));
      engine.dispatch(goLive('bg', 3));
      expect(engine.current.layers.background).toEqual({
        kind: 'media',
        mediaId: 'B',
        media: 'image',
        fit: 'fit',
        loop: false,
        startedAt: 3000,
      });
    });

    it('Clear background removes it and leaves the text; it comes back only from a slide that has it', () => {
      const { engine } = withBackgrounds();
      engine.dispatch(goLive('bg', 0));
      const slide = engine.current.layers.slide;
      engine.dispatch({ type: 'clearLayer', layer: 'background' });
      expect(engine.current.layers.background).toBeNull();
      expect(engine.current.layers.slide).toBe(slide);
      engine.dispatch({ type: 'next' });
      expect(engine.current.layers.background).toBeNull();
      // A slide with the background starts it again, from the beginning.
      engine.dispatch({ type: 'next' });
      expect(engine.current.layers.background).toMatchObject({ mediaId: 'A', startedAt: 5000 });
    });

    it('never changes the background when the slide cannot go live', () => {
      const { engine } = withBackgrounds();
      engine.dispatch(goLive('bg', 3));
      const background = engine.current.layers.background;
      expect(engine.dispatch(goLive('bg', 9))).toMatchObject({ ok: false });
      engine.dispatch(goLive('bg', 4));
      expect(engine.dispatch({ type: 'next' })).toMatchObject({ ok: true, changed: false });
      expect(engine.current.layers.background).toBe(background);
    });

    it('treats a background the operator sets the same way: the same file carries on, a colour replaces it', () => {
      const { engine } = withBackgrounds();
      engine.dispatch(goLive('bg', 0));
      engine.dispatch({ type: 'setBackground', background: video('A', { loop: false }) });
      expect(engine.current.layers.background).toEqual({
        ...video('A', { loop: false }),
        startedAt: 2000,
        sourceItemId: null,
      });
      engine.dispatch({ type: 'setBackground', background: { kind: 'color', color: '#101010' } });
      expect(engine.current.layers.background).toEqual({ kind: 'color', color: '#101010' });
      engine.dispatch({ type: 'setBackground', background: video('A') });
      expect(engine.current.layers.background).toMatchObject({ mediaId: 'A', startedAt: 5000 });
    });
  });

  describe('audio cues', () => {
    const tone = (mediaId: string, extra: Partial<Extract<SlideCue, { kind: 'audio' }>> = {}): SlideCue => ({
      kind: 'audio',
      label: `Placeholder ${mediaId}`,
      name: `${mediaId}.mp3`,
      missing: false,
      unplayable: null,
      mediaId,
      volume: 0.8,
      loop: true,
      ...extra,
    });

    /** au: 0 tone A, 1 no sound, 2 tone A again (quieter), 3 tone B once. The clock moves on 1 s per command. */
    function withAudio() {
      const source = makeSource();
      const clock = { now: 1000 };
      const engine = new ShowEngine(source, new RecordingTransport(), () => clock.now);
      source.set(
        'au',
        ['a', 'b', 'c', 'd'].map((n) => textSlide(`au-${n}`, n)),
        [[tone('A')], [], [tone('A', { volume: 0.3 })], [tone('B', { loop: false, label: '' })]],
      );
      const dispatch = (command: EngineCommand) => {
        clock.now += 1000;
        return engine.dispatch(command);
      };
      return { engine, dispatch };
    }

    it('plays on the audio layer with the cue volume and looping, and stays through slides without sound', () => {
      const { engine, dispatch } = withAudio();
      dispatch(goLive('au', 0));
      expect(engine.current.layers.audio).toEqual({
        id: 'A',
        sourceItemId: null,
        title: 'Placeholder A',
        mediaId: 'A',
        volume: 0.8,
        loop: true,
        startedAt: 2000,
        // A slide's own sound (Session 55, Part 7): the next slide's own takes its place; the operator's never.
        cue: true,
      });
      dispatch({ type: 'next' });
      expect(engine.current.layers.audio).toMatchObject({ mediaId: 'A', startedAt: 2000 });
    });

    it('lets the same file carry on (with the new volume), and a different file replace it', () => {
      const { engine, dispatch } = withAudio();
      dispatch(goLive('au', 0));
      dispatch(goLive('au', 2));
      expect(engine.current.layers.audio).toMatchObject({ mediaId: 'A', volume: 0.3, startedAt: 2000 });
      dispatch(goLive('au', 3));
      // No label: the file name is the title.
      expect(engine.current.layers.audio).toMatchObject({
        mediaId: 'B',
        title: 'B.mp3',
        loop: false,
        startedAt: 4000,
      });
    });

    it('Clear audio stops it and leaves everything else; the next cue starts it again', () => {
      const { engine, dispatch } = withAudio();
      dispatch(goLive('au', 0));
      const slide = engine.current.layers.slide;
      dispatch({ type: 'clearLayer', layer: 'audio' });
      expect(engine.current.layers.audio).toBeNull();
      expect(engine.current.layers.slide).toBe(slide);
      dispatch(goLive('au', 2));
      expect(engine.current.layers.audio).toMatchObject({ mediaId: 'A', startedAt: 4000 });
    });
  });

  describe('playlists (running a sabha)', () => {
    /**
     * "song" plays verse, chorus, verse two, chorus (its own arrangement);
     * the playlist steps over a header, a placeholder and a removed
     * presentation, and has a picture and a sound between the songs.
     */
    function sabha() {
      const source = makeSource();
      source.set(
        'song',
        [textSlide('v1', 'Verse'), textSlide('ch', 'Chorus'), textSlide('v2', 'Verse two')],
        [],
        { arrangements: { usual: [0, 1, 2, 1] }, selected: 'usual' },
      );
      const playlists = new MemoryPlaylistSource();
      playlists.set('sunday', [
        { id: 'h1', kind: 'skip', why: 'A header has nothing to show' },
        { id: 'i-song', kind: 'presentation', presentationId: 'song', arrangementId: undefined },
        { id: 'ph', kind: 'skip', why: '“Missing Song” was not found at import' },
        { id: 'i-pic', kind: 'media', mediaId: 'pic', media: 'image', label: 'Welcome.png' },
        { id: 'i-dhun', kind: 'media', mediaId: 'dhun', media: 'audio', label: 'Dhun.mp3' },
        { id: 'gone', kind: 'skip', why: '“Old Song” is no longer in the library' },
        { id: 'i-p1', kind: 'presentation', presentationId: 'p1', arrangementId: undefined },
        { id: 'i-song-all', kind: 'presentation', presentationId: 'song', arrangementId: null },
      ]);
      const transport = new RecordingTransport();
      let clock = 1000;
      const engine = new ShowEngine(source, transport, () => ++clock, playlists);
      return { engine, source, playlists, transport };
    }
    const text = (engine: ShowEngine) => {
      const el = engine.current.layers.slide?.slide.elements[0];
      return el?.kind === 'text' ? el.text : null;
    };
    const at = (engine: ShowEngine) => engine.current.live.playlist?.itemId ?? null;

    it('follows the drawn order for Next, Back and upcoming, and Repeat all wraps its truthful Next picture', () => {
      const { engine, playlists } = sabha();
      playlists.repeatAll = () => true;
      playlists.set('sunday', [
        { id: 'i-pic', kind: 'media', mediaId: 'pic', media: 'image', label: 'Placeholder picture' },
        {
          id: 'i-song',
          kind: 'presentation',
          presentationId: 'song',
          arrangementId: undefined,
          label: 'Placeholder song',
        },
        { id: 'i-dhun', kind: 'media', mediaId: 'dhun', media: 'audio', label: 'Placeholder sound' },
      ]);
      engine.dispatch({ type: 'playItem', playlistId: 'sunday', itemId: 'i-dhun' });
      expect(engine.current.next).toMatchObject({ kind: 'media', itemId: 'i-pic', mediaId: 'pic' });
      expect(engine.current.upcoming.map((i) => i.id)).toEqual(['i-pic', 'i-song']);
      engine.dispatch({ type: 'next' });
      expect(at(engine)).toBe('i-pic');
      engine.dispatch({ type: 'previous' });
      expect(at(engine)).toBe('i-dhun');
      engine.dispatch({ type: 'previous' });
      expect(engine.current.live).toMatchObject({ playlist: { itemId: 'i-song' }, slideIndex: 3 });
    });

    it('plays the items in order: the arrangement, then on past headers and placeholders, pictures and sounds', () => {
      const { engine } = sabha();
      expect(engine.dispatch({ type: 'playItem', playlistId: 'sunday', itemId: 'i-song' })).toMatchObject({
        ok: true,
      });
      const seen: string[] = [`${at(engine)}:${text(engine)}`];
      for (let i = 0; i < 9; i++) {
        engine.dispatch({ type: 'next' });
        const { slide, background, audio } = engine.current.layers;
        seen.push(
          `${at(engine)}:${slide ? text(engine) : '-'}${background?.kind === 'media' ? ` bg=${background.mediaId}` : ''}${audio ? ` ♪${audio.mediaId}` : ''}`,
        );
      }
      expect(seen).toEqual([
        'i-song:Verse',
        'i-song:Chorus',
        'i-song:Verse two',
        'i-song:Chorus',
        // A picture takes the slide off and goes on the background.
        'i-pic:- bg=pic',
        // A sound leaves the picture up.
        'i-dhun:- bg=pic ♪dhun',
        // The next presentation: its first slide (the removed one is stepped over).
        'i-p1:One bg=pic ♪dhun',
        'i-p1:Two bg=pic ♪dhun',
        'i-p1:Three bg=pic ♪dhun',
        // The same song again, as this item asks: every slide in order.
        'i-song-all:Verse bg=pic ♪dhun',
      ]);
      expect(engine.current.live).toMatchObject({
        presentationId: 'song',
        arrangementId: null,
        slideCount: 3,
      });
      engine.dispatch({ type: 'next' });
      engine.dispatch({ type: 'next' });
      // The end of the playlist: Next stays put.
      const last = engine.rev;
      engine.dispatch({ type: 'next' });
      expect([at(engine), text(engine), engine.rev]).toEqual(['i-song-all', 'Verse two', last]);
    });

    it("goes back to the previous item's last slide, stepping over what cannot play", () => {
      const { engine } = sabha();
      engine.dispatch({ type: 'playItem', playlistId: 'sunday', itemId: 'i-p1' });
      engine.dispatch({ type: 'previous' });
      expect(engine.current.live).toMatchObject({ presentationId: null, playlist: { itemId: 'i-dhun' } });
      engine.dispatch({ type: 'previous' });
      expect(at(engine)).toBe('i-pic');
      engine.dispatch({ type: 'previous' });
      // The song's last slide in its own order: the second chorus.
      expect(engine.current.live).toMatchObject({ playlist: { itemId: 'i-song' }, slideIndex: 3 });
      expect(text(engine)).toBe('Chorus');
      engine.dispatch({ type: 'previous' });
      expect(text(engine)).toBe('Verse two');
    });

    it('says what comes next, across items', () => {
      const { engine } = sabha();
      engine.dispatch({ type: 'playItem', playlistId: 'sunday', itemId: 'i-song' });
      expect(engine.current.next).toMatchObject({
        kind: 'slide',
        presentationId: 'song',
        slideIndex: 1,
        itemId: null,
      });
      engine.dispatch({
        type: 'goLive',
        presentationId: 'song',
        slideIndex: 3,
        playlist: { playlistId: 'sunday', itemId: 'i-song' },
      });
      expect(engine.current.next).toEqual({
        kind: 'media',
        itemId: 'i-pic',
        mediaId: 'pic',
        media: 'image',
        label: 'Welcome.png',
      });
      engine.dispatch({ type: 'next' });
      engine.dispatch({ type: 'next' });
      expect(engine.current.next).toMatchObject({
        kind: 'slide',
        presentationId: 'p1',
        slideIndex: 0,
        itemId: 'i-p1',
      });
      engine.dispatch({ type: 'playItem', playlistId: 'sunday', itemId: 'i-song-all' });
      engine.dispatch({
        type: 'goLive',
        presentationId: 'song',
        slideIndex: 2,
        arrangementId: null,
        playlist: { playlistId: 'sunday', itemId: 'i-song-all' },
      });
      expect(engine.current.next).toBeNull();
    });

    it('says what is coming up in the playlist, headers too, for a stage screen', () => {
      const { engine, playlists } = sabha();
      playlists.set('sunday', [
        { id: 'h1', kind: 'skip', why: 'A header has nothing to show', label: 'Kirtans', header: true },
        {
          id: 'i-song',
          kind: 'presentation',
          presentationId: 'song',
          arrangementId: undefined,
          label: 'Placeholder song',
        },
        { id: 'h2', kind: 'skip', why: 'A header has nothing to show', label: 'Pravachan', header: true },
        { id: 'ph', kind: 'skip', why: '“Missing Song” was not found at import', label: 'Missing Song' },
        { id: 'i-pic', kind: 'media', mediaId: 'pic', media: 'image', label: 'Welcome.png' },
        {
          id: 'i-p1',
          kind: 'presentation',
          presentationId: 'p1',
          arrangementId: undefined,
          label: 'Placeholder p1',
        },
      ]);
      expect(engine.current.upcoming).toEqual([]);
      engine.dispatch({ type: 'playItem', playlistId: 'sunday', itemId: 'i-song' });
      // A placeholder that cannot play is left out; headers say where the sabha goes next.
      expect(engine.current.upcoming).toEqual([
        { id: 'h2', label: 'Pravachan', kind: 'header' },
        { id: 'i-pic', label: 'Welcome.png', kind: 'media' },
        { id: 'i-p1', label: 'Placeholder p1', kind: 'presentation' },
      ]);
      // The playlist changing changes it too.
      playlists.set('sunday', [
        {
          id: 'i-song',
          kind: 'presentation',
          presentationId: 'song',
          arrangementId: undefined,
          label: 'Placeholder song',
        },
      ]);
      engine.refreshNext();
      expect(engine.current.upcoming).toEqual([]);
    });

    it('jumps a whole item with next item and previous item', () => {
      const { engine } = sabha();
      expect(engine.dispatch({ type: 'nextItem' })).toMatchObject({ ok: false, error: 'nothing-live' });
      engine.dispatch({ type: 'playItem', playlistId: 'sunday', itemId: 'i-song' });
      engine.dispatch({ type: 'next' });
      engine.dispatch({ type: 'nextItem' });
      expect(at(engine)).toBe('i-pic');
      engine.dispatch({ type: 'nextItem' });
      engine.dispatch({ type: 'nextItem' });
      expect([at(engine), text(engine)]).toEqual(['i-p1', 'One']);
      engine.dispatch({ type: 'previousItem' });
      expect(at(engine)).toBe('i-dhun');
      engine.dispatch({ type: 'previousItem' });
      engine.dispatch({ type: 'previousItem' });
      // Its first slide, not its last.
      expect([at(engine), text(engine)]).toEqual(['i-song', 'Verse']);
    });

    it('refuses items with nothing to play, saying why', () => {
      const { engine, transport } = sabha();
      expect(engine.dispatch({ type: 'playItem', playlistId: 'sunday', itemId: 'ph' })).toEqual({
        ok: false,
        error: 'not-playable',
        message: '“Missing Song” was not found at import',
      });
      expect(engine.dispatch({ type: 'playItem', playlistId: 'sunday', itemId: 'nope' })).toMatchObject({
        ok: false,
        error: 'unknown-item',
      });
      expect(engine.dispatch({ type: 'playItem', playlistId: 'other', itemId: 'i-song' })).toMatchObject({
        ok: false,
        error: 'unknown-item',
      });
      expect(transport.messages).toHaveLength(0);
    });

    it('plays a slide from the library when the item named is not that presentation', () => {
      const { engine } = sabha();
      engine.dispatch({
        type: 'goLive',
        presentationId: 'p2',
        slideIndex: 0,
        playlist: { playlistId: 'sunday', itemId: 'i-song' },
      });
      expect(engine.current.live).toMatchObject({ presentationId: 'p2', playlist: null });
      // At its end Next stays put, as in the library.
      expect(engine.dispatch({ type: 'next' })).toMatchObject({ ok: true, changed: false });
    });

    it("follows a change of the live item's order, and of the playlist", () => {
      const { engine, playlists } = sabha();
      engine.dispatch({ type: 'playItem', playlistId: 'sunday', itemId: 'i-song' });
      engine.dispatch({ type: 'next' });
      engine.dispatch({ type: 'next' });
      expect(engine.current.live).toMatchObject({ slideIndex: 2, slideCount: 4, arrangementId: 'usual' });
      // The operator sets the item to every slide in order: Verse two stays up, now slide 3 of 3.
      const items = playlists.items('sunday') ?? [];
      playlists.set(
        'sunday',
        items.map((i) => (i.id === 'i-song' ? { ...i, arrangementId: null } : i)),
      );
      engine.reorderLive();
      expect(engine.current.live).toMatchObject({ slideIndex: 2, slideCount: 3, arrangementId: null });
      expect(engine.current.next).toMatchObject({ kind: 'media', itemId: 'i-pic' });
      // The picture is taken out of the playlist: what comes next follows.
      playlists.set(
        'sunday',
        (playlists.items('sunday') ?? []).filter((i) => i.id !== 'i-pic'),
      );
      engine.refreshNext();
      expect(engine.current.next).toMatchObject({ kind: 'media', itemId: 'i-dhun' });
    });

    it('comes back after a restart at the same item, so Next carries on into the next one', () => {
      const { engine } = sabha();
      engine.restore({
        slide: { presentationId: 'song', slideIndex: 3, arrangementId: 'usual' },
        playlist: { playlistId: 'sunday', itemId: 'i-song' },
        background: null,
        blackout: false,
      });
      expect(engine.current.live).toMatchObject({ slideIndex: 3, playlist: { itemId: 'i-song' } });
      engine.dispatch({ type: 'next' });
      expect(at(engine)).toBe('i-pic');
      // On a picture or sound item there is no slide: the cursor alone comes back.
      const again = sabha().engine;
      again.restore({
        slide: null,
        playlist: { playlistId: 'sunday', itemId: 'i-dhun' },
        background: null,
        blackout: false,
      });
      expect(again.current.live).toMatchObject({ presentationId: null, playlist: { itemId: 'i-dhun' } });
      again.dispatch({ type: 'next' });
      expect([at(again), text(again)]).toEqual(['i-p1', 'One']);
    });
  });

  describe('a cued next (the arti at its time)', () => {
    function show() {
      const source = makeSource();
      source.set('arti', [textSlide('a1', 'Placeholder arti one'), textSlide('a2', 'Placeholder arti two')]);
      const playlists = new MemoryPlaylistSource();
      playlists.set('evening', [
        { id: 'i-p1', kind: 'presentation', presentationId: 'p1', arrangementId: undefined },
        { id: 'i-arti', kind: 'presentation', presentationId: 'arti', arrangementId: undefined },
        { id: 'i-p2', kind: 'presentation', presentationId: 'p2', arrangementId: undefined },
      ]);
      let clock = 1000;
      const engine = new ShowEngine(source, new RecordingTransport(), () => ++clock, playlists);
      return { engine };
    }
    const cue = (presentationId = 'arti'): EngineCommand => ({
      type: 'cueNext',
      presentationId,
      label: 'Placeholder arti',
    });

    it('becomes what Next shows, in the live playlist when it has it, and goes once it is live', () => {
      const { engine } = show();
      engine.dispatch({ type: 'playItem', playlistId: 'evening', itemId: 'i-p1' });
      expect(engine.current.next).toMatchObject({ kind: 'slide', presentationId: 'p1', slideIndex: 1 });
      const rev = engine.rev;
      expect(engine.dispatch(cue())).toMatchObject({ ok: true, changed: true });
      // One change: the cue and what is next.
      expect(engine.rev).toBe(rev + 1);
      expect(engine.current.cue).toEqual({
        presentationId: 'arti',
        label: 'Placeholder arti',
        playlist: { playlistId: 'evening', itemId: 'i-arti' },
      });
      expect(engine.current.next).toMatchObject({
        kind: 'slide',
        presentationId: 'arti',
        slideIndex: 0,
        itemId: 'i-arti',
      });
      // The screens do not change by themselves.
      expect(engine.current.live).toMatchObject({ presentationId: 'p1', slideIndex: 0 });
      engine.dispatch({ type: 'next' });
      expect(engine.current.live).toMatchObject({
        presentationId: 'arti',
        slideIndex: 0,
        playlist: { playlistId: 'evening', itemId: 'i-arti' },
      });
      expect(engine.current.cue).toBeNull();
      // On through the arti, then the playlist.
      expect(engine.current.next).toMatchObject({ presentationId: 'arti', slideIndex: 1 });
      engine.dispatch({ type: 'next' });
      engine.dispatch({ type: 'next' });
      expect(engine.current.live).toMatchObject({ presentationId: 'p2', playlist: { itemId: 'i-p2' } });
    });

    it('plays on its own when the live playlist does not have it, and Not now takes it away', () => {
      const { engine } = show();
      engine.dispatch(goLive('p1', 2));
      engine.dispatch(cue());
      expect(engine.current.cue?.playlist).toBeNull();
      expect(engine.current.next).toMatchObject({ presentationId: 'arti', slideIndex: 0, itemId: null });
      engine.dispatch({ type: 'clearCue' });
      expect(engine.current.cue).toBeNull();
      expect(engine.current.next).toBeNull();
      expect(engine.dispatch({ type: 'playCue' })).toMatchObject({ ok: false, error: 'nothing-cued' });
      engine.dispatch(cue());
      engine.dispatch({ type: 'playCue' });
      expect(engine.current.live).toMatchObject({ presentationId: 'arti', slideIndex: 0, playlist: null });
      expect(engine.current.cue).toBeNull();
    });

    it('goes when the operator puts it up another way; Previous leaves it', () => {
      const { engine } = show();
      engine.dispatch(goLive('p1', 1));
      engine.dispatch(cue());
      engine.dispatch({ type: 'previous' });
      expect(engine.current.live.slideIndex).toBe(0);
      expect(engine.current.cue?.presentationId).toBe('arti');
      engine.dispatch(goLive('arti', 1));
      expect(engine.current.cue).toBeNull();
      expect(engine.current.next).toBeNull();
    });

    it('refuses a presentation that is not there or has no slides', () => {
      const { engine } = show();
      expect(engine.dispatch(cue('nope'))).toMatchObject({ ok: false, error: 'unknown-presentation' });
      expect(engine.dispatch(cue('empty'))).toMatchObject({ ok: false, error: 'unknown-presentation' });
      expect(engine.current.cue).toBeNull();
      expect(parseEngineCommand({ type: 'cueNext', presentationId: 'arti', label: ' ' }).ok).toBe(false);
    });
  });

  it("keeps today's calendar entry for every window, sending nothing when it is the same", () => {
    const { engine, transport } = setup();
    const day = {
      date: '2026-06-17',
      samvat: 1001,
      month: { en: 'Placeholder month' },
      paksha: { en: 'First half' },
      tithi: { en: 'Placeholder tithi 3' },
      festivals: [],
    };
    expect(engine.setCalendar(day)).toMatchObject({ ok: true, changed: true });
    expect(engine.current.calendar).toEqual(day);
    const sent = transport.messages.length;
    expect(engine.setCalendar({ ...day })).toMatchObject({ ok: true, changed: false });
    expect(transport.messages.length).toBe(sent);
    engine.setCalendar(null);
    expect(engine.current.calendar).toBeNull();
  });

  describe('the quote of the day (Session 55: the idle rotation went; a stage layout’s Quote box shows it)', () => {
    it('keeps the quote of the day for every window', () => {
      const { engine } = setup();
      const quote = { id: 'q1', words: { en: 'Placeholder quote' }, attribution: 'Placeholder' };
      engine.setQuote(quote);
      expect(engine.current.quote).toEqual(quote);
      expect(engine.setQuote({ ...quote })).toMatchObject({ changed: false });
    });
  });

  describe('a presentation edited while it is live', () => {
    it('shows the new words at once, keeps a slide that moved, and leaves a slide that went', () => {
      const { engine, source } = setup();
      engine.dispatch(goLive('p1', 1));
      // The words of slide 2 change: the screens show them at once.
      source.set('p1', [
        textSlide('p1s1', 'One'),
        textSlide('p1s2', 'Two, fixed'),
        textSlide('p1s3', 'Three'),
      ]);
      engine.refreshLive('p1');
      const shown = engine.current.layers.slide?.slide.elements[0];
      expect(shown?.kind === 'text' && shown.text).toBe('Two, fixed');
      expect(engine.current.live.slideIndex).toBe(1);
      // A slide added before it: it stays on screen, now at position 3.
      source.set('p1', [
        textSlide('new', 'New'),
        textSlide('p1s1', 'One'),
        textSlide('p1s2', 'Two'),
        textSlide('p1s3', 'Three'),
      ]);
      engine.refreshLive('p1');
      expect(engine.current.live).toMatchObject({ slideIndex: 2, slideCount: 4 });
      expect(engine.current.next).toMatchObject({ kind: 'slide', slideIndex: 3 });
      // The live slide is removed: the picture stays up and the cursor stays in range.
      source.set('p1', [textSlide('p1s1', 'One')]);
      engine.refreshLive('p1');
      expect(engine.current.layers.slide?.slide.id).toBe('p1s2');
      expect(engine.current.live).toMatchObject({ slideIndex: 0, slideCount: 1 });
    });

    it('leaves a cleared slide layer cleared', () => {
      const { engine, source } = setup();
      engine.dispatch(goLive('p1', 2));
      engine.dispatch({ type: 'clearLayer', layer: 'slide' });
      source.set('p1', [textSlide('p1s3', 'Three')]);
      engine.refreshLive('p1');
      expect(engine.current.layers.slide).toBeNull();
      expect(engine.current.live).toMatchObject({ slideIndex: 0, slideCount: 1 });
    });
  });

  describe('timers', () => {
    const countdown = {
      id: 't1',
      name: 'Placeholder countdown',
      kind: 'countdown' as const,
      durationMs: 300_000,
      targetTime: null,
      allowsOverrun: false,
    };

    it('sends start, pause and reset only; the time is worked out from them', () => {
      const transport = new RecordingTransport();
      let clock = 10_000;
      const engine = new ShowEngine(makeSource(), transport, () => clock);
      engine.setTimers([countdown]);
      expect(engine.current.timers).toEqual([{ ...countdown, startedAt: null, elapsedMs: 0 }]);
      engine.dispatch({ type: 'startTimer', timerId: 't1' });
      expect(engine.current.timers[0]).toMatchObject({ startedAt: 10_000, elapsedMs: 0 });
      const sent = transport.messages.length;
      // Time passes: nothing is sent.
      clock = 70_000;
      expect(transport.messages).toHaveLength(sent);
      // Starting again changes nothing; a pause keeps what was counted.
      expect(engine.dispatch({ type: 'startTimer', timerId: 't1' })).toMatchObject({ changed: false });
      engine.dispatch({ type: 'pauseTimer', timerId: 't1' });
      expect(engine.current.timers[0]).toMatchObject({ startedAt: null, elapsedMs: 60_000 });
      clock = 100_000;
      engine.dispatch({ type: 'startTimer', timerId: 't1' });
      expect(engine.current.timers[0]).toMatchObject({ startedAt: 100_000, elapsedMs: 60_000 });
      engine.dispatch({ type: 'resetTimer', timerId: 't1' });
      expect(engine.current.timers[0]).toMatchObject({ startedAt: null, elapsedMs: 0 });
      expect(engine.dispatch({ type: 'startTimer', timerId: 'gone' })).toMatchObject({
        ok: false,
        error: 'unknown-timer',
      });
    });

    it('keeps a running timer running when timers are edited, and drops removed ones', () => {
      const clock = 5_000;
      const engine = new ShowEngine(makeSource(), new RecordingTransport(), () => clock);
      engine.setTimers([countdown, { ...countdown, id: 't2', name: 'Other' }]);
      engine.dispatch({ type: 'startTimer', timerId: 't1' });
      engine.setTimers([{ ...countdown, name: 'Renamed', durationMs: 600_000 }]);
      expect(engine.current.timers).toEqual([
        { ...countdown, name: 'Renamed', durationMs: 600_000, startedAt: 5_000, elapsedMs: 0 },
      ]);
    });

    it('runs a playlist item’s timer cues as it goes up, in the same change; not when coming back to it', () => {
      const source = makeSource();
      source.set('talk', [textSlide('t1', 'Placeholder pravachan title')]);
      source.set('after', [textSlide('a1', 'Placeholder after')]);
      const playlists = new MemoryPlaylistSource();
      playlists.set('sabha', [
        {
          id: 'i-talk',
          kind: 'presentation',
          presentationId: 'talk',
          arrangementId: undefined,
          timers: [
            { timerId: 't1', action: 'start' },
            { timerId: 't2', action: 'show' },
          ],
        },
        {
          id: 'i-after',
          kind: 'presentation',
          presentationId: 'after',
          arrangementId: undefined,
          timers: [{ timerId: 't1', action: 'reset' }],
        },
      ]);
      let clock = 50_000;
      const engine = new ShowEngine(source, new RecordingTransport(), () => clock, playlists);
      engine.setTimers([countdown, { ...countdown, id: 't2', name: 'Placeholder clock', kind: 'clock' }]);
      // Paused part way before the item: it starts again from the beginning.
      engine.dispatch({ type: 'startTimer', timerId: 't1' });
      clock = 60_000;
      engine.dispatch({ type: 'pauseTimer', timerId: 't1' });
      clock = 70_000;
      const rev = engine.rev;
      engine.dispatch({ type: 'playItem', playlistId: 'sabha', itemId: 'i-talk' });
      // One change: the slide, the timer and the message together.
      expect(engine.rev).toBe(rev + 1);
      expect(engine.current.timers[0]).toMatchObject({ startedAt: 70_000, elapsedMs: 0 });
      expect(engine.current.layers.messages).toEqual([
        {
          id: 'timer:t2',
          text: 'Placeholder clock [Placeholder clock]',
          parts: [
            { kind: 'text', text: 'Placeholder clock ' },
            { kind: 'timer', timerId: 't2' },
          ],
          // When it went up, in the same change (its banner comes in from then, Session 27).
          shownAt: 70_000,
        },
      ]);
      // On into the next item: its cue resets the countdown.
      clock = 80_000;
      engine.dispatch({ type: 'next' });
      expect(engine.current.live.playlist?.itemId).toBe('i-after');
      expect(engine.current.timers[0]).toMatchObject({ startedAt: null, elapsedMs: 0 });
      // Back to the talk item: its cues do not run again.
      engine.dispatch({ type: 'previousItem' });
      expect(engine.current.live.playlist?.itemId).toBe('i-talk');
      expect(engine.current.timers[0]).toMatchObject({ startedAt: null, elapsedMs: 0 });
      // A step within the same item never runs them either.
      engine.dispatch({ type: 'startTimer', timerId: 't1' });
      engine.dispatch({
        type: 'goLive',
        presentationId: 'talk',
        slideIndex: 0,
        playlist: { playlistId: 'sabha', itemId: 'i-talk' },
      });
      expect(engine.current.timers[0]?.startedAt).toBe(80_000);
    });
  });

  describe('restart recovery', () => {
    const background = {
      kind: 'media',
      mediaId: 'clouds',
      media: 'video',
      fit: 'fill',
      loop: true,
      startedAt: 42,
    } as const;

    it('puts back the slide (without its cues), the background as it was, and black-out, in one patch', () => {
      const { engine, source, transport } = setup();
      source.set(
        'cued',
        [textSlide('c1', 'One')],
        [
          [
            {
              kind: 'background',
              label: '',
              name: 'x',
              missing: false,
              unplayable: null,
              background: { ...background, mediaId: 'other' },
            },
          ],
        ],
      );
      const seen: number[] = [];
      engine.onChange((state) => seen.push(state.layers.slide?.slideIndex ?? -1));
      // A picture: a video never comes back under black-out (Session 56, one-at-a-time.test.ts).
      const picture = { ...background, mediaId: 'still', media: 'image', loop: false } as const;
      const put = engine.restore({
        slide: { presentationId: 'cued', slideIndex: 0 },
        background: picture,
        blackout: true,
      });
      expect(put).toMatchObject({ slide: true, background: true, blackout: true, audio: false, messages: 0 });
      expect(engine.current.layers.slide?.slide).toEqual(textSlide('c1', 'One'));
      // The saved background, with its start time; not the slide's own cue.
      expect(engine.current.layers.background).toEqual(picture);
      expect(engine.current.blackout).toBe(true);
      expect(transport.messages).toHaveLength(1);
      expect(seen).toEqual([0]);
    });

    // The ticker went after alpha.25: one in a request as alpha.25 made it is never put back, and nothing else fails.
    it('puts back no ticker from an alpha.25 request, and the rest as asked', () => {
      const { engine } = setup();
      const ticker = { items: [{ id: 'a1', text: 'Placeholder announcement' }], startedAt: 77 };
      const old = { slide: null, background: null, blackout: true, ticker } as Parameters<
        typeof engine.restore
      >[0];
      const put = engine.restore(old);
      expect(put).not.toHaveProperty('ticker');
      expect(put.blackout).toBe(true);
      expect(engine.current.layers.ticker).toBeNull();
    });

    it('puts back the sound, messages, the stage message, timers and the lower third, carrying on from their start', () => {
      const transport = new RecordingTransport();
      const clock = 50_000;
      const engine = new ShowEngine(makeSource(), transport, () => clock);
      engine.setTimers([
        {
          id: 't1',
          name: 'Placeholder',
          kind: 'countdown',
          durationMs: 300_000,
          targetTime: null,
          allowsOverrun: false,
        },
      ]);
      const audio = {
        id: 'a',
        title: 'Placeholder tune',
        mediaId: 'tune',
        volume: 0.8,
        loop: true,
        startedAt: 12_345,
      };
      const put = engine.restore({
        slide: null,
        background: null,
        blackout: false,
        audio,
        messages: [{ id: 'm', text: 'Placeholder message' }],
        stageMessage: 'Placeholder: slow down',
        timers: [
          { id: 't1', startedAt: 40_000, elapsedMs: 5_000 },
          { id: 'gone', startedAt: 1, elapsedMs: 0 },
        ],
        lowerThird: { ...PLACEHOLDER_LOWER_THIRD, shownAt: 41_000 },
      });
      expect(put).toEqual({
        slide: false,
        background: false,
        blackout: false,
        wallpaper: false,
        audio: true,
        messages: 1,
        stageMessage: true,
        timers: 1,
        lowerThird: true,
        pip: false,
        input: null,
        inputGone: null,
      });
      // The sound, the timer and the lower third keep their start times: they carry on, not start over.
      expect(engine.current.layers.audio).toEqual(audio);
      expect(engine.current.layers.lowerThird).toEqual({ ...PLACEHOLDER_LOWER_THIRD, shownAt: 41_000 });
      expect(engine.current.timers[0]).toMatchObject({ startedAt: 40_000, elapsedMs: 5_000 });
      expect(engine.current.layers.messages.map((m) => m.text)).toEqual(['Placeholder message']);
      expect(engine.current.stageMessage).toBe('Placeholder: slow down');
      expect(transport.messages).toHaveLength(2);
    });

    it('leaves out a slide that is no longer there', () => {
      const { engine } = setup();
      expect(
        engine.restore({
          slide: { presentationId: 'gone', slideIndex: 0 },
          background: null,
          blackout: false,
        }),
      ).toMatchObject({ slide: false, background: false, blackout: false });
      expect(
        engine.restore({ slide: { presentationId: 'p2', slideIndex: 5 }, background, blackout: false }).slide,
      ).toBe(false);
      expect(engine.current.layers.slide).toBeNull();
      expect(engine.current.layers.background).toEqual({ ...background, sourceItemId: null });
    });

    it('puts the slide back with the time it went up, so its videos and their sound carry on (Session 51); never later than now', () => {
      // Since Session 3 a slide put back went up again at the restart: its videos and their sound began again.
      const putBack = (shownAt?: number) => {
        const engine = new ShowEngine(makeSource(), new RecordingTransport(), () => 50_000);
        engine.restore({
          slide: { presentationId: 'p1', slideIndex: 1, ...(shownAt === undefined ? {} : { shownAt }) },
          background: null,
          blackout: false,
        });
        return engine.current.layers.slide;
      };
      expect(putBack(41_000)).toMatchObject({ slideIndex: 1, shownAt: 41_000 });
      // As it was: no transition again (what draws from that time, a lower third's in, is long over).
      expect(putBack(41_000)?.transition).toBeUndefined();
      // Saved by a clock ahead of this one (set back since): from now, never from a time to come.
      expect(putBack(60_000)?.shownAt).toBe(50_000);
      // A file saved before Session 51 says nothing: from now, as before.
      expect(putBack()?.shownAt).toBe(50_000);
    });
  });

  // Show a Window… (Session 48) was removed after alpha.25 (the owner's item 4): nothing puts another app's window up.
  describe('another app’s window as the background: gone', () => {
    it('cannot be chosen by any command, and the engine has no way of its own to put one up', () => {
      for (const background of [
        { kind: 'window', sourceId: 'window:4021:0', name: 'Placeholder meeting' },
        { kind: 'window', sourceId: 'screen:0:0', name: 'Entire screen' },
      ])
        expect(parseEngineCommand({ type: 'setBackground', background }).ok).toBe(false);
      expect('showWindow' in setup().engine).toBe(false);
    });
  });

  describe('a video input as the background (Session 50)', () => {
    const INPUT: VideoInput = {
      id: 'in-1',
      name: 'Placeholder input',
      device: 'Placeholder camera',
      fit: 'fit',
    };
    const OTHER: VideoInput = {
      id: 'in-2',
      name: 'Placeholder mixer',
      device: 'Placeholder capture',
      fit: 'fill',
    };

    /** An engine whose computer has these inputs in Media (a Map the test may change), in Pro Mode or Simple. */
    function withInputs() {
      const source = makeSource();
      const transport = new RecordingTransport();
      let clock = 1000;
      let simple = false;
      const list = new Map([INPUT, OTHER].map((i) => [i.id, i]));
      const engine = new ShowEngine(source, transport, () => ++clock, undefined, {
        videoInput: (id) => list.get(id) ?? null,
        // As Drashti refuses in Simple Mode (src/main/index.ts).
        refuse: (c) => (simple && SIMPLE_MODE_REFUSED_COMMANDS.includes(c.type) ? SIMPLE_MODE_REFUSAL : null),
      });
      return {
        source,
        transport,
        engine,
        list,
        setSimple: (on: boolean) => {
          simple = on;
        },
      };
    }
    const show = (inputId: string): EngineCommand => ({ type: 'showInput', inputId });

    it('puts one up from this computer’s list as the live background, fading in over 1 s; the slide stays over it', () => {
      const { engine } = withInputs();
      engine.dispatch(goLive('p1', 0));
      engine.dispatch({ type: 'showLowerThird', lowerThird: PLACEHOLDER_LOWER_THIRD });
      engine.dispatch({ type: 'showMessage', message: { id: 'm', text: 'Placeholder message' } });
      const before = engine.current.layers;
      expect(engine.dispatch(show('in-1'))).toMatchObject({ ok: true, changed: true });
      const up = engine.current.layers.background;
      if (up?.kind !== 'input') throw new Error('no input up');
      expect(up).toEqual({
        kind: 'input',
        inputId: 'in-1',
        name: 'Placeholder input',
        device: 'Placeholder camera',
        fit: 'fit',
        startedAt: up.startedAt,
        fade: { at: up.startedAt, durationMs: INPUT_FADE_MS },
      });
      expect(INPUT_FADE_MS).toBe(1000);
      // The words over the camera are the point: the slide, the lower third and the message stay as they were.
      expect(engine.current.layers.slide).toBe(before.slide);
      expect(engine.current.layers.lowerThird).toBe(before.lowerThird);
      expect(engine.current.layers.messages).toBe(before.messages);
      // Fill, as Media has it for the other.
      engine.dispatch(show('in-2'));
      expect(engine.current.layers.background).toMatchObject({ kind: 'input', inputId: 'in-2', fit: 'fill' });
    });

    it('is only ever one of this computer’s list: anything else is unknown-input, and a command names nothing else', () => {
      const { engine, transport } = withInputs();
      expect(engine.dispatch(show('not-here'))).toEqual({
        ok: false,
        error: 'unknown-input',
        message: 'That video input is not on this computer.',
      });
      expect(transport.messages).toHaveLength(0);
      // An engine that knows no inputs (a node never has one) knows none.
      const bare = setup().engine;
      expect(bare.dispatch(show('in-1'))).toMatchObject({ ok: false, error: 'unknown-input' });
      // A page names an input by its id, never a device: anything else it sends is dropped.
      expect(parseEngineCommand({ type: 'showInput', inputId: 'in-1', device: 'Another camera' })).toEqual({
        ok: true,
        command: { type: 'showInput', inputId: 'in-1' },
      });
      expect(
        parseEngineCommand({
          type: 'setBackground',
          background: { kind: 'input', inputId: 'in-1', name: 'x', device: 'y', fit: 'fit' },
        }).ok,
      ).toBe(false);
    });

    it('shown again carries on (its time kept), as Media has it now', () => {
      const { engine, list } = withInputs();
      engine.dispatch(show('in-1'));
      const up = engine.current.layers.background;
      expect(engine.dispatch(show('in-1'))).toMatchObject({ ok: true, changed: false });
      list.set('in-1', { ...INPUT, fit: 'fill' });
      engine.dispatch(show('in-1'));
      expect(engine.current.layers.background).toEqual({ ...up, fit: 'fill' });
    });

    it('Clear all and the background’s own clear take it off; Put it back brings it back, as Media has it now (or not, once removed)', () => {
      const { engine, list } = withInputs();
      engine.dispatch(goLive('p1', 0));
      engine.dispatch(show('in-1'));
      const up = engine.current.layers.background;
      engine.dispatch({ type: 'clearAll' });
      expect(engine.current.layers.background).toBeNull();
      expect(engine.current.canPutBack).toBe(true);
      // Renamed in Media meanwhile: it comes back with its new name, its time kept.
      list.set('in-1', { ...INPUT, name: 'Placeholder program' });
      engine.dispatch({ type: 'putBack' });
      expect(engine.current.layers.background).toEqual({ ...up, name: 'Placeholder program' });
      expect(engine.current.layers.slide).not.toBeNull();
      // F3 and Clear the input.
      engine.dispatch({ type: 'clearLayer', layer: 'background' });
      expect(engine.current.layers.background).toBeNull();
      // Removed from Media meanwhile: the rest comes back, the input does not (no screen opens an input this
      // computer no longer lists).
      engine.dispatch(show('in-1'));
      engine.dispatch({ type: 'clearAll' });
      list.delete('in-1');
      engine.dispatch({ type: 'putBack' });
      expect(engine.current.layers.background).toBeNull();
      expect(engine.current.layers.slide).not.toBeNull();
    });

    it('is taken off by black-out or the Wallpaper going on, as clearing the background does (Session 56: LIVE shows one thing at a time)', () => {
      // Until Session 56 both covered it, and it came back as they came off.
      for (const cover of ['setBlackout', 'setWallpaper'] as const) {
        const { engine } = withInputs();
        engine.dispatch(show('in-1'));
        expect(engine.current.layers.background?.kind).toBe('input');
        engine.dispatch({ type: cover, on: true });
        expect(engine.current.layers.background).toBeNull();
        engine.dispatch({ type: cover, on: false });
        expect(engine.current.layers.background).toBeNull();
        // Put up again, it takes the cover off.
        engine.dispatch({ type: cover, on: true });
        engine.dispatch(show('in-1'));
        expect(engine.current.layers.background?.kind).toBe('input');
        expect([engine.current.blackout, engine.current.wallpaper]).toEqual([false, false]);
      }
    });

    it('stays under the slides that follow; a slide’s video replaces it, and Back brings it back', () => {
      const { engine, source } = withInputs();
      const clouds = {
        kind: 'background' as const,
        label: '',
        name: 'clouds.mp4',
        missing: false,
        unplayable: null,
        background: {
          kind: 'media' as const,
          mediaId: 'clouds',
          media: 'video' as const,
          fit: 'fill' as const,
          loop: true,
        },
      };
      source.set(
        'pv',
        [textSlide('pv1', 'One'), textSlide('pv2', 'Two'), textSlide('pv3', 'Three')],
        [[], [], [clouds]],
      );
      engine.dispatch(goLive('pv', 0));
      engine.dispatch(show('in-1'));
      const up = engine.current.layers.background;
      expect(up?.kind).toBe('input');
      engine.dispatch({ type: 'next' });
      expect(engine.current.layers.background).toBe(up);
      engine.dispatch({ type: 'next' });
      expect(engine.current.layers.background).toMatchObject({ kind: 'media', mediaId: 'clouds' });
      engine.dispatch({ type: 'back' });
      expect(engine.current.layers.background).toEqual(up);
      expect(engine.current.live.slideIndex).toBe(1);
    });

    it('a change in Media while it is up follows at once, and is no change Back or Put it back undo', () => {
      const { engine, list } = withInputs();
      engine.dispatch(goLive('p1', 0));
      engine.dispatch(show('in-1'));
      const up = engine.current.layers.background;
      engine.dispatch({ type: 'next' });
      const renamed: VideoInput = { ...INPUT, name: 'Placeholder program', fit: 'fill' };
      list.set('in-1', renamed);
      expect(engine.refreshInput(renamed)).toMatchObject({ ok: true, changed: true });
      expect(engine.current.layers.background).toEqual({ ...up, name: 'Placeholder program', fit: 'fill' });
      // Back still undoes the Next, the input as Media has it now.
      engine.dispatch({ type: 'back' });
      expect(engine.current.live.slideIndex).toBe(0);
      expect(engine.current.layers.background).toEqual({ ...up, name: 'Placeholder program', fit: 'fill' });
      // Not up: nothing to follow.
      expect(engine.refreshInput(OTHER)).toMatchObject({ ok: true, changed: false });
    });

    it('Simple Mode may not choose one (from the window, a phone or the API alike), but may clear it', () => {
      const { engine, setSimple } = withInputs();
      engine.dispatch(show('in-1'));
      const up = engine.current.layers.background;
      setSimple(true);
      expect(engine.dispatch(show('in-2'))).toEqual({
        ok: false,
        error: 'forbidden',
        message: SIMPLE_MODE_REFUSAL,
      });
      expect(engine.current.layers.background).toBe(up);
      expect(engine.dispatch({ type: 'clearLayer', layer: 'background' })).toMatchObject({
        ok: true,
        changed: true,
      });
      expect(engine.current.layers.background).toBeNull();
      expect(SIMPLE_MODE_REFUSED_COMMANDS).toContain('showInput');
    });

    it('after a restart: put back as Media has it now while it is on this computer; one no longer there is named', () => {
      const saved = {
        kind: 'input' as const,
        inputId: 'in-1',
        name: 'Placeholder input',
        device: 'Placeholder camera',
        fit: 'fit' as const,
        startedAt: 42,
        fade: { at: 42, durationMs: INPUT_FADE_MS },
      };
      const { engine, list } = withInputs();
      list.set('in-1', { ...INPUT, name: 'Placeholder program' });
      const put = engine.restore({
        slide: { presentationId: 'p1', slideIndex: 0 },
        background: saved,
        blackout: false,
      });
      expect(engine.current.layers.background).toEqual({ ...saved, name: 'Placeholder program' });
      expect(engine.current.layers.slide).not.toBeNull();
      expect(put).toMatchObject({
        slide: true,
        background: false,
        input: 'Placeholder program',
        inputGone: null,
      });
      const gone = withInputs();
      gone.list.delete('in-1');
      const named = gone.engine.restore({ slide: null, background: saved, blackout: true });
      expect(gone.engine.current.layers.background).toBeNull();
      expect(named).toMatchObject({
        background: false,
        blackout: true,
        input: null,
        inputGone: 'Placeholder input',
      });
      // Anything else as before.
      const color = { kind: 'color' as const, color: '#202020' };
      expect(withInputs().engine.restore({ slide: null, background: color, blackout: false })).toMatchObject({
        background: true,
        input: null,
        inputGone: null,
      });
    });
  });

  describe('black-out', () => {
    it('toggles and sets without touching layers', () => {
      const { engine } = setup();
      engine.dispatch(goLive('p1', 0));
      const slide = engine.current.layers.slide;
      engine.dispatch({ type: 'toggleBlackout' });
      expect(engine.current.blackout).toBe(true);
      expect(engine.current.layers.slide).toBe(slide);
      expect(engine.dispatch({ type: 'setBlackout', on: true })).toMatchObject({ changed: false });
      engine.dispatch({ type: 'toggleBlackout' });
      expect(engine.current.blackout).toBe(false);
    });
  });

  describe('other layers', () => {
    it('shows and hides messages', () => {
      const { engine } = setup();
      engine.dispatch({ type: 'showMessage', message: { id: 'm', text: 'Hello' } });
      expect(engine.current.layers.messages).toHaveLength(1);
      engine.dispatch({ type: 'hideMessage', messageId: 'm' });
      expect(engine.current.layers.messages).toEqual([]);
    });

    it('keeps a stage message apart from the layers: Clear all leaves it', () => {
      const { engine } = setup();
      engine.dispatch({ type: 'setStageMessage', text: 'Placeholder: two minutes left' });
      expect(engine.current.stageMessage).toBe('Placeholder: two minutes left');
      engine.dispatch({ type: 'clearAll' });
      expect(engine.current.stageMessage).toBe('Placeholder: two minutes left');
      engine.dispatch({ type: 'clearStageMessage' });
      expect(engine.current.stageMessage).toBeNull();
      expect(parseEngineCommand({ type: 'setStageMessage', text: '   ' }).ok).toBe(false);
    });

    // A phone's, OSC's or a phone's "Shown before" tap's message (alpha.22, the stage message review's open point):
    // in the colours chosen on this computer, which the operator window sends as they change and as it starts.
    it('gives a stage message sent without colours the ones chosen on this computer, kept apart from the state; colours sent with it win', () => {
      const { engine, transport } = setup();
      const was = engine.current;
      const told = engine.dispatch({ type: 'setStageColours', boxColor: '#1D4ED8', textColor: '#ffffff' });
      expect(told).toEqual({ ok: true, changed: false, rev: 0 });
      // Not in the state: no change for the screens, the nodes or the recovery file.
      expect(engine.current).toBe(was);
      expect(transport.messages).toHaveLength(0);
      engine.dispatch({ type: 'setStageMessage', text: 'Placeholder: two minutes left' });
      expect(engine.current.stageCall?.boxColor).toBe('#1d4ed8');
      expect(engine.current.stageCall?.textColor).toBe('#ffffff');
      // Colours sent with the message (the API's, the window's own) win, both together: none of this computer's.
      engine.dispatch({
        type: 'setStageMessage',
        text: 'Placeholder',
        boxColor: '#000000',
        textColor: '#FFFFFF',
      });
      expect(engine.current.stageCall).toMatchObject({ boxColor: '#000000', textColor: '#ffffff' });
      engine.dispatch({ type: 'setStageMessage', text: 'Placeholder', boxColor: '#b91c1c' });
      expect(engine.current.stageCall?.boxColor).toBe('#b91c1c');
      expect(engine.current.stageCall).not.toHaveProperty('textColor');
      // Amber and black chosen again: the window sends none, and a message without colours has none, as before.
      engine.dispatch({ type: 'setStageColours' });
      engine.dispatch({ type: 'setStageMessage', text: 'Placeholder: five minutes' });
      expect(engine.current.stageCall).not.toHaveProperty('boxColor');
      expect(engine.current.stageCall).not.toHaveProperty('textColor');
      // Only #rrggbb, as a message's own.
      expect(parseEngineCommand({ type: 'setStageColours', boxColor: 'amber' }).ok).toBe(false);
      // The operator window's alone: never a phone's or the API's command, and Simple Mode's window sends it too.
      expect(REMOTE_COMMANDS as readonly string[]).not.toContain('setStageColours');
      expect(simpleModeRefuses({ type: 'setStageColours', boxColor: '#1d4ed8' }, engine.current)).toBe(false);
    });
  });

  it('keeps a mirror identical through snapshots and patches', () => {
    const { engine, transport } = setup();
    const mirror = new EngineMirror();
    expect(mirror.apply(engine.snapshot())).toBe('applied');
    const commands: EngineCommand[] = [
      goLive('p1', 0),
      { type: 'next' },
      { type: 'toggleBlackout' },
      { type: 'showMessage', message: { id: 'm', text: 'Hi' } },
      { type: 'clearLayer', layer: 'slide' },
      { type: 'next' },
      { type: 'clearAll' },
    ];
    for (const c of commands) {
      engine.dispatch(c);
      const m = transport.last;
      if (m) mirror.apply(m);
      expect(mirror.state).toEqual(engine.current);
      expect(mirror.rev).toBe(engine.rev);
    }
  });

  it('stays in sync over a long random sequence, with every message JSON round-tripped', () => {
    const { engine, transport } = setup();
    const mirror = new EngineMirror();
    mirror.apply(JSON.parse(JSON.stringify(engine.snapshot())) as ReturnType<typeof engine.snapshot>);
    let seed = 42;
    const rand = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % n;
    };
    const pick = (): EngineCommand => {
      const layers = LAYER_NAMES;
      const options: EngineCommand[] = [
        goLive(rand(2) ? 'p1' : 'p2', rand(3)),
        { type: 'next' },
        { type: 'previous' },
        { type: 'clearLayer', layer: layers[rand(layers.length)] ?? 'slide' },
        { type: 'clearAll' },
        { type: 'toggleBlackout' },
        { type: 'setBackground', background: { kind: 'color', color: rand(2) ? '#111111' : '#222222' } },
        { type: 'showMessage', message: { id: `m${rand(3)}`, text: `Text ${rand(5)}` } },
        { type: 'hideMessage', messageId: `m${rand(3)}` },
        { type: 'toggleWallpaper' },
        {
          type: 'playAudio',
          audio: { id: 'a', title: `T${rand(2)}`, mediaId: null, volume: 1, loop: false },
        },
      ];
      return options[rand(options.length)] ?? { type: 'next' };
    };
    let seen = 0;
    for (let i = 0; i < 500; i++) {
      engine.dispatch(pick());
      for (; seen < transport.messages.length; seen++) {
        const wire = JSON.parse(JSON.stringify(transport.messages[seen])) as EnginePatchMessage;
        expect(mirror.apply(wire)).toBe('applied');
      }
      expect(mirror.state).toEqual(engine.current);
    }
    expect(engine.rev).toBeGreaterThan(100);
  });

  it('stamps each message with the send time', () => {
    const { engine, transport } = setup();
    engine.dispatch(goLive('p1', 0));
    engine.dispatch({ type: 'next' });
    const times = transport.messages.map((m) => m.sentAt);
    expect(times[1]).toBeGreaterThan(times[0] ?? Infinity);
  });

  describe('lengths of the files playing (learned as a window plays them)', () => {
    function withLengths() {
      const source = makeSource();
      const known = new Map<string, number>([['song', 180_000]]);
      source.set(
        'cued',
        [textSlide('c1', 'One'), textSlide('c2', 'Two')],
        [
          [
            {
              kind: 'background',
              label: '',
              name: 'clip.mp4',
              missing: false,
              unplayable: null,
              background: { kind: 'media', mediaId: 'clip', media: 'video', fit: 'fill', loop: true },
            },
            {
              kind: 'audio',
              label: '',
              name: 'song.mp3',
              missing: false,
              unplayable: null,
              mediaId: 'song',
              volume: 1,
              loop: false,
            },
          ],
          [],
        ],
      );
      const transport = new RecordingTransport();
      let clock = 1000;
      const engine = new ShowEngine(source, transport, () => ++clock, undefined, {
        mediaLength: (id) => known.get(id) ?? null,
      });
      return { engine, known, transport };
    }

    it('come with a file the library knows, and are added when a window learns one', () => {
      const { engine } = withLengths();
      engine.dispatch(goLive('cued', 0));
      expect(engine.current.layers.audio?.durationMs).toBe(180_000);
      const bg = engine.current.layers.background;
      expect(bg?.kind === 'media' ? bg.durationMs : 'none').toBeUndefined();
      const startedAt = bg?.kind === 'media' ? bg.startedAt : 0;
      expect(engine.learnLength('clip', 42_000)).toMatchObject({ ok: true, changed: true });
      expect(engine.current.layers.background).toMatchObject({
        mediaId: 'clip',
        durationMs: 42_000,
        startedAt,
      });
      // Learning it again, or a file not playing, changes nothing.
      expect(engine.learnLength('clip', 42_000)).toMatchObject({ changed: false });
      expect(engine.learnLength('other', 1000)).toMatchObject({ changed: false });
    });

    it('do not count as a change: Back and Put it back still undo what they would have', () => {
      const { engine, known } = withLengths();
      engine.dispatch(goLive('cued', 0));
      engine.dispatch({ type: 'next' });
      engine.learnLength('clip', 42_000);
      known.set('clip', 42_000);
      // Back undoes the Next exactly, the video's length kept.
      engine.dispatch({ type: 'back' });
      expect(engine.current.layers.slide?.slideIndex).toBe(0);
      expect(engine.current.layers.background).toMatchObject({ durationMs: 42_000 });
      engine.dispatch({ type: 'clearAll' });
      engine.learnLength('song', 181_000);
      expect(engine.current.canPutBack).toBe(true);
      expect(engine.dispatch({ type: 'putBack' })).toMatchObject({ ok: true });
      expect(engine.current.layers.slide?.slideIndex).toBe(0);
    });
  });
});
