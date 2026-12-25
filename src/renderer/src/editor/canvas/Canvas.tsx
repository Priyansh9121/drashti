import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { Rect, ShapeElement, SlideElement, TextElement, TextRun } from '../../../../shared/slides/model';
import { groupedSelection } from '../../../../shared/decks/element-groups';
import type { EditDoc, EditSlide } from '../../../../shared/decks/slide-edit';
import { legacyFontOf } from '../../../../shared/decks/slide-edit';
import { editingCanvas, sourcePaperForCrop } from '../../../../shared/pdf/document-page';
import { cropRenderedPage } from '../../../../shared/pdf/pdf-page-crop';
import { WORDS_AS_PRINTED } from '../../../../shared/pdf/pdf-word-font';
import { useMedia } from '../../library/list/library-store';
import { shortcutKey } from '../../operator/keys/useKeymap';
import { MediaStill } from '../../render/video/MediaStill';
import { darkensBehind, ElementView, SlideBackdropView } from '../../render/slide/SlideView';
import { openedForTyping } from '../../../../shared/pdf/page-picture';
import { renderEditedSlide } from '../../../../shared/slides/slide-design';
import { widthOfWords } from '../../render/letters/words-width';
import { TranslitSourceContext } from '../../render/letters/lang';
import { translitSource } from '../../../../shared/words/tracks';
import { MeasureContext, type MeasureReport } from '../../render/letters/measure';
import { useElementSize } from '../../render/slide/useElementSize';
import { guideLine } from '../../boxes/guide-line';
import { foldNow, slidePad, useEditorFold } from './editor-fold';
import {
  allowSourceContent,
  beginGesture,
  commit,
  currentLook,
  endGesture,
  noteMade,
  revokeSourceContent,
  sayDone,
  select,
  startEditing,
  tell,
  updateGesture,
  useEditor,
} from '../editor-store';
import type { Guides, Handle, Point, SnapLines } from './geometry';
import {
  boundsOf,
  boxBetween,
  centerOf,
  HANDLE_AT,
  HANDLES,
  hitTest,
  menuTarget,
  overlaps,
  resizeFrame,
  rotationToward,
  snapLines,
  snapMove,
  snapResize,
  unionOf,
} from './geometry';
import type { TextPatch } from '../ops';
import {
  findSlide,
  mapElements,
  moveElements,
  rotateElements,
  scaleElements,
  changeSlide,
  styleBox,
  addElement,
  newId,
  slideWord,
} from '../ops';
import { finishTextEditing, TextBoxEditor } from '../words/TextBoxEditor';
import { writes } from '../typed-key';
import { SafeAreas } from './SafeAreas';
import { connectSafeAreas } from './safe-areas-store';
import { Button } from '../../ui/buttons/Button';
import { cx } from '../../ui/drawing/cx';
import { dragsOver } from '../../ui/lists/drags-over';
import { Type } from '../../ui/drawing/icons';
import { isMenuKey, menuBelow, menuPlace, type MenuPlace } from '../../ui/dialogs/Menu';
import { addTextBox } from '../AddTools';
import { EditorLine } from '../EditorLine';
import { scaleFor, zoomBy, zoomScroll } from './zoom';
import { pdfMark, pdfWords } from '../pdf/pdf-marks';
import { markMade } from '../pdf/PdfTools';
import type { PdfMarkTool } from '../pdf/pdf-marks';
import { elementDescription } from './objects';
import { ObjectMenu } from './ObjectMenu';
import {
  copySelectedObjects,
  deleteSelectedObjects,
  duplicateSelectedObjects,
  pasteSelectedObjects,
} from './object-actions';

/*
 * The slide being edited, scaled to fit, drawn by the same renderer as the
 * screens. Click to select (Shift adds), drag to move (snapping to the
 * slide's edges and middle and to other elements; hold Alt to place freely),
 * drag a handle to resize or the round handle to turn, drag on the empty
 * slide to select several. Several selected have one box round them: its
 * handles resize them together (snapping too) and its round handle turns
 * them together, each step one Undo. Copy, Cut and Paste (the Edit menu's)
 * copy elements between slides and presentations (clipboard.ts). Double-click (or Enter) a text box to type in it.
 * From the keyboard: Tab chooses the next element, the arrows move it (Shift
 * ten at a time), Delete removes it.
 */

/** How close (screen pixels) something must come to a line to snap to it. */
const SNAP_PX = 8;
/** Moves under this (screen pixels) are a click, not a drag. */
const DRAG_PX = 3;
const CLICK_DISTANCE_PX = 6;
/** A second press this soon after the first makes a double-click of them. */
const DOUBLE_CLICK_MS = 500;
/** Handles, screen pixels. */
const HANDLE_PX = 14;
/** As much of one as lies on the box: more hid the first line of a small one, and took the double-click on it. */
const HANDLE_IN_PX = 5;
/** Handles in the middle of a side only where the side is this long on the screen, or they hide what they are round. */
const SIDE_HANDLE_PX = 44;

interface PdfPointerGesture {
  id: string;
  pointerId: number;
  slideId: string;
  before: EditDoc;
  tool: PdfMarkTool;
  points: Point[];
}
interface PdfPointerPreview {
  slideId: string;
  before: EditDoc;
  tool: PdfMarkTool;
  element: ShapeElement;
}

interface ObjectClick {
  point: Point;
  top: string;
  picked: string;
  pressed: string;
  individual: boolean;
  /** It was already the one thing chosen; `fast`: by the first press of a double-click. */
  again: boolean;
  fast: boolean;
}

type Drag =
  | {
      kind: 'move';
      start: Point;
      startDoc: EditDoc;
      ids: string[];
      box: Rect;
      lines: SnapLines;
      dragging: boolean;
      click: ObjectClick | null;
    }
  | {
      kind: 'resize';
      id: string;
      handle: Handle;
      startDoc: EditDoc;
      frame: Rect;
      rotation: number;
      lines: SnapLines;
      keepRatio: boolean;
    }
  | { kind: 'rotate'; id: string; startDoc: EditDoc; frame: Rect }
  /** Several elements resized together by the box round them. */
  | { kind: 'groupResize'; ids: string[]; handle: Handle; startDoc: EditDoc; box: Rect; lines: SnapLines }
  /** Several elements turned together round the middle of the box round them. */
  | { kind: 'groupRotate'; ids: string[]; startDoc: EditDoc; center: Point; from: number }
  | { kind: 'guide'; axis: 'x' | 'y'; index: number; startDoc: EditDoc }
  | { kind: 'marquee'; start: Point; base: string[] };

/** The angle (degrees) from `c` to `p`. */
const angleOf = (c: Point, p: Point) => (Math.atan2(p.y - c.y, p.x - c.x) * 180) / Math.PI;

const CURSOR: Record<Handle, string> = {
  nw: 'nwse-resize',
  se: 'nwse-resize',
  ne: 'nesw-resize',
  sw: 'nesw-resize',
  n: 'ns-resize',
  s: 'ns-resize',
  e: 'ew-resize',
  w: 'ew-resize',
};

/** A text box's measure kept in the editor's store, when it changed (the inspector reads it). */
const keepMeasure: MeasureReport = (id, measured) => {
  const now = useEditor.getState().measured;
  const was = now[id];
  if (measured === null ? was === undefined : was?.over === measured.over && was.fit === measured.fit) return;
  const { [id]: _was, ...rest } = now;
  useEditor.setState({ measured: measured === null ? rest : { ...rest, [id]: measured } });
};

export function Canvas({
  platform,
  doing,
  onPictureDrop,
}: {
  platform: string;
  /** What the editor is busy with, said in the line under the slide. */
  doing: string | null;
  onPictureDrop: (file: File, at: Point) => void;
}) {
  // View › Show Safe Areas: its switch, from the main process.
  useEffect(() => {
    connectSafeAreas();
  }, []);
  const doc = useEditor((s) => s.doc);
  const slideId = useEditor((s) => s.slideId);
  const selection = useEditor((s) => s.selection);
  const editing = useEditor((s) => s.editing);
  const editingAt = useEditor((s) => s.editingAt);
  const zoom = useEditor((s) => s.zoom);
  const aids = useEditor((s) => s.aids);
  const previewAt = useEditor((s) => s.previewAt);
  const pdfTool = useEditor((s) => s.pdfTool);
  const area = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const size = useElementSize(area);
  const fold = useEditorFold();
  // Zoomed about a point (a pinch): the area scrolled, once drawn at the new size, so that point stays put.
  const keepPoint = useRef<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const el = area.current;
    const keep = keepPoint.current;
    if (!el || !keep) return;
    keepPoint.current = null;
    el.scrollLeft = keep.left;
    el.scrollTop = keep.top;
  });
  // A pinch on the trackpad (the wheel with Ctrl) zooms about the pointer; the page itself never zooms. Read from the
  // editor and the area as it is when the wheel turns.
  const hasDoc = doc !== null;
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const now = useEditor.getState();
      const d = now.doc;
      if (!d) return;
      const current = findSlide(d, now.slideId);
      const pageSize = current?.pageSize ?? editingCanvas(current?.documentPage, d);
      const w = el.clientWidth;
      const h = el.clientHeight;
      const pad = slidePad(foldNow());
      const fit = Math.max(0.05, Math.min((w - 2 * pad) / pageSize.width, (h - 2 * pad) / pageSize.height));
      const scale = scaleFor(now.zoom, fit);
      const next = zoomBy(now.zoom, fit, Math.exp(-e.deltaY * 0.01));
      if (Math.abs(next - scale) < 1e-4) return;
      const r = el.getBoundingClientRect();
      const at = { x: e.clientX - r.left, y: e.clientY - r.top };
      const keep = (pointer: number, scroll: number, area: number, length: number) =>
        zoomScroll({
          pointer,
          scroll,
          offset: Math.max(pad, (area - length * scale) / 2),
          offsetAfter: Math.max(pad, (area - length * next) / 2),
          from: scale,
          to: next,
        });
      keepPoint.current = {
        left: keep(at.x, el.scrollLeft, w, pageSize.width),
        top: keep(at.y, el.scrollTop, h, pageSize.height),
      };
      useEditor.setState({ zoom: next });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', onWheel);
    };
  }, [hasDoc]);
  const drag = useRef<Drag | null>(null);
  const [guides, setGuides] = useState<Guides | null>(null);
  const [marquee, setMarquee] = useState<Rect | null>(null);
  const [objectMenu, setObjectMenu] = useState<{
    at: MenuPlace;
    slideId: string;
    target: string | null;
  } | null>(null);
  const lastClick = useRef<
    (ObjectClick & { slide: EditSlide; selection: readonly string[]; time: number }) | null
  >(null);
  const firstClick = useRef<{ slide: EditSlide; pressed: string | null } | null>(null);
  /** Where words were clicked: the first letter typed goes in there. */
  const typeAt = useRef<{ id: string; at: Point } | null>(null);
  const pdfPointer = useRef<PdfPointerGesture | null>(null);
  const [pdfDraft, setPdfDraft] = useState<PdfPointerPreview | null>(null);
  const cancelPdfPointer = () => {
    const pending = pdfPointer.current;
    pdfPointer.current = null;
    setPdfDraft(null);
    useEditor.setState({ pdfDrawing: false });
    if (pending) {
      revokeSourceContent(pending.slideId);
      if (stage.current?.hasPointerCapture(pending.pointerId))
        stage.current.releasePointerCapture(pending.pointerId);
    }
  };
  /** When Paste in place's keys went down: the paste event that same press can also make is not a second paste. */
  const pastedInPlaceAt = useRef<number | null>(null);
  const slide = doc ? findSlide(doc, slideId) : undefined;
  // A PDF's page lies on its own picture. Its words are there to be chosen and read out; the one typed in is seen, over
  // a patch.
  const opened = useMemo(
    () => (slide && editing ? openedForTyping(slide, editing, widthOfWords) : slide),
    [slide, editing],
  );
  if (!doc || !slide || !opened) return <div ref={area} className="min-w-0 flex-1 bg-ink" />;
  const pageSize = slide.pageSize ?? editingCanvas(slide.documentPage, doc);

  // Fitted to the area, as the editor always opened; zoomed, a size of its own (Session 55, Part 17a). The room round
  // it is less where the window folds the editor (a22-ribbonfold).
  const pad = slidePad(fold);
  const fit = Math.max(
    0.05,
    Math.min((size.width - 2 * pad) / pageSize.width, (size.height - 2 * pad) / pageSize.height),
  );
  const scale = scaleFor(zoom, fit);
  // The rulers' numbers stand clear of each other at every size: 1000 is some 25 px wide.
  const ruled = [100, 200, 500].find((step) => step * scale >= 32) ?? 1000;
  const width = pageSize.width * scale;
  const height = pageSize.height * scale;
  // Where the slide sits: in the middle while it fits, else the room round it in from the scrolled area's edges.
  const left = Math.max(pad, (size.width - width) / 2);
  const top = Math.max(pad, (size.height - height) / 2);
  const elements = slide.elements;
  const { ground, elements: over } = opened;
  const visible = over.filter((el) => !el.hidden);
  const drawn = ground ? visible.filter((el) => !el.ofPage) : visible;
  const rendered = renderEditedSlide(doc, slide, true);
  const kept = cropRenderedPage(
    rendered,
    slide.documentPage?.crop,
    sourcePaperForCrop(slide.documentPage, slide.pageSize),
  );
  const fixedIds = new Set(rendered.masterElementIds);
  const fixed = rendered.elements.filter((el) => fixedIds.has(el.id) && !el.hidden);
  // The words the whole-picture darkening goes under: the first box with any, or a Timer (Session 50).
  const wholeUnder =
    slide.darken?.kind === 'whole'
      ? rendered.elements.find((el) => !el.hidden && darkensBehind(el))?.id
      : undefined;
  const wholeDarkening =
    wholeUnder && slide.darken ? (
      <div
        key="darken"
        data-darken="whole"
        style={{
          position: 'absolute',
          inset: 0,
          background: `rgba(0, 0, 0, ${String(slide.darken.strength)})`,
          pointerEvents: 'none',
        }}
      />
    ) : null;
  const selected = elements.filter((e) => selection.includes(e.id));
  const single = selected.length === 1 ? selected[0] : undefined;
  const background = slide.cues.find((c) => c.kind === 'background' && c.mediaId !== null);

  /** Where the pointer is on the slide, in slide pixels. */
  const pointOf = (e: { clientX: number; clientY: number }): Point => {
    const r = stage.current?.getBoundingClientRect();
    return r ? { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale } : { x: 0, y: 0 };
  };
  const pagePoint = (event: { clientX: number; clientY: number }): Point => {
    const point = pointOf(event);
    return {
      x: Math.max(0, Math.min(pageSize.width, point.x)),
      y: Math.max(0, Math.min(pageSize.height, point.y)),
    };
  };
  const visiblePdfDraft =
    pdfDraft?.slideId === slide.id && pdfDraft.before === doc && pdfDraft.tool === pdfTool
      ? pdfDraft.element
      : null;
  const linesWithout = (ids: readonly string[]) => {
    const lines = snapLines(
      pageSize,
      visible.filter((e) => !ids.includes(e.id)).map((e) => boundsOf(e)),
    );
    return {
      x: [
        ...lines.x,
        ...(slide.guides?.x ?? []),
        ...(aids.grid ? Array.from({ length: Math.floor(pageSize.width / 50) + 1 }, (_, i) => i * 50) : []),
      ],
      y: [
        ...lines.y,
        ...(slide.guides?.y ?? []),
        ...(aids.grid ? Array.from({ length: Math.floor(pageSize.height / 50) + 1 }, (_, i) => i * 50) : []),
      ],
    };
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const previous = lastClick.current;
    lastClick.current = null;
    if (e.button !== 0) return;
    const intent = useEditor.getState();
    if (intent.pdfTool && slide.documentPage?.ext === 'pdf') {
      e.preventDefault();
      if (intent.sourceConversion || intent.saving || intent.pdfDrawing) return;
      if (intent.editing) finishTextEditing();
      cancelPdfPointer();
      // Permission precedes even a local preview; accepting it creates no edit.
      if (!allowSourceContent(slide.id)) return;
      const now = useEditor.getState();
      if (!now.doc || now.slideId !== slide.id || !now.pdfTool) return;
      stage.current?.focus();
      if (now.pdfTool === 'write') {
        const look = currentLook();
        if (!look) return;
        const box = pdfWords(slide, pageSize, pagePoint(e), look);
        useEditor.setState({ pdfTool: null });
        noteMade(box.id);
        commit(addElement(now.doc, slide.id, box), { select: [box.id] });
        startEditing(box.id);
        return;
      }
      pdfPointer.current = {
        id: newId(),
        pointerId: e.pointerId,
        slideId: slide.id,
        before: now.doc,
        tool: now.pdfTool,
        points: [pagePoint(e)],
      };
      useEditor.setState({ pdfDrawing: true });
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }
    const target = e.target as HTMLElement;
    const p = pointOf(e);
    const handle = target.closest<HTMLElement>('[data-handle]')?.dataset['handle'];
    const guide = target.closest<HTMLElement>('[data-guide-axis]');
    // Typing in a box: clicks inside it place the caret, even if the box sits below other objects.
    if (intent.editing) {
      if (target.closest<HTMLElement>('[data-editing]')?.dataset['element'] === intent.editing) return;
      finishTextEditing();
    }
    e.preventDefault();
    stage.current?.focus();
    const now = useEditor.getState();
    if (!now.doc) return;
    if (guide) {
      const axis = guide.dataset['guideAxis'];
      const index = Number(guide.dataset['guideIndex']);
      if (
        (axis === 'x' || axis === 'y') &&
        Number.isInteger(index) &&
        slide.guides?.[axis][index] !== undefined
      ) {
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { kind: 'guide', axis, index, startDoc: now.doc };
        beginGesture();
      }
      return;
    }
    if (handle && selected.length > 1) {
      if (!allowSourceContent(slide.id)) return;
      // Several elements: resized or turned together by the box round them.
      e.currentTarget.setPointerCapture(e.pointerId);
      const ids = selected.map((el) => el.id);
      const box = unionOf(selected.map((el) => boundsOf(el))) ?? { x: 0, y: 0, width: 0, height: 0 };
      drag.current =
        handle === 'rotate'
          ? {
              kind: 'groupRotate',
              ids,
              startDoc: now.doc,
              center: centerOf(box),
              from: angleOf(centerOf(box), p),
            }
          : {
              kind: 'groupResize',
              ids,
              handle: handle as Handle,
              startDoc: now.doc,
              box,
              lines: linesWithout(ids),
            };
      beginGesture();
      return;
    }
    if (handle && single) {
      if (!allowSourceContent(slide.id)) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      if (handle === 'rotate') {
        drag.current = { kind: 'rotate', id: single.id, startDoc: now.doc, frame: single.frame };
      } else {
        drag.current = {
          kind: 'resize',
          id: single.id,
          handle: handle as Handle,
          startDoc: now.doc,
          frame: single.frame,
          rotation: single.rotation ?? 0,
          lines: linesWithout([single.id]),
          // Pictures and videos keep their proportions; Shift does it for anything.
          keepRatio: single.kind === 'image' || single.kind === 'video',
        };
      }
      beginGesture();
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    const additive = e.shiftKey || (platform === 'darwin' ? e.metaKey : e.ctrlKey);
    const hit = hitTest(elements, p, 6 / scale);
    if (hit) {
      const repeat =
        !additive &&
        previous?.slide === slide &&
        previous.top === hit &&
        previous.selection === now.selection &&
        Math.hypot(p.x - previous.point.x, p.y - previous.point.y) * scale <= CLICK_DISTANCE_PX;
      const pressed = repeat ? previous.picked : hit;
      let ids = now.selection;
      const members = groupedSelection(elements, [pressed]);
      const insideSelectedGroup = members.length > 1 && members.every((id) => ids.includes(id));
      if (additive)
        ids = members.every((id) => ids.includes(id))
          ? ids.filter((id) => !members.includes(id))
          : [...ids, ...members];
      else if (!ids.includes(pressed)) ids = members;
      select(ids, { expandGroups: additive });
      ids = useEditor.getState().selection;
      if (!ids.includes(pressed)) return;
      const picked =
        repeat && !insideSelectedGroup ? (hitTest(elements, p, 6 / scale, pressed) ?? hit) : pressed;
      const moving = elements.filter((el) => ids.includes(el.id));
      drag.current = {
        kind: 'move',
        start: p,
        startDoc: now.doc,
        ids,
        box: unionOf(moving.map((el) => boundsOf(el))) ?? { x: 0, y: 0, width: 0, height: 0 },
        lines: linesWithout(ids),
        dragging: false,
        click: additive
          ? null
          : {
              point: p,
              top: hit,
              picked,
              pressed,
              individual: insideSelectedGroup || picked !== pressed,
              again: now.selection.length === 1 && now.selection[0] === pressed,
              fast: repeat && e.timeStamp - previous.time < DOUBLE_CLICK_MS,
            },
      };
      return;
    }
    if (!additive) select([]);
    drag.current = { kind: 'marquee', start: p, base: additive ? selection : [] };
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const mark = pdfPointer.current;
    if (mark) {
      const now = useEditor.getState();
      if (
        mark.pointerId !== e.pointerId ||
        now.slideId !== mark.slideId ||
        now.doc !== mark.before ||
        now.pdfTool !== mark.tool ||
        now.sourceConversion
      ) {
        cancelPdfPointer();
        return;
      }
      const point = pagePoint(e);
      const last = mark.points.at(-1);
      if (last && Math.hypot(point.x - last.x, point.y - last.y) * scale < 1) return;
      if (mark.tool === 'draw') {
        if (mark.points.length < 4096) mark.points.push(point);
        else mark.points[mark.points.length - 1] = point;
      } else {
        const first = mark.points[0];
        if (!first) {
          cancelPdfPointer();
          return;
        }
        mark.points = [first, point];
      }
      const element = pdfMark(mark.tool, mark.points, mark.id);
      setPdfDraft(element ? { slideId: mark.slideId, before: mark.before, tool: mark.tool, element } : null);
      return;
    }
    const d = drag.current;
    if (!d) return;
    const p = pointOf(e);
    const free = e.altKey || !aids.snap;
    const within = SNAP_PX / scale;
    if (d.kind === 'guide') {
      const base = findSlide(d.startDoc, slide.id)?.guides;
      if (!base) return;
      const value = Math.round(
        Math.max(0, Math.min(d.axis === 'x' ? pageSize.width : pageSize.height, p[d.axis])),
      );
      updateGesture(
        changeSlide(d.startDoc, slide.id, {
          guides: {
            ...base,
            [d.axis]: base[d.axis].map((n, i) => (i === d.index ? value : n)),
          },
        }),
      );
    } else if (d.kind === 'move') {
      const dx = p.x - d.start.x;
      const dy = p.y - d.start.y;
      if (!d.dragging) {
        if (Math.hypot(dx, dy) * scale < DRAG_PX) return;
        if (!allowSourceContent(slide.id)) {
          drag.current = null;
          setGuides(null);
          if (e.currentTarget.hasPointerCapture(e.pointerId))
            e.currentTarget.releasePointerCapture(e.pointerId);
          return;
        }
        d.dragging = true;
        beginGesture();
      }
      const moved = { ...d.box, x: d.box.x + dx, y: d.box.y + dy };
      const snap = free ? null : snapMove(moved, d.lines, within);
      updateGesture(
        moveElements(d.startDoc, slide.id, d.ids, { x: dx + (snap?.dx ?? 0), y: dy + (snap?.dy ?? 0) }),
      );
      setGuides(snap && (snap.guides.x.length || snap.guides.y.length) ? snap.guides : null);
    } else if (d.kind === 'resize') {
      let frame = resizeFrame({ frame: d.frame, rotation: d.rotation }, d.handle, p, {
        keepRatio: d.keepRatio !== e.shiftKey,
        min: 8,
      });
      let shown: Guides | null = null;
      if (!free && d.rotation === 0 && !(d.keepRatio !== e.shiftKey)) {
        const snapped = snapResize(frame, d.handle, d.lines, within);
        frame = snapped.frame;
        shown = snapped.guides.x.length || snapped.guides.y.length ? snapped.guides : null;
      }
      const round = (n: number) => Math.round(n * 100) / 100;
      const next = {
        x: round(frame.x),
        y: round(frame.y),
        width: round(frame.width),
        height: round(frame.height),
      };
      updateGesture(mapElements(d.startDoc, slide.id, [d.id], (el) => ({ ...el, frame: next })));
      setGuides(shown);
    } else if (d.kind === 'groupResize') {
      let box = resizeFrame({ frame: d.box }, d.handle, p, { keepRatio: e.shiftKey, min: 8 });
      let shown: Guides | null = null;
      if (!free && !e.shiftKey) {
        const snapped = snapResize(box, d.handle, d.lines, within);
        box = snapped.frame;
        shown = snapped.guides.x.length || snapped.guides.y.length ? snapped.guides : null;
      }
      updateGesture(scaleElements(d.startDoc, slide.id, d.ids, d.box, box));
      setGuides(shown);
    } else if (d.kind === 'groupRotate') {
      let degrees = angleOf(d.center, p) - d.from;
      if (e.shiftKey) degrees = Math.round(degrees / 15) * 15;
      else if (!free) {
        const quarter = Math.round(degrees / 90) * 90;
        if (Math.abs(degrees - quarter) <= 3) degrees = quarter;
      }
      updateGesture(rotateElements(d.startDoc, slide.id, d.ids, d.center, degrees));
    } else if (d.kind === 'rotate') {
      const rotation = rotationToward(d.frame, p, { step: e.shiftKey, snapWithin: free ? 0 : 3 });
      updateGesture(
        mapElements(d.startDoc, slide.id, [d.id], (el) => {
          const { rotation: _old, ...rest } = el;
          return rotation ? { ...rest, rotation } : rest;
        }),
      );
    } else {
      setMarquee(boxBetween(d.start, p));
    }
  };

  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>, canceled = false) => {
    const mark = pdfPointer.current;
    if (mark) {
      pdfPointer.current = null;
      setPdfDraft(null);
      useEditor.setState({ pdfDrawing: false });
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
      const now = useEditor.getState();
      if (
        mark.pointerId !== e.pointerId ||
        now.doc !== mark.before ||
        now.slideId !== mark.slideId ||
        now.pdfTool !== mark.tool ||
        now.sourceConversion
      ) {
        revokeSourceContent(mark.slideId);
        return;
      }
      const endpoint = pagePoint(e);
      if (mark.tool === 'draw') {
        const last = mark.points.at(-1);
        if (last?.x !== endpoint.x || last.y !== endpoint.y) {
          if (mark.points.length < 4096) mark.points.push(endpoint);
          else mark.points[mark.points.length - 1] = endpoint;
        }
      } else {
        const first = mark.points[0];
        if (!first) {
          revokeSourceContent(mark.slideId);
          return;
        }
        mark.points = [first, endpoint];
      }
      const made = pdfMark(mark.tool, mark.points, mark.id);
      const extent = made ? Math.max(made.frame.width, made.frame.height) * scale : 0;
      if (made && extent >= DRAG_PX) {
        commit(addElement(mark.before, mark.slideId, made), { select: [made.id] });
        sayDone(markMade(mark.tool));
      } else revokeSourceContent(mark.slideId);
      return;
    }
    const d = drag.current;
    drag.current = null;
    setGuides(null);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    if (!d) return;
    if (d.kind === 'marquee') {
      const box = marquee;
      setMarquee(null);
      if (!canceled && box && box.width * scale > DRAG_PX && box.height * scale > DRAG_PX) {
        const inside = visible.filter((el) => overlaps(boundsOf(el), box)).map((el) => el.id);
        select([...new Set([...d.base, ...inside])]);
      }
      return;
    }
    // Change the pick only on a click. A drag still moves the object held when the pointer went down.
    if (!canceled && d.kind === 'move' && !d.dragging && d.click) {
      const { picked, individual, pressed } = d.click;
      const words = elements.find((el) => el.id === pressed);
      const beneath = elements.find((el) => el.id === picked);
      if (words?.kind === 'text' && !words.groupId && (beneath === words || beneath?.kind !== 'text')) {
        const at = { x: e.clientX, y: e.clientY };
        // Words clicked once more are typed in there, slowly or fast (other words under them: those are chosen, as
        // before); an empty box at once, as it says.
        if (d.click.again || (words.text.trim() === '' && !legacyFontOf(words))) {
          startEditing(pressed, d.click.fast ? { ...at, word: true } : at);
          return;
        }
        typeAt.current = { id: pressed, at };
      }
      if (individual) select([picked], { expandGroups: false });
      else if (d.ids.length > 1) select([picked]);
      lastClick.current = {
        ...d.click,
        slide,
        selection: useEditor.getState().selection,
        time: e.timeStamp,
      };
      return;
    }
    endGesture();
  };

  const onPointerCancel = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (pdfPointer.current) {
      cancelPdfPointer();
      useEditor.setState({ pdfTool: null });
      return;
    }
    onPointerUp(e, true);
  };

  const onClick = (e: React.MouseEvent<HTMLDivElement>) => {
    // Chromium counts the clicks in a double-click. The second press may land on a new selection handle.
    if (e.detail !== 1) return;
    const click = lastClick.current;
    firstClick.current = { slide, pressed: click?.slide === slide ? click.pressed : null };
  };

  const onDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const first = firstClick.current;
    firstClick.current = null;
    lastClick.current = null;
    const now = useEditor.getState();
    if (now.editing || now.pdfTool || now.pdfDrawing) return;
    const textBoxes = visible.filter((element) => element.kind === 'text');
    const pressed = first?.slide === slide ? first.pressed : null;
    const target = textBoxes.some((box) => box.id === pressed)
      ? pressed
      : hitTest(textBoxes, pointOf(e), CLICK_DISTANCE_PX / scale);
    // Words that are only a picture say why nothing is typed.
    startEditing(target ?? pressed ?? '', { x: e.clientX, y: e.clientY, word: true });
  };

  const openObjectMenu = (at: MenuPlace, point?: Point) => {
    const before = useEditor.getState();
    if (before.pdfTool || before.pdfDrawing || before.sourceConversion) return;
    finishTextEditing();
    const now = useEditor.getState();
    const target = point ? menuTarget(elements, now.selection, point, 6 / scale) : (single?.id ?? null);
    if (point && (!target || !now.selection.includes(target))) select(target ? [target] : []);
    stage.current?.focus({ preventScroll: true });
    setObjectMenu({ at, slideId: slide.id, target });
  };

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape' && (pdfPointer.current || useEditor.getState().pdfTool)) {
      e.preventDefault();
      e.stopPropagation();
      cancelPdfPointer();
      useEditor.setState({ pdfTool: null });
      return;
    }
    // Any other key: a paste after it is a paste of its own.
    pastedInPlaceAt.current = null;
    // Alt places freely while dragging; on its own it must not open the window's menu bar (Windows).
    if (e.key === 'Alt') {
      e.preventDefault();
      return;
    }
    if (editing || e.target !== e.currentTarget) return;
    if (isMenuKey(e)) {
      e.preventDefault();
      e.stopPropagation();
      openObjectMenu(menuBelow(e.currentTarget));
      return;
    }
    // To the tools of what is chosen: Tab and Shift+Tab choose the slide's next thing or the one before on their way out.
    if (e.key === 'F10' && e.altKey) {
      e.preventDefault();
      [
        ...document.querySelectorAll<HTMLElement>(
          '[data-testid="quick-tools"] button:enabled, [data-testid="inspector"] :is(button, input, select):enabled',
        ),
      ]
        .find((tool) => tool.checkVisibility())
        ?.focus();
      return;
    }
    const mod = platform === 'darwin' ? e.metaKey : e.ctrlKey;
    // The letter of a Cmd (Ctrl) key: with a Gujarati or Hindi layout, the Latin one in its place (hunt S3-3).
    const letter = shortcutKey(e).toLowerCase();
    const now = useEditor.getState();
    if (!now.doc) return;
    const step = e.shiftKey ? 10 : 1;
    const arrows: Record<string, Point> = {
      ArrowLeft: { x: -step, y: 0 },
      ArrowRight: { x: step, y: 0 },
      ArrowUp: { x: 0, y: -step },
      ArrowDown: { x: 0, y: step },
    };
    const arrow = arrows[e.key];
    if (arrow && selection.length > 0 && !mod && !e.altKey) {
      e.preventDefault();
      commit(moveElements(now.doc, slide.id, selection, arrow), { coalesce: `nudge:${selection.join(',')}` });
      return;
    }
    if (e.key === 'Tab' && !mod && !e.altKey && visible.length > 0) {
      // The next (or previous) element in order; past the last, Tab goes on to the controls.
      const at = single && !single.hidden ? visible.indexOf(single) : e.shiftKey ? visible.length : -1;
      const next = visible[at + (e.shiftKey ? -1 : 1)];
      if (next) {
        e.preventDefault();
        select([next.id], { expandGroups: false });
      }
      return;
    }
    const words = single?.kind === 'text' || single?.name === WORDS_AS_PRINTED ? single : undefined;
    if (e.key === 'Enter' && words) {
      e.preventDefault();
      startEditing(words.id);
      return;
    }
    // Typing with words chosen changes them, where they were clicked (at their end when chosen another way): the key
    // itself goes to the box, which has the keyboard by then. Backspace after a click takes out a letter, never the box.
    const clicked = typeAt.current?.id === single?.id ? typeAt.current : null;
    if (words && (writes(e, platform === 'darwin') || (e.key === 'Backspace' && clicked))) {
      typeAt.current = null;
      flushSync(() => {
        startEditing(words.id, clicked?.at ?? null);
      });
      return;
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && selection.length > 0) {
      e.preventDefault();
      deleteSelectedObjects();
      return;
    }
    if (mod && letter === 'a') {
      e.preventDefault();
      // A visible member selects its whole group, including hidden members.
      select(visible.map((x) => x.id));
      return;
    }
    // ⌘B, ⌘I and ⌘U (Ctrl on Windows): the text boxes selected, bold, italic or underlined, and back (Session 55,
    // Part 17a, as the Words group's buttons; while typing, the words selected: TextBoxEditor's keys).
    const toggle = { b: 'bold', i: 'italic', u: 'underline' } as const;
    const which = mod && !e.altKey && !e.shiftKey ? toggle[letter as keyof typeof toggle] : undefined;
    if (which) {
      const boxes = elements.filter(
        (el): el is TextElement =>
          el.kind === 'text' && selection.includes(el.id) && legacyFontOf(el) === null,
      );
      const first = boxes[0];
      if (!first) return;
      e.preventDefault();
      const every = (has: (run: TextRun) => boolean) =>
        (first.runs ?? []).some((r) => r.text.trim() !== '') &&
        (first.runs ?? []).filter((r) => r.text.trim() !== '').every(has);
      const patch: TextPatch =
        which === 'bold'
          ? { weight: first.style.fontWeight >= 650 ? 400 : 700 }
          : which === 'italic'
            ? { italic: !every((r) => r.italic === true) }
            : { underline: !every((r) => r.underline === true) };
      commit(
        mapElements(
          now.doc,
          slide.id,
          boxes.map((b) => b.id),
          (el) => (el.kind === 'text' ? styleBox(el, patch) : el),
        ),
      );
      return;
    }
    if (mod && letter === 'd' && selection.length > 0) {
      e.preventDefault();
      duplicateSelectedObjects();
      return;
    }
    // Paste in place (Mod+Shift+V): exactly where they were. (Mod+V comes as the window's paste.)
    if (mod && e.shiftKey && letter === 'v') {
      e.preventDefault();
      pastedInPlaceAt.current = e.timeStamp;
      pasteSelectedObjects(true);
    }
  };

  // The window's Copy, Cut and Paste (the Edit menu and its keys) while the slide has the focus.
  const onCopy = (e: React.ClipboardEvent<HTMLDivElement>) => {
    if (editing || e.target !== e.currentTarget || selection.length === 0) return;
    e.preventDefault();
    copySelectedObjects();
  };
  const onCut = (e: React.ClipboardEvent<HTMLDivElement>) => {
    if (editing || e.target !== e.currentTarget || selection.length === 0) return;
    e.preventDefault();
    copySelectedObjects(true);
  };
  const onPaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    if (editing || e.target !== e.currentTarget) return;
    e.preventDefault();
    // Mod+Shift+V can also come as a paste: it was handled as Paste in place.
    const inPlaceAt = pastedInPlaceAt.current;
    pastedInPlaceAt.current = null;
    if (inPlaceAt !== null && e.timeStamp - inPlaceAt < 300) return;
    pasteSelectedObjects();
  };

  // Nothing on it, of its own or behind it: what to do is said on it.
  const empty = visible.length === 0 && fixed.length === 0 && !slide.documentPage && !slide.deck;

  const status =
    selected.length === 0
      ? 'Nothing selected'
      : single
        ? `${elementDescription(single)} selected, at ${Math.round(single.frame.x)}, ${Math.round(single.frame.y)}, ${Math.round(single.frame.width)} by ${Math.round(single.frame.height)}`
        : `${selected.length} elements selected`;

  return (
    <div className="flex min-w-0 flex-1 flex-col bg-ink">
      <div
        ref={area}
        className={cx('relative min-h-0 flex-1', zoom === 'fit' ? 'overflow-hidden' : 'overflow-auto')}
        data-testid="editor-canvas-area"
      >
        {/* Zoomed in, the room the slide takes (with its room round it): the area scrolls over it. */}
        {zoom !== 'fit' && (
          <div aria-hidden="true" style={{ width: left + width + pad, height: top + height + pad }} />
        )}
        <div
          ref={stage}
          role="application"
          aria-roledescription={slideWord(doc)}
          aria-label={`The ${slideWord(doc)}. Tab chooses the next element, the arrow keys move it (Shift for ten pixels), Enter types in a text box, Delete removes. Shift plus F10 opens the object menu, Alt plus F10 goes to its tools. Copy, Cut and Paste work on elements; Shift with Paste puts them exactly where they were.`}
          aria-describedby="editor-canvas-status"
          tabIndex={0}
          data-testid="editor-canvas"
          data-scale={scale.toFixed(4)}
          data-fit={fit.toFixed(4)}
          // The line says where a black slide ends on a black colour's ground.
          className="absolute touch-none shadow-[0_0_0_1px_var(--color-line-strong)] outline-offset-4 select-none"
          style={{ left, top, width, height, cursor: pdfTool ? 'crosshair' : undefined }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerCancel}
          onLostPointerCapture={() => {
            if (pdfPointer.current) cancelPdfPointer();
          }}
          onClick={onClick}
          onDoubleClick={onDoubleClick}
          onContextMenu={(e) => {
            if (e.target instanceof Element && e.target.closest('[data-editing]')) return;
            e.preventDefault();
            openObjectMenu(menuPlace(e), e.clientX === 0 && e.clientY === 0 ? undefined : pointOf(e));
          }}
          {...dragsOver((e) => {
            if (!e.dataTransfer.types.includes('Files')) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
          })}
          onDrop={(e) => {
            if (!e.dataTransfer.types.includes('Files')) return;
            e.preventDefault();
            if (e.dataTransfer.files.length !== 1) {
              tell('Drop one picture at a time.');
              return;
            }
            const file = e.dataTransfer.files.item(0);
            if (file) onPictureDrop(file, pagePoint(e));
          }}
          onKeyDown={onKeyDown}
          onCopy={onCopy}
          onCut={onCut}
          onPaste={onPaste}
        >
          <div
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              width: pageSize.width,
              height: pageSize.height,
              transform: `scale(${scale})`,
              transformOrigin: '0 0',
              // The slide as it was made in a contrast theme too, and what is drawn over it (its selection, handles and
              // guides) in the colours that are seen on a slide.
              forcedColorAdjust: 'none',
            }}
          >
            <div
              data-a11y-picture
              data-testid="editor-slide"
              data-preview-motion={previewAt === null ? undefined : 'true'}
              style={{
                position: 'absolute',
                inset: 0,
                overflow: 'hidden',
                background: rendered.background ?? '#000000',
              }}
            >
              {background?.mediaId && <CueStill mediaId={background.mediaId} props={background.props} />}
              <SlideBackdropView slide={rendered} />
              {ground?.map((el) => (
                <ElementView key={el.id} el={el} media="still" />
              ))}
              {fixed.length > 0 && (
                <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }} data-master-content="">
                  {fixed.map((el) => [
                    el.id === wholeUnder ? wholeDarkening : null,
                    <ElementView
                      key={el.id}
                      el={el}
                      media="still"
                      previewAt={previewAt ?? undefined}
                      band={
                        slide.darken?.kind === 'band' && darkensBehind(el) ? slide.darken.strength : undefined
                      }
                    />,
                  ])}
                </div>
              )}
              {/* Each text box's measure, for the inspector (words past the box, the size drawn); what the
                slide's transliteration is of, for its words' lang (Sessions 31–36, I18N-4). */}
              <TranslitSourceContext.Provider value={translitSource(visible)}>
                <MeasureContext.Provider value={keepMeasure}>
                  {ground && (
                    <div data-page-words="" style={{ opacity: 0 }}>
                      {visible.map(
                        (el) =>
                          el.ofPage &&
                          el.kind === 'text' && <ElementView key={el.id} el={el} media="still" />,
                      )}
                    </div>
                  )}
                  {drawn.map((el) => [
                    // Darkening behind the words (Sessions 31–36, SLD-3), as the screens draw it.
                    el.id === wholeUnder ? wholeDarkening : null,
                    el.id === editing && el.kind === 'text' ? (
                      <TextBoxEditor key={el.id} el={el} slideId={slide.id} at={editingAt} />
                    ) : (
                      <ElementView
                        key={el.id}
                        el={el}
                        media="still"
                        previewAt={previewAt ?? undefined}
                        band={
                          slide.darken?.kind === 'band' && darkensBehind(el)
                            ? slide.darken.strength
                            : undefined
                        }
                      />
                    ),
                  ])}
                </MeasureContext.Provider>
              </TranslitSourceContext.Provider>
              {/* Over what is cut off this page: the screens and a saved PDF leave it out. */}
              {kept.pageCrop && (
                <div
                  data-testid="page-cut"
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    left: kept.pageCrop.x,
                    top: kept.pageCrop.y,
                    width: kept.width,
                    height: kept.height,
                    boxShadow: `0 0 0 ${String(pageSize.width + pageSize.height)}px rgb(0 0 0 / 60%)`,
                    pointerEvents: 'none',
                  }}
                />
              )}
            </div>
            {visiblePdfDraft && (
              <div
                data-testid="pdf-mark-preview"
                aria-hidden="true"
                style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none' }}
              >
                <ElementView el={visiblePdfDraft} media="still" />
              </div>
            )}
            {/* While a mark's tool is on a drag draws; the last mark's handles come as the tool goes. */}
            {!pdfTool && (
              <Selection elements={selected} scale={scale} handles={!editing && single !== undefined} />
            )}
            {aids.grid && (
              <svg
                data-testid="editor-grid"
                aria-hidden="true"
                width={pageSize.width}
                height={pageSize.height}
                className="pointer-events-none absolute inset-0"
              >
                <defs>
                  <pattern id="editor-grid-pattern" width={50} height={50} patternUnits="userSpaceOnUse">
                    <path
                      d="M50 0 H0 V50"
                      fill="none"
                      stroke="#9aa9cf"
                      strokeOpacity="0.4"
                      strokeWidth={1 / scale}
                    />
                  </pattern>
                </defs>
                <rect width="100%" height="100%" fill="url(#editor-grid-pattern)" />
              </svg>
            )}
            {aids.guides && (
              <div data-testid="editor-guides" className="pointer-events-none absolute inset-0">
                <GuideLines
                  editable
                  guides={slide.guides ?? { x: [pageSize.width / 2], y: [pageSize.height / 2] }}
                  doc={pageSize}
                  scale={scale}
                />
              </div>
            )}
            {aids.rulers && (
              <svg
                data-testid="editor-rulers"
                aria-hidden="true"
                width={pageSize.width}
                height={pageSize.height}
                // Beside the slide, on the window's own ground.
                className="pointer-events-none absolute inset-0 overflow-visible forced-color-adjust-auto"
              >
                {Array.from({ length: Math.floor(pageSize.width / ruled) + 1 }, (_, i) => (
                  <text
                    key={`x${i}`}
                    x={i * ruled}
                    y={-8 / scale}
                    fill="var(--color-muted)"
                    fontSize={11 / scale}
                  >
                    {i * ruled}
                  </text>
                ))}
                {Array.from({ length: Math.floor(pageSize.height / ruled) + 1 }, (_, i) => (
                  <text
                    key={`y${i}`}
                    x={-5 / scale}
                    y={i * ruled}
                    textAnchor="end"
                    fill="var(--color-muted)"
                    fontSize={11 / scale}
                  >
                    {i * ruled}
                  </text>
                ))}
              </svg>
            )}
            {visible.map(
              (el) =>
                el.kind === 'text' &&
                el.id !== editing &&
                el.text.trim() === '' && <WriteHere key={el.id} el={el} scale={scale} />,
            )}
            {!editing && selected.length > 1 && <GroupBox elements={selected} scale={scale} />}
            {guides && <GuideLines guides={guides} doc={pageSize} scale={scale} />}
            <SafeAreas slide={pageSize} scale={scale} />
            {marquee && (
              <div
                data-testid="editor-marquee"
                style={{
                  position: 'absolute',
                  left: marquee.x,
                  top: marquee.y,
                  width: marquee.width,
                  height: marquee.height,
                  border: `${1 / scale}px solid var(--color-selection)`,
                  background: 'color-mix(in srgb, var(--color-selection) 12%, transparent)',
                  pointerEvents: 'none',
                }}
              />
            )}
          </div>
        </div>
        {empty && !editing && (
          <div
            className="pointer-events-none absolute grid place-items-center"
            style={{ left, top, width, height }}
          >
            <Button
              size="lg"
              icon={Type}
              className="pointer-events-auto"
              data-testid="empty-slide-write"
              onClick={addTextBox}
            >
              Click here to write
            </Button>
          </div>
        )}
        <p id="editor-canvas-status" className="sr-only" aria-live="polite" data-testid="editor-status">
          {status}
        </p>
      </div>
      <EditorLine doing={doing} chosen={selected} empty={empty} cut={kept.pageCrop !== undefined} fit={fit} />
      {objectMenu?.slideId === slide.id && (
        <ObjectMenu
          at={objectMenu.at}
          slide={slide}
          target={objectMenu.target}
          onClose={() => setObjectMenu(null)}
        />
      )}
    </div>
  );
}

/** A box with no words yet says so, on the slide in this window alone. */
function WriteHere({ el, scale }: { el: TextElement; scale: number }) {
  const { x, y, width, height } = el.frame;
  return (
    <span
      data-testid="write-here"
      className="pointer-events-none absolute grid place-items-center text-center"
      style={{
        left: x,
        top: y,
        width,
        height,
        outline: `${1.5 / scale}px dashed currentColor`,
        color: el.style.color,
        opacity: 0.7,
        fontSize: Math.min(18 / scale, height * 0.6),
      }}
    >
      Click here to write
    </span>
  );
}

/** The slide's background picture or video (its cue), behind everything, as a still. */
function CueStill({ mediaId, props }: { mediaId: string; props: string }) {
  let settings: { media?: 'image' | 'video'; fit?: 'fit' | 'fill' | 'stretch' } = {};
  try {
    settings = JSON.parse(props) as typeof settings;
  } catch {
    // The defaults.
  }
  const media = useMediaKind(mediaId) ?? settings.media ?? 'image';
  return (
    <span style={{ position: 'absolute', inset: 0 }}>
      <MediaStill mediaId={mediaId} media={media} fit={settings.fit ?? 'fit'} />
    </span>
  );
}

/** Whether a media item is a picture or a video, from the library's list. */
function useMediaKind(mediaId: string): 'image' | 'video' | null {
  const kind = useMedia((s) => s.media.find((m) => m.id === mediaId)?.kind);
  return kind === 'image' || kind === 'video' ? kind : null;
}

/** The handles of a box on the slide, the same size on the screen at every zoom (`px`: a screen pixel, on the slide). */
function Handles({
  name = 'handle',
  shown,
  turns,
  width,
  height,
  px,
}: {
  name?: string;
  shown: readonly Handle[];
  /** Whether it can be turned: the round one above it. */
  turns: boolean;
  width: number;
  height: number;
  px: number;
}) {
  const size = HANDLE_PX * px;
  const round = size * 1.3;
  const look = {
    position: 'absolute',
    ['--handle-px' as string]: `${String(px)}px`,
    border: `${px}px solid var(--color-selection)`,
    pointerEvents: 'auto',
  } as const;
  /** Along a side: what is left of it lies outside the box, and only HANDLE_IN_PX on the words at its edge. */
  const along = (at: number, length: number) =>
    at * length - size / 2 + (2 * at - 1) * (size / 2 - HANDLE_IN_PX * px);
  return (
    <>
      {shown.map((h) => (
        <span
          key={h}
          data-handle={h}
          data-editor-handle={h}
          data-testid={`${name}-${h}`}
          style={{
            ...look,
            left: along(HANDLE_AT[h].x, width),
            top: along(HANDLE_AT[h].y, height),
            width: size,
            height: size,
            borderRadius: 2 * px,
            cursor: CURSOR[h],
          }}
        />
      ))}
      {turns && (
        <>
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              left: width / 2 - px / 2,
              top: -28 * px,
              width: px,
              height: 28 * px,
              background: 'var(--color-selection)',
            }}
          />
          <span
            data-handle="rotate"
            data-editor-handle="rotate"
            data-testid={`${name}-rotate`}
            style={{
              ...look,
              left: width / 2 - round / 2,
              top: -28 * px - round / 2,
              width: round,
              height: round,
              borderRadius: '50%',
            }}
          />
        </>
      )}
    </>
  );
}

/** Outlines round the selected elements, and handles to resize and turn one. */
function Selection({
  elements,
  scale,
  handles,
}: {
  elements: SlideElement[];
  scale: number;
  handles: boolean;
}) {
  const px = 1 / scale;
  return (
    <>
      {elements.map((el) => {
        const f = el.frame;
        const line = el.kind === 'shape' && el.shape === 'line';
        const shown = !handles
          ? []
          : line
            ? (['w', 'e'] as Handle[])
            : HANDLES.filter(
                (h) =>
                  h.length === 2 || (h === 'n' || h === 's' ? f.width : f.height) * scale >= SIDE_HANDLE_PX,
              );
        return (
          <div
            key={el.id}
            data-testid="selection"
            data-selected={el.id}
            style={{
              position: 'absolute',
              left: f.x,
              top: f.y,
              width: f.width,
              height: f.height,
              transform: el.rotation ? `rotate(${el.rotation}deg)` : undefined,
              outline: `${2 * px}px solid var(--color-selection)`,
              pointerEvents: 'none',
            }}
          >
            <Handles shown={shown} turns={handles} width={f.width} height={f.height} px={px} />
          </div>
        );
      })}
    </>
  );
}

/** The box round several selected elements, with handles to resize and turn them together. */
function GroupBox({ elements, scale }: { elements: SlideElement[]; scale: number }) {
  const box = unionOf(elements.map((el) => boundsOf(el)));
  if (!box) return null;
  const px = 1 / scale;
  return (
    <div
      data-testid="group-box"
      style={{
        position: 'absolute',
        left: box.x,
        top: box.y,
        width: box.width,
        height: box.height,
        outline: `${px}px dashed var(--color-selection)`,
        pointerEvents: 'none',
      }}
    >
      <Handles name="group-handle" shown={HANDLES} turns width={box.width} height={box.height} px={px} />
    </div>
  );
}

/** The lines something snapped to, across the whole slide. */
function GuideLines({
  guides,
  doc,
  scale,
  editable = false,
}: {
  guides: Guides;
  doc: Pick<EditDoc, 'width' | 'height'>;
  scale: number;
  editable?: boolean;
}) {
  const px = 1 / scale;
  const grab = editable ? 8 * px : px;
  const line = {
    position: 'absolute',
    ...(editable ? {} : guideLine(px)),
    pointerEvents: editable ? 'auto' : 'none',
  } as const;
  return (
    <>
      {guides.x.map((x, i) => (
        <div
          key={`x${i}`}
          data-testid="guide"
          data-x={x}
          data-guide-axis={editable ? 'x' : undefined}
          data-guide-index={editable ? i : undefined}
          style={{
            ...line,
            left: x - grab / 2,
            top: 0,
            width: grab,
            height: doc.height,
            cursor: editable ? 'col-resize' : undefined,
          }}
        >
          {editable && (
            <div
              style={{
                position: 'absolute',
                left: grab / 2,
                top: 0,
                width: px,
                height: '100%',
                ...guideLine(px),
              }}
            />
          )}
        </div>
      ))}
      {guides.y.map((y, i) => (
        <div
          key={`y${i}`}
          data-testid="guide"
          data-y={y}
          data-guide-axis={editable ? 'y' : undefined}
          data-guide-index={editable ? i : undefined}
          style={{
            ...line,
            top: y - grab / 2,
            left: 0,
            height: grab,
            width: doc.width,
            cursor: editable ? 'row-resize' : undefined,
          }}
        >
          {editable && (
            <div
              style={{
                position: 'absolute',
                top: grab / 2,
                left: 0,
                height: px,
                width: '100%',
                ...guideLine(px),
              }}
            />
          )}
        </div>
      ))}
    </>
  );
}
