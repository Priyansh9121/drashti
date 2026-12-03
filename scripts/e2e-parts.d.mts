export const PARTS: number;
export const MAC_PARTS: number;
export function partsHere(env?: Record<string, string | undefined>): number;
export function testsOf(listing: unknown): string[];
export function partsCover(whole: string[], parts: string[][]): { ok: boolean; lines: string[] };
