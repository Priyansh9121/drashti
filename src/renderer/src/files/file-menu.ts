import type { OnSlide } from '../../../shared/slides/picture-on-slide';
import { type MenuEntry, menuGroup } from '../ui/dialogs/menu-group';
import {
  Bookmark,
  FolderOpen,
  MoreHorizontal,
  Pencil,
  SlidersHorizontal,
  SquarePen,
  Trash2,
} from '../ui/drawing/icons';

/*
 * The one right-click menu (Session 55, Part 14): every file, folder, video, sound and picture, wherever it shows
 * (the library, a playlist's rows, a folder playlist's folders, an audio playlist's tracks, Media and, from Part 6,
 * the wallpapers), gets the same menu, by a right-click, Shift+F10 or the Menu key, or a long press on a touch screen.
 * It holds Delete, and what fits the thing: Edit (the Picture editor, or Edit slides), Trim (a video's or sound's
 * start, end and markers), Rename, and Show in Finder (Show in Explorer on Windows). A place gives its own first
 * entries (Add to playlist, Show in the library, the order a presentation plays in…). Later Parts add their own
 * items to every menu through addFileMenuItems (Part 5's Save picture…, Part 6's When it ends), never a second menu.
 * alpha.33 (the owner: "why are there so many options?"): the menu itself holds what is used every week; what is rare
 * stands behind More, one step further, so nothing is lost and a video's row has six entries, not seventeen.
 */

/** What a right-click is on. */
export type FileKind =
  | 'presentation'
  | 'deck'
  | 'slide'
  | 'picture'
  | 'video'
  | 'sound'
  | 'input'
  | 'passage'
  | 'folder'
  | 'header'
  | 'slot';

/** Where it shows: its menu's Delete does what fits there. */
export type FilePlace = 'library' | 'media' | 'playlist' | 'music' | 'wallpapers';

/** What a right-click is on, and what its place lets the menu do. */
export interface FileTarget {
  kind: FileKind;
  /** Its name, for the menu's label and its questions. */
  name: string;
  place: FilePlace;
  /** A picture's, video's or sound's media id (a picture slide's picture too, for Part 5's Save picture…). */
  mediaId?: string;
  /** A picture slide's: how its slide shows its picture beyond its own look, for Save picture… (a22-x95nits). */
  onSlide?: OnSlide;
  /** A presentation's, a deck's or a slide's presentation. */
  presentationId?: string;
  /** A slide's id. */
  slideId?: string;
  /** In a playlist: which, and its row. */
  playlistId?: string;
  itemId?: string;
  /** What fits only here, first in the menu. */
  first?: MenuEntry[];
  /** What fits only here and is rarely used: first behind More. */
  more?: MenuEntry[];
  /** Edit: the Picture editor, or Edit slides at this slide, or a wallpaper's pictures and timing (Part 6). */
  edit?: { label: 'Picture editor…' | 'Edit slides…' | 'Edit wallpaper…'; run: () => void };
  /** Trim: a video's or sound's start, end and markers. */
  trim?: () => void;
  rename?: () => void;
  /** Show in Finder (Explorer): the file it is, shown by the main process. */
  reveal?: () => void;
  /** Delete for this place (it asks first itself when it should). */
  remove?: { label: string; run: () => void };
}

/** A later Part's items for the menu (Save picture…, When it ends): those that fit the thing, or none. */
export type FileMenuItems = (target: FileTarget) => MenuEntry[];

/** Where a later Part's items stand: beside Edit, after it in the same group, or behind More. */
type ItemsPlace = 'edit' | 'after' | 'more';

/** A later Part's items, where they stand, and whether Simple Mode's menu has them too (Session 56). */
const added: { items: FileMenuItems; simple: boolean; at: ItemsPlace }[] = [];

/**
 * Add items to every file's menu (Part 5's Save picture…, Part 6's When it ends): returns how to take them out.
 * `simple`: Simple Mode's menu has them too (Session 56: a video's sound and silence, When it ends). `at`: where they
 * stand, whatever the order they were added in; the rarely used go behind More.
 */
export function addFileMenuItems(
  items: FileMenuItems,
  { simple = false, at = 'after' }: { simple?: boolean; at?: ItemsPlace } = {},
): () => void {
  const entry = { items, simple, at };
  added.push(entry);
  return () => {
    const at = added.indexOf(entry);
    if (at >= 0) added.splice(at, 1);
  };
}

/** Show in Finder on a Mac, Show in Explorer on Windows. */
export function revealLabel(platform: string): string {
  return platform === 'win32' ? 'Show in Explorer' : 'Show in Finder';
}

/**
 * The menu's entries, in one order everywhere: the place's own first; Edit, a sound's Trim and When it ends; Rename, Show
 * in Finder (Explorer) and More; and Delete last, apart. A video's Trim and captions stand behind More in Pro Mode, whose
 * Edit video… comes before them. In Simple Mode (Session 55, Part 18: "Right-click Delete and Rename"; Session 56, the
 * owner: Pro Mode's Trim, When it ends and Edit slides too), in the same order: Edit slides… (Pro's slide editor; never
 * the Picture editor or a wallpaper's editor), Trim, the later Parts' items that serve Simple Mode, a file's Rename
 * (never a header's, which names a part of the playlist), and Delete; never the place's own entries or Show in Finder.
 * `withTrim`: what stands beside Trim (the captions, Reset to original).
 */
export function fileMenuEntries(
  target: FileTarget,
  platform: string,
  { simple = false, withTrim = [] }: { simple?: boolean; withTrim?: readonly MenuEntry[] } = {},
): MenuEntry[] {
  const entries: MenuEntry[] = simple ? [] : [...(target.first ?? [])];
  const group = ([head, ...rest]: MenuEntry[]) => {
    if (head) entries.push({ ...head, separatorBefore: entries.length > 0 }, ...rest);
  };
  const later = (at: ItemsPlace) =>
    added.flatMap((a) => (a.at === at && (!simple || a.simple) ? a.items(target) : []));

  const editing: MenuEntry[] = [];
  if (target.edit && (!simple || target.edit.label === 'Edit slides…'))
    editing.push({
      label: target.edit.label,
      icon: target.edit.label === 'Picture editor…' ? SlidersHorizontal : SquarePen,
      onSelect: target.edit.run,
    });
  editing.push(...later('edit'));
  const trim: MenuEntry[] = [];
  if (target.trim) {
    const label =
      (target.kind === 'video' || target.kind === 'sound') && target.place === 'playlist'
        ? 'Trim (start, end and markers)…'
        : 'Start, end and markers…';
    trim.push({ label, icon: Bookmark, onSelect: target.trim });
  }
  const trimBehind = target.kind === 'video' && !simple;
  if (!trimBehind) editing.push(...trim);
  editing.push(...later('after'));
  group(editing);

  const naming: MenuEntry[] = [];
  if (target.rename && !(simple && target.kind === 'header'))
    naming.push({ label: 'Rename…', icon: Pencil, onSelect: target.rename });
  if (target.reveal && !simple)
    naming.push({ label: revealLabel(platform), icon: FolderOpen, onSelect: target.reveal });
  const rare = [
    ...(trimBehind ? trim : []),
    ...withTrim,
    ...(simple ? [] : (target.more ?? [])),
    ...later('more'),
  ];
  // One thing alone needs no door before it.
  if (rare.length > 1) naming.push(menuGroup('More', MoreHorizontal, rare));
  else naming.push(...rare);
  group(naming);
  if (target.remove)
    entries.push({
      label: target.remove.label,
      icon: Trash2,
      danger: true,
      separatorBefore: entries.length > 0,
      onSelect: target.remove.run,
    });
  return entries;
}
