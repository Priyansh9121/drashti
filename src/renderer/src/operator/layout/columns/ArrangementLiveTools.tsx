import { useMemo, useSyncExternalStore, type ComponentProps, type ReactNode } from 'react';
import type { ArrangementId } from '../../../../../shared/appearance/arrangements/arrangements';
import { shortcutText, type OperatorAction } from '../../../../../shared/controls/keymap';
import type { ArrangementGridProps, ArrangementSlots } from '../ArrangementGrid';
import { ArrangementGrid } from '../ArrangementGrid';
import { arrangementGrid } from '../arrangement-grid';
import { EdgeKey } from '../../../ui/buttons/EdgeKey';
import { useLeftFolded } from './left-fold';
import { AudioGroup } from '../../../music/AudioGroup';
import { MarkerJumps } from '../../../markers/MarkerJumps';
import { PlayingBars } from '../../../markers/PlayingBars';
import { showFocusedControl } from '../../../markers/bar-room';
import { ResumeOffers } from '../../../markers/ResumeOffers';
import { SoundDeskConnected } from '../../../sound/SoundDeskConnected';
import { Header } from '../../top-bar/Header';
import { LiveLines } from '../../live/LivePreview';
import { LiveMonitor } from './ArrangementLive';
import { AllTools } from '../../tools/AllTools';
import { ArrangementTools } from '../../tools/ArrangementTools';
import { ToolDock } from '../../tools/ToolDock';
import { ToolRail } from '../../tools/ToolRail';
import { toolDockStore } from '../../tools/tool-dock-store';
import type { ToolId } from '../../tools/tool-dock-state';
import type { ToolRailPlacement } from '../../tools/tool-dock-navigation';
import { VideoCueStrip } from '../../live/VideoCueStrip';
import './arrangement-live-tools.css';

export interface ArrangementLiveToolsProps {
  readonly arrangement: ArrangementId;
  readonly platform: string;
  readonly run: (action: OperatorAction) => void;
  readonly onOpenScreens: () => void;
  readonly screensOpen?: boolean;
  readonly onOpenSound: (() => void) | null;
  readonly slots: Pick<ArrangementSlots, 'left' | 'middle' | 'wallpaper' | 'bar' | 'alerts' | 'quickBar'>;
  /** Existing App-owned input-to-audience control; no second LIVE renderer. */
  readonly liveAccessory?: ReactNode;
  /** Original non-audio bodies supplied by App; the canonical AudioGroup uses its desk presentation. */
  readonly renderTool: (id: ToolId) => ReactNode;
  readonly day?: ReactNode;
  readonly dock?: Pick<
    ComponentProps<typeof ToolDock>,
    'controller' | 'statuses' | 'modalBoundary' | 'openWindow'
  >;
  readonly columnSizes?: ArrangementGridProps['columnSizes'];
  readonly onColumnResize?: ArrangementGridProps['onColumnResize'];
}

/** Controlled Pro composition; App keeps its existing global dialogs, banners and Simple branch. */
export function ArrangementLiveTools({
  arrangement,
  platform,
  run,
  onOpenScreens,
  screensOpen = false,
  onOpenSound,
  slots,
  liveAccessory,
  renderTool,
  day,
  dock,
  columnSizes,
  onColumnResize,
}: ArrangementLiveToolsProps) {
  const geometry = arrangementGrid(arrangement, 1024);
  const placement = geometry.tools;
  const compact = useCompactTools(placement);
  const controller = dock?.controller ?? toolDockStore;
  const presentation = geometry.livePresentation;
  const leftFolded = useLeftFolded();
  return (
    <ToolDock
      {...dock}
      controller={controller}
      mode="pro"
      renderTool={(id) => (id === 'audio' ? <AudioGroup platform={platform} section /> : renderTool(id))}
      layout={({ navigation, body, notices }) => {
        const tools = (
          <ArrangementTools placement={placement}>
            <ToolRail {...navigation} placement={placement} compact={compact} />
            {placement === 'rail' && <AllTools platform={platform} {...navigation} />}
          </ArrangementTools>
        );
        return (
          <ArrangementGrid
            arrangement={arrangement}
            columnSizes={columnSizes}
            onColumnResize={onColumnResize}
            leftFolded={leftFolded}
            leftEdge={
              <EdgeKey
                side="left"
                open={!leftFolded}
                label={leftFolded ? 'Open the playlists' : 'Fold the playlists'}
                kbd={shortcutText('foldPlaylists', platform)}
                controls="playlists-column"
                testId="left-fold"
                onClick={() => {
                  run('foldPlaylists');
                }}
              />
            }
            slots={{
              ...slots,
              top: (
                <Header
                  platform={platform}
                  onOpenScreens={onOpenScreens}
                  screensOpen={screensOpen}
                  arranged
                  day={day}
                  toolPlacement={placement}
                  tools={placement === 'topbar' ? tools : undefined}
                />
              ),
              live: (
                <>
                  {placement === 'grid' ? tools : null}
                  <LiveMonitor
                    platform={platform}
                    run={run}
                    presentation={presentation}
                    accessory={liveAccessory}
                    details={
                      <>
                        <PlayingBars excludeAudio className="px-3 pt-2" under={<VideoCueStrip />} />
                        {/* A warning cannot move Next or a waiting cue. Keep it whole directly after the cue,
                            outside the lower rows that give way when LIVE has little room. */}
                        <LiveLines part="warnings" />
                        {/* The rows after Go and Cancel, in alpha.28's order: at a squeeze they scroll in their share
                            of LIVE, under Go, as the bar's room does over it (use-live-tool-split.ts; the lead's B). */}
                        <div
                          data-live-lower=""
                          data-testid="live-lower-rows"
                          onFocus={(event) => {
                            showFocusedControl(event.currentTarget, event.target);
                          }}
                        >
                          <LiveLines part="details" />
                          <ResumeOffers />
                          <MarkerJumps />
                        </div>
                      </>
                    }
                  />
                </>
              ),
              tool: (
                // The open tool's place is the Live column's, as the tools under LIVE were before the grid (a region
                // named Live; the one Live complementary stays ArrangementLive's): its drawer, "No tool open" with
                // none, and every control in it are in a landmark (a11y-keyboard.spec.ts).
                <section className="arrangement-tool-stack" aria-label="Live">
                  {body}
                  {notices}
                </section>
              ),
              desk: <SoundDeskConnected onOpenSound={onOpenSound} />,
              rail: placement === 'rail' ? tools : null,
            }}
          />
        );
      }}
    />
  );
}

/** Subscribe only at the label-density boundary; the grid still owns every physical column width. */
function useCompactTools(placement: ToolRailPlacement): boolean {
  // The top bar folds QR code, MIDI and OSC into More only below 1280 px: BUILD-SPEC §2 folds them at 1024, and
  // colours/e RENDER-PLAN keeps all eleven chips at the 1280 target (the lead's More-tools ruling, 15 Dec 2026).
  const boundary = placement === 'topbar' ? 1280 : placement === 'grid' ? 1100 : 0;
  const source = useMemo(
    () => ({
      read: () => boundary > 0 && (typeof window === 'undefined' ? 1024 : window.innerWidth) < boundary,
      hear: (changed: () => void) => {
        if (boundary === 0 || typeof window === 'undefined' || typeof window.matchMedia !== 'function')
          return () => undefined;
        const query = window.matchMedia(`(width < ${boundary}px)`);
        query.addEventListener('change', changed);
        return () => query.removeEventListener('change', changed);
      },
    }),
    [boundary],
  );
  return useSyncExternalStore(source.hear, source.read, source.read);
}
