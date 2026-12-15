/**
 * Registers every alpha.29 lower-third motion (contract.ts). One side-effect import per item file, sorted by id.
 * The view imports this module once; tests import an item file directly.
 */
import './plate-breath';
import './plate-iris';
import './swap-roll';

export { ltMotion29, ltMotionIds29 } from './contract';
