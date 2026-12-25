import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const text = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

describe('alpha.30 separates CaptionAI from the show application', () => {
  it('does not launch speech, translation or OCR from Main', () => {
    const main = text('src/main/index.ts');
    expect(main.includes('new CaptionsService(')).toBe(false);
    expect(main.includes('new TranslationEngine(')).toBe(false);
    expect(main.includes('registerReadWordsIpc({')).toBe(false);
  });

  it('keeps video caption file handling and handwritten translations', () => {
    expect(text('src/main/index.ts')).toContain('registerVideoCaptionIpc({');
    expect(text('src/main/db/library/translation-review.ts').includes('translation')).toBe(true);
  });

  it('does not bundle the OCR worker or tesseract', () => {
    expect(text('electron.vite.config.ts')).not.toContain("resolve('src/main/ocr/ocr-worker.ts')");
    const pkg = JSON.parse(text('package.json')) as { devDependencies: Record<string, string> };
    expect(pkg.devDependencies).not.toHaveProperty('tesseract.js');
    expect(pkg.devDependencies).not.toHaveProperty('tesseract.js-core');
  });
});
