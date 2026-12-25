import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/*
 * What each window starts without (sc-pstart, for the owner's older Intel Macs; tests/e2e/start-and-quit/page-weight.spec.ts weighs
 * the built pages): the lower third's drawing with every motion, the Big moments', the GPU warm-up, the 200 templates'
 * list and the operator's rare dialogs are chunks of their own, loaded once the window has drawn and is idle. Source
 * only, as operator/startup-loading.test.ts: value imports and re-exports, never type-only ones (they put no code in a
 * page).
 */
const raw = import.meta.glob<string>(
  ['../**/*.{ts,tsx}', '../../../shared/**/*.ts', '!../**/*.test.{ts,tsx}', '!../../../shared/**/*.test.ts'],
  { query: '?raw', import: 'default', eager: true },
);
function normalise(path: string): string {
  const parts: string[] = [];
  for (const part of path.split('/')) {
    if (part === '..') parts.pop();
    else if (part !== '.' && part !== '') parts.push(part);
  }
  return parts.join('/');
}
const sources: Record<string, string> = Object.fromEntries(
  Object.entries(raw).map(([path, text]) => [normalise(`renderer/src/render/${path}`), text]),
);

const typeOnly = (clause: ts.ImportClause | undefined): boolean =>
  clause !== undefined &&
  (clause.phaseModifier === ts.SyntaxKind.TypeKeyword ||
    (!clause.name &&
      clause.namedBindings !== undefined &&
      ts.isNamedImports(clause.namedBindings) &&
      clause.namedBindings.elements.length > 0 &&
      clause.namedBindings.elements.every((item) => item.isTypeOnly)));

/** Every file a page's entry reaches by static value imports. */
function eagerFiles(file: string, found = new Set<string>()): Set<string> {
  if (found.has(file)) return found;
  found.add(file);
  const source = ts.createSourceFile(file, sources[file] ?? '', ts.ScriptTarget.Latest, true);
  for (const node of source.statements) {
    let name: string | undefined;
    if (
      ts.isImportDeclaration(node) &&
      ts.isStringLiteral(node.moduleSpecifier) &&
      !typeOnly(node.importClause)
    )
      name = node.moduleSpecifier.text;
    else if (
      ts.isExportDeclaration(node) &&
      !node.isTypeOnly &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    )
      name = node.moduleSpecifier.text;
    if (!name?.startsWith('.')) continue;
    const base = normalise(`${file.split('/').slice(0, -1).join('/')}/${name}`);
    const next = ['.ts', '.tsx', '/index.ts', '/index.tsx']
      .map((ext) => base + ext)
      .find((path) => path in sources);
    if (next) eagerFiles(next, found);
  }
  return found;
}

const LOWER_THIRD_DRAWING = [
  'renderer/src/render/lower-third/LowerThirdDrawing.tsx',
  'shared/lower-thirds/motion/kit/index.ts',
  'renderer/src/render/lower-third/template/template-lower-third.tsx',
  'renderer/src/render/lower-third/motion/lt-motion-volume.tsx',
];
/** The lists of all 356 lower thirds and their movements, which a hall message moves with too. */
const MOVEMENTS = [
  'shared/lower-thirds/designs/lower-third-animations.ts',
  'shared/messages-and-timers/message-motion.ts',
];
/** What draws each Big moment on the graphics chip. */
const BIG_MOMENTS = [
  'renderer/src/render/transition/big-moments/big-moment-backends.ts',
  'renderer/src/render/transition/big-moments/gold-dust.ts',
  'renderer/src/render/transition/big-moments/whirlwind.ts',
  'renderer/src/render/transition/big-moments/through-universes.ts',
  'renderer/src/render/timer-shows/universes/universes-gl.ts',
];
const WARM_UP = ['renderer/src/render/warm-up/WarmUp.tsx'];
const TEMPLATES_LIST = ['shared/lower-thirds/templates/lower-third-template-catalogue-source.ts'];
const OPERATOR_DIALOGS = [
  'renderer/src/appearance/AppearanceDialog.tsx',
  'renderer/src/stream/StreamSettings.tsx',
  'renderer/src/library/videos/EditVideoDialog.tsx',
  'renderer/src/stream/StreamPanel.tsx',
  'renderer/src/network/NetworkPanel.tsx',
  'renderer/src/video-inputs/VideoInputDialog.tsx',
  'renderer/src/library/videos/CombineVideosDialog.tsx',
  'renderer/src/opening/OpeningDialog.tsx',
  'renderer/src/events/EventsOutDialog.tsx',
  'renderer/src/library/videos/SoundPictureDialog.tsx',
  'renderer/src/playlists/add/TemplateDialogs.tsx',
  'renderer/src/editor/tools/NewTimerSlide.tsx',
  'renderer/src/screens/ScreensPanel.tsx',
  'renderer/src/nodes/ScreensDashboard.tsx',
  'renderer/src/setup/SetupWizard.tsx',
  'renderer/src/pip-layouts/PipLayoutEditor.tsx',
];

const PAGES: Record<string, { entry: string; without: readonly string[] }> = {
  operator: {
    entry: 'renderer/src/operator/main.tsx',
    without: [...LOWER_THIRD_DRAWING, ...MOVEMENTS, ...BIG_MOMENTS, ...WARM_UP, ...OPERATOR_DIALOGS],
  },
  output: {
    entry: 'renderer/src/output/main.tsx',
    without: [...LOWER_THIRD_DRAWING, ...MOVEMENTS, ...BIG_MOMENTS, ...WARM_UP, ...TEMPLATES_LIST],
  },
  stream: {
    entry: 'renderer/src/program/main.tsx',
    without: [...LOWER_THIRD_DRAWING, ...MOVEMENTS, ...BIG_MOMENTS, ...WARM_UP, ...TEMPLATES_LIST],
  },
  node: {
    entry: 'renderer/src/node/main.tsx',
    without: [...LOWER_THIRD_DRAWING, ...MOVEMENTS, ...BIG_MOMENTS],
  },
  remote: {
    entry: 'renderer/src/web/remote/main.tsx',
    without: [...LOWER_THIRD_DRAWING, ...MOVEMENTS, ...BIG_MOMENTS],
  },
  'stage display': {
    entry: 'renderer/src/web/stage/main.tsx',
    without: [...LOWER_THIRD_DRAWING, ...MOVEMENTS, ...BIG_MOMENTS],
  },
  'lower thirds studio': {
    entry: 'renderer/src/lower-thirds/studio/main.tsx',
    without: [
      ...LOWER_THIRD_DRAWING,
      ...TEMPLATES_LIST,
      'renderer/src/lower-thirds/studio/TemplatePicker.tsx',
      // The 94 newest designs' own movements: its Style tab only asks whether a style is one of them.
      'shared/lower-thirds/lifecycle/lower-third-clock.ts',
    ],
  },
};

describe('what each window starts without (sc-pstart)', () => {
  for (const [page, { entry, without }] of Object.entries(PAGES))
    it(`the ${page}`, () => {
      expect(sources[entry], entry).toBeDefined();
      const files = eagerFiles(entry);
      // The view every page draws a lower third through is there, light; what draws it is not.
      expect(files.has('renderer/src/render/lower-third/LowerThirdView.tsx'), 'the view').toBe(true);
      for (const file of without) expect(files.has(file), `${file} in the ${page}'s start`).toBe(false);
    });

  // A page with no warm-up of its own (one a hall screen here drew whole counts for it) never loads them so: asked for
  // once drawn and idle, the first Max lower third or transition on a hall screen or the stream never waits (alpha.31),
  // and only where the computer plays such an effect.
  it('what draws an effect on the graphics chip: asked for once the hall’s and the stream’s pages have drawn', () => {
    for (const page of ['output', 'stream']) {
      const entry = PAGES[page]?.entry ?? '';
      expect(
        eagerFiles(entry).has('renderer/src/render/transition/big-moments/three-backends.ts'),
        `in the ${page}'s start`,
      ).toBe(false);
      expect(sources[entry], page).toMatch(
        /if \(!ready \|\| (?:stage|!drawsPicture) \|\| chipless\) return;\n\s+return onceDrawnAndIdle\(\(\) => \{\n\s+if \(effectsChip\(\)\) void loadThreeBackends\(\)\.catch\(\(\) => undefined\);\n\s+\}\);/u,
      );
    }
  });

  // Its preload runs before each window's page, and only reads and draws: with zod, which checks files, it was twice
  // its size (a31).
  it('its preload, without zod', () => {
    for (const entry of [
      'appearance/colours/draw',
      'bridge/ipc',
      'library/library',
      'screens/capability-profile',
    ])
      for (const file of eagerFiles(`shared/${entry}.ts`))
        expect(sources[file], `${file}, by ${entry}`).not.toMatch(/from 'zod'/u);
  });
});
