import { LiquidHeart30 } from '../../ui/drawing/LiquidHeart';
import { memo, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  findTemplates,
  TEMPLATE_QUICK_WORDS,
} from '../../../../shared/lower-thirds/templates/lower-third-search';
import { kindOfStyle, LOWER_THIRD_KINDS } from '../../../../shared/lower-thirds/templates/lower-third-kinds';
import {
  RECOMMENDED_LOWER_THIRD_TEMPLATES,
  LOWER_THIRD_TEMPLATES as SAVED_TEMPLATE_ORDER,
  type LowerThirdTemplate,
} from '../../../../shared/lower-thirds/templates/lower-third-templates';
import { Button, IconButton } from '../../ui/buttons/Button';
import { Dialog } from '../../ui/dialogs/Dialog';
import { burst31 } from '../../motion/showpieces/burst';
import { Play, Heart } from '../../ui/drawing/icons';
import { SectionTitle } from '../../ui/panels/SectionTitle';
import { usePageReducedMotion } from '../../render/slide/page-reduced-motion';
import { watching31 } from '../../ui/lists/in-sight';
import { motionOff } from '../../ui/movement/motion';
import { FindBox } from './FindBox';
import { TILE_BACKDROP } from './backdrop';
import { StudioPreview } from './StudioPreview';

/** The templates under one heading: a kind's, or the older designs'. Favourites and Recently used have none. */
interface Shelf {
  name?: string;
  line?: string;
  templates: readonly LowerThirdTemplate[];
}
const TEMPLATE_BY_ID = new Map(SAVED_TEMPLATE_ORDER.map((template) => [template.id, template]));
const templatesById = (ids: readonly string[]) =>
  ids.flatMap((id) => {
    const template = TEMPLATE_BY_ID.get(id);
    return template ? [template] : [];
  });
const KIND_SHELVES = LOWER_THIRD_KINDS.map((kind) => ({ ...kind, templates: templatesById(kind.designs) }));
const olderOf = (templates: readonly LowerThirdTemplate[]): Shelf => ({
  name: 'Older designs',
  line: 'From earlier versions. On the screens they just fade in and out.',
  templates: templates.filter((t) => !kindOfStyle(t.input.look.style)),
});
const ALL_SHELVES: readonly Shelf[] = [...KIND_SHELVES, olderOf(SAVED_TEMPLATE_ORDER)];
/** Every template, as All templates shows them: by kind, then the older ones. */
const LOWER_THIRD_TEMPLATES = ALL_SHELVES.flatMap((shelf) => shelf.templates);

/** The one it opens at stands first, and the longest list last (alpha.31, winlook: it stood eighth of eleven). */
const COLLECTIONS = [
  { id: 'best', name: 'Recommended' },
  { id: 'favourites', name: 'Favourites' },
  { id: 'recent', name: 'Recently used' },
  ...LOWER_THIRD_KINDS,
  { id: 'older', name: 'Older designs' },
  { id: 'all', name: 'All templates' },
] as const;
type Collection = (typeof COLLECTIONS)[number]['id'];

/*
 * Its four tags in words, for the tile's description (Session 58: the gallery's filters are words its one search box
 * understands now, lower-third-search.ts).
 */
const TAGS = {
  kind: { slide: 'Slide', wipe: 'Wipe', reveal: 'Reveal', pop: 'Pop', letters: 'Letters' },
  feel: { quick: 'Quick', elegant: 'Elegant', bold: 'Bold', calm: 'Calm' },
  speed: { quick: 'Quick', steady: 'Steady', slow: 'Slow' },
} as const satisfies {
  [K in 'kind' | 'feel' | 'speed']: Record<LowerThirdTemplate[K], string>;
};
const DIRECTIONS: Record<LowerThirdTemplate['direction'], string> = {
  left: 'From the left',
  right: 'From the right',
  up: 'From below',
  down: 'From above',
  centre: 'In the centre',
};

/** Under the templates' box: each quick word only if it finds a template. */
const QUICK_WORDS = TEMPLATE_QUICK_WORDS.filter(
  (q) => findTemplates(LOWER_THIRD_TEMPLATES, q.word).length > 0,
);

function shelvesOf(
  collection: Collection,
  favourites: readonly string[],
  recent: readonly string[],
): readonly Shelf[] {
  switch (collection) {
    case 'best':
      return [...KIND_SHELVES, olderOf(RECOMMENDED_LOWER_THIRD_TEMPLATES)];
    case 'all':
      return ALL_SHELVES;
    case 'older':
      return ALL_SHELVES.slice(-1);
    case 'favourites':
      return [{ templates: LOWER_THIRD_TEMPLATES.filter((t) => favourites.includes(t.id)) }];
    case 'recent':
      return [{ templates: templatesById(recent) }];
    default:
      return KIND_SHELVES.filter((kind) => kind.id === collection);
  }
}

/** One watcher for every template's picture. */
const watching = watching31(null);

/**
 * A template in the gallery. Hovered or focused, it plays once; under Reduce motion (the lead, 10 Dec 2026) it stays
 * on its settled frame, and its small Play preview button plays it on demand.
 */
export const TemplateTile = memo(function TemplateTile({
  template,
  active,
  favourite,
  reduce,
  onPlay,
  onStop,
  onChoose,
  onFavourite,
}: {
  template: LowerThirdTemplate;
  active: boolean;
  favourite: boolean;
  /** Reduce motion (the system's, or Motion: Off): a hover shows its settled frame. */
  reduce: boolean;
  onPlay: (id: string) => void;
  onStop: (id: string) => void;
  /** Chosen, and where its picture stood. */
  onChoose: (template: LowerThirdTemplate, card: DOMRect) => void;
  onFavourite: (id: string) => void;
}) {
  const { id, name, direction, kind, feel, speed, tier } = template;
  const ofKind = kindOfStyle(template.input.look.style);
  const description = [
    ...(ofKind ? [ofKind.name] : []),
    TAGS.kind[kind],
    DIRECTIONS[direction],
    TAGS.feel[feel] + ' feel',
    TAGS.speed[speed] + ' speed',
  ].join('. ');
  const tileId = useId();
  const tile = useRef<HTMLLIElement>(null);
  const [visible, setVisible] = useState(() => typeof IntersectionObserver === 'undefined');
  /** How often Play preview was pressed: each press plays it from its start, the pointer never away or not (alpha.31). */
  const [presses, setPresses] = useState(0);
  useEffect(() => {
    if (!tile.current || typeof IntersectionObserver === 'undefined') return;
    return watching(tile.current, (onScreen) => {
      setVisible(onScreen);
      if (!onScreen && active) onStop(id);
    });
  }, [id, active, onStop]);
  return (
    // The tile is the card: its picture (the button that chooses it), then its name with Favourite beside it, so the
    // star never lies over the picture's button (alpha.21's fit pass). The name is the button's label: it names the
    // button and choosing it by its name chooses the template too.
    <li
      ref={tile}
      data-console-pointer-light=""
      data-tilt="button"
      className="flex min-w-0 flex-col rounded-lg border border-field bg-panel-2 hover:border-accent"
      onPointerEnter={(event) => {
        if (event.pointerType !== 'touch' && !reduce) onPlay(id);
      }}
      onPointerLeave={() => {
        onStop(id);
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) onStop(id);
      }}
    >
      <button
        id={tileId}
        type="button"
        className="block w-full overflow-hidden rounded-t-[calc(var(--radius-lg)-1px)] text-left"
        aria-labelledby={`${tileId}-name`}
        data-testid="studio-template"
        data-template={id}
        data-style={template.input.look.style ?? 'box'}
        data-direction={direction}
        data-kind={kind}
        data-feel={feel}
        data-tier={tier}
        data-speed={speed}
        aria-description={description}
        onFocus={(event) => {
          if (!reduce && event.currentTarget.matches(':focus-visible')) onPlay(id);
        }}
        onClick={(event) => {
          onChoose(template, event.currentTarget.getBoundingClientRect());
        }}
      >
        {/* Its picture never takes the pointer: pressed and let go on, the tile's button is what is pressed, so a
            click is never lost when the picture is made anew under the pointer (its preview starting or stopping
            as the pointer comes or goes, between the press and the letting go on a slow computer: rc1's Windows
            CI run, where the picker stayed open). */}
        {visible ? (
          <StudioPreview
            key={active ? 'play' : 'still'}
            input={template.input}
            play={presses}
            backdrop={TILE_BACKDROP}
            thumbnail={active ? 'play' : 'still'}
            className="pointer-events-none"
          />
        ) : (
          <div className="aspect-video w-full bg-panel-2" aria-hidden="true" />
        )}
      </button>
      <div className="flex min-w-0 items-center gap-1 py-1 pr-1 pl-3">
        <label
          id={`${tileId}-name`}
          htmlFor={tileId}
          title={name}
          className="min-w-0 flex-1 cursor-pointer truncate py-1 text-sm font-medium"
        >
          {name}
        </label>
        {reduce && (
          <IconButton
            icon={Play}
            label={'Play preview of ' + name}
            variant="secondary"
            size="sm"
            tooltipSide="bottom"
            className="shrink-0"
            onClick={() => {
              setPresses((n) => n + 1);
              onPlay(id);
            }}
          />
        )}
        <IconButton
          icon={Heart}
          data-tilt-still=""
          iconContent={<LiquidHeart30 checked={favourite} size={16} />}
          label={'Favourite ' + name}
          aria-pressed={favourite}
          variant={favourite ? 'strong' : 'secondary'}
          size="sm"
          tooltipSide="bottom"
          className="shrink-0"
          onClick={(e) => {
            if (!favourite) burst31('sparks', e.currentTarget.querySelector('svg'));
            onFavourite(id);
          }}
        />
      </div>
    </li>
  );
});

/** The templates' gallery, a chunk of its own: opened by the studio's Templates button (LazyTemplatePicker.tsx). */
export function Gallery({
  favourites,
  recent,
  onFavourite,
  onChoose,
  onClose,
}: {
  favourites: readonly string[];
  recent: readonly string[];
  onFavourite: (id: string) => void;
  /** Chosen, and where its picture stood. */
  onChoose: (template: LowerThirdTemplate, card: DOMRect) => void;
  onClose: () => void;
}) {
  const [collection, setCollection] = useState<Collection>('best');
  const [query, setQuery] = useState('');
  const [playing, setPlaying] = useState<string | null>(null);
  // Asked anew whenever the computer's own setting changes, the gallery open or not (alpha.31).
  const reduce = usePageReducedMotion() || motionOff();
  const favouritesButton = useRef<HTMLButtonElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const finding = useRef<HTMLDivElement>(null);
  const stop = useCallback((id: string) => {
    setPlaying((current) => (current === id ? null : current));
  }, []);
  const favourite = useCallback(
    (id: string) => {
      if (collection === 'favourites') favouritesButton.current?.focus();
      onFavourite(id);
    },
    [collection, onFavourite],
  );
  const available = useMemo(
    () => shelvesOf(collection, favourites, recent),
    [collection, favourites, recent],
  );
  const shelves = useMemo(
    () =>
      available
        .map((shelf) => ({ ...shelf, templates: findTemplates(shelf.templates, query) }))
        .filter((shelf) => shelf.templates.length > 0),
    [available, query],
  );
  const matches = shelves.reduce((sum, shelf) => sum + shelf.templates.length, 0);
  // Searching Best 20, Favourites or Recently used: how many more All templates has.
  const asked = query.trim() !== '';
  const more = useMemo(
    () => (asked && collection !== 'all' ? findTemplates(LOWER_THIRD_TEMPLATES, query).length - matches : 0),
    [asked, collection, matches, query],
  );
  // What the box found starts at the top.
  useEffect(() => {
    grid.current?.scrollTo({ top: 0 });
  }, [query, collection]);
  const empty =
    collection === 'favourites'
      ? 'Favourite a template to keep it here.'
      : collection === 'recent'
        ? 'Choose a template to see it here.'
        : null;
  const count = `${String(matches)} template${matches === 1 ? '' : 's'}`;

  return (
    <Dialog
      title="Lower third templates"
      size="lg"
      className="h-[min(36rem,100%)]"
      onClose={onClose}
      bodyClassName="flex flex-col overflow-hidden! p-0!"
    >
      <div className="shrink-0 space-y-3 border-b border-line px-5 py-3">
        <div role="group" aria-label="Template collections" className="flex flex-wrap gap-1.5">
          {COLLECTIONS.map(({ id, name }) => (
            <Button
              key={id}
              {...(id === 'favourites' ? { ref: favouritesButton } : {})}
              variant={id === collection ? 'strong' : 'ghost'}
              size="sm"
              // One line, as wide as the box at every size of the window: what is spare is shared out beside the words.
              className="grow px-1!"
              aria-pressed={id === collection}
              onClick={() => {
                setCollection(id);
                setPlaying(null);
              }}
            >
              {name}
            </Button>
          ))}
        </div>
        <div ref={finding} className="max-w-2xl">
          <FindBox
            label="Find a template"
            query={query}
            onQuery={(next) => {
              setQuery(next);
              setPlaying(null);
            }}
            placeholder="gold, from below, calm, slow…"
            testId="studio-template-search"
            statusTestId="studio-template-status"
            words={QUICK_WORDS}
            found={more > 0 ? `${count}; ${String(more)} more in All templates` : count}
            nothing={asked && matches === 0}
            {...(collection === 'all' ? {} : { where: COLLECTIONS.find((c) => c.id === collection)?.name })}
            actions={
              more > 0 && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setCollection('all');
                    setPlaying(null);
                    // It goes as All shows them all: the box keeps the keyboard.
                    finding.current?.querySelector('input')?.focus();
                  }}
                >
                  Look in All templates
                </Button>
              )
            }
            onDown={() => {
              grid.current?.querySelector<HTMLElement>('[data-testid="studio-template"]')?.focus();
            }}
            autoFocus
          />
        </div>
      </div>
      <div ref={grid} className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        {matches === 0
          ? !asked &&
            empty && (
              <p role="status" className="text-sm text-muted">
                {empty}
              </p>
            )
          : shelves.map(({ name, line, templates }) => (
              <div key={name ?? collection} className="not-first:mt-5">
                {name && (
                  <div className="mb-2 flex flex-wrap items-baseline gap-x-2">
                    <SectionTitle>{name}</SectionTitle>
                    <p className="text-xs text-muted">{line}</p>
                  </div>
                )}
                <ul
                  aria-label={name ?? 'Templates'}
                  className="grid gap-3 min-[31rem]:grid-cols-2 sm:grid-cols-3"
                >
                  {templates.map((template) => (
                    <TemplateTile
                      key={template.id}
                      template={template}
                      active={playing === template.id}
                      favourite={favourites.includes(template.id)}
                      reduce={reduce}
                      onPlay={setPlaying}
                      onStop={stop}
                      onChoose={onChoose}
                      onFavourite={favourite}
                    />
                  ))}
                </ul>
              </div>
            ))}
      </div>
    </Dialog>
  );
}
