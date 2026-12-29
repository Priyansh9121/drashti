import js from '@eslint/js';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, globalIgnores } from 'eslint/config';
import prettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import textCut from './tools/eslint/text-cut.mjs';

const nodeBuiltins = [
  'fs',
  'path',
  'os',
  'child_process',
  'crypto',
  'net',
  'http',
  'https',
  'url',
  'util',
  'stream',
  'events',
].map((name) => ({ name, message: 'No Node APIs here.' }));

/**
 * Imports refused in every renderer: the main process (Electron) and Node. Shared, as a later block's
 * no-restricted-imports replaces the renderer block's for the files they share.
 */
const RENDERER_IMPORT_PATHS = [
  { name: 'electron', message: 'Use window.drashti (the preload bridge).' },
  ...nodeBuiltins,
];
const RENDERER_IMPORT_PATTERNS = [
  { group: ['node:*'], message: 'No Node APIs in renderers.' },
  {
    group: ['**/main/**', '**/preload/**'],
    message: 'Renderers import only src/shared and src/renderer.',
  },
];

/**
 * The audience screens' drawing (render/, output/) never imports the operator window's code (Sessions 31–36,
 * ARCH-6): beside src/shared, only these renderer folders. Every other one, as the folders are now.
 */
const AUDIENCE_MAY_IMPORT = new Set(['render', 'output', 'engine', 'ui', 'styles']);
const OPERATOR_FOLDERS = readdirSync(join(import.meta.dirname, 'src', 'renderer', 'src'), {
  withFileTypes: true,
})
  .filter((entry) => entry.isDirectory() && !AUDIENCE_MAY_IMPORT.has(entry.name))
  .map((entry) => entry.name);

/**
 * Markup made from a string (Sessions 31–36, SEC-14): refused in every renderer, the operator window's and the
 * audience screens' alike. One list, spread into both blocks below, as a later block's no-restricted-syntax
 * replaces an earlier one's for the files they share. Reading markup is no sink, so only writes and calls.
 */
const MARKUP_SINKS = [
  {
    selector: 'AssignmentExpression[left.property.name=/^(innerHTML|outerHTML)$/]',
    message: 'Markup from a string: build the elements (createElement, createElementNS, textContent).',
  },
  {
    selector: "CallExpression[callee.property.name='insertAdjacentHTML']",
    message: 'Markup from a string: build the elements (createElement, createElementNS, textContent).',
  },
  {
    selector: "CallExpression[callee.object.name='document'][callee.property.name=/^write(ln)?$/]",
    message: 'Markup from a string: build the elements (createElement, createElementNS, textContent).',
  },
  {
    selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
    message: 'Markup from a string: render the elements.',
  },
];

export default defineConfig(
  globalIgnores([
    'out/**',
    'dist/**',
    'release/**',
    'coverage/**',
    'playwright-report/**',
    'test-results/**',
    // The bundled programs (FFmpeg, yt-dlp, Deno), fetched, never ours to lint.
    'vendor/**',
    'node_modules/**',
  ]),
  js.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    extends: [tseslint.configs.strictTypeChecked, tseslint.configs.stylisticTypeChecked],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      // Type-only imports must vanish from the bundle (a sandboxed preload must stay tiny).
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'separate-type-imports' }],
      '@typescript-eslint/no-import-type-side-effects': 'error',
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
      '@typescript-eslint/no-confusing-void-expression': ['error', { ignoreArrowShorthand: true }],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', ignoreRestSiblings: true },
      ],
      // A string never runs as code (Sessions 31–36, SEC-14): eval, new Function, a timer given a string.
      'no-eval': 'error',
      'no-new-func': 'error',
      'no-implied-eval': 'off',
      '@typescript-eslint/no-implied-eval': 'error',
    },
  },
  {
    // Words are cut with cutText, never inside a letter (Sessions 31–36, I18N-5; tools/eslint/text-cut.mjs).
    // Allowed by name: ids and codes, and cuts at a character the code found. [file, the call, why].
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['**/*.test.ts', '**/*.test.tsx', 'src/main/**/testing/**'],
    plugins: { drashti: { rules: { 'text-cut': textCut } } },
    rules: {
      'drashti/text-cut': [
        'error',
        {
          allow: [
            // Ids and codes.
            ['src/main/backup/scheduled-backups.ts', 'toTimeString().slice(0, 5)', 'a time, as 13:05'],
            ['src/main/nodes/certificate.ts', '.slice(0, 14)', 'a certificate’s time, as 20261017093000'],
            ['src/shared/calendar/calendar.ts', 'toISOString().slice(0, 10)', 'a date, as 2026-10-17'],
            ['src/main/playlists/playlist-log.ts', 'id.slice(0, 8)', 'the first part of an id'],
            ['src/main/import/formats/pp6.ts', '.slice(0, 7)', 'a colour, #rrggbb'],
            ['src/main/import/formats/pp7.ts', '.slice(0, 7)', 'a colour, #rrggbb'],
            ['src/main/library/slides/themes.ts', 'background.slice(0, 7)', 'a colour, #rrggbb'],
            [
              'src/renderer/src/editor/canvas/Inspector.tsx',
              '.slice(0, 7)',
              'a colour, #rrggbb without its opacity',
            ],
            ['src/renderer/src/editor/canvas/SlidePanel.tsx', 'background.slice(0, 7)', 'a colour, #rrggbb'],
            // The slide editor's groups along its top (Session 55, Part 17a): colours, and find and replace's matches.
            [
              'src/renderer/src/editor/tools/WordsGroup.tsx',
              '.slice(0, 7)',
              'a colour, #rrggbb without its opacity',
            ],
            ['src/renderer/src/editor/tools/Ribbon.tsx', '.slice(0, 7)', 'a colour, #rrggbb'],
            [
              'src/renderer/src/editor/ColourTool.tsx',
              '.slice(0, 7)',
              'a colour, #rrggbb without its opacity',
            ],
            [
              'src/renderer/src/editor/tools/find-replace.ts',
              '.slice(0, Math.max(0, start - from))',
              'the words before a match: the match was found there',
            ],
            [
              'src/main/import/media/media-store.ts',
              'sha256.slice(0, 2)',
              'a hash’s first two letters, its folder',
            ],
            ['src/main/import/work/stand-in-converter.ts', 'hash.slice(0, ', 'a hash'],
            ['src/main/convert/combine/combine-plan.ts', "digest('hex').slice(0, 32)", 'a hash'],
            [
              'src/main/import/deck/keynote/quicklook.ts',
              "html.slice(0, html.lastIndexOf(')') + 1)",
              'a page’s styles, up to the last bracket found in them',
            ],
            [
              'src/main/import/deck/keynote/quicklook.ts',
              'rest.slice(0, end)',
              'a file’s name, up to its bracket',
            ],
            ['src/main/index.ts', "(a.mediaId ?? '-').slice(0, 8)", 'a media id’s start, for the log'],
            [
              'src/main/logs/log-who.ts',
              'id.slice(0, letters)',
              'an access-list id’s first hex letters, for diagnostics',
            ],
            [
              'src/renderer/src/network/NetworkPanel.tsx',
              'code.slice(0, 3)',
              'a pairing code, in two halves',
            ],
            [
              'src/renderer/src/screens/NodesSection.tsx',
              'code.slice(0, 3)',
              'a pairing code, in two halves',
            ],
            [
              'src/renderer/src/ui/numbers/CodeBoxes.tsx',
              '.slice(0, ',
              'a pairing code’s letters, and one as typed up to one of them',
            ],
            [
              'src/renderer/src/ui/numbers/code-figures.ts',
              'near.slice(0, ',
              'a code as typed, up to one of its letters',
            ],
            [
              'src/renderer/src/ui/numbers/code-figures.ts',
              'typed.slice(0, MOST_TYPED)',
              'a paste looked through for a code, shown to nobody past its boxes',
            ],
            [
              'src/renderer/src/ui/numbers/time-wheel.ts',
              'figures.slice(0, ',
              'a time’s figures as typed, as 1930',
            ],
            ['src/shared/nodes/nodes.ts', '.slice(0, 16)', 'a fingerprint’s hex letters'],
            ['src/main/nodes/link-server.ts', 'version.slice(0, 40)', 'a version, as 1.0.0-alpha.6'],
            ['src/main/network/server/addresses.ts', 'a.slice(0, zone)', 'an address without its zone'],
            // Cut at a character the code found.
            [
              'src/main/convert/trim/trim.ts',
              'name.slice(0, dot)',
              'a file’s name before its extension’s dot',
            ],
            ['src/main/links/unzip.ts', 'leaf.slice(0, dot)', 'a file’s name before its extension’s dot'],
            [
              'src/renderer/src/playlists/add/add-made.tsx',
              'last.slice(0, dot)',
              'a file’s name before its dot',
            ],
            [
              'src/main/links/names.ts',
              'name.slice(0, name.length - ext.length)',
              'a file’s name before its extension',
            ],
            ['src/main/stream/worker/progress.ts', 'buffer.slice(0, at)', 'FFmpeg’s output up to a newline'],
            [
              'src/main/logs/library-redaction.ts',
              's.slice(0, at + len - 1)',
              'never shown: the text read only up to a longer name’s last character, to find a shorter name there',
            ],
            [
              'src/main/import/rtf/rtf.ts',
              'style.slice(0, -slant[0].length)',
              'a font’s name without its style',
            ],
            ['src/main/import/rtf/rtf.ts', '.slice(0, dash)', 'a font’s name before its dash'],
            ['src/shared/words/text.ts', 'text.slice(0, room + 2)', 'cutText’s own look, past where it cuts'],
            [
              'src/shared/words/text.ts',
              'text.trimStart().slice(0, 24)',
              'only its first letter is taken, far before the cut',
            ],
            ['src/shared/words/translit.ts', 'line.slice(0, at)', 'a line up to the letter made a capital'],
            [
              'src/shared/words/translit.ts',
              '.slice(0, TOLD_BY)',
              'letters a language is told by, shown to nobody',
            ],
            [
              'src/shared/words/lyrics.ts',
              'rest.slice(0, TEXT_MOST.letters)',
              'one letter with more marks than a slide holds, no letter of any language',
            ],
            ['src/shared/access/access-protocol.ts', 'a.slice(0, at)', 'an email address up to its @'],
            [
              'src/main/import/formats/docx.ts',
              'run.text.slice(0, run.text.length - cut)',
              'spaces taken off the end',
            ],
          ],
        },
      ],
    },
  },
  {
    files: ['src/renderer/**/*.{ts,tsx}'],
    extends: [reactHooks.configs.flat['recommended-latest']],
    languageOptions: { globals: globals.browser },
    rules: {
      // Renderers reach the main process only through window.drashti.
      'no-restricted-imports': [
        'error',
        { paths: RENDERER_IMPORT_PATHS, patterns: RENDERER_IMPORT_PATTERNS },
      ],
      'no-restricted-syntax': ['error', ...MARKUP_SINKS],
    },
  },
  {
    // The audience screens' drawing never imports the operator window's code (Sessions 31–36, ARCH-6).
    files: ['src/renderer/src/render/**/*.{ts,tsx}', 'src/renderer/src/output/**/*.{ts,tsx}'],
    ignores: ['**/*.test.ts', '**/*.test.tsx'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: RENDERER_IMPORT_PATHS,
          patterns: [
            ...RENDERER_IMPORT_PATTERNS,
            {
              // motion/lt-…: a lower third's own movements, render/lower-third/motion/, not the operator window's motion/.
              regex: `^(\\.\\./)+(?!motion/(?:policy(?:\\.ts)?$|lt-))(${OPERATOR_FOLDERS.join('|')})(/|$)`,
              message:
                "The audience screens' drawing imports no operator window code: only render/, output/, engine/, ui/, styles/ and src/shared.",
            },
          ],
        },
      ],
    },
  },
  {
    // The audience screens' motion (Session 27; docs/design.md, "Audience screens' motion"): what the hall's
    // screens, the nodes, the stream and the stage display draw is a pure function of the engine's state and
    // the engine's time, so every screen draws the same frame at the same moment. No computer clock, no
    // chance, no CSS motion; a timer or a Web Animation only where it never decides a frame (seeked from the
    // engine's time). The few lines that may are allowed one by one, each with its reason beside it.
    files: [
      'src/renderer/src/render/**/*.{ts,tsx}',
      'src/renderer/src/output/**/*.{ts,tsx}',
      'src/renderer/src/program/**/*.{ts,tsx}',
      'src/renderer/src/web/stage/**/*.{ts,tsx}',
      'src/shared/wallpapers/idle.ts',
      'src/shared/slides/picture-look.ts',
      // A stage layout's timer and clock boxes, their colours and flash (Session 54).
      'src/shared/stage/stage-timer.ts',
    ],
    ignores: ['**/*.test.ts'],
    rules: {
      'no-restricted-properties': [
        'error',
        ...[
          ['Date', 'now'],
          ['performance', 'now'],
          ['performance', 'timeOrigin'],
        ].map(([object, property]) => ({
          object,
          property,
          message: "The audience screens run on the engine's clock: use engineNow() (render/timer/clock.ts).",
        })),
        { object: 'Math', property: 'random', message: 'Every screen must draw the same frame: no chance.' },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector:
            "NewExpression[callee.name='Date'][arguments.length=0], CallExpression[callee.name='Date']",
          message: "A date with no time given reads the computer's clock: give it engineNow().",
        },
        {
          selector:
            'Property[key.name=/^(transition|animation)/][value.type=/^(Literal|TemplateLiteral)$/], Property[key.value=/^(transition|animation)/][value.type=/^(Literal|TemplateLiteral)$/], AssignmentExpression[left.property.name=/^(transition|animation)/]',
          message: "No CSS transition or animation on the audience screens: draw from the engine's time.",
        },
        {
          selector: "CallExpression[callee.property.name='animate']",
          message: "A Web Animation only when seeked from the engine's time: allow the line, saying how.",
        },
        {
          selector:
            'CallExpression[callee.name=/^(setTimeout|setInterval|requestIdleCallback)$/], CallExpression[callee.object.name=/^(window|globalThis)$/][callee.property.name=/^(setTimeout|setInterval|requestIdleCallback)$/]',
          message: "A timer never decides a frame: allow the line, saying why it doesn't.",
        },
        ...MARKUP_SINKS,
      ],
    },
  },
  {
    files: ['src/main/**', 'src/preload/**', 'tests/**', 'scripts/**', 'tools/**', '*.config.*'],
    languageOptions: { globals: globals.node },
  },
  {
    // The access list (Session 54, E1): Apps Script runs its files as scripts in one global scope, Google's
    // services its globals; core.js runs in Node too (module.exports). What Apps Script calls by name
    // (doGet, doPost, the Sheet's menu) is never called here, so only local names must be used.
    files: ['access-list/**/*.js'],
    languageOptions: { sourceType: 'script', globals: { module: 'readonly', console: 'readonly' } },
    rules: { 'no-unused-vars': ['error', { vars: 'local', caughtErrors: 'none' }] },
  },
  {
    files: ['access-list/Code.js'],
    languageOptions: {
      globals: {
        DrashtiAccess: 'readonly',
        CacheService: 'readonly',
        ContentService: 'readonly',
        HtmlService: 'readonly',
        LockService: 'readonly',
        MailApp: 'readonly',
        PropertiesService: 'readonly',
        // The daily check's trigger (Session 55).
        ScriptApp: 'readonly',
        SpreadsheetApp: 'readonly',
        Utilities: 'readonly',
      },
    },
  },
  {
    // End-to-end tests wait for a condition, never for a while (Sessions 31–36, TST-6, TST-7): where time
    // itself is tested, or something must not happen, or Drashti must have saved the show before it is
    // stopped dead, tests/e2e/helpers/helpers.ts says so (letTimePass, holdStill, savedLive, nodeSaved).
    files: ['tests/e2e/**/*.ts'],
    ignores: ['tests/e2e/helpers/helpers.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: "CallExpression[callee.property.name='waitForTimeout']",
          message:
            'Wait for a condition (a locator, expect.poll), or say why time must pass: letTimePass, holdStill, savedLive or nodeSaved (tests/e2e/helpers/helpers.ts).',
        },
        {
          selector:
            "NewExpression[callee.name='Promise'] CallExpression[callee.name='setTimeout'][arguments.0.type='Identifier']",
          message:
            'A sleep: wait for a condition (expect.poll), or say why time must pass: letTimePass or holdStill (tests/e2e/helpers/helpers.ts).',
        },
      ],
    },
  },

  {
    // The shared contracts run in every process: no Node, DOM or Electron.
    files: ['src/shared/**'],
    languageOptions: { globals: {} },
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [{ name: 'electron', message: 'Shared code runs in every process.' }, ...nodeBuiltins],
          patterns: [
            { group: ['node:*'], message: 'Shared code runs in every process.' },
            {
              group: ['**/main/**', '**/preload/**', '**/renderer/**'],
              message: 'Shared code imports only shared code.',
            },
          ],
        },
      ],
    },
  },
  prettier,
);
