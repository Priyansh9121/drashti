import { z } from 'zod';
import type { EngineState } from '../../shared/engine/state';
import {
  BUILT_IN_PIP_LAYOUTS,
  DEFAULT_PIP_LAYOUT_ID,
  findPipLayout,
  isBuiltInPipLayout,
  MAX_PIP_LAYOUTS,
  type PipLayout,
  pipLayoutIdOf,
  pipLayoutSchema,
  type PipLayoutsResult,
  type PipLayoutsState,
} from '../../shared/pip/pip-layouts';

/*
 * Picture in Picture's layouts in the library (alpha.28, P10): the operator's own (made in Edit layouts…, beside the
 * three built in) and the one chosen for the next box, kept in the library's settings and read whole and in bounds:
 * a damaged layout is left out, a chosen one no longer there is Slides big. The built-ins are never changed or deleted
 * (Duplicate makes one of his own from them). As the box up goes into a layout, that layout is the next box's too,
 * as the box's place is remembered (pip-places.ts).
 */

/** The settings they are kept under (app_meta "setting.pip.layouts", "setting.pip.layout"). */
export const PIP_LAYOUTS_SETTING = 'pip.layouts';
export const PIP_LAYOUT_SETTING = 'pip.layout';

export interface PipLayoutsDeps {
  /** The library's settings (db/base/settings.ts). */
  settings: { get(name: string): unknown; set(name: string, value: unknown): void };
  /** A new layout's id. */
  newId: () => string;
  /** Every page that shows the layouts is told (IPC.pip.layoutsChanged). */
  onChanged?: (state: PipLayoutsState) => void;
}

const refused = (message: string): PipLayoutsResult => ({ ok: false, message });

export class PipLayoutsLibrary {
  private own: PipLayout[] | null = null;
  private chosenId: string | null = null;
  /** The box up's layout last seen on the screens. */
  private seen: string | null = null;

  constructor(private readonly deps: PipLayoutsDeps) {}

  /** His own, as the library keeps them (read once; anything damaged left out). */
  private layouts(): PipLayout[] {
    if (this.own === null) {
      const kept = this.deps.settings.get(PIP_LAYOUTS_SETTING);
      const list = Array.isArray(kept) ? (kept as unknown[]) : [];
      this.own = list
        .map((raw) => pipLayoutSchema.safeParse(raw))
        .flatMap((r) => (r.success && !isBuiltInPipLayout(r.data.id) ? [r.data] : []))
        .slice(0, MAX_PIP_LAYOUTS);
    }
    return this.own;
  }

  /** The layout chosen for the next box: Slides big until another is chosen, or when that one is gone. */
  chosen(): string {
    if (this.chosenId === null) {
      const kept = z.string().safeParse(this.deps.settings.get(PIP_LAYOUT_SETTING));
      this.chosenId = kept.success ? kept.data : DEFAULT_PIP_LAYOUT_ID;
    }
    return findPipLayout(this.chosenId, this.layouts()) ? this.chosenId : DEFAULT_PIP_LAYOUT_ID;
  }

  state(): PipLayoutsState {
    return { own: [...this.layouts()], chosenId: this.chosen() };
  }

  /** A layout by its id: a built-in or one of his own (the engine's lookup). */
  find(id: string): PipLayout | null {
    return findPipLayout(id, this.layouts());
  }

  private keep(own: PipLayout[]): void {
    this.own = own;
    this.deps.settings.set(PIP_LAYOUTS_SETTING, own);
  }

  private told(id?: string): PipLayoutsResult {
    const state = this.state();
    this.deps.onChanged?.(state);
    return { ok: true, state, ...(id === undefined ? {} : { id }) };
  }

  /** Save one of his own: a new one (an id not among his) under a new id, else changed in place. */
  save(raw: unknown): PipLayoutsResult {
    const parsed = pipLayoutSchema.safeParse(
      raw !== null && typeof raw === 'object' && (raw as { id?: unknown }).id === ''
        ? { ...raw, id: 'new' }
        : raw,
    );
    if (!parsed.success)
      return refused('That layout could not be saved: each box must be wholly on the screen, with a name.');
    const layout = parsed.data;
    if (isBuiltInPipLayout(layout.id))
      return refused('The built-in layouts cannot be changed. Duplicate one to make a layout of your own.');
    const own = this.layouts();
    const at = own.findIndex((l) => l.id === layout.id);
    const name = layout.name.toLocaleLowerCase();
    const others = [...own.filter((l) => l.id !== layout.id), ...BUILT_IN_PIP_LAYOUTS];
    if (others.some((l) => l.name.toLocaleLowerCase() === name))
      return refused(`Another layout is called “${layout.name}”. Choose another name.`);
    if (at < 0) {
      if (own.length >= MAX_PIP_LAYOUTS)
        return refused(
          `Drashti keeps up to ${String(MAX_PIP_LAYOUTS)} layouts of your own. Delete one first.`,
        );
      const made = { ...layout, id: this.deps.newId() };
      this.keep([...own, made]);
      return this.told(made.id);
    }
    this.keep(own.map((l, i) => (i === at ? layout : l)));
    return this.told(layout.id);
  }

  /** Delete one of his own (never a built-in). One chosen goes back to Slides big. */
  remove(id: string): PipLayoutsResult {
    if (isBuiltInPipLayout(id)) return refused('The built-in layouts cannot be deleted.');
    const own = this.layouts();
    if (!own.some((l) => l.id === id)) return refused('That layout is not in the list any more.');
    this.keep(own.filter((l) => l.id !== id));
    if (this.chosenId === id) this.choose(DEFAULT_PIP_LAYOUT_ID, false);
    return this.told();
  }

  /** Choose the layout for the next box (a built-in or his own). */
  choose(id: string, tell = true): PipLayoutsResult {
    if (!this.find(id)) return refused('That layout is not in the list any more.');
    if (this.chosenId !== id || this.deps.settings.get(PIP_LAYOUT_SETTING) !== id) {
      this.chosenId = id;
      this.deps.settings.set(PIP_LAYOUT_SETTING, id);
    }
    return tell ? this.told() : { ok: true, state: this.state() };
  }

  /** The show changed: the box up's layout is the next box's too (once each time it changes). */
  follow(state: EngineState): void {
    const box = state.layers.pip;
    if (!box) {
      this.seen = null;
      return;
    }
    const id = pipLayoutIdOf(box);
    if (id === this.seen) return;
    this.seen = id;
    if (id === this.chosen() || !this.find(id)) return;
    this.choose(id);
  }
}
