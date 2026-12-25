import { Fragment, type ReactNode } from 'react';
import type { SimpleFeature } from '../../../shared/controls/simple-features';
import { SIMPLE_FEATURES } from '../../../shared/controls/simple-features';
import { ChatSection } from '../chat/ChatSection';
import { LowerThirdsPanel } from '../lower-thirds/LowerThirdsPanel';
import { MessagesPanel } from '../operator/messages/MessagesSection';
import { VideoInputsSection } from '../operator/start/SetupTools';
import { StageMessageControl } from '../operator/tools/StageControls';
import { TimersPanel } from '../operator/timers/TimersPanel';
import { OperateOnly, useSimpleFeatures } from './simple-features-store';

/*
 * Simple Mode's sections of Pro Mode's tools (alpha.22, Edit › Simple Mode Features…): each chosen tool under Audio,
 * in Pro Mode's order, as Pro Mode's own section (the same part, folded at each start as every section under LIVE),
 * inside OperateOnly, so each leaves out what sets it up. A tool turned off in Pro Mode is gone from here.
 *
 * Two have no section here: the Sabha flow (alpha.23) is at the top of the left column, as in Pro Mode, and Picture in
 * Picture is the button at the top of the window alone, which opens its own window (the owner, 10 Dec 2026: "only on
 * top, i click and a new window opens"); both are SimpleApp.tsx's, and each is still one of the three choices.
 */
type SectionFeature = Exclude<SimpleFeature, 'sabha-flow' | 'picture-in-picture'>;

/** Each tool's section: Pro Mode's own part. */
const SECTION: Record<SectionFeature, (platform: string) => ReactNode> = {
  stage: () => <StageMessageControl />,
  messages: () => <MessagesPanel />,
  chat: () => <ChatSection />,
  timers: () => <TimersPanel />,
  'lower-thirds': (platform) => <LowerThirdsPanel platform={platform} />,
  'video-inputs': () => <VideoInputsSection />,
};

/** The chosen tools' sections, after Simple Mode's Audio; none chosen, nothing. */
export function SimpleFeatureSections({
  platform,
  renderSlot,
}: {
  platform: string;
  renderSlot?: (id: SectionFeature, section: ReactNode) => ReactNode;
}) {
  const chosen = useSimpleFeatures((s) => s.chosen);
  return (
    <OperateOnly.Provider value={true}>
      {SIMPLE_FEATURES.filter((f) => chosen.includes(f.id)).map((f) => {
        if (f.id === 'sabha-flow' || f.id === 'picture-in-picture') return null;
        const section = SECTION[f.id](platform);
        return <Fragment key={f.id}>{renderSlot ? renderSlot(f.id, section) : section}</Fragment>;
      })}
    </OperateOnly.Provider>
  );
}
