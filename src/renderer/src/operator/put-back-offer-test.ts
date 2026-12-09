import { holdOfferClock } from './put-back-offer';

/**
 * Tests only (alpha.27, item 7): Put it back's 10 s on a held clock, moved on by the test (drashtiTestPutBackLater),
 * so no test races the offer's end on a slow computer, and one sees it there at 9 s and gone at 10 without waiting.
 * Main adds this query only under DRASHTI_TEST_PUT_BACK=held (the e2e tests' default), never when packaged
 * (main/windows/renderer.ts). Nothing else changes.
 */
export function installPutBackTestIfAsked(): void {
  if (new URLSearchParams(location.search).get('putBackTest') !== 'held') return;
  Object.assign(globalThis, { drashtiTestPutBackLater: holdOfferClock() });
}
