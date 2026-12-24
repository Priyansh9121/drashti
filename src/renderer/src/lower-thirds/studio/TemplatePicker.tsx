import { LiquidHeart30 } from '../../ui/LiquidHeart30';
import { designForStyle30 } from '../../../../shared/lower-third-clock-30';
import { memo, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { findTemplates, TEMPLATE_QUICK_WORDS } from '../../../../shared/lower-third-search';
import { TIER_NAMES } from '../../../../shared/lower-third-choreographies';
import {
  RECOMMENDED_LOWER_THIRD_TEMPLATES,
  LOWER_THIRD_TEMPLATES as SAVED_TEMPLATE_ORDER,
  type LowerThirdTemplate,
  templatesOfTier,
} from '../../../../shared/lower-third-templates';
import { Button, IconButton } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { burst31 } from '../../motion/burst31';
import { Play, Heart } from '../../ui/icons';
import { usePageReducedMotion } from '../../render/page-reduced-motion';
import { watching31 } from '../../ui/in-sight31';
import { motionOff } from '../../ui/motion';
import { FindBox } from './FindBox';
import { TILE_BACKDROP } from './backdrop';
import { StudioPreview } from './StudioPreview';

const LOWER_THIRD_TEMPLATES = [...SAVED_TEMPLATE_ORDER].sort(
  (a, b) => Number(b.id.startsWith('lt30-')) - Number(a.id.startsWith('lt30-')),
);

const COLLECTIONS = {
  best: 'Recommended',
  like: 'Like your two',
  fresh: 'New',
  scenes: 'Scenes',
  older: 'Older designs',
  all: 'All templates',
  // alpha.28's tiers (the owner, 10 Dec 2026): Standard for any computer, Pro richer, Max the most animated.
  standard: 'Standard',
  pro: 'Pro',
  max: 'Max',
  favourites: 'Favourites',
  recent: 'Recently used',
} as const;
/** The one it opens at stands first, and the longest list last (alpha.31, winlook: it stood eighth of eleven). */
const COLLECTION_KEYS = [
  'best',
  'favourites',
  'recent',
  'standard',
  'pro',
  'max',
  'like',
  'fresh',
  'scenes',
  'older',
  'all',
] as const;
type Collection = (typeof COLLECTION_KEYS)[number];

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

const TEMPLATE_BY_ID = new Map(LOWER_THIRD_TEMPLATES.map((template) => [template.id, template]));
/** Under the templates' box: each quick word only if it finds a template. */
const QUICK_WORDS = TEMPLATE_QUICK_WORDS.filter(
  (q) => findTemplates(LOWER_THIRD_TEMPLATES, q.word).length > 0,
);

/** The designs with a story of their own (alpha.31, render/films/) stand first where the richest and the newest are. */
const filmsFirst = (group: string): LowerThirdTemplate[] => {
  const of = (wanted: string) =>
    LOWER_THIRD_TEMPLATES.filter((t) => designForStyle30(t.input.look.style)?.group === wanted);
  return [...of('film'), ...of(group)];
};

function templatesIn(collection: Collection, favourites: readonly string[], recent: readonly string[]) {
  switch (collection) {
    case 'like':
      return LOWER_THIRD_TEMPLATES.filter((t) => designForStyle30(t.input.look.style)?.group === 'like');
    case 'fresh':
      return filmsFirst('new');
    case 'scenes':
      return LOWER_THIRD_TEMPLATES.filter((t) => designForStyle30(t.input.look.style)?.group === 'scene');
    case 'older':
      return LOWER_THIRD_TEMPLATES.filter((t) => !designForStyle30(t.input.look.style));
    case 'best':
      return RECOMMENDED_LOWER_THIRD_TEMPLATES;
    case 'all':
      return LOWER_THIRD_TEMPLATES;
    case 'max':
      return filmsFirst('max');
    case 'standard':
    case 'pro':
      return templatesOfTier(collection).filter(
        (t) =>
          designForStyle30(t.input.look.style)?.group === (collection === 'standard' ? 'std' : collection),
      );
    case 'favourites':
      return LOWER_THIRD_TEMPLATES.filter((t) => favourites.includes(t.id));
    case 'recent':
      return recent.flatMap((id) => {
        const template = TEMPLATE_BY_ID.get(id);
        return template ? [template] : [];
      });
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
  const description = [
    ...(tier === 'standard' ? [] : [TIER_NAMES[tier]]),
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
      data-console-pointer-light30=""
      data-tilt31="button"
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
          data-tilt-still31=""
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
    () => templatesIn(collection, favourites, recent),
    [collection, favourites, recent],
  );
  const matches = useMemo(() => findTemplates(available, query), [available, query]);
  // Searching Best 20, Favourites or Recently used: how many more All templates has.
  const asked = query.trim() !== '';
  const more = useMemo(
    () =>
      asked && collection !== 'all' ? findTemplates(LOWER_THIRD_TEMPLATES, query).length - matches.length : 0,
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
  const count = `${String(matches.length)} template${matches.length === 1 ? '' : 's'}`;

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
          {COLLECTION_KEYS.map((key) => (
            <Button
              key={key}
              {...(key === 'favourites' ? { ref: favouritesButton } : {})}
              variant={key === collection ? 'strong' : 'ghost'}
              size="sm"
              // One line, as wide as the box at every size of the window: what is spare is shared out beside the words.
              className="grow px-1!"
              aria-pressed={key === collection}
              onClick={() => {
                setCollection(key);
                setPlaying(null);
              }}
            >
              {COLLECTIONS[key]}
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
            nothing={asked && matches.length === 0}
            {...(collection === 'all' ? {} : { where: COLLECTIONS[collection] })}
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
        {matches.length === 0 ? (
          !asked &&
          empty && (
            <p role="status" className="text-sm text-muted">
              {empty}
            </p>
          )
        ) : (
          <ul aria-label="Templates" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {matches.map((template) => (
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
        )}
      </div>
    </Dialog>
  );
}
