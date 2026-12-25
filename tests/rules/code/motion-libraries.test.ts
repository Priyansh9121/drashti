import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const approved = [
  ['motion', '15.0.2'],
  ['three', '0.187.0'],
] as const;
const root = new URL('../../../', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('package.json', root), 'utf8')) as {
  devDependencies: Record<string, string>;
};

describe('the owner-approved, offline animation libraries', () => {
  it.each(approved)('pins %s exactly to %s in the existing renderer dependency section', (name, version) => {
    expect(manifest.devDependencies[name]).toBe(version);
  });

  it.each(approved)('locks the same exact %s distribution', (name, version) => {
    const lock = readFileSync(new URL('pnpm-lock.yaml', root), 'utf8');
    expect(lock).toContain(`      ${name}:\n        specifier: ${version}\n        version: ${version}`);
    expect(lock).toContain(`${name}@${version}`);
  });

  it.each(approved)('ships the complete %s MIT notice with its version', (name, version) => {
    const file = new URL('LICENSES/animation/THIRD-PARTY-NOTICES.txt', root);
    expect(existsSync(file)).toBe(true);
    const notices = readFileSync(file, 'utf8');
    const section = notices.split(`## ${name}@${version}\n`)[1]?.split('\n## ')[0];
    expect(section).toContain('Permission is hereby granted');
    expect(section).toContain('THE SOFTWARE IS PROVIDED "AS IS"');
    expect(section).toContain('https://registry.npmjs.org/');
  });

  it('includes these local licence texts in the existing app resources', () => {
    const builder = readFileSync(new URL('electron-builder.yml', root), 'utf8');
    expect(builder).toContain('  - from: LICENSES\n    to: licenses');
  });

  it.each(['lottie-web', 'animejs'])('%s is gone: nothing in Drashti used it', (name) => {
    expect(manifest.devDependencies).not.toHaveProperty(name);
    expect(readFileSync(new URL('pnpm-lock.yaml', root), 'utf8')).not.toContain(`${name}@`);
    expect(readFileSync(new URL('LICENSES/animation/THIRD-PARTY-NOTICES.txt', root), 'utf8')).not.toContain(
      `## ${name}@`,
    );
  });
});
