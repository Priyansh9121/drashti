/*
 * What the stream panel says when a stream request fails outright in Main (O29, widened A: decided by the lead for
 * the owner, 4 Dec 2026). A button names itself; a choice or a select is named by what it changes. Remove key keeps
 * O29 A's fuller line. Never the error's own text. A refusal Main answers in words keeps its own words.
 */
export const STREAM_FAILED = {
  openRecording: 'Open recording did not work. Try Open recording again.',
  openStream: 'Open stream did not work. Try Open stream again.',
  goLive: 'Go live did not work. Try Go live again.',
  end: 'End the stream did not work. Try End the stream again.',
  stopWaiting: 'Stop waiting did not work. Try Stop waiting again.',
  layout: 'Changing what the stream shows did not work. Choose it again.',
  inputs: 'Changing the camera or sound input did not work. Choose it again.',
  saveProfile: 'Save profile did not work. Try Save profile again.',
  newProfile: 'New profile did not work. Try New profile again.',
  useProfile: 'Use this profile did not work. Try Use this profile again.',
  removeProfile: 'Remove profile did not work. Try Remove profile again.',
  removeKey: 'The key could not be removed. It is still saved: Remove key again to try once more.',
  chooseFolder: 'Choose recording folder did not work. Try Choose recording folder again.',
  changeFolder: 'Change recording folder did not work. Try Change recording folder again.',
  recordSound: 'Record sound did not work. Try Record sound again.',
  recordVideo: 'Record video did not work. Try Record video again.',
  stopSound: 'Stop sound recording did not work. Try Stop sound recording again.',
  stopVideo: 'Stop video recording did not work. Try Stop video recording again.',
} as const;
