import { expect, type ElectronApplication, type Page } from '@playwright/test';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { launchApp, operatorPage } from '../../helpers/helpers';

/* What the a31-hard-upgrade specs share: which builds, starting one or another on a folder, and what is kept. */

export const NEW = process.env['DRASHTI_E2E_APP_DIR'] ?? '.';
export const OLD = new Map(
  (process.env['A31_OLD_APPS'] ?? '')
    .split(',')
    .filter(Boolean)
    .map((pair) => pair.split('=') as [string, string]),
);
const SHOTS = process.env['A31_SHOTS'];

/** This Mac runs many things beside: a start takes long, and nothing here is about how long. */
const SLOW = 120_000;

/** An operator window that listens, in any release (its version was once in the status bar, and is hidden now). */
async function windowReady(win: Page): Promise<void> {
  await expect(win.getByTestId('app-info').first()).toContainText(/Electron \d/u, { timeout: SLOW });
}

/** A hall screen that can show words. */
export async function hallReady(hall: Page): Promise<void> {
  await expect(hall.getByTestId('output-root')).toHaveAttribute('data-fonts', 'ready', { timeout: SLOW });
}

/** Start one build or another on a data folder (launchApp takes the build from the environment). */
export async function start(
  dir: string,
  userData?: string,
  env: Record<string, string> = {},
): Promise<{ app: ElectronApplication; win: Page; userData: string }> {
  process.env['DRASHTI_E2E_APP_DIR'] = dir;
  try {
    const { app, userData: at } = await launchApp(env, userData);
    const win = await operatorPage(app);
    await windowReady(win);
    return { app, win, userData: at };
  } finally {
    process.env['DRASHTI_E2E_APP_DIR'] = NEW;
  }
}

/** A picture and what was read, for the person who looks at the run (A31_SHOTS). */
export async function keep(page: Page | null, name: string, text?: unknown): Promise<void> {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  if (page) await page.screenshot({ path: join(SHOTS, `${name}.png`) }).catch(() => undefined);
  if (text !== undefined) writeFileSync(join(SHOTS, `${name}.json`), JSON.stringify(text, null, 1));
}

/** The errors and warnings a Drashti wrote in its log. */
export function troubles(userData: string): string[] {
  const dir = join(userData, 'logs');
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith('.log'))
    .flatMap((f) => readFileSync(join(dir, f), 'utf8').split('\n'))
    .filter((l) => /\b(error|warn)\b/iu.test(l));
}

/** What one release reads otherwise than another: each said, by its path. */
export function differences(before: Record<string, unknown>, after: Record<string, unknown>): string[] {
  const out: string[] = [];
  const walk = (path: string, a: unknown, b: unknown) => {
    if (JSON.stringify(a) === JSON.stringify(b)) return;
    if (a !== null && b !== null && typeof a === 'object' && typeof b === 'object') {
      const x = a as Record<string, unknown>;
      const y = b as Record<string, unknown>;
      for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) walk(`${path}.${k}`, x[k], y[k]);
      return;
    }
    // JSON writes nothing for what is not there.
    const written = (v: unknown): string | undefined => JSON.stringify(v);
    const say = (v: unknown) => written(v)?.slice(0, 140) ?? 'none';
    out.push(`${path}: ${say(a)} -> ${say(b)}`);
  };
  for (const k of Object.keys(before)) walk(k, before[k], after[k]);
  return out;
}
