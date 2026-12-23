export { createMotionController, type MotionController, type MotionHandle } from './interrupt';
export {
  interfaceMotionFromMode,
  motionColour,
  motionModeFromInterface,
  readMotionMode,
  resolveSlideMotion,
  subscribeReducedMotion,
  systemPrefersReducedMotion,
  type MotionMode,
  type SlideMotionPolicy,
} from './policy';
export { createValueTimeline, type MotionValueTimeline } from './value-timeline';
