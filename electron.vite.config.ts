import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { defineConfig } from 'electron-vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { type Plugin, transformWithEsbuild } from 'vite';
import { groupHasAsSubject } from './src/main/css-group-has';
import { ocrBuildFiles } from './src/main/ocr/ocr-files';
import { checkCatalogueTexts } from './src/main/appearance/catalogue-texts';
import { DRAFT_ARRANGEMENTS } from './src/shared/appearance/combination-manifest';

/**
 * React Fast Refresh injects an inline script in development only. Allow it
 * there; production builds keep the strict script-src 'self' policy.
 */
function devInlineScripts(): Plugin {
  return {
    name: 'drashti-dev-inline-scripts',
    apply: 'serve',
    transformIndexHtml: (html) => html.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'"),
  };
}

/**
 * pdf.js's own data for the pictures window (Session 15): the fonts a PDF can name without embedding
 * them (with their licences) and its image decoders, copied into the build as they are. The window
 * gets them through the bridge (src/main/pictures/pdf-pictures.ts), never by fetching.
 */
function pdfjsData(): Plugin {
  return {
    name: 'drashti-pdfjs-data',
    apply: 'build',
    generateBundle() {
      for (const folder of ['standard_fonts', 'wasm', 'cmaps']) {
        const dir = resolve('node_modules/pdfjs-dist', folder);
        for (const name of readdirSync(dir))
          this.emitFile({
            type: 'asset',
            fileName: `pdfjs/${folder}/${name}`,
            source: readFileSync(join(dir, name)),
          });
      }
    },
  };
}

/**
 * Book OCR's reader (alpha.21, the owner's Q60-58: "A, Tesseract inside"): Tesseract's WebAssembly build and its
 * Gujarati model copied as they are beside the main bundle into ocr/ (src/main/ocr/ocr-files.ts), read from there by
 * the reading process: nothing is fetched while Drashti runs.
 */
function ocrData(): Plugin {
  return {
    name: 'drashti-ocr-data',
    apply: 'build',
    generateBundle() {
      for (const [fileName, from] of ocrBuildFiles())
        this.emitFile({ type: 'asset', fileName, source: readFileSync(resolve(from)) });
    },
  };
}

/**
 * sc-pstart (alpha.29): the twenty bundled colour catalogues, checked as the build makes Main. Main used to run the
 * full strict check on all of them at every start, before its first window. The build now runs that same check on the
 * very texts it puts in Main (compacted: src/main/appearance/bundled-catalogue-texts.ts) and gives Main their digest.
 * At start, Main reads texts with that digest as checked, and checks any others in full as before
 * (src/main/appearance/catalogue-texts.ts). A refusal here does not stop the build: Main gets no digest, so it checks
 * them at start and refuses there, as it always did.
 */
const CATALOGUE_TEXT = /\/src\/shared\/appearance\/catalogues\/([a-z-]+)\.json\?raw$/u;
const compactCatalogue = (id: string): string =>
  JSON.stringify(JSON.parse(readFileSync(resolve(`src/shared/appearance/catalogues/${id}.json`), 'utf8')));

function checkedCatalogues(): Plugin {
  let refusal: string | undefined;
  return {
    name: 'drashti-checked-catalogues',
    enforce: 'pre',
    config() {
      let digest: string | null = null;
      try {
        digest = checkCatalogueTexts(
          Object.fromEntries(DRAFT_ARRANGEMENTS.map((id) => [id, compactCatalogue(id)])),
        );
      } catch (error) {
        refusal = error instanceof Error ? error.message : String(error);
      }
      return { define: { __CHECKED_COLOUR_CATALOGUES__: JSON.stringify(digest) } };
    },
    buildStart() {
      if (refusal !== undefined)
        this.warn(
          `The bundled colour catalogues fail their check; Main will check them at start and refuse: ${refusal}`,
        );
    },
    load(id) {
      const name = CATALOGUE_TEXT.exec(id.replaceAll('\\', '/'))?.[1];
      return name !== undefined && (DRAFT_ARRANGEMENTS as readonly string[]).includes(name)
        ? `export default ${JSON.stringify(compactCatalogue(name))};`
        : null;
    },
  };
}

/**
 * D16 (alpha.27): the launch guard and its own two modules, in a chunk of their own (manualChunks below).
 * index.ts imports './launch-guard' first, so index.js requires this chunk before any other, and the guard
 * runs before any other module's own code in the built bundle, not only in the source. CI's app job checks
 * the built bundle (scripts/check-launch-first.mjs); only index.ts reaches these modules, no worker.
 */
const LAUNCH_GUARD_FILES = [
  '/src/main/launch-guard.ts',
  '/src/main/launch-policy.ts',
  '/src/main/switches.ts',
];

/** The chunk a main-process module goes in: the launch guard's own, or Rollup's choice (undefined). */
function launchGuardChunk(id: string): string | undefined {
  const file = id.replaceAll('\\', '/');
  return LAUNCH_GUARD_FILES.some((end) => file.endsWith(end)) ? 'launch-guard' : undefined;
}

/**
 * The phone pages' recover script (GA28, src/renderer/src/web/recover-once.ts): a page that could not load one of its
 * own scripts opens itself once more, then says so. The pages' policy allows no inline script, so it is a classic
 * script of its own under assets/, named by its contents like the rest, and put before everything the page loads (after
 * its policy): its listener is there before any of their loads can fail.
 */
const PHONE_PAGES = new Set(['pair.html', 'remote.html', 'stage-display.html', 'chat.html']);

function phoneRecover(): Plugin {
  let made: Promise<{ fileName: string; code: string }> | undefined;
  const make = () =>
    (made ??= (async () => {
      const source = readFileSync(resolve('src/renderer/src/web/recover-once.ts'), 'utf8');
      const { code } = await transformWithEsbuild(source, resolve('src/renderer/src/web/recover-once.ts'), {
        loader: 'ts',
        format: 'iife',
        minify: true,
        target: ['chrome140', 'safari16', 'firefox128'],
      });
      const hash = createHash('sha256').update(code).digest('hex').slice(0, 10);
      return { fileName: `assets/recover-${hash}.js`, code };
    })());
  return {
    name: 'drashti-phone-recover',
    apply: 'build',
    async generateBundle() {
      const { fileName, code } = await make();
      this.emitFile({ type: 'asset', fileName, source: code });
    },
    transformIndexHtml: {
      order: 'post',
      handler: async (html, ctx) => {
        if (!PHONE_PAGES.has(basename(ctx.filename))) return html;
        const { fileName } = await make();
        if (!html.includes('<title>'))
          throw new Error(`${ctx.filename}: no <title> to put the recover script before`);
        return html.replace('<title>', `<script src="./${fileName}"></script>\n    <title>`);
      },
    },
  };
}

/**
 * The built stylesheets with Tailwind's group-has selectors written with their class last: the same selectors, so the
 * page's :has() invalidation is never "the whole subtree" (src/main/css-group-has.ts; sc-panim, alpha.29).
 */
function groupHasSubject(): Plugin {
  return {
    name: 'drashti-group-has-subject',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      for (const file of Object.values(bundle))
        if (file.type === 'asset' && file.fileName.endsWith('.css') && typeof file.source === 'string')
          file.source = groupHasAsSubject(file.source).css;
    },
  };
}

export default defineConfig({
  main: {
    plugins: [ocrData(), checkedCatalogues()],
    build: {
      rollupOptions: {
        // The workers are bundles of their own, started as utility processes.
        input: {
          index: resolve('src/main/index.ts'),
          'import-worker': resolve('src/main/import/worker.ts'),
          'pptx-reader-worker': resolve('src/main/documents/pptx-reader-worker.ts'),
          'pdf-geometry-worker': resolve('src/main/documents/pdf-geometry-worker.ts'),
          // The stream worker: encoding, sending and recording (src/main/stream/worker/worker.ts).
          'stream-worker': resolve('src/main/stream/worker/worker.ts'),
          // Video out (x30): the stream's picture to other software, only while on (src/main/video-out/worker.ts).
          'video-out-worker': resolve('src/main/video-out/worker.ts'),
          // The network worker: the HTTP and WebSocket server for paired devices (src/main/network/worker/worker.ts).
          'network-worker': resolve('src/main/network/worker/worker.ts'),
          'camera-worker': resolve('src/main/wireless-camera/camera-worker.ts'),
          // The node link worker: Main's side of the link to its output nodes (src/main/nodes/worker/worker.ts).
          'link-worker': resolve('src/main/nodes/worker/worker.ts'),
          // The backup worker: scheduled backups, at the lowest priority (src/main/backup/worker.ts).
          'backup-worker': resolve('src/main/backup/worker.ts'),
          // The download process: Import from a Link, at the lowest priority (src/main/links/worker.ts).
          'download-worker': resolve('src/main/links/worker.ts'),
          // The events process: events out, at the lowest priority (src/main/events/worker.ts).
          'events-worker': resolve('src/main/events/worker.ts'),
          // The QR worker (Q60-28): a QR code's pictures, drawn and read back off Main's thread, one code at a time
          // (src/main/library/qr-worker.ts).
          'qr-worker': resolve('src/main/library/qr-worker.ts'),
          // The reading process (book OCR, alpha.21): a page's words read by Tesseract inside Drashti, one reading at a
          // time, at the lowest priority (src/main/ocr/ocr-worker.ts).
          'ocr-worker': resolve('src/main/ocr/ocr-worker.ts'),
          // The report worker (x49, Help › Report a Problem…): a report's files, made off Main's thread, below normal
          // priority (src/main/report/report-worker.ts).
          'report-worker': resolve('src/main/report/report-worker.ts'),
          // The performance check's devices and nodes (Sessions 31–36, REL-7): utility processes, as a packaged
          // Drashti's RunAsNode fuse is off (src/main/network/perf-devices-worker.ts, src/main/nodes/perf-nodes-worker.ts).
          'perf-devices-worker': resolve('src/main/network/perf-devices-worker.ts'),
          'perf-nodes-worker': resolve('src/main/nodes/perf-nodes-worker.ts'),
        },
        // ws's optional native helpers are not installed. Left as plain requires, they fail and ws uses its
        // own JavaScript; bundled, Vite would put an empty object in their place and ws would call
        // functions that are not there on every frame of 32 bytes or more.
        external: ['bufferutil', 'utf-8-validate'],
        output: { manualChunks: launchGuardChunk },
        onwarn(warning, warn) {
          // zod's comments confuse Rollup's annotation parser; harmless, so keep the build output readable.
          if (warning.code === 'INVALID_ANNOTATION' && warning.id?.includes('node_modules/zod')) return;
          warn(warning);
        },
      },
    },
  },
  preload: {
    build: {
      // Sandboxed preloads must be a single CommonJS file.
      rollupOptions: {
        input: { index: resolve('src/preload/index.ts') },
        output: { format: 'cjs', entryFileNames: '[name].js' },
      },
    },
  },
  renderer: {
    root: resolve('src/renderer'),
    plugins: [react(), tailwindcss(), devInlineScripts(), pdfjsData(), phoneRecover(), groupHasSubject()],
    // Functions and classes keep their names when minified, so an error's stack still names where it happened.
    esbuild: { keepNames: true },
    build: {
      // Minified (alpha.28, perf28): each window starts with about half the JavaScript to read, and phones fetch less
      // over the mandir's Wi-Fi (tests/e2e/page-weight.spec.ts). electron-vite leaves the renderer unminified.
      minify: 'esbuild',
      // The network's pages run in phones' browsers too: Safari 16.4 on an iPhone is the oldest
      // (Tailwind's styles need it), so the code is built for that as well as Electron's Chromium.
      target: ['chrome140', 'safari16', 'firefox128'],
      rollupOptions: {
        input: {
          index: resolve('src/renderer/index.html'),
          output: resolve('src/renderer/output.html'),
          audio: resolve('src/renderer/audio.html'),
          // The stream's Program, drawn off screen (src/main/stream/program-window.ts).
          stream: resolve('src/renderer/stream.html'),
          'stream-sound': resolve('src/renderer/stream-sound.html'),
          // A node's own window (Session 13): which Main it follows, its displays and media.
          node: resolve('src/renderer/node.html'),
          // The component gallery, for development (Diagnostics > Component Gallery).
          gallery: resolve('src/renderer/gallery.html'),
          // Pages for phones, tablets and browsers on the local network (src/main/network/web-files.ts).
          pair: resolve('src/renderer/pair.html'),
          remote: resolve('src/renderer/remote.html'),
          camera: resolve('src/renderer/camera.html'),
          'stage-display': resolve('src/renderer/stage-display.html'),
          // The chat for paired phones (alpha.23, QA23-CHAT-1): a chat-only phone's page.
          chat: resolve('src/renderer/chat.html'),
          // The hidden window that draws a PDF's pages as pictures (Session 15).
          pdf: resolve('src/renderer/pdf.html'),
          'pdf-export': resolve('src/renderer/pdf-export.html'),
          // The hidden window that makes pictures' sharpened copies (Session 26f).
          sharpen: resolve('src/renderer/sharpen.html'),
          // Its sibling for pictures' display copies (alpha.22): its own page, the only one that streams a granted original.
          'display-copy': resolve('src/renderer/display-copy.html'),
          // The window for Zoom: the stream's picture, for Zoom's Share Screen (Session 48).
          zoom: resolve('src/renderer/zoom.html'),
          // The lock screen, before this computer is let in (Session 54, access by Gmail).
          lock: resolve('src/renderer/lock.html'),
          // View › Access List… (Session 54, E4): the owner's window onto the access list.
          'access-list': resolve('src/renderer/access-list.html'),
          // The Lower Thirds studio (Session 55, Part 16): a window of its own for making lower thirds.
          'lower-thirds': resolve('src/renderer/lower-thirds.html'),
          tools: resolve('src/renderer/tools.html'),
          // Picture in Picture's own window (alpha.28 P8): a page of its own, its bridge narrower than the Tools page's.
          pip: resolve('src/renderer/pip.html'),
          // The slide editor (Session 55, Part 17a): a window of its own, the show going on in the operator window.
          'slide-editor': resolve('src/renderer/slide-editor.html'),
        },
      },
    },
  },
});
