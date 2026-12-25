import qrApproved from './qr-authorised-r11.fixture.json';
import stApproved from './st-authorised-r10.fixture.json';
import before from './core-basis-r7-before-consumer-bindings.json';
import type { DraftArrangement } from '../combinations/combination-manifest';
import type { CoreCombinationId } from '../colours/core-surface-basis';

// Independent approved producer inputs, not imports from the runtime policy being tested.
// JKL387a17a17:10 bindings +L White one-unit tint; MOPd4e6c2304:16 bindings +P Ash tint.
export const bindings: Partial<
  Record<DraftArrangement, Partial<Record<CoreCombinationId, Record<string, string>>>>
> = {
  'reading-desk': {
    black: { '--zone-desk-surface': '--zone-left-surface' },
    plum: { '--zone-desk-surface': '--zone-left-surface' },
    'rich-gold': { '--zone-desk-surface': '--zone-left-surface' },
  },
  'media-workbench': {
    black: { '--zone-middle-surface': '--zone-right-surface' },
    plum: { '--zone-middle-surface': '--zone-right-surface' },
    'rich-gold': { '--zone-middle-surface': '--zone-middle-card' },
  },
  'laptop-deck': {
    black: { '--zone-side-surface': '--zone-left-surface' },
    graphite: { '--zone-side-surface': '--zone-left-surface' },
    teal: { '--zone-right-surface': '--zone-middle-card' },
    'rich-gold': { '--zone-right-surface': '--zone-middle-card' },
  },
  'lyrics-desk': {
    black: { '--zone-middle-surface': '--zone-bar-surface' },
    plum: { '--zone-middle-surface': '--zone-bar-surface' },
    'rich-gold': { '--zone-middle-surface': '--zone-middle-card' },
  },
  'stage-cues': {
    black: { '--zone-right-surface': '--zone-bar-surface' },
    white: { '--zone-top-surface': '--zone-left-surface' },
    teal: { '--zone-right-surface': '--zone-middle-card' },
    plum: { '--zone-left-surface': '--zone-bar-surface' },
    'rich-gold': { '--zone-left-surface': '--zone-bar-surface' },
  },
  'room-to-read': {
    black: { '--zone-desk-surface': '--zone-left-selected', '--zone-top-surface': '--zone-left-surface' },
    teal: { '--zone-right-surface': '--zone-left-surface' },
    plum: { '--zone-desk-surface': '--zone-left-surface', '--zone-top-surface': '--zone-middle-surface' },
    'rich-gold': {
      '--zone-desk-surface': '--zone-middle-surface',
      '--zone-middle-surface': '--zone-right-surface',
      '--zone-right-surface': '--zone-left-surface',
    },
  },
};
export const affected = [
  'reading-desk',
  'media-workbench',
  'laptop-deck',
  'lyrics-desk',
  'stage-cues',
  'room-to-read',
] as const;
const jkl = new Set<string>(affected.slice(0, 3));
export const tints: Record<string, Record<string, Record<string, string>>> = {
  'laptop-deck': { white: { '--zone-side-surface': '#313433' } },
  'room-to-read': { ash: { '--zone-right-surface': '#1c2c1f' } },
};
export function baseline(arrangement: string, id: string) {
  const record = before.find((entry) => entry.layout === arrangement && entry.id === id);
  if (!record) throw new Error('The actual immutable r7 fixture must contain every200 reference.');
  const tokens: Record<string, string> = {};
  for (const [role, value] of Object.entries(record.tokens)) {
    if (typeof value !== 'string') throw new Error('Each captured baseline token must be a string.');
    tokens[role] = value;
  }
  return { ...record, tokens };
}
export function expected(arrangement: DraftArrangement, id: CoreCombinationId) {
  const qr = qrApproved.find((entry) => entry.layout === arrangement && entry.id === id);
  if (qr) {
    const tokens: Record<string, string> = {};
    for (const [role, value] of Object.entries(qr.tokens)) {
      if (typeof value !== 'string') throw new Error('Approved Q/R fixture values must be strings.');
      tokens[role] = value;
    }
    return { ...qr, tokens };
  }
  const st = stApproved.find((entry) => entry.layout === arrangement && entry.id === id);
  if (st) {
    const tokens: Record<string, string> = {};
    for (const [role, value] of Object.entries(st.tokens)) {
      if (typeof value !== 'string') throw new Error('Approved S/T fixture values must be strings.');
      tokens[role] = value;
    }
    return { ...st, tokens };
  }
  const old = baseline(arrangement, id);
  const original: Readonly<Record<string, string>> = old.tokens;
  const tokens: Record<string, string> = { ...original };
  const changes = { ...bindings[arrangement]?.[id], ...tints[arrangement]?.[id] };
  if (jkl.has(arrangement))
    for (const target of Object.keys(changes)) {
      const value = original[target];
      if (!value) throw new Error('Each preservation has an original same-zone surface.');
      tokens[target.replace(/surface$/u, 'line')] = value;
    }
  for (const [target, source] of Object.entries(bindings[arrangement]?.[id] ?? {})) {
    const donor = original[source];
    if (!donor) throw new Error('Each authorised donor must exist before any bindings.');
    tokens[target] = donor;
  }
  Object.assign(tokens, tints[arrangement]?.[id]);
  const approvedRows: Readonly<Partial<Record<CoreCombinationId, string>>> = {
    black: '#ff7f79',
    white: '#cf242e',
    teal: '#fd7671',
    plum: '#ff706c',
    'rich-gold': '#fd7671',
  };
  const row = arrangement === 'stage-cues' ? approvedRows[id] : undefined;
  if (row !== undefined) tokens['--zone-middle-live-row'] = row;
  return { ...old, tokens, missingRoles: old.missingRoles.filter((role) => !Object.hasOwn(tokens, role)) };
}
