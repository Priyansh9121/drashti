import { baseKeymap, chainCommands } from 'prosemirror-commands';
import { history, redo, redoDepth, undo, undoDepth } from 'prosemirror-history';
import { keymap } from 'prosemirror-keymap';
import type { Mark, Node as PMNode } from 'prosemirror-model';
import { EditorState, Plugin, TextSelection } from 'prosemirror-state';
import type { MarkViewConstructor } from 'prosemirror-view';
import { Decoration, DecorationSet, EditorView } from 'prosemirror-view';
import type { CSSProperties } from 'react';
import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { TextElement, TextRun } from '../../../../shared/slides/model';
import { drawnLines } from '../../../../shared/words/text-lists';
import { sourceLineCut } from '../../../../shared/decks/source-fit';
import { htmlLang, TranslitSourceContext } from '../../render/letters/lang';
import { useDeckWordsShift } from '../../render/letters/first-line-shift';
import type { TranslitSource } from '../../../../shared/slides/model';
import {
  listMarkerBoxStyle,
  listMarkerStyle,
  paragraphLineStyle,
  runStyle,
  stretched,
  textBoxStyle,
  useShrinkToFit,
} from '../../render/slide/SlideView';
import {
  allowSourceContent,
  commit,
  currentLook,
  justPut,
  redo as redoStep,
  revokeSourceContent,
  startEditing,
  stopEditing,
  type TypeAt,
  undo as undoStep,
  useEditor,
} from '../editor-store';
import { deleteElements, findSlide, mapElements } from '../ops';
import type { LineAttrs, Look } from './runs-doc';
import {
  docOf,
  indentLine,
  joinLineDown,
  joinLineUp,
  lookOf,
  outdentLine,
  pasteText,
  runsOf,
  sameWords,
  splitLine,
  textSchema,
  toggleWords,
  unlistAtStart,
  withRuns,
  wordAround,
} from './runs-doc';

/*
 * Typing in a text box, in place on the slide: a ProseMirror editor drawn
 * exactly as the output draws the box. Input methods (Gujarati, Hindi)
 * work as in any text field; pasted text comes in as plain text. The words
 * go into the document when typing ends (Esc, a click elsewhere, saving),
 * as one step for the editor's Undo; inside the box, Undo undoes typing.
 */

interface ActiveText {
  view: EditorView;
  elementId: string;
  /** Put the typed words into the document (one step for Undo). */
  commit: () => void;
}

let active: ActiveText | null = null;

/** The text box being typed in, if any (the inspector styles its selected words). */
export function activeText(): ActiveText | null {
  return active;
}

/**
 * Put the typed words into the document and stop typing. The box stays chosen, so the keyboard goes from its words to
 * the slide, where the arrows move the box and Delete takes it away.
 */
export function finishTextEditing(): void {
  const words = active?.view;
  active?.commit();
  if (words?.hasFocus())
    words.dom.closest<HTMLElement>('[data-testid="editor-canvas"]')?.focus({ preventScroll: true });
  stopEditing();
}

/**
 * As finishTextEditing, and how to go on typing where the caret was (a Save in the middle of a word): `name` gives the
 * box's id by then. Null when nothing was being typed in.
 */
export function pauseTyping(): ((name?: (id: string) => string) => void) | null {
  const typing = useEditor.getState().editing !== null ? active : null;
  // Where the page has it: the typing hears of an arrow a moment after it, and the Save may come between.
  const at = typing && getSelection();
  const caret = typing?.view.coordsAtPos(
    at?.focusNode && typing.view.dom.contains(at.focusNode)
      ? typing.view.posAtDOM(at.focusNode, at.focusOffset)
      : typing.view.state.selection.head,
  );
  finishTextEditing();
  return typing && caret
    ? (name = (id) => id) => {
        startEditing(name(typing.elementId), { x: caret.left, y: (caret.top + caret.bottom) / 2 });
      }
    : null;
}

/**
 * Undo, from the editor's button, the keys or the menu (Session 55, Part 17a: every change, typing too): while typing,
 * the typing's last step, the keyboard staying in the box; with no typing left to undo, the typing ends and the
 * editor's last change goes.
 */
export function undoAny(): void {
  const typing = useEditor.getState().editing !== null ? active : null;
  if (typing && Number(undoDepth(typing.view.state)) > 0) {
    undo(typing.view.state, typing.view.dispatch);
    typing.view.focus();
    return;
  }
  const steps = useEditor.getState().past.length;
  if (typing) finishTextEditing();
  // A box with nothing typed in it went as the typing ended: that was the change taken back.
  if (useEditor.getState().past.length >= steps) undoStep();
}

/** Redo, as Undo: the typing's last undone step while typing, else the editor's (once typing has ended). */
export function redoAny(): void {
  const typing = useEditor.getState().editing !== null ? active : null;
  if (typing && Number(redoDepth(typing.view.state)) > 0) {
    redo(typing.view.state, typing.view.dispatch);
    typing.view.focus();
    return;
  }
  if (useEditor.getState().future.length === 0) return;
  if (typing) finishTextEditing();
  redoStep();
}

/** Run something once the key that asked for it is done with (a command must not end the editor it runs in). */
function later(run: () => void): boolean {
  queueMicrotask(run);
  return true;
}

/** CSS properties as a style attribute. */
function cssText(style: CSSProperties): string {
  return Object.entries(style)
    .filter(([, v]) => v !== undefined && v !== null)
    .map(([k, v]) => {
      const name = k.startsWith('Webkit') ? `-webkit-${k.slice(6)}` : k;
      return `${name.replace(/[A-Z]/gu, (c) => `-${c.toLowerCase()}`)}: ${String(v)}`;
    })
    .join('; ');
}

/** How each run's text is drawn: as the renderer draws a run in this box. */
function markViews(el: TextElement, source: TranslitSource | null): Record<string, MarkViewConstructor> {
  return {
    run: (mark: Mark) => {
      const look = mark.attrs['look'] as Look;
      const dom = document.createElement('span');
      dom.setAttribute('style', cssText(runStyle(look, el)));
      const lang = look.lang ?? el.lang;
      if (lang) dom.setAttribute('lang', htmlLang(lang, source));
      if (look.lang) dom.dataset['lang'] = look.lang;
      if (look.legacy) dom.dataset['legacy'] = 'true';
      return { dom };
    },
  };
}

/**
 * A list's lines as the screens draw them (Session 55, Part 17a: render/slide/SlideView.tsx's ListedRuns): each in by its
 * level, its mark in the room before its words, numbers counted as the screens count them. A blank line of a list is
 * in by its level (the caret sits where its words will be) and shows no mark, as on the screens.
 */
function listDecorations(doc: PMNode, el: TextElement): DecorationSet {
  const lines: { node: PMNode; at: number }[] = [];
  doc.forEach((node, at) => {
    lines.push({ node, at });
  });
  const paragraphs = drawnLines(runsOf(doc));
  const decorations: Decoration[] = [];
  let paragraphIndex = -1;
  lines.forEach(({ node, at }, i) => {
    const attrs = node.attrs as LineAttrs;
    const previous = lines[i - 1]?.node.attrs as LineAttrs | undefined;
    const continued = previous?.brk?.softBreak === true;
    if (!continued) paragraphIndex += 1;
    const drawn = paragraphs[paragraphIndex];
    const first: Omit<TextRun, 'text'> = {
      ...(attrs.paragraph ? { paragraph: attrs.paragraph } : {}),
      ...(node.firstChild?.isText ? lookOf(node.firstChild.marks) : (attrs.brk ?? {})),
    };
    if (!attrs.list && !first.paragraph) return;
    const size = first.size ?? el.style.fontSize;
    const line = drawn?.mark.mark ? drawn.mark : { mark: attrs.list, level: attrs.level, label: null };
    const style = paragraphLineStyle(line, size, first.paragraph, {
      before: !continued && (el.style.spaceAtTextEdges === true || i > 0),
      after: !attrs.brk?.softBreak && (el.style.spaceAtTextEdges === true || i < lines.length - 1),
      lineCut: sourceLineCut(el.style),
    });
    decorations.push(
      Decoration.node(at, at + node.nodeSize, {
        style: cssText(continued ? { ...style, textIndent: undefined } : style),
      }),
    );
    const mark = drawn?.mark.mark;
    if (!mark || continued) return;
    const label = line.label ?? first.paragraph?.bullet ?? null;
    decorations.push(
      Decoration.widget(
        at + 1,
        () => {
          const dom = document.createElement('span');
          dom.setAttribute('aria-hidden', 'true');
          dom.setAttribute('contenteditable', 'false');
          dom.dataset['listMarker'] = mark;
          dom.setAttribute('style', cssText(listMarkerBoxStyle({ mark, label: line.label }, first, el)));
          if (label !== null) dom.textContent = label;
          else {
            const shape = document.createElement('span');
            shape.setAttribute('style', cssText(listMarkerStyle(mark, first)));
            dom.append(shape);
          }
          return dom;
        },
        {
          side: -1,
          key: `${String(i)}:${mark}:${String(label)}:${String(size)}:${String(first.color)}`,
          ignoreSelection: true,
        },
      ),
    );
  });
  return DecorationSet.create(doc, decorations);
}

/**
 * The words as the document should have them now; an emptied box made here goes away. Words typed in a box just put on
 * the slide are one step for Undo with putting it there, and a box nothing was typed in was never there: an Undo left an
 * empty box behind, which nobody sees.
 */
function commitWords(view: EditorView, elementId: string, slideId: string): void {
  const s = useEditor.getState();
  if (!s.doc) return;
  const slide = findSlide(s.doc, slideId);
  const el = slide?.elements.find((e) => e.id === elementId);
  if (el?.kind !== 'text') return;
  const made = s.made.includes(elementId);
  // On a PDF's page they keep the ink and size they were put there with: the theme's words are for its own ground.
  const langs = slide?.documentPage?.ext === 'pdf' ? undefined : currentLook()?.langs;
  const next = withRuns(el, runsOf(view.state.doc), made ? (langs ?? {}) : undefined);
  const before = made && el.text === '' ? justPut(slideId, elementId) : null;
  if (made && next.text.trim() === '') {
    if (before) useEditor.setState({ doc: before, past: s.past.slice(0, -1), selection: [] });
    else commit(deleteElements(s.doc, slideId, [elementId]), { select: [] });
    return;
  }
  if (!sameWords(next, el))
    commit(
      mapElements(s.doc, slideId, [elementId], () => next),
      { withLast: before !== null },
    );
}

export function TextBoxEditor({
  el,
  slideId,
  at,
}: {
  el: TextElement;
  slideId: string;
  /** Where the double-click was, for the caret; null puts it at the end. */
  at: { x: number; y: number } | null;
}) {
  const box = useRef<HTMLDivElement>(null);
  const mount = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  // The box as it is now (its size and look size a list's marks).
  const boxNow = useRef(el);
  useLayoutEffect(() => {
    boxNow.current = el;
  });
  const [typed, setTyped] = useState(0);
  // What the slide's transliteration is of, for its words' lang (Sessions 31–36, I18N-4).
  const source = useContext(TranslitSourceContext);
  useShrinkToFit(box, mount, el, typed);

  // One editor per box being typed in.
  useEffect(() => {
    const root = mount.current;
    if (!root) return;
    const schema = textSchema(() => ({}));
    const opened = performance.now();
    // Bullets and numbering drawn as the screens draw them (Session 55, Part 17a), from the box as it is now.
    const lists = new Plugin({
      props: {
        decorations: (state) => listDecorations(state.doc, boxNow.current),
      },
    });
    const pm = new EditorView(
      { mount: root },
      {
        state: EditorState.create({
          doc: docOf(schema, el),
          plugins: [
            history(),
            keymap({
              // The typing's own steps; past its first, the editor's (the typing ends first).
              'Mod-z': (state, dispatch) => undo(state, dispatch) || later(undoAny),
              'Mod-y': (state, dispatch) => redo(state, dispatch) || later(redoAny),
              'Shift-Mod-z': (state, dispatch) => redo(state, dispatch) || later(redoAny),
              // A new line (a list going on into it); Backspace and Delete join lines, a list's mark going first.
              Enter: splitLine,
              'Shift-Enter': splitLine,
              Backspace: chainCommands(unlistAtStart, joinLineUp),
              Delete: joinLineDown,
              // A list's line further in, and back out (Session 55, Part 17a); elsewhere Tab is as it was.
              Tab: indentLine,
              'Shift-Tab': outdentLine,
              // The words selected (or what is typed next) bold, italic, underlined, and back.
              'Mod-b': toggleWords('bold', () => boxNow.current.style.fontWeight),
              'Mod-i': toggleWords('italic', () => boxNow.current.style.fontWeight),
              'Mod-u': toggleWords('underline', () => boxNow.current.style.fontWeight),
            }),
            keymap(baseKeymap),
            lists,
          ],
        }),
        markViews: markViews(el, source),
        attributes: {
          'data-testid': 'text-editing',
          role: 'textbox',
          'aria-multiline': 'true',
          'aria-label': 'Words of the text box',
          spellcheck: 'false',
          style: 'inline-size: 100%; flex-shrink: 0; outline: none; caret-color: currentColor',
        },
        dispatchTransaction(tr) {
          if (tr.docChanged) {
            const before = pm.state;
            if (
              !allowSourceContent(slideId, () => {
                if (pm.isDestroyed) return;
                // Moving focus to the notice can update the selection. Keep the
                // proposed words without applying a transaction from stale state.
                pm.dispatch(
                  pm.state === before
                    ? tr
                    : pm.state.tr.replaceWith(0, pm.state.doc.content.size, tr.doc.content),
                );
              })
            )
              return;
          }
          pm.updateState(pm.state.apply(tr));
          setTyped((n) => n + 1);
          // How far the typing's own Undo and Redo go (the editor's buttons offer them: Session 55, Part 17a).
          const typing = { undo: Number(undoDepth(pm.state)), redo: Number(redoDepth(pm.state)) };
          useEditor.setState((s) => ({ textTick: s.textTick + 1, typing }));
          const doc = useEditor.getState().doc;
          const slide = doc ? findSlide(doc, slideId) : undefined;
          if (
            tr.docChanged &&
            typing.undo === 0 &&
            slide?.deck &&
            slide.documentPage &&
            !slide.documentPage.edited &&
            sameWords(withRuns(el, runsOf(pm.state.doc)), el)
          ) {
            revokeSourceContent(slideId);
            queueMicrotask(() => {
              if (active?.view === pm) finishTextEditing();
            });
          }
        },
        // Pasted text arrives as plain text, its lines as lines (a list going on through them), in the look at the caret.
        handlePaste(v, event) {
          const text = event.clipboardData?.getData('text/plain') ?? '';
          v.dispatch(pasteText(v.state, text));
          return true;
        },
        // Nothing is dropped in: words are typed or pasted.
        handleDrop: () => true,
        // The second press of the double-click that opened the box chooses the word there.
        handleDOMEvents: {
          mousedown: (_view, event) => {
            if (event.detail !== 2 || event.timeStamp - opened > 500) return false;
            event.preventDefault();
            typeAt({ x: event.clientX, y: event.clientY, word: true });
            return true;
          },
          // Later the system chooses, and Windows takes the space after the word too: here the word alone, as on a Mac.
          dblclick: (words) => {
            const chosen = getSelection();
            if (!chosen?.rangeCount) return false;
            const { startContainer, startOffset, endContainer, endOffset } = chosen.getRangeAt(0);
            const from = words.posAtDOM(startContainer, startOffset);
            const { doc, tr } = words.state;
            const text = doc.textBetween(from, words.posAtDOM(endContainer, endOffset));
            const word = /^(\S+)\s+$/u.exec(text)?.[1];
            if (word) words.dispatch(tr.setSelection(TextSelection.create(doc, from, from + word.length)));
            return false;
          },
        },
      },
    );
    view.current = pm;
    active = { view: pm, elementId: el.id, commit: () => commitWords(pm, el.id, slideId) };
    pm.focus();
    // The caret where the click was, or after the last word; the word a double-click was on, chosen.
    const typeAt = (place: TypeAt | null) => {
      const pos = place ? pm.posAtCoords({ left: place.x, top: place.y })?.pos : undefined;
      const { doc, tr } = pm.state;
      const word = place?.word && pos !== undefined ? wordAround(doc, pos) : null;
      pm.dispatch(tr.setSelection(word ?? TextSelection.create(doc, pos ?? doc.content.size - 1)));
    };
    typeAt(at);
    return () => {
      if (active?.view === pm) active = null;
      pm.destroy();
      view.current = null;
    };
    // The editor is made once per box, and once more where typing goes on after a Save (`at`: pauseTyping), as what it had
    // to undo is in the document then; later changes to the box reach it below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [el.id, slideId, at]);

  // A new look for the whole box (the inspector): its words are drawn again in it.
  useEffect(() => {
    view.current?.setProps({ markViews: markViews(el, source) });
  }, [el, source]);
  // Its words moved to where PowerPoint puts a deck box's first line, as on the screens (X20).
  const shift = useDeckWordsShift(el);

  return (
    <div
      ref={box}
      data-element={el.id}
      data-editing="true"
      lang={el.lang ? htmlLang(el.lang, source) : undefined}
      style={{
        ...textBoxStyle(el),
        cursor: 'text',
        zIndex: 1,
        outline: '2px dashed var(--color-accent)',
        outlineOffset: 2,
      }}
    >
      <div
        ref={mount}
        // A deck's own box: its words where PowerPoint puts its first line, as the screens draw them (X20).
        style={shift ? { transform: `translateY(calc(var(--fit, 1) * ${String(shift)}px))` } : stretched(el)}
      />
    </div>
  );
}
