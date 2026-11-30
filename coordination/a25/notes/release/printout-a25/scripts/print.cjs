'use strict';
// External alpha.25 printout; adapted authored alpha.24 recipe, with no old result/provenance reuse.
// Electron print.cjs --source-head=<final40hex> [--foot=16] [--test]
const { app, BrowserWindow, session } = require('electron');
const fs = require('fs');
const path = require('path');
const { fileURLToPath } = require('url');
const gen = require('./gen.cjs');
const freeze = require('./freeze.cjs');

const arg = (name, fallback) => {
  const item = process.argv.find((value) => value.startsWith(`--${name}=`));
  return item ? item.slice(name.length + 3) : fallback;
};
const EXPECTED_HEAD = arg('source-head', '');
const TEST = process.argv.includes('--test');
const FOOTPAD = Number(arg('foot', '16'));
const ROOT = freeze.ROOT;
const OUT = path.join(ROOT, 'Drashti-setup-weekend.pdf');
const ORDER = ['plan', 'setup', 'ops1', 'ops2', 'keys', 'quick', 'found'];
const inch = (px) => px / 96;
const OPTS = {
  pageSize: 'A4', landscape: false, printBackground: true, scale: 1,
  margins: { top: inch(48), bottom: inch(59), left: inch(59), right: inch(59) },
  displayHeaderFooter: true, headerTemplate: '<span></span>',
  footerTemplate: gen.FOOTER.replace('FOOTPAD', String(FOOTPAD)),
  preferCSSPageSize: false,
};

// Isolate Chromium data from every real app/profile before Electron becomes ready.
for (const [key, relative] of [['userData', 'work/electron-user-data'], ['crashDumps', 'work/crash-dumps']]) {
  const directory = path.join(ROOT, relative);
  fs.mkdirSync(directory, { recursive: true });
  if (!fs.realpathSync(directory).startsWith(fs.realpathSync(ROOT) + path.sep)) throw new Error('Print profile escaped its external root');
  app.setPath(key, directory);
}

function pageCount(buffer) {
  const source = buffer.toString('latin1');
  const pages = (source.match(/\/Type\s*\/Page(?![a-zA-Z])/g) || []).length;
  let count = 0;
  for (const item of source.matchAll(/\/Count\s+(\d+)/g)) count = Math.max(count, Number(item[1]));
  if (count && pages && count !== pages) throw new Error(`PDF page counts disagree: ${count}/${pages}`);
  const result = count || pages;
  if (!Number.isSafeInteger(result) || result < 1) throw new Error('PDF has no verifiable pages');
  return result;
}
const span = (first, last) => first === last ? `page ${first}` : `pages ${first} to ${last}`;

function sectionsFor(key, pages) {
  if (key === 'plan') return [gen.parts.plan(pages)];
  if (key === 'setup') return [gen.parts.setup()];
  if (key === 'ops1') return [gen.parts.ops(1)];
  if (key === 'ops2') return [gen.parts.ops(2)];
  if (key === 'keys') return [gen.parts.keys()];
  if (key === 'quick') return [gen.parts.quick()];
  if (key === 'found') return [gen.parts.found()];
  throw new Error('Unknown printout part');
}

if (process.platform === 'darwin') app.setActivationPolicy('accessory');
app.dock?.hide();
app.whenReady().then(async () => {
  let exitCode = 0;
  let win = null;
  let phase = 'prepare';
  try {
    if (!Number.isFinite(FOOTPAD) || FOOTPAD < 0 || FOOTPAD > 40) throw new Error('Invalid footer padding');
    const context = freeze.prepare(EXPECTED_HEAD);
    gen.configure(context);
    const printSession = session.fromPartition(`alpha25-printout-${process.pid}-${Date.now()}`, { cache: false });
    const allowed = new Set([...context.images.map((asset) => fs.realpathSync(asset.local_path)),
      ...context.fonts.map((file) => fs.realpathSync(file))]);
    let blockedRequests = 0;
    let blockedNavigations = 0;
    printSession.webRequest.onBeforeRequest((details, callback) => {
      let permitted = details.url === 'about:blank';
      try {
        const url = new URL(details.url);
        if (url.protocol === 'file:' && !url.search && !url.hash) {
          const file = fileURLToPath(url);
          permitted = fs.existsSync(file) && allowed.has(fs.realpathSync(file));
        }
      } catch { permitted = false; }
      if (!permitted) blockedRequests++;
      callback({ cancel: !permitted });
    });
    printSession.setPermissionCheckHandler(() => false);
    printSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    printSession.setDisplayMediaRequestHandler((_request, callback) => callback({}));
    printSession.on('will-download', (event) => event.preventDefault());
    win = new BrowserWindow({
      show: false, focusable: false, skipTaskbar: true, width: 900, height: 1200,
      webPreferences: { session: printSession, sandbox: true, contextIsolation: true,
        nodeIntegration: false, webviewTag: false, webSecurity: true, backgroundThrottling: false },
    });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (event) => { event.preventDefault(); blockedNavigations++; });
    win.webContents.on('will-redirect', (event) => { event.preventDefault(); blockedNavigations++; });
    win.webContents.on('will-attach-webview', (event) => event.preventDefault());

    const readiness = [];
    const print = async (name, sections) => {
      phase = `print-${name}`;
      const html = gen.page(sections);
      const file = freeze.write(`work/${name}.html`, html);
      allowed.add(fs.realpathSync(file));
      await win.loadFile(file);
      const state = await win.webContents.executeJavaScript(`(async () => {
        await document.fonts.ready;
        const images = [...document.images];
        await Promise.all(images.map(async image => {
          await image.decode();
          if (!image.complete || image.naturalWidth < 1 || image.naturalHeight < 1) throw new Error('Image incomplete');
        }));
        return {fontsLoaded:document.fonts.status === 'loaded', images:images.length,
          allImagesDecoded:images.every(image => image.complete && image.naturalWidth > 0 && image.naturalHeight > 0),
          noNode:typeof window.require === 'undefined' && typeof window.process === 'undefined',
          secureContext:window.isSecureContext};
      })()`);
      if (!state.fontsLoaded || !state.allImagesDecoded || !state.noNode || !state.secureContext) throw new Error('Print renderer readiness/security check failed');
      if (blockedRequests || blockedNavigations) throw new Error('An unapproved request or navigation was blocked');
      const pdf = await win.webContents.printToPDF(OPTS);
      const pages = pageCount(pdf);
      readiness.push({ name, ...state, pages, html_sha256: freeze.sha(Buffer.from(html)) });
      return { pdf, pages };
    };

    // Initial placeholders only; all final ranges are computed from actual part PDFs.
    const guess = Object.fromEntries(ORDER.map(key => [key, 'pages 000 to 000']));
    const counts = {};
    for (const key of ORDER) {
      const result = await print(`alone-${key}`, sectionsFor(key, guess));
      counts[key] = result.pages;
      if (TEST) freeze.write(`work/test-${key}.pdf`, result.pdf);
    }
    if (counts.found !== 1) throw new Error(`What we found uses ${counts.found} pages; it must be one`);
    const map = {};
    const blanks = [];
    let next = 1;
    for (const key of ORDER) {
      if (next % 2 === 0) blanks.push(next++);
      map[key] = [next, next + counts[key] - 1];
      next += counts[key];
    }
    const total = next - 1;
    if (map.found[0] !== total || map.found[1] !== total || blanks.includes(total)) throw new Error('The final findings sheet is not physically last');
    const pages = Object.fromEntries(ORDER.map((key) => [key, span(...map[key])]));
    const result = { release: context.provenance.release, source_head: EXPECTED_HEAD, mode: TEST ? 'parts-only' : 'assembled', counts, map, blanks, total, pages };
    if (!TEST) {
      const sections = [];
      for (const key of ORDER) {
        if (blanks.includes(map[key][0] - 1)) sections.push(gen.parts.blank());
        sections.push(...sectionsFor(key, pages));
      }
      const planNow = await print('check-plan', sectionsFor('plan', pages));
      if (planNow.pages !== counts.plan) throw new Error(`Plan pagination changed after inserting ranges: ${counts.plan}/${planNow.pages}`);
      const final = await print('final', sections);
      if (final.pages !== total) throw new Error(`Assembled count disagrees with map: ${final.pages}/${total}`);
      freeze.verify(context);
      freeze.write('Drashti-setup-weekend.pdf', final.pdf);
      result.pdf_sha256 = freeze.sha(final.pdf);
      result.pdf_bytes = final.pdf.length;
      result.output_name = path.basename(OUT);
    } else freeze.verify(context);
    result.readiness = readiness;
    result.security = { hidden: true, nonfocusable: true, sandbox: true, node_integration: false,
      context_isolation: true, exact_local_assets_only: true, blocked_requests: blockedRequests,
      blocked_navigations: blockedNavigations, remote_requests_allowed: false };
    result.runtime = { electron: process.versions.electron, chromium: process.versions.chrome,
      node: process.versions.node, platform: process.platform, architecture: process.arch };
    result.completed_at_utc = new Date().toISOString();
    freeze.write('work/print-result.json', JSON.stringify(result, null, 2) + '\n');
    console.log(JSON.stringify(result));
  } catch (error) {
    // Sources are approved blank templates/guides; still keep diagnostics free of content and stack traces.
    console.error(JSON.stringify({ ok: false, phase, error_type: error?.name ?? 'Error',
      message: error?.code ? `Printout file/process error (${error.code})` : String(error?.message ?? 'Printout failed') }));
    exitCode = 1;
  } finally {
    if (win && !win.isDestroyed()) win.destroy();
    app.exit(exitCode);
  }
});
