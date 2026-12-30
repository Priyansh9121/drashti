import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import ts from 'typescript';

// Every sum below was written anew on 25 Dec 2026, when the files moved to their shelves: the import lines and the names of
// files in comments say other folders, and nothing else changed (repin.mjs compared the two word for word).
const hash = (s: string) => createHash('sha256').update(s).digest('hex');
// warm11 (alpha.27) adds three marked blocks: the early canvas's analytically clipped drawing, its one call in the paint,
// and an early selected-row border. Outside them (and the four-command paint) the old source is unchanged, as pinned.
const warm11 =
  /^[\t ]*(?:\/\/|\{\/\*) WARM11 BEGIN (\w+)(?: \*\/\})?\n[\s\S]*?^[\t ]*(?:\/\/|\{\/\*) WARM11 END \1(?: \*\/\})?\n/gmu;
// alpha.31 (23 Dec 2026) adds two marked blocks more, the new look's own drawings: a chosen row's shadow and light, a key
// and an edge thicker on one side, on a curve drawn again each turn, and a metal line. The final pass found their kinds made on the
// first Library, drag and open tool (motionpanels-warm-pipelines.spec.ts). Outside them the source is unchanged: each
// hash below is the one it had.
const look31 =
  /^[\t ]*(?:\/\/|\{\/\*) LOOK31 BEGIN (\w+)(?: \*\/\})?\n[\s\S]*?^[\t ]*(?:\/\/|\{\/\*) LOOK31 END \1(?: \*\/\})?\n/gmu;
it('preserves the entire old warm-up source outside the single four-command border paint', () => {
  const looked = readFileSync('src/renderer/src/ui/panels/structure-warm-up.tsx', 'utf8');
  // And, the same evening, the small answers' own pieces (small-answers-warm-up.tsx): their import, and their places in
  // the look's block.
  expect([...looked.matchAll(look31)].map((block) => block[1])).toEqual(['answers', 'again', 'look']);
  const marked = looked.replace(look31, '');
  expect([...marked.matchAll(warm11)].map((block) => block[1])).toEqual(['analytic', 'paint', 'border']);
  // Alpha.30 warms the actual shared Video launcher (f9076c77e5), whose five native
  // pipeline cases pass both drawings. Pin that exact addition separately, then retain
  // the original whole-source hash unchanged for every pre-existing warm-up command.
  const launcher = /^ {8}\{\/\* The first Video inputs fold[\s\S]*?^ {8}<\/div>\n/gmu;
  const launchers = [...marked.matchAll(launcher)];
  expect(launchers).toHaveLength(1);
  expect(hash(launchers[0]?.[0] ?? '')).toBe(
    '61ea928d832b2680390111caa18a78b4a7f409e484a6514dbcf390ba9dfac0b0',
  );
  const imported = "import { ToolLine } from './ToolLauncherLine';\n";
  expect(marked.split(imported)).toHaveLength(2);
  expect(marked.split('ListPlus, Search, Video, X')).toHaveLength(2);
  // Its two tiles that hang on the page lie under a dialog (24 Dec 2026): 3 for 40, their one line each.
  const under =
    /^( *)\/\/ Over LIVE's own layers[^\n]*\n *\/\/ the Welcome of a first start\.\n(?= *zIndex: 3,$)|(?<=^ *zIndex: )3(?=,$)/gmu;
  expect(marked.match(under)).toHaveLength(3);
  const source = marked
    .replace(under, (found) => (found === '3' ? '40' : ''))
    .replace(warm11, '')
    .replace(launcher, '')
    .replace(imported, '')
    .replace('ListPlus, Search, Video, X', 'ListPlus, Search, X');
  const pattern = /^[\t ]*\/\/ INVCOVER6 BEGIN paint\n([\s\S]*?)^[\t ]*\/\/ INVCOVER6 END paint\n/gmu;
  const blocks = [...source.matchAll(pattern)];
  expect(blocks).toHaveLength(1);
  // Re-pinned 11 Dec 2026 (was 5c3c030e…): the lamp left the empty places (the owner, of the diya above "Nothing chosen
  // yet" and in the empty places: "Both of those"), so the warm-up's empty surface and dashed empty playlist draw their
  // icons, and its wisp's style pulses went with the wisp. Re-pinned 12 Dec 2026 (was d45a60a5…, alpha.28 UI P2): those
  // two icons sit on the empty places' tile (ui/lists/empty-tile.ts), as every empty place's now does. Nothing else changed.
  // Re-pinned 14 Dec 2026 (was a7917e86…): 5a8e54123 (alpha.28 follow-up, "Warm cleared-pass even-odd pipelines at
  // startup") adds the native even-odd ring (nativeEvenOddRing and its data-warm-native-ring svg). Its parent hashes
  // to a7917e86… exactly, so nothing else changed.
  // Re-pinned 23 Dec 2026 (was 7294b435…): bcdec4f43 (alpha.31) has structuralWarmTurns count the turns it drew, and say
  // how many its cycle still lacks (`left`). Its parent hashes to 7294b435… exactly, so nothing else changed.
  // Re-pinned 30 Dec 2026 (was 4abf3e33…): alpha.33's warm-up beside the show hangs the two window tiles under it
  // (window-tiles-under.ts) where LIVE gives a place for them. Its parent hashes to 4abf3e33… exactly.
  expect(hash(source.replace(pattern, ''))).toBe(
    '6758bbaaf822578a71f2e1efc3b95ec1087852934dabcb609ec7ce6e3d76121a',
  );
  const file = ts.createSourceFile('paint.ts', blocks[0]?.[1] ?? '', ts.ScriptTarget.Latest, true);
  expect(file.statements).toHaveLength(4);
  const calls: string[] = [];
  const visit = (n: ts.Node) => {
    if (ts.isCallExpression(n)) calls.push(n.expression.getText(file));
    ts.forEachChild(n, visit);
  };
  visit(file);
  expect(calls).toEqual(['pen.beginPath', 'pen.rect', 'pen.rect', 'pen.fill']);
});
it('only strengthens the two existing Mac warm-membership lists, preserving every original action and assertion', () => {
  const whole = readFileSync('tests/e2e/transitions/motionpanels-warm-pipelines.spec.ts', 'utf8');
  // alpha.31 (24 Dec 2026): what the window draws by itself after ten quiet seconds (e4340c196) is kept out of the traces.
  // These seven lines alone, and without them every hash below is the one it had.
  const held = /^.*(?:firstKindsHeld|withoutFirstKinds).*\n/gmu;
  expect((whole.match(held) ?? []).map((line) => line.trim())).toEqual([
    "import { withoutFirstKinds } from '../helpers/first-kinds-held';",
    'const firstKindsHeld = await withoutFirstKinds(app);',
    'await firstKindsHeld(win);',
    'const firstKindsHeld = await withoutFirstKinds(app);',
    'await firstKindsHeld(win);',
    'const firstKindsHeld = cold ? null : await withoutFirstKinds(app);',
    'await firstKindsHeld?.(win);',
  ]);
  // And the compact window is the window's own size (`true`), not a viewport laid over it: that one says one pixel to a
  // pixel and is drawn at two, so whenever it came before the warm-up, the soft kinds were made at another softness.
  const real = 'await sizeOperatorWindow(app, win, scene.size, true);';
  expect(whole.split(real)).toHaveLength(2);
  // Pinned 25 Dec 2026: 3cdb918c2 (alpha.31) adds five steps before the membership's, the light on a tool pointed at, the
  // top bar's card and its going on, and the tools' panel and its folding: these lines alone, and without them every hash
  // below is the one it had.
  const lively =
    /^ {6}\/\/ alpha\.31: the light on what is pointed at[\s\S]*?(?=^ {6}await operation\('membership-addition')/gmu;
  const steps = whole.match(lively) ?? [];
  expect(steps).toHaveLength(1);
  expect(hash(steps[0] ?? '')).toBe('fb1bd2dd43a7f95ede84600f3358c1640da50d5274511c145ec5df951fc82ab6');
  const source = whole
    .replace(held, '')
    .replace(real, 'await sizeOperatorWindow(app, win, scene.size);')
    .replace(lively, '');
  const added =
    "'RP((BGRA8+D24_S8 x4->1).rgba) + CoverBoundsRenderStep[InverseCover] + SolidColor SrcOver ',";
  const lines = source.split('\n');
  expect(lines.filter((line) => line.trim() === added)).toHaveLength(2);
  // Re-pinned 11 Dec 2026 (was 50d686ab…, the P13 re-aim c394e369b's; 38120e34… before it): the empty state's
  // arrival is copied as the window draws it with no lamp, nor its wisp (the owner: "Both of those"); without startup
  // warming it creates no nested-opacity kind (it did with the wisp); and the warm-up's copy is checked for one
  // translucent surface over its icon, the wisp's nested one gone with it. The two warm lists above unchanged.
  // Re-pinned 12 Dec 2026 (was e812b839…), on the joined tree of alpha.28 UI P3 and P2 (P3 alone 7f31978f…, P2 alone
  // 31ed4a3f…). P3: the isolated row's two class strings (:506, :536) are rowClass's as it draws now, d-row and the chosen
  // fill bg-(--state-fill,var(--color-panel-3)) for bg-panel-3. P2: the empty state's icon is found on the empty places'
  // tile, beside its way on's (New playlist's) icon, and the warm-up copy's icon too, on its tile
  // (.lamp-empty > [data-empty-tile] > svg, :627's coverage). No other action or assertion changed, and the two warm
  // lists above unchanged.
  // Re-pinned 14 Dec 2026 (was 9347aa69…): 5a8e54123 adds the native even-odd ring's warm check to the spec; its
  // parent hashes to 9347aa69… exactly, so no other action or assertion changed, and the two warm lists unchanged.
  // Re-pinned 16 Dec 2026 (was bf4d6db1…): b78077e134 (sc-panim round 5; the lead's ruling of 16 Dec 2026, relayed by
  // sc-cont) adds one step at fold-open: where the top bar folds Video inputs into its More menu (a menuitem there,
  // every variant at Windows' 1024 × 645), More is opened first, as selectLiveTool does. That step alone was added: it
  // is there once, as these ten lines, and with them taken out the spec hashes to bf4d6db1… exactly, so every original
  // action and assertion is still there, and the two warm lists above unchanged.
  const moreFirst = `${[
    "        // Where the top bar folds Video inputs into its More menu (a menuitem there: every variant at Windows'",
    '        // 1024 × 645, the compact one on a Mac), it is reached as the operator reaches it, More first, as',
    "        // selectLiveTool does (live-tools.ts; the lead's ruling of 16 Dec 2026).",
    "        if ((await rail.getAttribute('role')) === 'menuitem') {",
    "          const more = win.getByTestId('tool-more');",
    '          await expect(more).toBeVisible();',
    "          if ((await more.getAttribute('aria-expanded')) !== 'true') await more.click();",
    "          await expect(win.getByTestId('tool-more-menu')).toBeVisible();",
    '          await expect(rail).toBeVisible();',
    '        }',
  ].join('\n')}\n`;
  // Re-pinned 18 Dec 2026 (O107; was 1ce4d30b…): O102 adds one kind to the resumed-pass coverage list, the translucent
  // box on whole pixels the Library's first focus made on air on GA29u's CI Mac, with its comment: these two lines alone,
  // there once, and with them taken out the spec hashes to 1ce4d30b… exactly, so every original action and assertion is
  // still there, and the two warm lists above unchanged.
  // Re-pinned 29 Dec 2026, with the owner's yes (was 24225cf1…, 2e54a1e3… and 0ce87b70…): 066bec2d9 (alpha.32) takes the
  // empty state from an open empty playlist, as the empty page itself has only Import and New playlist now. Its parent
  // hashes to those three exactly, and the two warm lists above are unchanged.
  const resumedBox = `${[
    "          // O102: GA29u's CI Mac made it on its first focus, the warm-up's own coming only late.",
    "          ['translucent box on whole pixels', 'CoverBoundsRenderStep[NonAAFill] + SolidColor SrcOver'],",
  ].join('\n')}\n`;
  const pinned = (text: string) =>
    hash(
      text
        .split('\n')
        .filter((line) => line.trim() !== added)
        .join('\n'),
    );
  expect(source.split(moreFirst)).toHaveLength(2);
  expect(source.split(resumedBox)).toHaveLength(2);
  const before = source.replace(resumedBox, '');
  // Re-pinned 31 Dec 2026 (was da4f4996…, 895e3d26… and 40ca6b0c…): alpha.33's four commits to the spec wait for the end of LIVE's warm-up beside the
  // show, keep to one colour space, and say in which step a new kind was made. No action, limit or warm list changed.
  expect(pinned(before.replace(moreFirst, ''))).toBe(
    'ef7f95cdec2177d9661fe76a9fab01884e9f82c68e0d78fa79d5f3dc8a7d5e88',
  );
  expect(pinned(before)).toBe('67b4467710fa187cbf0a18539ef4bca8349ea08201d1f7b72a615743826f608b');
  expect(pinned(source)).toBe('8fc40e387b80afebdde6616ca70e28df7a9261b55dd5765c5acfe596f435339e');
});
