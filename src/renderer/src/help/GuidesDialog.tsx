import { useEffect, useMemo, useRef } from 'react';
import { GUIDE_ANSWERS, searchAnswers } from '../../../shared/help/guide-answers';
import { type GuideId, searchGuides } from '../../../shared/help/guides';
import { parseMarkdown } from '../../../shared/words/markdown';
import { useMode } from '../operator/top-bar/mode-store';
import { cx } from '../ui/drawing/cx';
import { Dialog } from '../ui/dialogs/Dialog';
import { TextInput } from '../ui/panels/Field';
import { Loading } from '../ui/panels/States';
import { TabPanel, Tabs } from '../ui/panels/Tabs';
import { whenFree } from '../ui/panels/when-free';
import { Found, snippet } from './Found';
import { GuideText } from './GuideText';
import { closeGuides, guideIndex, readGuides, useGuides } from './guides-store';

/*
 * The guides inside Drashti (Sessions 31–36): Help › Guides…, in Pro Mode and Simple Mode (which is given
 * the operator's and the presenter's guides only). The guides are read from the files that came with this
 * Drashti, through the bridge, and drawn by Drashti's own Markdown reader: nothing is fetched, and nothing
 * in a guide can open anything. A search finds the passages holding every word typed, by section, after
 * up to three curated answers ("When …, what do I do?", in the guide's own words: shared/help/guide-answers.ts);
 * a result opens its guide there, marked. It is a dialog like the keys sheet: Esc closes it, and the show's
 * keys wait while it is open.
 */

export function GuidesDialog() {
  const open = useGuides((s) => s.open);
  return open ? <GuidesWindow /> : null;
}

function GuidesWindow() {
  const guide = useGuides((s) => s.guide);
  const passage = useGuides((s) => s.passage);
  const query = useGuides((s) => s.query);
  const mode = useMode((s) => s.mode);
  const list = useGuides((s) => (s.list?.mode === mode ? s.list.guides : null));
  const texts = useGuides((s) => s.texts);
  const content = useRef<HTMLDivElement>(null);
  useEffect(() => {
    void readGuides();
  }, [mode]);
  // The guide shown: the one asked for, if this mode may read it; else the first.
  const shown: GuideId = list?.some((g) => g.id === guide) ? guide : (list?.[0]?.id ?? guide);
  const doc = list ? texts[shown] : undefined;
  const text = doc?.ok ? doc.text : null;
  const blocks = useMemo(() => parseMarkdown(text ?? ''), [text]);
  const tabOf = (id: GuideId) => list?.find((g) => g.id === id)?.tab ?? id;
  // The search's words of every guide, each as the window is free.
  const readable = useMemo(
    () =>
      (list ?? []).flatMap(({ id }) => {
        const read = texts[id];
        return read?.ok ? [() => guideIndex(id, read.text)] : [];
      }),
    [list, texts],
  );
  useEffect(() => {
    const waiting = readable.map((index) => whenFree(index));
    return () => {
      for (const forget of waiting) forget();
    };
  }, [readable]);
  const indexed = useMemo(() => (query === '' ? [] : readable.map((index) => index())), [readable, query]);
  const results = useMemo(() => searchGuides(indexed, query), [indexed, query]);
  const answers = useMemo(() => searchAnswers(GUIDE_ANSWERS, indexed, query).slice(0, 3), [indexed, query]);
  const sections = blocks.flatMap((b) => (b.kind === 'heading' && b.level === 2 ? [b] : []));
  // The passage asked for (a result, an answer, a section) brought into view.
  useEffect(() => {
    if (passage === null || text === null || query !== '') return;
    content.current
      ?.querySelector(`[data-passage="${String(passage)}"]`)
      ?.scrollIntoView({ block: 'center' });
  }, [passage, text, query]);
  const go = (id: GuideId, at: number | null) => {
    useGuides.setState({ guide: id, passage: at, query: '' });
  };

  return (
    <Dialog
      title="Guides"
      subtitle="As they came with this Drashti: nothing is fetched from the internet."
      size="xl"
      onClose={closeGuides}
      closeLabel="Close the guides"
      testId="guides"
      className="h-[min(48rem,100%)]"
      // No padding of its own, its toolbar edge to edge (alpha.27, ui-dialogs11): marked ! to win, as px-5 and py-4 come
      // later in the sheet than p-0 and won until then (everything in it 20 px in from the title).
      bodyClassName="flex min-h-0 flex-col gap-3 p-0!"
    >
      <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-line px-5 py-3">
        <TextInput
          type="search"
          aria-label="Search the guides"
          placeholder="Search the guides"
          value={query}
          onChange={(e) => {
            useGuides.setState({ query: e.target.value });
          }}
          className="w-64"
        />
        {list && list.length > 0 && (
          <Tabs
            group="guides"
            label="The guides"
            items={list.map((g) => ({ id: g.id, label: g.tab }))}
            value={shown}
            onChange={(id) => {
              go(id, null);
            }}
          />
        )}
      </div>
      <div className="flex min-h-0 flex-1 low:block">
        {query === '' && sections.length > 0 && (
          // 4 px above the first section: its focus ring whole, where the scroller cut its top (alpha.27, ui-dialogs11).
          <nav
            aria-label="Sections"
            className="w-56 shrink-0 overflow-y-auto border-r border-line px-3 pt-1 pb-3 low:max-h-24 low:w-auto low:border-r-0 low:border-b"
          >
            <ul className="space-y-0.5 text-sm" data-follow="">
              {sections.map((h) => (
                <li key={h.pid}>
                  <button
                    type="button"
                    data-help-text-link=""
                    aria-current={h.pid === passage ? 'true' : undefined}
                    onClick={() => {
                      go(shown, h.pid);
                    }}
                    className={cx(
                      'w-full rounded-md px-2 py-1 text-left hover:bg-panel-2 hover:text-fg',
                      h.pid === passage ? 'bg-panel-2 font-semibold text-fg' : 'text-muted',
                    )}
                  >
                    <span data-help-link-words="">
                      {h.children.map((c) => (c.kind === 'text' ? c.text : '')).join('')}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </nav>
        )}
        {/* Tab shows where the keyboard is here too, inside its edge (alpha.27, ui-dialogs11): until then nothing. */}
        <div
          ref={content}
          tabIndex={0}
          role="region"
          aria-label={query === '' ? `The ${tabOf(shown)} guide` : 'What the search found'}
          className="min-w-0 flex-1 overflow-y-auto px-5 pb-6 focus-visible:-outline-offset-2 low:overflow-visible"
        >
          {query !== '' && (
            <div data-testid="guide-results" className="space-y-4">
              {answers.length > 0 && (
                <section aria-label="Answers">
                  <h3 className="mb-1 text-sm font-semibold text-muted">Answers</h3>
                  <ul className="space-y-1">
                    {answers.map(({ answer, passage: p }) => (
                      <li key={answer.question}>
                        <button
                          type="button"
                          data-testid="guide-answer"
                          onClick={() => {
                            go(answer.doc, p.id);
                          }}
                          className="w-full rounded-md border border-line-strong bg-panel-2 px-3 py-2 text-left text-sm hover:border-muted"
                        >
                          <span className="block font-semibold text-fg">{answer.question}</span>
                          <span className="block text-xs text-muted">
                            {tabOf(answer.doc)} · {p.section}
                          </span>
                          {snippet(p.text)}
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {results.length === 0 && answers.length === 0 && (
                <p className="text-muted">
                  Nothing in the guides holds every word of “{query}”. Try fewer words, or another word for
                  it.
                </p>
              )}
              <Found
                key={query}
                parts={results.map((r) => ({
                  where: `${tabOf(r.guide)} · ${r.section}`,
                  hits: r.hits,
                  onChoose: (at) => {
                    go(r.guide, at);
                  },
                }))}
                testId="guide-hit"
              />
            </div>
          )}
          {/* Kept while a search shows (hidden), so the chosen tab always names a panel that is there. */}
          <TabPanel group="guides" id={shown} className={cx('max-w-[46rem]', query !== '' && 'hidden')}>
            {doc === undefined ? (
              <Loading label="Opening the guide…" />
            ) : doc.ok ? (
              <GuideText of={shown} blocks={blocks} current={passage} sizes={doc.sizes} />
            ) : (
              <p role="alert">{doc.message}</p>
            )}
          </TabPanel>
        </div>
      </div>
    </Dialog>
  );
}
