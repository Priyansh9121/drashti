import type { CombinationToolId } from '../../../src/shared/appearance/combinations/combination-contract';
import { contrastRatio } from '../../../src/shared/words/contrast';

/** A light and a deep shade of each tool's hue. */
const HUES: Record<CombinationToolId, readonly [string, string]> = {
  audio: ['#d095f6', '#715693'],
  stage: ['#34f7d0', '#05433c'],
  messages: ['#17b6f4', '#005485'],
  chat: ['#f9a7c4', '#8e3f5f'],
  timers: ['#c6ea71', '#434523'],
  'lower-thirds': ['#89ecfa', '#187686'],
  'video-inputs': ['#87b88d', '#1a682a'],
  'picture-in-picture': ['#a9c0ff', '#2e3352'],
  'qr-code': ['#a8abae', '#66696c'],
  midi: ['#a8abae', '#66696c'],
  osc: ['#a8abae', '#66696c'],
};

/** A tool's hue for the component's test: the shade that is plainer on this ground. */
export function fixtureToolHue(id: CombinationToolId, ground: string): string {
  const [light, deep] = HUES[id];
  return contrastRatio(deep, ground) > contrastRatio(light, ground) ? deep : light;
}
