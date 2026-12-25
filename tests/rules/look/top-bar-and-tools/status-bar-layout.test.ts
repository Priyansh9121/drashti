import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Layout contracts checked without starting the app. Windows exercises the actual glyphs and controls.
// The status bar went in alpha.28.1 (the owner: "also remove this line from bottom"; the file keeps its name): what it
// held is checked in its home. What is muted is a status card with the notices (sound/SoundLevels.tsx); the calendar
// a 24 px button last of the left column's space buttons (operator/notices/StatusBar.tsx, operator/layout/LibrarySheet.tsx).
const renderer = join(__dirname, '../../../../src/renderer/src');
const read = (path: string) => readFileSync(join(renderer, path), 'utf8');
const between = (text: string, from: string, to: string) => {
  const start = text.indexOf(from);
  const end = text.indexOf(to, start);
  expect(start, from).toBeGreaterThanOrEqual(0);
  expect(end, to).toBeGreaterThan(start);
  return text.slice(start, end);
};
const statusBar = read('operator/notices/StatusBar.tsx');
const today = between(statusBar, 'export function TodayCalendar', 'function NodeWarnings');

describe('what was the one-row status budget', () => {
  it('shows the full two-kind silence notice whole, in its 12 px type, in a card of its own', () => {
    const muted = between(
      read('sound/SoundLevels.tsx'),
      'export function MutedStatus',
      'export function SoundStatus',
    );
    // All its words readable (they had to fit the bar's 28 px row in two lines): a card that wraps, never cut.
    expect(muted).toContain('data-notice-card=""');
    expect(muted).toContain('text-xs');
    expect(muted).not.toMatch(/\b(truncate|whitespace-nowrap|overflow-hidden|line-clamp-\d)\b/u);
    expect(muted).not.toMatch(/\btext-(\[|2xs|3xs)/u);
    expect(muted).toContain('role="status"');
    // The card comes with the notices, in their place at the LIVE column's foot.
    const cards = between(statusBar, 'function StatusCards', 'function StatusCard(');
    expect(cards).toContain('<MutedStatus />');
  });

  it('keeps the status cards at the notices’ end, the end the place keeps in sight, as the bar was always in sight', () => {
    // The place scrolls from its end (LiveColumn.tsx, flex-col-reverse): the cards after the passing notices and the
    // imports' lines, so a long notice (a backup's folder) never scrolls a warning's OK out of sight (scheduled-backups
    // :210, 1024 × 645), and the cards stay where they are as a notice comes over them.
    const area = between(statusBar, 'export function NoticeArea', 'function NoticeCard(');
    const notice = area.indexOf('<NoticeCard key={notice}');
    const imports = area.indexOf('data-testid="import-notice-stack"');
    const statusCards = area.indexOf('<StatusCards ');
    expect(notice).toBeGreaterThan(0);
    expect(imports).toBeGreaterThan(0);
    expect(statusCards, 'the status cards after the notice').toBeGreaterThan(notice);
    expect(statusCards, 'the status cards after the imports’ lines').toBeGreaterThan(imports);
    const live = read('operator/live/LiveColumn.tsx');
    expect(live).toMatch(
      /className="flex shrink-0 flex-col-reverse overflow-x-hidden overflow-y-auto"\s+data-testid="notice-place"/u,
    );
  });

  it('reserves the calendar’s 24 px room before a date exists, at the end of Pro Mode’s space buttons and in Simple Mode’s top bar, at every width', () => {
    // Its room held where it comes, so nothing beside it moves when it does.
    expect(today).toMatch(
      /if \(!day && label === undefined\)\s*return <span aria-hidden="true" className="h-6 w-6 shrink-0" data-testid="today-calendar-room" \/>;/u,
    );
    expect(today).not.toMatch(/max-\[1536px\]|min-\[1536px\]/u);
    const sheet = read('operator/layout/LibrarySheet.tsx');
    const space = between(sheet, 'export function SpaceButtons', '\n}\n');
    expect(space).toMatch(
      /\{flow && <SabhaFlowButton \/>\}[\s\S]*\{calendar && \(\s*<span className="ml-auto flex">\s*<TodayCalendar \/>\s*<\/span>\s*\)\}\s*<\/div>/u,
    );
    expect(space).toContain('calendar = true,');
    // And in the heading of each of Pro Mode's spaces that hides the buttons while open: the library's and the Sabha
    // flow's.
    expect(between(sheet, 'id="library-sheet-title"', 'data-testid="library-close"')).toContain(
      '<TodayCalendar />',
    );
    expect(read('sabha-flow/SabhaFlowPanel.tsx')).toMatch(
      /\{help\.button\}[\s\S]{0,300}\{setup && <TodayCalendar \/>\}/u,
    );
    // Simple Mode: always in its top bar, after the screens' count; never in its Sabha flow's row or heading too.
    const simple = read('simple/SimpleApp.tsx');
    expect(simple).toMatch(/<ScreensSummary onOpen=\{openDashboard\} \/>[\s\S]{0,400}<TodayCalendar \/>/u);
    expect(simple).toContain('<SpaceButtons library={false} flow calendar={false} />');
  });

  it('is the 24 px calendar at every width, its words its name and tooltip', () => {
    expect(today).toContain("'inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-sm'");
    expect(today).toContain('aria-label={words}');
    expect(today).toContain('<span className="sr-only">{words}</span>');
    // Its words in the window's own tooltip since the alpha.28 UI pass (P1: audit topbar S3), the system's before.
    expect(today).toContain("content={`${words}${onOpen ? ' · The calendar' : ''}`}");
    expect(today).not.toContain('title=');
    // No words drawn beside its icon (the bar's from 1536 px wide), so its box never changes with them.
    expect(today).not.toContain('truncate');
  });
});
