import { useState } from 'react';
import type { SlideBackdrop } from '../../../../shared/slides/model';
import { cutText } from '../../../../shared/words/text';
import { editDocSchema } from '../../../../shared/decks/slide-edit';
import { resizePresentation } from '../../../../shared/slides/slide-size';
import { Button, IconButton } from '../../ui/buttons/Button';
import { Dialog } from '../../ui/dialogs/Dialog';
import { Field, NumberInput, Select } from '../../ui/panels/Field';
import { Checkbox } from '../../ui/buttons/Toggle';
import {
  Ban,
  ImagePlus,
  Layers,
  LayoutTemplate,
  Monitor,
  Palette,
  Search,
  Trash2,
} from '../../ui/drawing/icons';
import { MakeBackground } from '../../wallpapers/make/LazyMakeBackground';
import { loadMedia } from '../../library/list/library-store';
import { commit, currentLook, noteMade, showSlide, useEditor } from '../editor-store';
import { applyLayout, ensureMaster } from './design-ops';
import type { Pictures } from '../AddTools';
import { changeSlide, findSlide, setBackdrop } from '../ops';
import { finishTextEditing } from '../words/TextBoxEditor';
import { ColourTool } from '../ColourTool';
import { MediaPicker } from './MediaPicker';
import { Cluster, Divider } from './RibbonParts';

const GRADIENT: Extract<SlideBackdrop, { kind: 'gradient' }> = {
  kind: 'gradient',
  from: '#14295c',
  to: '#1d5fd1',
  angle: 90,
};

/** What is behind the slide shown: a colour, a gradient or a picture; none of them, what the presentation has. */
function background(value: SlideBackdrop | null, color: string | null = null, coalesce?: string): void {
  finishTextEditing();
  const s = useEditor.getState();
  const at = s.doc ? findSlide(s.doc, s.slideId) : undefined;
  if (!s.doc || !at || at.deck) return;
  commit(setBackdrop(s.doc, at, value, color), coalesce ? { coalesce } : {});
}

/** The picture behind the slide that was shown when it was asked for, from the library. */
function BackgroundPicker({ onClose }: { onClose: () => void }) {
  const [slideId] = useState(() => useEditor.getState().slideId);
  return (
    <MediaPicker
      title="Choose this slide’s background picture"
      picturesOnly
      onClose={onClose}
      onChoose={(media) => {
        if (media.kind === 'image' && useEditor.getState().slideId === slideId)
          background({ kind: 'picture', mediaId: media.id, fit: 'fill' });
        onClose();
      }}
    />
  );
}

/** Make a background, for the slide that was shown when it was asked for. */
function BackgroundMaker({ onClose }: { onClose: () => void }) {
  const [{ doc, slideId }] = useState(() => useEditor.getState());
  if (!doc) return null;
  return (
    <MakeBackground
      presentationId={doc.presentationId}
      shape={doc}
      onClose={onClose}
      onUse={async (mediaId) => {
        await loadMedia();
        if (useEditor.getState().slideId === slideId) background({ kind: 'picture', mediaId, fit: 'fill' });
      }}
    />
  );
}

/** What is behind the slide, in one press: a colour by its name, a picture, or what the presentation has. */
export function BackgroundTool({ pictures }: { pictures: Pictures }) {
  const slide = useEditor((s) => (s.doc ? findSlide(s.doc, s.slideId) : undefined));
  const [picking, setPicking] = useState(false);
  const [making, setMaking] = useState(false);
  return (
    <>
      <ColourTool
        label="Background of this slide"
        value={slide?.background ?? null}
        testId="quick-background"
        disabled={!slide || Boolean(slide.deck)}
        title={slide?.deck ? 'This slide’s background is the PowerPoint’s own' : undefined}
        before={[
          {
            label: 'Picture from this computer…',
            icon: Monitor,
            disabled: pictures.busy,
            onSelect: pictures.behind,
          },
          {
            label: 'Picture from Drashti’s library…',
            icon: Search,
            disabled: pictures.busy,
            onSelect: () => setPicking(true),
          },
          { label: 'Make a background…', icon: Palette, onSelect: () => setMaking(true) },
          { label: 'As the presentation', icon: Ban, onSelect: () => background(null) },
        ]}
        onChoose={(colour, dragging) => {
          background(null, colour, dragging ? `background:${slide?.id ?? ''}` : undefined);
        }}
      >
        Background
      </ColourTool>
      {picking && <BackgroundPicker onClose={() => setPicking(false)} />}
      {making && <BackgroundMaker onClose={() => setMaking(false)} />}
    </>
  );
}

export function DesignTools() {
  const doc = useEditor((s) => s.doc);
  const slideId = useEditor((s) => s.slideId);
  const slide = doc ? findSlide(doc, slideId) : undefined;
  const [picking, setPicking] = useState(false);
  const [sizing, setSizing] = useState(false);
  const backdrop = slide?.design?.backdrop;
  const master = doc?.master;
  const isMaster = master?.id === slideId;
  const locked = !slide || Boolean(slide.deck);
  const cue = slide?.cues.some((c) => c.kind === 'background');
  const kind = backdrop?.kind ?? (cue ? 'cue' : slide?.background != null ? 'solid' : 'none');
  const gradient = (patch: Partial<typeof GRADIENT>) => {
    const s = useEditor.getState();
    const old = s.doc ? findSlide(s.doc, s.slideId)?.design?.backdrop : undefined;
    background({ ...(old?.kind === 'gradient' ? old : GRADIENT), ...patch });
  };
  return (
    <>
      <Divider />
      <Cluster name="Background design">
        <div className="flex flex-col gap-1">
          {/* Wide enough for its longest choice (alpha.27, ui-editor12: "Transparent / master", what it shows first,
              was cut at every size). */}
          <Select
            aria-label="Background design"
            data-testid="design-background-kind"
            className="h-7 w-48"
            value={kind}
            disabled={locked}
            onChange={(e) => {
              const choice = e.target.value;
              if (choice === 'picture') {
                finishTextEditing();
                setPicking(true);
              } else if (choice === 'gradient') background(GRADIENT);
              else if (choice === 'solid') background(null, slide?.background ?? '#000000');
              else if (choice === 'none') background(null);
            }}
          >
            <option value="none">As the presentation</option>
            <option value="solid">Colour</option>
            <option value="gradient">Gradient</option>
            <option value="picture">Picture</option>
            {cue && <option value="cue">The picture it has</option>}
          </Select>
          {backdrop?.kind === 'gradient' && (
            <div className="flex items-center gap-1">
              <input
                type="color"
                aria-label="Gradient first colour"
                data-testid="design-gradient-from"
                value={cutText(backdrop.from, 7)}
                onChange={(e) => gradient({ from: e.target.value })}
                className="h-7 w-7 rounded-sm border border-field bg-panel"
              />
              <input
                type="color"
                aria-label="Gradient last colour"
                data-testid="design-gradient-to"
                value={cutText(backdrop.to, 7)}
                onChange={(e) => gradient({ to: e.target.value })}
                className="h-7 w-7 rounded-sm border border-field bg-panel"
              />
              <NumberInput
                aria-label="Gradient angle"
                data-testid="design-gradient-angle"
                className="h-7 w-16"
                min={0}
                max={360}
                value={backdrop.angle}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  if (Number.isFinite(n)) gradient({ angle: Math.max(0, Math.min(360, n)) });
                }}
              />
            </div>
          )}
          {backdrop?.kind === 'picture' && (
            <div className="flex items-center gap-1">
              <IconButton
                size="sm"
                icon={ImagePlus}
                label="Choose another background picture"
                onClick={() => {
                  setPicking(true);
                }}
              />
              <Select
                aria-label="Fit the background picture"
                className="h-7 w-28"
                value={backdrop.fit}
                onChange={(e) => {
                  const fit = e.target.value;
                  if (fit === 'fit' || fit === 'fill' || fit === 'stretch') background({ ...backdrop, fit });
                }}
              >
                <option value="fill">Fill the slide</option>
                <option value="fit">Whole picture</option>
                <option value="stretch">Stretch</option>
              </Select>
            </div>
          )}
        </div>
      </Cluster>
      <Divider />
      <Cluster name="Size and layout">
        <div className="flex flex-col gap-1">
          <Button
            size="sm"
            variant="ghost"
            icon={LayoutTemplate}
            data-testid="design-size"
            disabled={!doc || doc.groups.some((g) => g.slides.some((s) => s.deck))}
            onClick={() => {
              finishTextEditing();
              setSizing(true);
            }}
          >
            Slide size…
          </Button>
          {/* Wide enough for its longest choice (alpha.27, ui-editor12: "Keep placements", what it shows first, and
              "Heading and words" were cut at every size). */}
          <Select
            aria-label="Place the words"
            data-testid="design-layout"
            className="h-7 w-46"
            disabled={locked}
            value={slide?.design?.layout ?? ''}
            onChange={(e) => {
              const layout = e.target.value;
              if (layout !== 'words' && layout !== 'heading-words' && layout !== 'two-columns') return;
              finishTextEditing();
              const s = useEditor.getState();
              const look = currentLook();
              if (!s.doc || !s.slideId || !look) return;
              const before = new Set(findSlide(s.doc, s.slideId)?.elements.map((el) => el.id));
              const next = applyLayout(s.doc, s.slideId, layout, look);
              for (const el of findSlide(next, s.slideId)?.elements ?? [])
                if (!before.has(el.id)) noteMade(el.id);
              commit(next);
            }}
          >
            <option value="">Keep placements</option>
            <option value="words">Words</option>
            <option value="heading-words">Heading and words</option>
            <option value="two-columns">Two columns</option>
          </Select>
        </div>
      </Cluster>
      <Divider />
      <Cluster name="On all slides">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-1">
            <Button
              size="sm"
              variant="ghost"
              icon={Layers}
              data-testid="design-master"
              disabled={!doc || isMaster}
              onClick={() => {
                finishTextEditing();
                const s = useEditor.getState();
                if (!s.doc) return;
                const next = ensureMaster(s.doc);
                commit(next);
                useEditor.setState({ masterReturnId: s.slideId });
                if (next.master) showSlide(next.master.id);
              }}
            >
              What is on all slides…
            </Button>
            <IconButton
              size="sm"
              icon={Trash2}
              label="Take it off every slide"
              disabled={!master}
              onClick={() => {
                finishTextEditing();
                const s = useEditor.getState();
                if (!s.doc) return;
                const first = s.doc.groups.flatMap((g) => g.slides)[0]?.id;
                commit({ ...s.doc, master: null });
                if (isMaster && first) showSlide(first);
              }}
            />
          </div>
          {master && !isMaster && (
            <Checkbox
              label="Show it on this slide"
              checked={!slide?.design?.skipMaster}
              disabled={locked}
              onChange={(e) => {
                finishTextEditing();
                const s = useEditor.getState();
                const at = s.doc ? findSlide(s.doc, s.slideId) : undefined;
                if (s.doc && at)
                  commit(
                    changeSlide(s.doc, at.id, { design: { ...at.design, skipMaster: !e.target.checked } }),
                  );
              }}
            />
          )}
          {master && !isMaster && (
            <Button
              size="sm"
              variant="ghost"
              data-testid="design-follow-master"
              disabled={locked}
              onClick={() => background(null)}
            >
              Use its background
            </Button>
          )}
        </div>
      </Cluster>
      {picking && <BackgroundPicker onClose={() => setPicking(false)} />}
      {sizing && doc && <SizeDialog onClose={() => setSizing(false)} />}
    </>
  );
}

function SizeDialog({ onClose }: { onClose: () => void }) {
  const doc = useEditor((s) => s.doc);
  const [size, setSize] = useState({ width: doc?.width ?? 1920, height: doc?.height ?? 1080 });
  const [preset, setPreset] = useState('custom');
  const [fit, setFit] = useState(true);
  const [problem, setProblem] = useState<string | null>(null);
  const valid = [size.width, size.height].every((n) => Number.isInteger(n) && n >= 16 && n <= 16384);
  const keep = () => {
    finishTextEditing();
    const s = useEditor.getState();
    if (!s.doc || !valid) return;
    const next = resizePresentation(s.doc, size, fit);
    if (!editDocSchema.safeParse(next).success) {
      setProblem(
        'That size puts some text or an effect past its size limit. Choose another size, or keep the content at its pixel size.',
      );
      return;
    }
    commit(next);
    onClose();
  };
  return (
    <Dialog
      title="Slide size for this presentation"
      size="sm"
      testId="slide-size-dialog"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={keep} disabled={!valid}>
            Keep size
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label="Size">
          <Select
            data-testid="slide-size-preset"
            value={preset}
            onChange={(e) => {
              const value = e.target.value;
              setPreset(value);
              if (value === 'wide') setSize({ width: 1920, height: 1080 });
              if (value === 'standard') setSize({ width: 1440, height: 1080 });
            }}
          >
            <option value="custom">Custom</option>
            <option value="wide">Wide, 16:9</option>
            <option value="standard">Standard, 4:3</option>
          </Select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          {(['width', 'height'] as const).map((key) => (
            <Field key={key} label={key === 'width' ? 'Width (px)' : 'Height (px)'}>
              <NumberInput
                min={16}
                max={16384}
                value={size[key]}
                onChange={(e) => {
                  setPreset('custom');
                  setSize({ ...size, [key]: Number(e.target.value) });
                }}
              />
            </Field>
          ))}
        </div>
        <Checkbox
          label="Fit and centre the existing content"
          checked={fit}
          onChange={(e) => setFit(e.target.checked)}
        />
        <p className="text-sm text-muted">
          One size for every slide and the master. With fit off, the elements keep their pixel positions and
          sizes.
        </p>
        {problem && (
          <p role="alert" className="text-sm text-warning-fg">
            {problem}
          </p>
        )}
      </div>
    </Dialog>
  );
}
