import { useRef, useState } from 'react';
import type { Glow, ListMark, Outline, Shadow, TextShadow } from '../../../shared/model';
import { BULLET_MARKS, NUMBER_MARKS } from '../../../shared/model';
import { LOWER_THIRD_FONTS } from '../../../shared/lower-third-fonts';
import { Button, IconButton } from '../ui/Button';
import { useFocusTrap } from '../ui/Dialog';
import { ColorInput, Field, Select } from '../ui/Field';
import {
  AArrowDown,
  AArrowUp,
  AlignCenter,
  AlignCenterHorizontal,
  AlignLeft,
  AlignRight,
  ArrowDownToLine,
  ArrowUpToLine,
  Bold,
  ChevronDown,
  IndentDecrease,
  IndentIncrease,
  Italic,
  List,
  ListOrdered,
  Sparkles,
  Strikethrough,
  Languages,
  TextSearch,
  Underline,
} from '../ui/icons';
import type { Icon } from '../ui/icons';
import type { MenuPlace } from '../ui/Menu';
import { Menu, menuBelow } from '../ui/Menu';
import { Toggle } from '../ui/Toggle';
import { Cluster, Divider, GROUP_ROW, NumberTool } from './RibbonParts';
import { SystemFontOptions } from './FontOptions';
import type { TextPatch } from './ops';
import { useWords } from './use-words';
import { shownLineSpacing } from './line-spacing';

/*
 * The Words group along the slide editor's top (Session 55, Part 17a): how words look, for the text boxes selected, or
 * while typing in one, for the words selected in it (with none selected, the whole box). One of Drashti's own fonts
 * (the bundled ones: the Noto fonts and the Lower Thirds studio's, never one of this computer's), its size (bigger and
 * smaller by a step), its colour; bold, italic, underline and strike through; left, centre or right, and where in the
 * box; the space between lines; bullets and numbering (Gujarati and Devanagari digits too), a line further in and back
 * out; effects (a shadow, an outline round the letters, a glow, space between letters), and find and replace across
 * the presentation. Every change is one step for Undo; a number typed or a colour dragged is one step however long.
 * Gujarati and Devanagari words are drawn upright (Sessions 31–36): no italic and no letter spacing for them.
 */

/** The Font's first choice: no font of the box's own, each language's. */
const LANGUAGE_FONT = 'The language’s own';

/** A bullet's and a number's name, as offered. */
export const LIST_NAMES: Record<ListMark, string> = {
  disc: 'Dot',
  circle: 'Ring',
  square: 'Square',
  dash: 'Dash',
  arrow: 'Arrow',
  '1': '1. 2. 3.',
  gu: '૧. ૨. ૩.',
  hi: '१. २. ३.',
  a: 'a. b. c.',
  A: 'A. B. C.',
  i: 'i. ii. iii.',
  I: 'I. II. III.',
};

/** A colour that may see through (#rrggbbaa): the picker changes the colour, and keeps how much it sees through. */
function withSameAlpha(next: string, was: string | null | undefined): string {
  const alpha = was?.length === 9 ? was.slice(7) : '';
  return `${next}${alpha}`;
}

const round = (n: number) => Math.round(n * 100) / 100;

/** A tool that is on or off (bold, a list...). */
function Press({
  icon,
  label,
  on,
  onPress,
  disabled,
  testId,
  kbd,
}: {
  icon: Icon;
  label: string;
  on: boolean;
  onPress: () => void;
  disabled?: boolean;
  testId: string;
  kbd?: string;
}) {
  return (
    <IconButton
      icon={icon}
      label={label}
      kbd={kbd}
      size="sm"
      variant="ghost"
      aria-pressed={on}
      disabled={disabled}
      data-testid={testId}
      onClick={onPress}
    />
  );
}

/** The shadow choice: none, Drashti's soft one, or one of its own. */
type ShadowChoice = 'none' | 'soft' | 'own';
const shadowChoice = (s: TextShadow | undefined): ShadowChoice =>
  s === false || s === undefined ? 'none' : s === true ? 'soft' : 'own';

export function WordsGroup({
  onFind,
  translate,
  onTranslate,
  findKbd,
  outdentKbd,
  indentKbd,
}: {
  onFind: () => void;
  /** What Translate says: in Simple Mode it only shows how the translations stand. */
  translate: string;
  onTranslate: () => void;
  /** Find's key, Back out's and Further in's, as this computer writes them (SlideEditor's, from EDITOR_KEYS). */
  findKbd: string;
  outdentKbd: string;
  indentKbd: string;
}) {
  const {
    none,
    first,
    shown,
    allIndic,
    list,
    bullets,
    numbers,
    bold,
    apply,
    applyBox,
    setList,
    shiftLevel,
    step,
    setBold,
  } = useWords();
  const s = first?.style;
  const [listMenu, setListMenu] = useState<{ at: MenuPlace; kind: 'bullets' | 'numbers' } | null>(null);
  // Effects open: under their button (where it was when pressed).
  const [effects, setEffects] = useState<MenuPlace | null>(null);
  // The bullet and the numbering chosen last, for the buttons' next press.
  const [lastBullet, setLastBullet] = useState<ListMark>('disc');
  const [lastNumber, setLastNumber] = useState<ListMark>('1');

  const fontKnown = shown.font === null || (LOWER_THIRD_FONTS as readonly string[]).includes(shown.font);
  return (
    <div className={GROUP_ROW} data-testid="words-group">
      <Cluster name="Font">
        {/* Wider from xl (alpha.27, ui-editor12: "The language’s own", what it shows first, was cut at every size, at
            1920 × 1080 too); below xl the group has no room to spare. Where its words are cut (below xl, or a long
            font's name) the pointer over it shows them whole (alpha.27 A). */}
        <Select
          aria-label="Font"
          title={`Font: ${shown.font ?? LANGUAGE_FONT}`}
          className="w-32 xl:w-46"
          data-testid="field-font"
          disabled={none}
          value={shown.font ?? ''}
          onChange={(e) => {
            apply({ font: e.target.value === '' ? null : e.target.value });
          }}
        >
          <option value="">{LANGUAGE_FONT}</option>
          {!fontKnown && shown.font !== null && <option value={shown.font}>{shown.font}</option>}
          {LOWER_THIRD_FONTS.map((f) => (
            <option key={f} value={f}>
              {f}
            </option>
          ))}
          <SystemFontOptions current={shown.font} />
        </Select>
        <NumberTool
          label="Size"
          value={round(shown.size)}
          min={4}
          max={2000}
          disabled={none}
          testId="field-size"
          onChange={(v) => {
            apply({ size: v }, `size:${first?.id ?? ''}`);
          }}
        />
        <IconButton
          icon={AArrowUp}
          size="sm"
          label="Bigger"
          disabled={none}
          data-testid="words-grow"
          onClick={() => {
            step(1);
          }}
        />
        <IconButton
          icon={AArrowDown}
          size="sm"
          label="Smaller"
          disabled={none}
          data-testid="words-shrink"
          onClick={() => {
            step(-1);
          }}
        />
        <span title="Colour of the words" className="inline-flex">
          <input
            type="color"
            aria-label="Colour of the words"
            data-testid="field-color"
            disabled={none}
            value={shown.color.slice(0, 7)}
            onChange={(e) => {
              apply({ color: withSameAlpha(e.target.value, shown.color) }, `color:${first?.id ?? ''}`);
            }}
            className="h-7 w-9 cursor-pointer rounded-md border border-field bg-panel-2 p-0.5 hover:border-muted disabled:cursor-not-allowed disabled:opacity-40"
          />
        </span>
      </Cluster>
      <Divider />
      <Cluster name="Style">
        <Press icon={Bold} label="Bold" on={bold} disabled={none} testId="words-bold" onPress={setBold} />
        {/* Gujarati, Hindi and Sanskrit are always drawn upright (Sessions 31–36, I18N-2): no Italic for them. */}
        <Press
          icon={Italic}
          label="Italic"
          on={shown.italic && !allIndic}
          disabled={none || allIndic}
          testId="words-italic"
          onPress={() => {
            apply({ italic: !shown.italic });
          }}
        />
        <Press
          icon={Underline}
          label="Underline"
          on={shown.underline}
          disabled={none}
          testId="words-underline"
          onPress={() => {
            apply({ underline: !shown.underline });
          }}
        />
        <Press
          icon={Strikethrough}
          label="Strike through"
          on={shown.strike}
          disabled={none}
          testId="words-strike"
          onPress={() => {
            apply({ strike: !shown.strike });
          }}
        />
      </Cluster>
      <Divider />
      <Cluster name="Lines">
        {(
          [
            ['left', 'Left', AlignLeft],
            ['center', 'Centre', AlignCenter],
            ['right', 'Right', AlignRight],
          ] as const
        ).map(([align, label, icon]) => (
          <Press
            key={align}
            icon={icon}
            label={label}
            on={!none && s.align === align}
            disabled={none}
            testId={`words-align-${align}`}
            onPress={() => {
              applyBox({ align });
            }}
          />
        ))}
        {(
          [
            ['top', 'At the top', ArrowUpToLine],
            ['middle', 'In the middle', AlignCenterHorizontal],
            ['bottom', 'At the bottom', ArrowDownToLine],
          ] as const
        ).map(([place, label, icon]) => (
          <Press
            key={place}
            icon={icon}
            label={label}
            on={!none && s.verticalAlign === place}
            disabled={none}
            testId={`words-place-${place}`}
            onPress={() => {
              applyBox({ verticalAlign: place });
            }}
          />
        ))}
        <NumberTool
          label="Line spacing"
          // As drawn: a deck's line can set its own spacing (Session 58, PF-14).
          value={first ? shownLineSpacing(first) : 1.35}
          min={0.6}
          max={3}
          step={0.05}
          disabled={none}
          testId="field-line-height"
          className="w-16"
          onChange={(v) => {
            applyBox({ lineHeight: v }, `lineHeight:${first?.id ?? ''}`);
          }}
        />
      </Cluster>
      <Divider />
      <Cluster name="Lists">
        <span className="inline-flex">
          <Press
            icon={List}
            label="Bullets"
            on={bullets}
            disabled={none}
            testId="words-bullets"
            onPress={() => {
              setList(bullets ? null : { mark: lastBullet });
            }}
          />
          <IconButton
            icon={ChevronDown}
            size="sm"
            label="Kinds of bullet"
            aria-haspopup="menu"
            disabled={none}
            data-testid="words-bullets-menu"
            className="w-6!"
            onClick={(e) => {
              setListMenu({ at: menuBelow(e.currentTarget), kind: 'bullets' });
            }}
          />
        </span>
        <span className="inline-flex">
          <Press
            icon={ListOrdered}
            label="Numbering"
            on={numbers}
            disabled={none}
            testId="words-numbers"
            onPress={() => {
              setList(numbers ? null : { mark: lastNumber });
            }}
          />
          <IconButton
            icon={ChevronDown}
            size="sm"
            label="Kinds of numbering"
            aria-haspopup="menu"
            disabled={none}
            data-testid="words-numbers-menu"
            className="w-6!"
            onClick={(e) => {
              setListMenu({ at: menuBelow(e.currentTarget), kind: 'numbers' });
            }}
          />
        </span>
        <IconButton
          icon={IndentDecrease}
          size="sm"
          label="Back out"
          kbd={outdentKbd}
          disabled={none || list.mark === null || list.level === 0}
          data-testid="words-outdent"
          onClick={() => {
            shiftLevel(-1);
          }}
        />
        <IconButton
          icon={IndentIncrease}
          size="sm"
          label="Further in"
          kbd={indentKbd}
          disabled={none || list.mark === null}
          data-testid="words-indent"
          onClick={() => {
            shiftLevel(1);
          }}
        />
      </Cluster>
      <Divider />
      <Cluster name="Effects, find, translate">
        <IconButton
          icon={Sparkles}
          size="sm"
          label="Effects: shadow, outline, glow, letter spacing"
          aria-haspopup="dialog"
          aria-expanded={effects !== null}
          variant={effects ? 'secondary' : 'ghost'}
          disabled={none}
          data-testid="words-effects"
          onClick={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            setEffects((open) => (open ? null : { x: box.left, y: box.bottom + 6 }));
          }}
        />
        <IconButton
          icon={TextSearch}
          size="sm"
          label="Find and replace"
          kbd={findKbd}
          data-testid="words-find"
          onClick={onFind}
        />
        <Button size="sm" variant="ghost" icon={Languages} title={translate} onClick={onTranslate}>
          {translate}
        </Button>
      </Cluster>
      {listMenu && (
        <Menu
          at={listMenu.at}
          label={listMenu.kind === 'bullets' ? 'Kinds of bullet' : 'Kinds of numbering'}
          onClose={() => {
            setListMenu(null);
          }}
          entries={(listMenu.kind === 'bullets' ? BULLET_MARKS : NUMBER_MARKS).map((mark) => ({
            label: LIST_NAMES[mark],
            checked: list.mark === mark,
            radio: true as const,
            onSelect: () => {
              if (listMenu.kind === 'bullets') setLastBullet(mark);
              else setLastNumber(mark);
              setList({ mark });
            },
          }))}
        />
      )}
      {effects && !none && (
        <EffectsPanel
          at={effects}
          shown={shown}
          allIndic={allIndic}
          apply={apply}
          coalesceKey={first.id}
          onClose={() => {
            setEffects(null);
          }}
        />
      )}
    </div>
  );
}

/**
 * Effects (Session 55, Part 17a): a shadow (none, Drashti's soft one, or one of its own), an outline round the
 * letters, a glow, and space between the letters: what every screen draws alike. Under its button; Esc closes it.
 */
function EffectsPanel({
  at,
  shown,
  allIndic,
  apply,
  coalesceKey,
  onClose,
}: {
  /** Under the Effects button, where it was when pressed. */
  at: MenuPlace;
  shown: {
    size: number;
    shadow: TextShadow;
    outline: Outline | null;
    glow: Glow | null;
    letterSpacing: number;
  };
  allIndic: boolean;
  apply: (patch: TextPatch, coalesce?: string) => void;
  coalesceKey: string;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useFocusTrap(ref, onClose);
  const own: Shadow | null = typeof shown.shadow === 'object' ? shown.shadow : null;
  const outline = shown.outline;
  const glow = shown.glow;
  return (
    <div
      ref={ref}
      role="dialog"
      aria-label="Effects"
      data-testid="words-effects-panel"
      className="fixed z-50 w-72 space-y-3 rounded-lg border border-line-strong bg-panel-2 p-3 shadow-overlay"
      style={{ left: Math.max(8, Math.min(at.x - 120, window.innerWidth - 296)), top: at.y }}
    >
      <Field label="Shadow" layout="inline">
        <Select
          className="flex-1"
          data-testid="field-shadow"
          value={shadowChoice(shown.shadow)}
          onChange={(e) => {
            const v = e.target.value as ShadowChoice;
            apply({
              shadow:
                v === 'none'
                  ? false
                  : v === 'soft'
                    ? true
                    : {
                        color: '#000000d9',
                        blur: Math.round(shown.size * 0.18),
                        x: 0,
                        y: Math.round(shown.size * 0.06),
                      },
            });
          }}
        >
          <option value="none">None</option>
          <option value="soft">Soft (Drashti’s)</option>
          <option value="own">Its own</option>
        </Select>
      </Field>
      {own && (
        <div className="grid grid-cols-3 gap-2 pl-2" data-testid="shadow-own">
          <ColorInput
            aria-label="Shadow colour"
            className="col-span-3"
            value={own.color.slice(0, 7)}
            onChange={(e) => {
              apply(
                { shadow: { ...own, color: withSameAlpha(e.target.value, own.color) } },
                `shadow:${coalesceKey}`,
              );
            }}
          />
          <NumberTool
            label="Shadow blur"
            value={own.blur}
            min={0}
            max={200}
            testId="field-shadow-blur"
            className="w-full"
            onChange={(v) => {
              apply({ shadow: { ...own, blur: v } }, `shadow:${coalesceKey}`);
            }}
          />
          <NumberTool
            label="Shadow across"
            value={own.x}
            min={-500}
            max={500}
            testId="field-shadow-x"
            className="w-full"
            onChange={(v) => {
              apply({ shadow: { ...own, x: v } }, `shadow:${coalesceKey}`);
            }}
          />
          <NumberTool
            label="Shadow down"
            value={own.y}
            min={-500}
            max={500}
            testId="field-shadow-y"
            className="w-full"
            onChange={(v) => {
              apply({ shadow: { ...own, y: v } }, `shadow:${coalesceKey}`);
            }}
          />
        </div>
      )}
      <Toggle
        label="Outline round the letters"
        checked={outline !== null}
        data-testid="field-outline"
        onChange={(on) => {
          apply({
            outline: on ? { color: '#000000', width: Math.max(1, Math.round(shown.size / 30)) } : null,
          });
        }}
      />
      {outline && (
        <div className="flex items-center gap-2 pl-2">
          <ColorInput
            aria-label="Outline colour"
            value={outline.color.slice(0, 7)}
            onChange={(e) => {
              apply(
                { outline: { ...outline, color: withSameAlpha(e.target.value, outline.color) } },
                `outline:${coalesceKey}`,
              );
            }}
          />
          <NumberTool
            label="Outline width"
            value={outline.width}
            min={0.5}
            max={100}
            step={0.5}
            testId="field-outline-width"
            onChange={(v) => {
              apply({ outline: { ...outline, width: v } }, `outline:${coalesceKey}`);
            }}
          />
        </div>
      )}
      <Toggle
        label="Glow round the letters"
        checked={glow !== null}
        data-testid="field-glow"
        onChange={(on) => {
          apply({ glow: on ? { color: '#ffd166', size: Math.max(4, Math.round(shown.size * 0.25)) } : null });
        }}
      />
      {glow && (
        <div className="flex items-center gap-2 pl-2">
          <ColorInput
            aria-label="Glow colour"
            data-testid="field-glow-color"
            value={glow.color.slice(0, 7)}
            onChange={(e) => {
              apply(
                { glow: { ...glow, color: withSameAlpha(e.target.value, glow.color) } },
                `glow:${coalesceKey}`,
              );
            }}
          />
          <NumberTool
            label="How far the glow spreads"
            value={glow.size}
            min={1}
            max={200}
            testId="field-glow-size"
            onChange={(v) => {
              apply({ glow: { ...glow, size: v } }, `glow:${coalesceKey}`);
            }}
          />
        </div>
      )}
      <Field label="Space between letters" layout="inline">
        <NumberTool
          label="Space between letters"
          value={allIndic ? 0 : shown.letterSpacing}
          min={-50}
          max={200}
          disabled={allIndic}
          testId="field-letter-spacing"
          onChange={(v) => {
            apply({ letterSpacing: v === 0 ? undefined : v }, `spacing:${coalesceKey}`);
          }}
        />
      </Field>
      {allIndic && (
        <p className="text-xs text-faint">Gujarati and Hindi letters join up: they are never spaced out.</p>
      )}
    </div>
  );
}
