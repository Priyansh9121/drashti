import type { ComponentProps, ReactNode } from 'react';
import { shortcutText, type OperatorAction } from '../../../../../shared/controls/keymap';
import type { ArrangementGridProps, ArrangementSlots } from '../ArrangementGrid';
import { ArrangementGrid } from '../ArrangementGrid';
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
import { ToolDock } from '../../tools/ToolDock';
import { PlacedToolRail } from '../../tools/ToolRail';
import { toolDockStore } from '../../tools/tool-dock-store';
import type { ToolId } from '../../tools/tool-dock-state';
import { VideoCueStrip } from '../../live/VideoCueStrip';
import './arrangement-live-tools.css';

export interface ArrangementLiveToolsProps {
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
  readonly dock?: Pick<
    ComponentProps<typeof ToolDock>,
    'controller' | 'statuses' | 'modalBoundary' | 'openWindow'
  >;
  readonly columnSizes?: ArrangementGridProps['columnSizes'];
  readonly onColumnResize?: ArrangementGridProps['onColumnResize'];
}

/** Controlled Pro composition; App keeps its existing global dialogs, banners and Simple branch. */
export function ArrangementLiveTools({
  platform,
  run,
  onOpenScreens,
  screensOpen = false,
  onOpenSound,
  slots,
  liveAccessory,
  renderTool,
  dock,
  columnSizes,
  onColumnResize,
}: ArrangementLiveToolsProps) {
  const controller = dock?.controller ?? toolDockStore;
  const leftFolded = useLeftFolded();
  return (
    <ToolDock
      {...dock}
      controller={controller}
      mode="pro"
      renderTool={(id) => (id === 'audio' ? <AudioGroup platform={platform} section /> : renderTool(id))}
      layout={({ navigation, body, notices }) => (
        <ArrangementGrid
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
              <Header platform={platform} onOpenScreens={onOpenScreens} screensOpen={screensOpen} arranged />
            ),
            live: (
              <LiveMonitor
                platform={platform}
                run={run}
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
            ),
            tool: (
              // The open tool's place is the Live column's, as the tools under LIVE were before the grid (a region
              // named Live; the one Live complementary stays LiveMonitor's): its drawer, "No tool open" with
              // none, and every control in it are in a landmark (a11y-keyboard.spec.ts).
              <section className="arrangement-tool-stack" aria-label="Live">
                {body}
                {notices}
              </section>
            ),
            desk: <SoundDeskConnected onOpenSound={onOpenSound} />,
            rail: (
              // A region of its own, named Tools as its toolbar is, so its one Tab stop is in a landmark
              // (a11y-keyboard.spec.ts: every stop in a landmark).
              <section aria-label="Tools" data-arrangement-tools="rail" data-zone="top">
                <PlacedToolRail {...navigation} />
                <AllTools platform={platform} {...navigation} />
              </section>
            ),
          }}
        />
      )}
    />
  );
}
