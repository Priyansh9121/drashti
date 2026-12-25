/**
 * The blanket gate: every registered lower-third motion, through the one registry the view uses (./index), holds
 * the contract in bold, calm and reduced, and on every edge band (edge-boxes.ts), not only the one sample band.
 */
import { describe, expect, it } from 'vitest';
import type { LtBox29, LtMotion29, LtMotionContext29 } from './contract';
import { ltMotionProblems29, sampleLtBox29, sampleLtContext29 } from './conformance';
import {
  ltEdgeCases29,
  ltEdgeContexts29,
  ltEdgeProblems29,
  ltEdgeTimes29,
  type LtEdgeCase29,
} from '../ground/edge-boxes';
import { ltMotion29, ltMotionIds29 } from './index';

/** The 25 item ids of LT-ANIMATION-REWORKS-29.json (sha256 f3513cf1…), in file order. */
const REWORK_IDS = [
  'hairline-type',
  'tab-stack',
  'split-stagger',
  'sidebar-push',
  'sidebar-glint',
  'corner-close',
  'underline-dual',
  'glint-edge',
  'glint-twice',
  'word-cascade-fade',
  'word-cascade-settle',
  'letter-drop',
  'type-both',
  'ticker-in',
  'swap-slide',
  'swap-cross',
  'plate-shutter',
  'plate-slant',
  'plate-drop',
  'gold-sparks',
  'ribbon-gl',
  'beam-gl',
  'ribbon-wave',
  'gold-thread',
  'particles-gl',
];

/** The 23 item ids of LT-ANIMATION-LIFECYCLES-29.json (sha256 4814054a…), in file order. */
const LIFECYCLE_IDS = [
  'hairline-centre',
  'double-hairline',
  'ribbon-left',
  'ribbon-unfold',
  'tab-pop-slide',
  'tab-flip',
  'split-meet',
  'split-cross',
  'sidebar-rise',
  'corner-brackets',
  'corner-fill',
  'underline-sweep',
  'underline-ink',
  'word-cascade-up',
  'letter-rise',
  'letter-spread',
  'type-caret',
  'ticker-band',
  'swap-roll',
  'plate-iris',
  'plate-breath',
  'card-lift',
  'name-first',
];

/** Each item's own sha256, from its entry in the two JSONs (not the files' own hashes). */
const ITEM_SHA256: Readonly<Record<string, string>> = {
  // reworks
  'hairline-type': '82f506f97eff99a0d6bba0943dec2d532de4db998388a4e4eece385ad27111bd',
  'tab-stack': '4041e439f9d46c63c538e9fe33970da4881d8d4af2aaf6cb2edf641d11e958ac',
  'split-stagger': 'dc6b7b3162b807924ae06809d80a3063eb3b31a90a27270e70808ec34c9bb2ca',
  'sidebar-push': '68b04dce4687b90966be0b7a07a2170dac2c8397abd036f46750d77cd7cb072d',
  'sidebar-glint': '2aab59251f899c1df63204ae9d3fbbd318d36fffc76befe65bee23830b42e269',
  'corner-close': '3ca19aa490878c9c43c104e60ccdfa7b72fe776209e6bb7cb92718c593401dc8',
  'underline-dual': 'aef91463f386650d327b25010f8555c20379cac5f0d0cbbfd447dcfc999153f7',
  'glint-edge': 'a1669397d1c4649de9246fa274748a056ff63a9a0950a38da0e61bc4625e8ca6',
  'glint-twice': '66d396c48714f5e62db1448def6c120132ecbaf2744e8b8ea4d7aabca22c759a',
  'word-cascade-fade': 'ab6fbb314de3f248ef7078109f4c37dfc0c50ba9918f9441fb9e137c3bce1730',
  'word-cascade-settle': '07f29dfcd0875714c45c758e9a2a56ec3974439d31652a3ae37fe5d9c3841dba',
  'letter-drop': '3f194a1aa1fb49bb7ae7c253474acaf59f9c20de7d758db6ab9a79acbf142298',
  'type-both': '061edbd2647c9b6140a6996af7d02c3de0d9143e8810cb8413d5e555a438b942',
  'ticker-in': 'd7a9032f79267f6f58124de446d0b77ff330cda27285145290f847e32b2f456e',
  'swap-slide': 'b25325dcaaf0e0dd891735397c4087224641ce751413cce4a9c6a0d7464495cd',
  'swap-cross': '823e4007d919990ac529a74bafb31ac10aa8c0bd6c9ff349e18d3f510476e518',
  'plate-shutter': 'a8d030955d5ee7e8cedcc65a1c15d58515b2133f6d5c23b539b423a59a1358ff',
  'plate-slant': 'e82f527d127513b5317c49fc96341bcf78fedb20f6e7d62c398bb775806a011c',
  'plate-drop': 'b855709015cd765c0f8ea1cbc350945f8e67d931164755d6fd284807381df837',
  'gold-sparks': '27f0128ba7eedef1210e10611d124a8271f2c99a680461cfea6036914ec1d4f9',
  'ribbon-gl': '1ce447fdcd09018130d91699ce8ef027bfc81ab38630c6f2ca0ef671d9f7bb81',
  'beam-gl': '09c6591c3551edb4128f6744ed0f929f2c22db535e7ff6bc3b9ed5777b6279cb',
  'ribbon-wave': '419ac38ce7c5e865daad291148d0e40e9f395c274d2e573dd3b3ceba6cc33f77',
  'gold-thread': '18490e5ec47231e854a3619d2fdb9c79e4809a2dc5421d285293dcd548948c58',
  'particles-gl': 'c620e690c36891d93a59e8d2868905d12c32b6e45d5c03d914c31bb7a9630303',
  // lifecycles
  'hairline-centre': 'cace46a15acdf9c906472f7db9412164fce386619dc4c770487c0898793c7d4e',
  'double-hairline': '2c3b3d37c57cbd8d5327010848d93c32f93fb6384d8946ec65b67589c6ba47f1',
  'ribbon-left': 'd250226b960eb92d3793fb30b24092c2abdba12ddcfd8dd0a82b19d656b02998',
  'ribbon-unfold': '203a6a7420cd7a3c6d72ced45f61455b266af18708e01ed752899b671a2600fc',
  'tab-pop-slide': 'fd2de358a68b85455c482101ac061f87b293ba0ac7fdcb352fc8e85c3c8edb33',
  'tab-flip': '22bd91703293cc855271d971593097bbfddbfa9872003fda7c39620dd1b53036',
  'split-meet': '338d33b7458442024b320c75a0194d7b4a99c30f1b54750d49dc332e221522ff',
  'split-cross': 'd917e38dde17cdefe016eabc264337b86cb558c42a0cc20eac94b92dfd6d7d95',
  'sidebar-rise': '72b537fb9f5fe12fd09d43e97553404bf85fc29c2cd287b19f593f00fd030c79',
  'corner-brackets': '5446d1dc65de655b263b94a82c16ace8f8d17da21d8aa51471a4ab2d6189771f',
  'corner-fill': '5675c5b42f738d69655dbf7f86302a798e55ba49c3576e58576dd9ac2d7c2515',
  'underline-sweep': '1af8c80ee7e59b8f6f26a97dbc7339c50ecaf7074648e64098aea105f7f53a58',
  'underline-ink': '3c4c91220349019c92f72ace975837a67f1df21f026d78f7ac67b9099832130d',
  'word-cascade-up': 'c998e656c3fa007d2971c4448f4c6e8c7a2fb4ef039177098128692749938aa3',
  'letter-rise': '26033a760679984d97ecd7c73129df4c9148e2591974c1a13e301f5a3ea1e7e9',
  'letter-spread': 'f41f0cb8db7cf6fe59bef3d2b44046fa6ffb1371697eb77ca405e7cd4e5dd4ea',
  'type-caret': '830a5f7fc58bcd15b9e90814883a1793dc5ee747e7a78305cadc083ede2df5b5',
  'ticker-band': 'ca8c44122aa6407393008fc45eb79fa60880920dbdce67677fbbdd93024995fa',
  'swap-roll': '20ffed19dca357109cfbdce1754394b2fa23939dbb0996919c55151e6d1b5d6e',
  'plate-iris': 'b944063f6b85788a860d30f15ad1e2c5ce55c27eb049509678a204fe1e9e4400',
  'plate-breath': '18ac8ce5ccf545db6535cc892610d5e60b4811eae16cd44b1e832de8b63b07de',
  'card-lift': '1ecf51ebd21847f597458aad53f3c967b43a62fdb8a1e7a50a106d2c3c1fded6',
  'name-first': 'ce4b15cb1b6ed9c514c4a066cfa8dc46032c704da9048d74fe7234bb2ca6aeca',
};

function item(id: string): LtMotion29 {
  const motion = ltMotion29(id);
  if (!motion) throw new Error(`not registered: ${id}`);
  return motion;
}

/**
 * One set of band objects for every item, on purpose: the view keeps one band object while its measure is unchanged
 * (sameLtBox29), so an item that caches by band must not see another item's entries.
 */
const EDGES = ltEdgeCases29();

function edge(name: string): LtEdgeCase29 {
  const found = EDGES.find((e) => e.name === name);
  if (!found) throw new Error(`no edge band: ${name}`);
  return found;
}

/** Every owned phase's frames at the gate's sample points, as one string. */
const framesOf = (motion: LtMotion29, ctx: LtMotionContext29) =>
  JSON.stringify(
    motion.owns.map((phase) => ltEdgeTimes29(motion, phase, ctx).map((ms) => motion.frame(phase, ms, ctx))),
  );

describe('lt-motion-29: the edge bands', () => {
  it('are the shapes they are named for', () => {
    const sample = sampleLtBox29();
    const shape = (box: LtBox29) => box.lines.map((line) => line.words.length);
    expect(shape(edge('name only').box)).toEqual([2]);
    expect(edge('no lines').box.lines).toEqual([]);
    expect(shape(edge('one short word').box)).toEqual([1]);
    expect(edge('one short word').box.lines[0]?.graphemes).toHaveLength(2);
    expect(shape(edge('one short word on each line').box)).toEqual([1, 1]);
    expect(shape(edge('long ten-word Gujarati name').box)).toEqual([10, 2]);
    expect(shape(edge('Latin only').box)).toEqual([2, 3]);
    for (const px of [0.5, 2]) {
      const box = edge(`px ${String(px)}`).box;
      expect([box.px, box.width, box.height]).toEqual([px, sample.width * px, sample.height * px]);
      expect(box.lines[0]?.rect).toEqual({ x: 48 * px, y: 24 * px, width: 420 * px, height: 92 * px });
    }
    for (const [name, bigger] of [
      ['from a bigger band', true],
      ['from a smaller band', false],
    ] as const) {
      const { box, from } = edge(name);
      expect(box).toEqual(sample);
      expect(from && from.width > box.width && from.height > box.height).toBe(bigger);
      expect(from?.x).not.toBe(0);
      expect(from?.y).not.toBe(0);
      // its rects are already in the incoming band's pixels
      const k = (from?.width ?? 0) / sample.width;
      expect(from?.lines[0]?.rect.x).toBeCloseTo((from?.x ?? 0) + 48 * k, 9);
      expect(from?.lines[1]?.graphemes[0]?.y).toBeCloseTo((from?.y ?? 0) + 128 * k, 9);
    }
    for (const { box } of EDGES)
      for (const line of box.lines) {
        const right = line.rect.x + line.rect.width;
        expect(line.graphemes.at(-1)?.x).toBeLessThan(right);
        for (const word of line.words) expect(word.x + word.width).toBeLessThanOrEqual(right + 1e-9);
      }
  });
});

describe('lt-motion-29: every registered item', () => {
  it('shares no state with another item through one band', () => {
    const shared = sampleLtContext29();
    const ids = ltMotionIds29();
    for (const id of ids) framesOf(item(id), shared);
    const leaks = [...ids]
      .reverse()
      .filter((id) => framesOf(item(id), shared) !== framesOf(item(id), sampleLtContext29()));
    expect(leaks).toEqual([]);
  });

  it('registers exactly the reviewed 48, each as its own kind', () => {
    expect(REWORK_IDS).toHaveLength(25);
    expect(LIFECYCLE_IDS).toHaveLength(23);
    expect(ltMotionIds29()).toEqual([...REWORK_IDS, ...LIFECYCLE_IDS].sort());
    for (const id of REWORK_IDS) expect(item(id).kind, id).toBe('rework');
    for (const id of LIFECYCLE_IDS) expect(item(id).kind, id).toBe('lifecycle');
  });

  it("carries each item's own sha256 from its JSON entry", () => {
    expect(Object.keys(ITEM_SHA256).sort()).toEqual([...REWORK_IDS, ...LIFECYCLE_IDS].sort());
    const wrong = ltMotionIds29().filter((id) => item(id).sha256 !== ITEM_SHA256[id]);
    expect(wrong).toEqual([]);
  });

  describe.each(ltMotionIds29())('%s', (id) => {
    it('conforms in bold, calm and reduced', () => {
      const motion = item(id);
      expect(motion.id).toBe(id);
      expect({
        bold: ltMotionProblems29(motion),
        calm: ltMotionProblems29(motion, sampleLtContext29({ movement: 'calm' })),
        reduced: ltMotionProblems29(motion, sampleLtContext29({ reduced: true })),
      }).toEqual({ bold: [], calm: [], reduced: [] });
    });

    it.each(EDGES.map((edge) => [edge.name, edge] as const))('holds on the edge band: %s', (_, edge) => {
      const motion = item(id);
      const [bold, calm, reduced] = ltEdgeContexts29(edge).map((ctx) => ltEdgeProblems29(motion, ctx));
      expect({ bold, calm, reduced }).toEqual({ bold: [], calm: [], reduced: [] });
    });
  });
});
