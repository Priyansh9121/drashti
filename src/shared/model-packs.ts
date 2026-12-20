/** The languages a pack's models hear or translate between. */
export const PACK_LANGUAGES = ['gu', 'hi', 'en'] as const;
export type PackLanguage = (typeof PACK_LANGUAGES)[number];

export const LANGUAGE_NAMES: Readonly<Record<PackLanguage, string>> = {
  gu: 'Gujarati',
  hi: 'Hindi',
  en: 'English',
};

export type CaptionPurpose = `captions-${PackLanguage}`;
export type TranslationPurpose = `translation-${PackLanguage}-${PackLanguage}`;
/** What a model is for: captions of one language, or translation from one language into another. */
export type ModelPurpose = CaptionPurpose | TranslationPurpose;
/** A file that is a licence's own text (kept, and shown in the dialog). */
export const LICENCE_PURPOSE = 'licence';
export type FilePurpose = ModelPurpose | typeof LICENCE_PURPOSE;

export const MODEL_PURPOSES: readonly ModelPurpose[] = [
  ...PACK_LANGUAGES.map((l): ModelPurpose => `captions-${l}`),
  ...PACK_LANGUAGES.flatMap((from) =>
    PACK_LANGUAGES.filter((to) => to !== from).map((to): ModelPurpose => `translation-${from}-${to}`),
  ),
];

export const isModelPurpose = (value: unknown): value is ModelPurpose =>
  typeof value === 'string' && (MODEL_PURPOSES as readonly string[]).includes(value);

/** A purpose in words: "Captions in Gujarati", "Translation from English into Hindi". */
export function purposeWords(purpose: ModelPurpose): string {
  const [kind, a, b] = purpose.split('-') as [string, PackLanguage, PackLanguage | undefined];
  return kind === 'captions'
    ? `Captions in ${LANGUAGE_NAMES[a]}`
    : `Translation from ${LANGUAGE_NAMES[a]} into ${LANGUAGE_NAMES[b ?? a]}`;
}

/**
 * The licences a pack's files may carry (SPDX names): free and open ones only (the owner's rule: nothing paid, free
 * and open-licensed only). A file under any other licence, or none, refuses the pack.
 */
export const OPEN_LICENCES = [
  'MIT',
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'ISC',
  'CC0-1.0',
  'CC-BY-4.0',
] as const;
export type OpenLicence = (typeof OPEN_LICENCES)[number];

/**
 * A file's name in the pack: folders by "/", each part letters, digits, ".", "_" or "-" and starting with a letter, a
 * digit or "_" (so never "." or "..", a hidden file, a drive or a path from the top of a disk).
 */
/**
 * A part Windows would not keep as named (alpha.23, the review): a device name (CON, PRN, AUX, NUL, COM0-9, LPT0-9),
 * in any case and with any ending, or a name ending in a dot, which Windows drops.
 */

/** One model of an installed pack, as the dialog shows it. */
export interface PackModelView {
  id: string;
  purposes: ModelPurpose[];
  format: string;
  licences: string[];
  /** Who made it and where it is from, as the pack credits it. */
  attributions: string[];
  bytes: number;
}

/** One installed pack, as the dialog shows it. */
export interface InstalledPackView {
  id: string;
  name: string;
  release: string;
  /** When it was imported (this computer's clock, ms). */
  importedAt: number;
  bytes: number;
  models: PackModelView[];
  /** Its licences' own texts: each file's name in the pack and the licence it is. */
  licences: { file: string; licence: string }[];
  /** Live captions or translation are using it now (it is removed once they stop). */
  inUse: boolean;
  /** What is wrong with it on this computer (a file gone or changed since it was checked), or null. */
  problem: string | null;
}

export type PackImportProgress =
  { phase: 'idle' } | { phase: 'importing'; name: string | null; done: number; total: number };

/** How the packs stand on this computer: what the dialog shows. */
export interface ModelPacksStatus {
  packs: InstalledPackView[];
  importing: PackImportProgress;
  /** The data folder's list of packs could not be read (it was set aside): say so, and how to put it right. */
  problem: string | null;
}

export type PackImportResult =
  | { ok: true; pack: InstalledPackView; status: ModelPacksStatus }
  | { ok: false; message: string; cancelled?: boolean; status: ModelPacksStatus };

export type PackRemoveResult = { ok: true; status: ModelPacksStatus } | { ok: false; message: string };

export type PackLicenceResult = { ok: true; text: string } | { ok: false; message: string };
