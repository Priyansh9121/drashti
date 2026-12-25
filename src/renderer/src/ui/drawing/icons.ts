/*
 * Every icon Drashti uses, in one place: Lucide (ISC licence, see
 * LICENSES/icons). Import icons from here, never from lucide-react directly,
 * so the set stays small and consistent. An icon is never the only label:
 * buttons have text, or an aria-label and a tooltip (IconButton).
 */
import { createElement, forwardRef } from 'react';
import {
  MessageCircle as PlainMessageCircle,
  MessageSquare as PlainMessageSquare,
  Smartphone as PlainSmartphone,
} from 'lucide-react';
import type { LucideIcon, LucideProps } from 'lucide-react';
import { createLucideIcon, Pin, RectangleHorizontal } from 'lucide-react';

export type { LucideIcon as Icon } from 'lucide-react';
export { Camera, CircleDot, HardDrive, KeyRound, Mic, Radio, Video, Wifi, WifiOff } from 'lucide-react';
// The local network: phones and tablets, pairing by QR code; printing.
export { Printer, QrCode, TabletSmartphone } from 'lucide-react';
// Sending (the chat, a report, an object to the back).
export { Send } from 'lucide-react';
// The chat with paired phones (alpha.23, QA23-CHAT-1): the operator's section and the phone's page.
export { MessagesSquare } from 'lucide-react';
// Looks (what each screen group shows), stage layouts, masks, key and fill, and MIDI.
export { Blend, KeyboardMusic, LayoutTemplate } from 'lucide-react';
// Lower Thirds (Session 44).
export { Captions } from 'lucide-react';
// The Wallpaper (Session 55, Part 13): the chosen wallpaper up instead of the picture, in the Logo's place.
export { Wallpaper } from 'lucide-react';
// Ready? and the quick bar (Session 55, Part 8): the check before the sabha, an item pinned and taken off.
export { Pin, PinOff } from 'lucide-react';
export { Group, Heart, Star, Table2, Ungroup } from 'lucide-react';
// Pictures (Session 55, Part 5): the Picture editor's Crop, Turn and Flip, and Save picture….
export { Crop, ImageDown } from 'lucide-react';
// Named here by the way they flip: the library names them by the line between the halves.
export {
  TrianglesCenterlineDashedHorizontal as FlipDown,
  TrianglesCenterlineDashedVertical as FlipAcross,
} from 'lucide-react';
// The window for Zoom to share (Session 48), and the Stage preview's own window (alpha.22).
export { AppWindow, ScreenShare } from 'lucide-react';
// Picture in picture (Session 50): the box on the screens, and its Swap.
export { ArrowLeftRight, PictureInPicture2 } from 'lucide-react';
/**
 * ↗: a button that opens a window of its own (alpha.28: Picture in Picture in the top bar, Lower Thirds in the bar). The
 * library's two lines over their shadow and their light, which show only as it lifts off (ui/movement/arrows.css).
 */
export const ArrowUpRight = createLucideIcon('arrow-up-right', [
  ['path', { d: 'M7 7h10v10M7 17 17 7', className: 'arrow-shadow', key: 'shadow' }],
  ['path', { d: 'M2 22 12 12', className: 'arrow-light', key: 'light' }],
  ['path', { d: 'M7 7h10v10', key: 'head' }],
  ['path', { d: 'M7 17 17 7', key: 'line' }],
]);
/** What folds (ui/panels/TurningChevron.tsx): the library's own shapes with two arms from the tip, so that they can swing. */
export const FoldRight = createLucideIcon('chevron-right', [
  ['path', { d: 'M15 12 9 6', key: 'arm' }],
  ['path', { d: 'M15 12 9 18', key: 'other' }],
]);
export const FoldDown = createLucideIcon('chevron-down', [
  ['path', { d: 'M12 15 6 9', key: 'arm' }],
  ['path', { d: 'M12 15 18 9', key: 'other' }],
]);
export const FoldUp = createLucideIcon('arrow-up', [
  ['path', { d: 'M12 5 5 12', key: 'arm' }],
  ['path', { d: 'M12 5 19 12', key: 'other' }],
  ['path', { d: 'M12 19V5', key: 'shaft' }],
]);
// The Access List (Session 54, E4): the Gmails let in, adding one, and its columns' sorting.
export { ArrowUpDown, UserPlus, Users } from 'lucide-react';
// Shastra texts, the arti, the calendar and the idle rotation (Session 12).
export { BookOpen, CalendarDays, GalleryHorizontalEnd } from 'lucide-react';
// Asked for access, the answer on its way by email (alpha.31).
export { Mail } from 'lucide-react';
// Leaving the first start's practice show (Session 26g).
export { LogOut } from 'lucide-react';
// Scheduled backups, updates, music and markers (Session 14).
export { Bookmark, Download, RefreshCw, Shuffle } from 'lucide-react';
// The music's player (alpha.31): its two pictures to choose from, and Fade out.
export { CassetteTape, ChartNoAxesColumnDecreasing as FadeOut, Disc3 } from 'lucide-react';
// Import from a Link (Session 25b): a link, Dropbox (a cloud) and YouTube (a played video).
export { Link2 } from 'lucide-react';
// Session 26a: the open playlist's Add files… and Repeat Slides (More tools' wrench went in alpha.22).
export { FilePlus, Repeat2 } from 'lucide-react';
// A PDF's page tools (alpha.31): colouring words, a page put in another's place, words on every page.
export { Highlighter, Replace, Rows2 } from 'lucide-react';
// Two slides made one, in the slide editor (alpha.31).
export { Combine } from 'lucide-react';
// Session 26c: a smart playlist, following a folder.
export { FolderSync } from 'lucide-react';
// Session 55, Part 7: Trim black and silence in a video's menu.
export { Scissors } from 'lucide-react';
// Session 26e: the Picture editor, and zooming the live picture.
export { Minimize2, SlidersHorizontal, ZoomIn, ZoomOut } from 'lucide-react';
// The slide editor's Words group (Session 55, Part 17a): size a step, bold, underline, strike through, lists, a line
// further in or back out, effects, and find and replace (its Match case and Whole words).
export {
  AArrowDown,
  AArrowUp,
  Bold,
  CaseSensitive,
  IndentDecrease,
  IndentIncrease,
  List,
  ListOrdered,
  Sparkles,
  Strikethrough,
  TextSearch,
  Underline,
  WholeWord,
} from 'lucide-react';
export {
  AlertTriangle,
  AlignCenter,
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalDistributeCenter,
  AlignLeft,
  AlignRight,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalDistributeCenter,
  ArrowDown,
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpToLine,
  Ban,
  BookTemplate,
  BringToFront,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Circle,
  CircleAlert,
  CircleCheck,
  Clock,
  Copy,
  CopyPlus,
  Eraser,
  EyeOff,
  FileQuestion,
  FileText,
  Film,
  Folder,
  FolderOpen,
  FolderPlus,
  Image,
  ImagePlus,
  Import,
  Info,
  Italic,
  Languages,
  Layers,
  LayoutGrid,
  LayoutList,
  ListFilter,
  ListMusic,
  ListPlus,
  Lock,
  Maximize2,
  Minus,
  Monitor,
  MonitorOff,
  MoreHorizontal,
  Music,
  Palette,
  Pause,
  Pencil,
  Play,
  Plus,
  Presentation,
  RectangleHorizontal,
  Redo2,
  Repeat,
  RotateCcw,
  RotateCw,
  ScanEye,
  Search,
  SendToBack,
  Settings,
  Shapes,
  SkipBack,
  SkipForward,
  Speaker,
  Square,
  SquareCheck,
  SquareDashed,
  SquarePen,
  StepBack,
  StepForward,
  Timer,
  Trash2,
  Tv,
  Type,
  Undo2,
  Upload,
  Volume2,
  VolumeX,
  Wand2,
  X,
} from 'lucide-react';

/** Pinned: the pin is in, filled (operator/messages/MessagesPanel.tsx). */
export const PinIn = forwardRef<SVGSVGElement, LucideProps>(function PinIn(props, ref) {
  return createElement(Pin, { ...props, ref, fill: 'currentColor' });
}) as LucideIcon;

/**
 * Black-out (Session 25): a screen filled in, as the design lab draws it. One shape for black-out in
 * Pro Mode, Simple Mode and on phones; never used for anything else.
 */
export const BlackOut = forwardRef<SVGSVGElement, LucideProps>(function BlackOut(props, ref) {
  return createElement(RectangleHorizontal, { ...props, ref, fill: 'currentColor' });
}) as LucideIcon;

/** With lines more, seen only while the icon moves (styles/icon-moves.css): at rest it is Lucide's own drawing. */
const withMore = (Shape: LucideIcon, ...lines: string[]): LucideIcon =>
  forwardRef<SVGSVGElement, LucideProps>(function Drawn(props, ref) {
    const more = lines.map((d) => createElement('path', { key: d, d, transform: 'scale(0)' }));
    return createElement(Shape, { 'aria-hidden': true, ...props, ref }, more);
  }) as LucideIcon;
/** A phone, and its call going out on both sides. */
export const Smartphone = withMore(PlainSmartphone, 'M2 9a4 4 0 0 0 0 6', 'M22 9a4 4 0 0 1 0 6');
/** A message, and the three dots of one being written. */
export const MessageCircle = withMore(PlainMessageCircle, 'M8 12h.01', 'M12 12h.01', 'M16 12h.01');
export const MessageSquare = withMore(PlainMessageSquare, 'M8 11h.01', 'M12 11h.01', 'M16 11h.01');
