#!/usr/bin/env node
// Install each of this computer's installers as a person would, then start the Drashti it installed
// (Session 18). The installers are the ones scripts/package-release.mjs left in release/<version>/,
// under the names that never change (build/downloads.json).
//
//   macOS    each .dmg is opened (hdiutil), Drashti.app is dragged out of it (ditto) into a folder of
//            its own (never /Applications), and the disk image is closed. The app must be built for
//            the processor its name says, with an FFmpeg, a yt-dlp and a Deno for that processor inside
//            (signed with the rest of the app), and must start: its FFmpeg self-test (with yt-dlp and
//            Deno) and its watchdog self-test (an Intel Mac's app under Rosetta, when this Mac has it). Each .zip, what Drashti's own updates install, is opened the same way
//            and must hold the same app for the same processor. What Gatekeeper says is printed.
//   Windows  the setup .exe installs silently (/S) into the usual place (%LOCALAPPDATA%\Programs\Drashti),
//            with its Start menu entry; the installed Drashti must start (the same two self-tests);
//            then it is uninstalled silently and must be gone.
//
// Each must carry Drashti's own icon (Session 19), never Electron's: on a Mac the app's icon (Info.plist's
// CFBundleIconFile) and the disk image's are build/icon.icns; on Windows the installer, Drashti.exe, its
// uninstaller and the copy its windows show carry build/icon.ico's pictures, and the Start menu entry
// opens Drashti.exe with its icon.
//
// The guides inside Drashti (Sessions 31–36) must be there too, beside the app (resources/guides): the four
// guides, the Drashti Manual's chapters (x37, in manual/) and exactly the pictures they show, each the same bytes as
// in docs/.
//
// Electron's fuses (Sessions 31–36, REL-7), read from the installed app: running as Node
// (ELECTRON_RUN_AS_NODE), NODE_OPTIONS and --inspect off, file:// pages' privileges kept. And started with
// ELECTRON_RUN_AS_NODE=1 and a script to run, it must start as Drashti (its FFmpeg self-test), never as Node.
// B7a: its archive is checked against the hash the app carries, and the app loaded only from it (two more fuses);
// started once with one digit of the archive's first file hash changed (put back after), it must not start.
//
// On Windows (Session 58, X2b) the installed captions engine must decode a generated clip with Drashti's smallest
// model, its Visual C++ libraries loaded from its own folder, never the system's (scripts/whisper-decode-check.mjs).
//
// Book OCR (alpha.21): the installed app's FFmpeg self-test also reads a blank page with its reading process and its own
// model (tessdata_best's Gujarati, by its SHA-256), from inside the installed app (src/main/ocr/ocr-selftest.ts).
//
//   node scripts/check-installers.mjs
import { spawn, spawnSync } from 'node:child_process';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import whisperWindowsRuntime from '../src/shared/whisper-windows-runtime.json' with { type: 'json' };
import { archiveRefused, fusesAsWanted, runAsNodeRefused } from './fuse-checks.mjs';
import { iconFiles, macAppIcon, windowsProgramIcon } from './icon-checks.mjs';
import { signedBy } from './mac-signature.mjs';
import { makeTempRoot, removeTempRoot } from './temp-root.mjs';
import { decodeCheck, fetchModel, modelDir, readModelPin } from './whisper-decode-check.mjs';

const version = JSON.parse(readFileSync('package.json', 'utf8')).version;
const out = resolve('release', version);
const { files } = JSON.parse(readFileSync(join('build', 'downloads.json'), 'utf8'));
const mine = files.filter((f) => f.platform === process.platform);
const TIMEOUT_MS = 240_000;
// Under Rosetta every program is translated the first time it runs (the app, then yt-dlp and Deno in the
// FFmpeg self-test: Session 25c): more time there.
const EMULATED_TIMEOUT_MS = 480_000;
const results = [];
/** Drashti's icons (scripts/make-icons.mjs), and Electron's own, which nothing may still carry. */
const ICONS = iconFiles('.');

const run = (command, args, options = {}) => {
  const r = spawnSync(command, args, { encoding: 'utf8', timeout: 300_000, ...options });
  return { ok: r.status === 0, out: `${r.stdout ?? ''}${r.stderr ?? ''}`.trim(), status: r.status };
};
const fail = (name, why) => {
  results.push({ name, ok: false, why });
  console.log(`  FAILED: ${why}`);
};
const pass = (name, what) => {
  results.push({ name, ok: true, why: what });
  console.log(`  ${what}`);
};

/**
 * The installed captions engine decodes a generated clip with Drashti's smallest model, and the Visual C++ libraries
 * it loaded are those beside it, not the system's (scripts/whisper-decode-check.mjs; Session 58, X2b).
 */
async function captionsDecode(name, installDir) {
  const exe = join(installDir, 'resources', 'whisper', 'whisper-server.exe');
  const ffmpeg = join(installDir, 'resources', 'ffmpeg', 'ffmpeg.exe');
  try {
    const dir = modelDir();
    mkdirSync(dir, { recursive: true });
    const model = await fetchModel(readModelPin(), dir);
    const workDir = mkdtempSync(join(tmpdir(), 'drashti-captions-clip-'));
    const checks = await decodeCheck({
      exe,
      ffmpeg,
      model,
      workDir,
      libraries: Object.keys(whisperWindowsRuntime),
    });
    for (const c of checks) (c.ok ? pass : fail)(name, c.line);
  } catch (error) {
    fail(
      name,
      `the captions engine's decode check could not run: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

const GUIDES = ['operator-guide.md', 'presenter-guide.md', 'admin-guide.md', 'setup-day.md'];
/** The Drashti Manual's chapters (x37, Session 60), beside the guides in manual/ (src/main/manual.test.ts: exactly these). */
const MANUAL = readdirSync(join('docs', 'manual'))
  .filter((f) => f.endsWith('.md'))
  .sort();
/**
 * The pictures the four guides show ("screenshots/<name>.png") and the manual's chapters show
 * ("../screenshots/<name>.png", from docs/manual/), as Drashti's Markdown reader finds them: one folder for both.
 */
const GUIDE_PICTURES = [
  ...new Set([
    ...GUIDES.flatMap((g) =>
      [
        ...readFileSync(join('docs', g), 'utf8').matchAll(/!\[[^\]]*\]\(screenshots\/([a-z0-9-]+\.png)\)/gu),
      ].map((m) => m[1]),
    ),
    ...MANUAL.flatMap((c) =>
      [
        ...readFileSync(join('docs', 'manual', c), 'utf8').matchAll(
          /!\[[^\]]*\]\(\.\.\/screenshots\/([a-z0-9-]+\.png)\)/gu,
        ),
      ].map((m) => m[1]),
    ),
  ]),
].sort();
const sameBytes = (a, b) => existsSync(a) && existsSync(b) && readFileSync(a).equals(readFileSync(b));

/**
 * The guides beside an installed Drashti (Sessions 31–36): the four, the manual's chapters (x37), and exactly the
 * pictures they show.
 */
function checkGuides(name, resources) {
  const dir = join(resources, 'guides');
  const wrong = GUIDES.filter((g) => !sameBytes(join(dir, g), join('docs', g)));
  if (wrong.length > 0)
    return fail(name, `the guides ${wrong.join(', ')} are missing, or not those in docs/`);
  const chapters = MANUAL.filter((c) => !sameBytes(join(dir, 'manual', c), join('docs', 'manual', c)));
  if (MANUAL.length === 0 || chapters.length > 0)
    return fail(
      name,
      `the manual's chapters ${chapters.join(', ') || '(none in docs/manual)'} are missing, or not those in docs/manual/`,
    );
  const pictures = join(dir, 'screenshots');
  const shipped = existsSync(pictures) ? readdirSync(pictures).sort() : [];
  if (shipped.join(' ') !== GUIDE_PICTURES.join(' '))
    return fail(
      name,
      `the guides' and the manual's pictures are not exactly those they show (${String(shipped.length)} there, ${String(GUIDE_PICTURES.length)} shown)`,
    );
  const changed = GUIDE_PICTURES.filter((p) => !sameBytes(join(pictures, p), join('docs', 'screenshots', p)));
  if (changed.length > 0)
    return fail(name, `the guides' pictures ${changed.join(', ')} are not those in docs/`);
  pass(
    name,
    `holds the four guides, the manual's ${String(MANUAL.length)} chapters and the ${String(GUIDE_PICTURES.length)} pictures they show (resources/guides)`,
  );
}

/** Start Drashti for one of its self-tests (DRASHTI_SELFTEST), with a data folder of its own. */
function selfTest(mode, command, args) {
  const limit = command === 'arch' ? EMULATED_TIMEOUT_MS : TIMEOUT_MS;
  const root = makeTempRoot();
  const env = {
    ...process.env,
    DRASHTI_SELFTEST: mode,
    DRASHTI_USER_DATA_DIR: join(root, 'data'),
    DRASHTI_NO_QUIT_CONFIRM: '1',
  };
  delete env['ELECTRON_RUN_AS_NODE'];
  return new Promise((done) => {
    const child = spawn(command, args, { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let log = '';
    child.stdout.on('data', (d) => (log += d.toString()));
    child.stderr.on('data', (d) => (log += d.toString()));
    const timer = setTimeout(() => child.kill('SIGKILL'), limit);
    child.on('exit', (code) => {
      clearTimeout(timer);
      removeTempRoot(root);
      const line = log.split('\n').find((l) => l.startsWith('DRASHTI_SELFTEST_RESULT '));
      done({ code, result: line ? JSON.parse(line.slice('DRASHTI_SELFTEST_RESULT '.length)) : null, log });
    });
  });
}

/** Its fuses, read from the installed app (a Mac's .app, or Windows' Drashti.exe; scripts/fuse-checks.mjs). */
async function checkFuses(name, electron) {
  record(name, await fusesAsWanted(electron));
}

/** Started with ELECTRON_RUN_AS_NODE=1 and a script to run: Drashti starts (its FFmpeg self-test), never Node. */
async function notNode(name, command, args) {
  const root = makeTempRoot();
  const env = {
    ...process.env,
    DRASHTI_SELFTEST: 'ffmpeg',
    DRASHTI_USER_DATA_DIR: join(root, 'data'),
    DRASHTI_NO_QUIT_CONFIRM: '1',
  };
  try {
    record(
      name,
      await runAsNodeRefused(command, args, env, command === 'arch' ? EMULATED_TIMEOUT_MS : TIMEOUT_MS),
    );
  } finally {
    removeTempRoot(root);
  }
}

/**
 * B7a: started (its FFmpeg self-test) with one digit of its archive's first file hash changed, it must not start;
 * the archive is put back after (scripts/fuse-checks.mjs archiveRefused).
 */
async function refusesChangedArchive(name, command, args, asar) {
  record(
    name,
    await archiveRefused(asar, async () => {
      const ffmpeg = await selfTest('ffmpeg', command, args);
      return { started: ffmpeg.result !== null, log: ffmpeg.log };
    }),
  );
}

/** True when `path` is inside `dir` (links resolved: a Mac's temporary folder is reached through one). */
function within(path, dir) {
  const real = (p) => {
    const r = existsSync(p) ? realpathSync(p) : resolve(p);
    return process.platform === 'win32' ? r.toLowerCase() : r;
  };
  return real(path).startsWith(real(dir) + sep);
}

/** A file inside the app's archive, as the archive itself (Node sees app.asar as one file). */
function asarFile(path) {
  const at = path.indexOf(`app.asar${sep}`);
  return at >= 0 ? path.slice(0, at + 'app.asar'.length) : path;
}

/** The watchdog self-test's first checks: the app started, opened an output and showed the first slide. */
const STARTED = [
  'an output window is open',
  'the first slide reaches the output',
  'the output shows something',
  'the audio player follows the show',
];

/**
 * The installed app starts: it finds and runs its own FFmpeg, and the watchdog self-test passes. Under
 * Rosetta (an Intel app on CI's Apple-silicon virtual machine) the app must start, open an output and show
 * the first slide; the watchdog's own time limits (10 s for a reloaded window) are reported, not required:
 * the first run there took 89 s and its reloaded operator window was not ready within 10 s.
 */
async function starts(name, command, args, appDir, emulated = false) {
  const ffmpeg = await selfTest('ffmpeg', command, args);
  const f = ffmpeg.result;
  if (!f) fail(name, `no FFmpeg self-test result (exit ${String(ffmpeg.code)})\n${ffmpeg.log.slice(-1500)}`);
  else if (!(f.ffmpegPassed ?? f.passed)) fail(name, `its FFmpeg self-test failed (${String(f.path)})`);
  else if (!within(f.path, appDir))
    fail(name, `it ran an FFmpeg from outside the installed app: ${String(f.path)}`);
  else pass(name, `starts, and runs its own FFmpeg (${f.version}; streams with ${f.chosen ?? 'nothing'})`);
  if (f && !f.whisper?.passed) fail(name, f.whisper?.detail ?? 'no bundled captions engine startup result');
  else if (f?.whisper) pass(name, f.whisper.detail);
  // Route C (alpha.22): its Gujarati and Hindi recognition helper starts beside its own ONNX Runtime (no model).
  if (f && !f.indic?.passed)
    fail(name, f.indic?.detail ?? 'no bundled Gujarati and Hindi recognition startup result');
  else if (f?.indic) pass(name, f.indic.detail);
  // Book OCR (alpha.21): it reads with its own model (tessdata_best's Gujarati, its SHA-256), from inside the app.
  const o = f?.ocr;
  if (f && !o?.passed) fail(name, o?.detail ?? 'its self-test says nothing of book OCR');
  else if (o && !within(asarFile(o.model), appDir))
    fail(name, `it read words with a model from outside the installed app: ${String(o.model)}`);
  else if (o) pass(name, o.detail);
  // YouTube's two programs (Session 25c): its own yt-dlp and Deno run, and Deno is sandboxed.
  const y = f?.youtube;
  if (f && !y) fail(name, 'its self-test says nothing of yt-dlp and Deno');
  else if (y && !y.passed)
    fail(
      name,
      `its yt-dlp and Deno check failed: yt-dlp ${String(y.ytDlp.version)}, Deno ${String(y.deno.version)}, Deno as yt-dlp starts it: ${JSON.stringify(y.sandbox)}`,
    );
  else if (y && (!within(y.ytDlp.path, appDir) || !within(y.deno.path, appDir)))
    fail(name, `it ran a yt-dlp or Deno from outside the installed app: ${y.ytDlp.path}, ${y.deno.path}`);
  else if (y)
    pass(
      name,
      `runs its own yt-dlp (${y.ytDlp.version}) and Deno (${y.deno.version}); Deno, started as yt-dlp starts it, could not read a file, reach 127.0.0.1 or start a program`,
    );
  const watchdog = await selfTest('watchdog', command, args);
  const w = watchdog.result;
  const failed = (w?.checks ?? []).filter((c) => !c.ok);
  const said = failed.map((c) => `${c.name} (${c.detail})`).join('; ');
  if (!w)
    fail(name, `no watchdog self-test result (exit ${String(watchdog.code)})\n${watchdog.log.slice(-1500)}`);
  else if (emulated) {
    if (!STARTED.every((n) => w.checks.some((c) => c.name === n && c.ok)))
      fail(name, `it did not start and show the first slide on an output: ${said}`);
    else
      pass(
        name,
        `starts, opens an output and shows the first slide on it; the watchdog self-test: ${String(w.checks.length - failed.length)} of ${String(w.checks.length)} checks within its time limits${failed.length > 0 ? ` (not: ${said})` : ''}`,
      );
  } else if (!w.passed || watchdog.code !== 0) fail(name, `the watchdog self-test failed: ${said}`);
  else
    pass(
      name,
      `the watchdog self-test passed (${String(w.checks.length)} checks: an output, the sound, crashes)`,
    );
}

const MAC_ARCH = { arm64: 'arm64', x64: 'x86_64' };

/** The app's version and processor, and its FFmpeg's processor. */
function checkMacApp(name, app, arch) {
  const plist = join(app, 'Contents', 'Info.plist');
  const shown = run('plutil', ['-extract', 'CFBundleShortVersionString', 'raw', '-o', '-', plist]).out;
  if (!shown.startsWith(version.split('-')[0] ?? version)) {
    fail(name, `the app inside says version ${shown}, not ${version}`);
    return false;
  }
  const binary = join(app, 'Contents', 'MacOS', 'Drashti');
  const ffmpeg = join(app, 'Contents', 'Resources', 'ffmpeg', 'ffmpeg');
  const archs = run('lipo', ['-archs', binary]).out;
  const ffArchs = existsSync(ffmpeg) ? run('lipo', ['-archs', ffmpeg]).out : 'missing';
  if (archs !== MAC_ARCH[arch] || ffArchs !== MAC_ARCH[arch]) {
    fail(name, `built for ${archs} with an FFmpeg for ${ffArchs}, not ${MAC_ARCH[arch]}`);
    return false;
  }
  // Its own signature covers it all (a Developer ID's, Drashti's own certificate's since QA24-SIGN-1, or ad hoc
  // without a certificate): otherwise a downloaded copy is one macOS calls damaged, with no Open Anyway.
  const covered = run('codesign', ['--verify', '--deep', '--strict', app]);
  if (!covered.ok) {
    fail(
      name,
      `its signature does not cover it (macOS would call a download damaged): ${covered.out.slice(-300)}`,
    );
    return false;
  }
  const appSigning = run('codesign', ['-dvv', app]).out;
  const kind = /Authority=Developer ID Application/u.test(appSigning)
    ? 'a Developer ID'
    : signedBy(appSigning) === 'own'
      ? "Drashti's own certificate"
      : 'ad hoc';
  // YouTube's two programs (Session 25c): there, for this processor, and signed with the rest of the app
  // (the same Team ID, or none for ad hoc and Drashti's own certificate: Deno as it comes carries its maker's own).
  const team = (text) => /^TeamIdentifier=(.*)$/mu.exec(text)?.[1] ?? 'none';
  const resources = join(app, 'Contents', 'Resources');
  const ytDlp = join(resources, 'yt-dlp', 'yt-dlp_macos');
  const deno = join(resources, 'deno', 'deno');
  const ytArchs = existsSync(ytDlp) ? run('lipo', ['-archs', ytDlp]).out : 'missing';
  const denoArchs = existsSync(deno) ? run('lipo', ['-archs', deno]).out : 'missing';
  if (!ytArchs.split(' ').includes(MAC_ARCH[arch]) || denoArchs !== MAC_ARCH[arch]) {
    fail(name, `its yt-dlp is for ${ytArchs} and its Deno for ${denoArchs}, not ${MAC_ARCH[arch]}`);
    return false;
  }
  for (const [what, file] of [
    ['yt-dlp', ytDlp],
    ["yt-dlp's Python", join(resources, 'yt-dlp', '_internal', 'Python.framework')],
    ['Deno', deno],
  ]) {
    const verified = run('codesign', ['--verify', '--strict', file]);
    const signedBy = team(run('codesign', ['-dvv', file]).out);
    if (!verified.ok || signedBy !== team(appSigning)) {
      fail(
        name,
        `${what} is not signed with the rest of the app (its Team ID: ${signedBy}; the app's: ${team(appSigning)}): ${verified.out.slice(-300)}`,
      );
      return false;
    }
  }
  record(name, macAppIcon(app, ICONS));
  checkGuides(name, resources);
  pass(
    name,
    `holds Drashti ${shown} for ${archs}, with its FFmpeg for ${ffArchs}, yt-dlp for ${ytArchs} and Deno for ${denoArchs}, signed (${kind}) all through, yt-dlp and Deno with the rest`,
  );
  return true;
}

/** A check's answer, recorded. */
const record = (name, { ok, why }) => (ok ? pass(name, why) : fail(name, why));

/** Where a Windows shortcut leads and the icon it shows ("<file>,<index>"; no file: the target's own). */
function shortcut(lnk) {
  const said = run('powershell.exe', [
    '-NoProfile',
    '-Command',
    `$s = (New-Object -ComObject WScript.Shell).CreateShortcut('${lnk.replace(/'/gu, "''")}'); "$($s.TargetPath)|$($s.IconLocation)"`,
  ]).out;
  const [target = '', icon = ''] = said.split('|');
  return { target, iconFile: icon.replace(/,-?\d+$/u, '') };
}

async function checkDmg(f) {
  const dmg = join(out, f.name);
  console.log(`${f.name} (for ${f.for})`);
  if (!existsSync(dmg)) return fail(f.name, 'missing');
  const mount = mkdtempSync(join(tmpdir(), 'drashti-dmg-'));
  const apps = mkdtempSync(join(tmpdir(), 'drashti-apps-'));
  try {
    let attached = { ok: false, out: '' };
    for (let i = 0; i < 3 && !attached.ok; i++) {
      if (i > 0) spawnSync('sleep', ['5']);
      attached = run('hdiutil', [
        'attach',
        '-nobrowse',
        '-noautoopen',
        '-readonly',
        '-mountpoint',
        mount,
        dmg,
      ]);
    }
    if (!attached.ok) return fail(f.name, `the disk image did not open: ${attached.out.slice(-300)}`);
    const link = join(mount, 'Applications');
    const toApplications =
      existsSync(link) && lstatSync(link).isSymbolicLink() && readlinkSync(link) === '/Applications';
    if (!existsSync(join(mount, 'Drashti.app')) || !toApplications) {
      run('hdiutil', ['detach', mount, '-force']);
      return fail(f.name, 'it does not hold Drashti.app beside a link to Applications');
    }
    // The disk image's own icon in Finder, read before it closes.
    const volumeIcon = join(mount, '.VolumeIcon.icns');
    const volumeIconWas = existsSync(volumeIcon) ? readFileSync(volumeIcon) : null;
    // Dragged to Applications, as a person would (here, a folder of its own).
    const copied = run('ditto', [join(mount, 'Drashti.app'), join(apps, 'Drashti.app')]);
    const detached = run('hdiutil', ['detach', mount]).ok || run('hdiutil', ['detach', mount, '-force']).ok;
    if (!copied.ok) return fail(f.name, `Drashti.app could not be copied out: ${copied.out.slice(-300)}`);
    if (!detached) console.log('  (the disk image would not close; carrying on)');
    pass(f.name, 'opens, with Drashti.app beside a link to Applications, and copies out');
    if (!volumeIconWas) fail(f.name, 'the disk image has no icon of its own (.VolumeIcon.icns)');
    else if (!volumeIconWas.equals(ICONS.icns))
      fail(f.name, "the disk image's own icon is not build/icon.icns");
    else pass(f.name, "the disk image shows Drashti's icon (build/icon.icns) when it is opened");
    const app = join(apps, 'Drashti.app');
    if (!checkMacApp(f.name, app, f.arch)) return;
    const gatekeeper = run('spctl', ['--assess', '--type', 'execute', '-vv', app])
      .out.split('\n')
      .slice(0, 2)
      .join('; ');
    console.log(`  Gatekeeper says: ${gatekeeper || 'nothing'}`);
    const binary = join(app, 'Contents', 'MacOS', 'Drashti');
    if (f.arch === 'arm64' && process.arch !== 'arm64')
      return console.log('  not started: this Mac has an Intel processor');
    if (f.arch === 'x64' && process.arch === 'arm64') {
      if (!run('arch', ['-x86_64', '/usr/bin/true']).ok)
        return console.log('  not started: this Mac has no Rosetta to run Intel apps');
      await checkFuses(f.name, app);
      await notNode(`${f.name} (under Rosetta)`, 'arch', ['-x86_64', binary]);
      await starts(`${f.name} (under Rosetta)`, 'arch', ['-x86_64', binary], app, true);
    } else {
      await checkFuses(f.name, app);
      await notNode(f.name, binary, []);
      await starts(f.name, binary, [], app);
      await refusesChangedArchive(f.name, binary, [], join(app, 'Contents', 'Resources', 'app.asar'));
    }
  } finally {
    rmSync(apps, { recursive: true, force: true });
    rmSync(mount, { recursive: true, force: true });
  }
}

function checkZip(f) {
  const zip = join(out, f.name);
  console.log(`${f.name} (for ${f.for})`);
  if (!existsSync(zip)) return fail(f.name, 'missing');
  const into = mkdtempSync(join(tmpdir(), 'drashti-zip-'));
  try {
    const opened = run('ditto', ['-x', '-k', zip, into]);
    if (!opened.ok || !existsSync(join(into, 'Drashti.app')))
      return fail(f.name, `it does not open to Drashti.app: ${opened.out.slice(-300)}`);
    checkMacApp(f.name, join(into, 'Drashti.app'), f.arch);
  } finally {
    rmSync(into, { recursive: true, force: true });
  }
}

async function checkWindows(f) {
  const setup = join(out, f.name);
  console.log(`${f.name} (for ${f.for})`);
  if (!existsSync(setup)) return fail(f.name, 'missing');
  const local = process.env['LOCALAPPDATA'] ?? '';
  const installDir = join(local, 'Programs', 'Drashti');
  const exe = join(installDir, 'Drashti.exe');
  if (existsSync(exe))
    return fail(f.name, `Drashti is installed already at ${installDir}: not installing over it`);
  record(f.name, windowsProgramIcon(setup, 'the installer', ICONS));
  const installed = run(setup, ['/S'], { timeout: 600_000 });
  if (!installed.ok || !existsSync(exe))
    return fail(
      f.name,
      `the silent install did not put Drashti.exe in ${installDir} (exit ${String(installed.status)})`,
    );
  try {
    const shown = run('powershell.exe', [
      '-NoProfile',
      '-Command',
      `(Get-Item -LiteralPath '${exe.replace(/'/gu, "''")}').VersionInfo.ProductVersion`,
    ]).out;
    const menu = join(
      process.env['APPDATA'] ?? '',
      'Microsoft',
      'Windows',
      'Start Menu',
      'Programs',
      'Drashti.lnk',
    );
    if (!shown.startsWith(version.split('-')[0] ?? version))
      fail(f.name, `the installed Drashti.exe says version ${shown}, not ${version}`);
    else if (!existsSync(menu)) fail(f.name, 'no Drashti in the Start menu');
    else pass(f.name, `installs Drashti ${shown} into ${installDir}, with a Start menu entry`);
    record(f.name, windowsProgramIcon(exe, 'Drashti.exe', ICONS));
    record(f.name, windowsProgramIcon(join(installDir, 'Uninstall Drashti.exe'), 'its uninstaller', ICONS));
    const windowIcon = join(installDir, 'resources', 'icon.ico');
    if (!existsSync(windowIcon) || !readFileSync(windowIcon).equals(ICONS.ico))
      fail(f.name, `the icon its windows show (${windowIcon}) is not build/icon.ico`);
    else pass(f.name, "its windows show Drashti's icon (resources\\icon.ico: build/icon.ico)");
    checkGuides(f.name, join(installDir, 'resources'));
    const changedRuntime = Object.keys(whisperWindowsRuntime).filter(
      (dll) =>
        !sameBytes(
          join(installDir, 'resources', 'whisper', dll),
          join('vendor', 'whisper', 'win32-x64', dll),
        ),
    );
    if (changedRuntime.length > 0)
      fail(
        f.name,
        `the installed captions runtime differs from the staged Microsoft DLLs: ${changedRuntime.join(', ')}`,
      );
    else pass(f.name, 'installs the four Microsoft captions runtime DLLs with their original bytes');
    // Session 58 (X2b): the installed engine decodes a generated clip, its Visual C++ libraries its own folder's.
    await captionsDecode(f.name, installDir);
    if (existsSync(menu)) {
      const entry = shortcut(menu);
      const same = (a, b) => resolve(a).toLowerCase() === resolve(b).toLowerCase();
      if (!entry.target || !same(entry.target, exe))
        fail(f.name, `the Start menu entry opens ${entry.target || 'nothing'}`);
      else if (entry.iconFile && !same(entry.iconFile, exe))
        fail(f.name, `the Start menu entry shows the icon of ${entry.iconFile}, not Drashti.exe's`);
      else pass(f.name, 'the Start menu entry opens Drashti.exe and shows its icon');
    }
    await checkFuses(f.name, exe);
    await notNode(f.name, exe, []);
    await starts(f.name, exe, [], installDir);
    await refusesChangedArchive(f.name, exe, [], join(installDir, 'resources', 'app.asar'));
  } finally {
    // Uninstalled as a person would (Settings, Apps), silently; the uninstaller finishes on its own, after
    // run() returns. It removes Drashti.exe before the thousands of files of yt-dlp and Deno under
    // resources, so it is done only when those are gone too (dry run 38613284691 looked between the two).
    const uninstaller = join(installDir, 'Uninstall Drashti.exe');
    if (existsSync(uninstaller)) run(uninstaller, ['/S']);
    const tools = [
      join(installDir, 'resources', 'yt-dlp'),
      join(installDir, 'resources', 'deno'),
      join(installDir, 'resources', 'guides'),
    ];
    const left = () => existsSync(exe) || tools.some((t) => existsSync(t));
    const began = Date.now();
    for (let i = 0; i < 90 && left(); i++)
      spawnSync('powershell.exe', ['-NoProfile', '-Command', 'Start-Sleep 1']);
    const took = `${String(Math.round((Date.now() - began) / 1000))} s`;
    if (existsSync(exe)) fail(f.name, `the silent uninstall left Drashti.exe behind (after ${took})`);
    else if (tools.some((t) => existsSync(t)))
      fail(f.name, `the silent uninstall left yt-dlp, Deno or the guides behind (after ${took})`);
    else pass(f.name, `uninstalls silently (in ${took})`);
  }
}

console.log(`Installing Drashti ${version} as a person would, from ${out}\n`);
for (const f of mine) {
  if (f.kind === 'dmg') await checkDmg(f);
  else if (f.kind === 'zip') checkZip(f);
  else if (f.kind === 'nsis') await checkWindows(f);
  console.log('');
}
const failed = results.filter((r) => !r.ok);
console.log(
  failed.length === 0
    ? `Every installer for ${process.platform} installs, and the Drashti it installs starts.`
    : `${String(failed.length)} check(s) failed: ${failed.map((r) => r.name).join(', ')}`,
);
process.exit(failed.length === 0 && results.length > 0 ? 0 : 1);
