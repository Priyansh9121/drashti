import type { OperatorItem } from './operator-runtime';

export interface OperatorChannel {
  target: string;
  trigger: string;
  property: 'transform' | 'opacity';
  keyframes: readonly { offset: number; value: string | number }[];
  durationToken: string;
  easingToken: string;
  delayMs: number;
  transformOrigin: string;
  /** Times it plays again after the first: the LIVE dot breathes three times, then rests (alpha.31; the screen drew 60
   *  frames a second for as long as anything was live). */
  repeat: number;
  interrupt: string;
  finish: string;
  settleDeadlineToken: string | null;
  hardStopAtDeadline: boolean;
}
export interface ApprovedOperatorItem {
  name: string;
  proposalHash: string;
  bold: readonly OperatorChannel[];
  calm: readonly OperatorChannel[];
}
/** Owner's approve-all relay; safety clarifications keep show switches static and LIVE's aura outlined. */
export const APPROVED_OPERATOR_ITEMS = {
  'M1-01': {
    name: 'Button face spring',
    proposalHash: 'ad2f3e3692ca2418d716105092a6b5d31e9076a5758ad02f76aef41328ebf7e2',
    bold: [
      {
        target: 'button-face',
        trigger: 'pointer-press',
        property: 'transform',
        keyframes: [
          {
            offset: 0.0,
            value: 'scale(1)',
          },
          {
            offset: 1.0,
            value: 'scale(0.98)',
          },
        ],
        durationToken: '--dur-press',
        easingToken: 'spring-snappy',
        delayMs: 0,
        transformOrigin: '50% 50%',
        repeat: 0,
        interrupt: 'retarget-current',
        finish: 'restore-static',
        settleDeadlineToken: '--dur-press',
        hardStopAtDeadline: true,
      },
      {
        target: 'button-face',
        trigger: 'pointer-release',
        property: 'transform',
        keyframes: [
          {
            offset: 0.0,
            value: 'scale(0.98)',
          },
          {
            offset: 1.0,
            value: 'scale(1)',
          },
        ],
        durationToken: '--dur-move',
        easingToken: 'spring-snappy',
        delayMs: 0,
        transformOrigin: '50% 50%',
        repeat: 0,
        interrupt: 'retarget-current',
        finish: 'restore-static',
        settleDeadlineToken: '--dur-move',
        hardStopAtDeadline: true,
      },
    ],
    calm: [
      {
        target: 'button-face',
        trigger: 'pointer-press',
        property: 'opacity',
        keyframes: [
          {
            offset: 0.0,
            value: 0.75,
          },
          {
            offset: 1.0,
            value: 1,
          },
        ],
        durationToken: '--dur-press',
        easingToken: '--ease-out',
        delayMs: 0,
        transformOrigin: '50% 50%',
        repeat: 0,
        interrupt: 'retarget-current',
        finish: 'restore-static',
        settleDeadlineToken: '--dur-press',
        hardStopAtDeadline: true,
      },
    ],
  },
  'M1-02': {
    name: 'Library card lift and light',
    proposalHash: '077b2030f6f142f5c2f67ca46cda73b0cd5a2a3d7002e2772c0b980806c0bff1',
    bold: [
      {
        target: 'card-face',
        trigger: 'pointer-enter',
        property: 'transform',
        keyframes: [
          {
            offset: 0.0,
            value: 'translateY(0)',
          },
          {
            offset: 1.0,
            value: 'translateY(-2px)',
          },
        ],
        durationToken: '--dur-hover',
        easingToken: '--ease-out',
        delayMs: 0,
        transformOrigin: '50% 50%',
        repeat: 0,
        interrupt: 'retarget-current',
        finish: 'restore-static',
        settleDeadlineToken: '--dur-hover',
        hardStopAtDeadline: true,
      },
      {
        target: 'card-face',
        trigger: 'pointer-leave',
        property: 'transform',
        keyframes: [
          {
            offset: 0.0,
            value: 'translateY(-2px)',
          },
          {
            offset: 1.0,
            value: 'translateY(0)',
          },
        ],
        durationToken: '--dur-hover-out',
        easingToken: '--ease-out',
        delayMs: 0,
        transformOrigin: '50% 50%',
        repeat: 0,
        interrupt: 'retarget-current',
        finish: 'restore-static',
        settleDeadlineToken: '--dur-hover-out',
        hardStopAtDeadline: true,
      },
      {
        target: 'card-light',
        trigger: 'pointer-position',
        property: 'transform',
        keyframes: [
          {
            offset: 0.0,
            value: 'translateX(-12px)',
          },
          {
            offset: 1.0,
            value: 'translateX(12px)',
          },
        ],
        durationToken: '--dur-hover',
        easingToken: '--ease-out',
        delayMs: 0,
        transformOrigin: '50% 50%',
        repeat: 0,
        interrupt: 'retarget-current',
        finish: 'restore-static',
        settleDeadlineToken: '--dur-hover',
        hardStopAtDeadline: true,
      },
      {
        target: 'card-light',
        trigger: 'pointer-enter',
        property: 'opacity',
        keyframes: [
          {
            offset: 0.0,
            value: 0,
          },
          {
            offset: 1.0,
            value: 0.3,
          },
        ],
        durationToken: '--dur-hover',
        easingToken: '--ease-out',
        delayMs: 0,
        transformOrigin: '50% 50%',
        repeat: 0,
        interrupt: 'retarget-current',
        finish: 'restore-static',
        settleDeadlineToken: '--dur-hover',
        hardStopAtDeadline: true,
      },
    ],
    calm: [
      {
        target: 'card-light',
        trigger: 'pointer-enter',
        property: 'opacity',
        keyframes: [
          {
            offset: 0.0,
            value: 0,
          },
          {
            offset: 1.0,
            value: 0.15,
          },
        ],
        durationToken: '--dur-hover',
        easingToken: '--ease-out',
        delayMs: 0,
        transformOrigin: '50% 50%',
        repeat: 0,
        interrupt: 'retarget-current',
        finish: 'restore-static',
        settleDeadlineToken: '--dur-hover',
        hardStopAtDeadline: true,
      },
    ],
  },
  'M1-03': {
    name: 'Visible list cascade',
    proposalHash: '16509d2509fe277b5270acbce8cf7611109c9c5881ee1d67439fe9f1f061f88d',
    bold: [
      {
        target: 'row-face-0',
        trigger: 'play',
        property: 'transform',
        keyframes: [
          {
            offset: 0.0,
            value: 'translateY(6px)',
          },
          {
            offset: 1.0,
            value: 'translateY(0)',
          },
        ],
        durationToken: '--dur-arrive',
        easingToken: '--ease-out',
        delayMs: 0,
        transformOrigin: '50% 50%',
        repeat: 0,
        interrupt: 'retarget-current',
        finish: 'restore-static',
        settleDeadlineToken: '--dur-arrive',
        hardStopAtDeadline: true,
      },
      {
        target: 'row-face-0',
        trigger: 'play',
        property: 'opacity',
        keyframes: [
          {
            offset: 0.0,
            value: 0,
          },
          {
            offset: 1.0,
            value: 1,
          },
        ],
        durationToken: '--dur-arrive',
        easingToken: '--ease-out',
        delayMs: 0,
        transformOrigin: '50% 50%',
        repeat: 0,
        interrupt: 'retarget-current',
        finish: 'restore-static',
        settleDeadlineToken: '--dur-arrive',
        hardStopAtDeadline: true,
      },
      {
        target: 'row-face-1',
        trigger: 'play',
        property: 'transform',
        keyframes: [
          {
            offset: 0.0,
            value: 'translateY(6px)',
          },
          {
            offset: 1.0,
            value: 'translateY(0)',
          },
        ],
        durationToken: '--dur-arrive',
        easingToken: '--ease-out',
        delayMs: 30,
        transformOrigin: '50% 50%',
        repeat: 0,
        interrupt: 'retarget-current',
        finish: 'restore-static',
        settleDeadlineToken: '--dur-arrive',
        hardStopAtDeadline: true,
      },
      {
        target: 'row-face-1',
        trigger: 'play',
        property: 'opacity',
        keyframes: [
          {
            offset: 0.0,
            value: 0,
          },
          {
            offset: 1.0,
            value: 1,
          },
        ],
        durationToken: '--dur-arrive',
        easingToken: '--ease-out',
        delayMs: 30,
        transformOrigin: '50% 50%',
        repeat: 0,
        interrupt: 'retarget-current',
        finish: 'restore-static',
        settleDeadlineToken: '--dur-arrive',
        hardStopAtDeadline: true,
      },
      {
        target: 'row-face-2',
        trigger: 'play',
        property: 'transform',
        keyframes: [
          {
            offset: 0.0,
            value: 'translateY(6px)',
          },
          {
            offset: 1.0,
            value: 'translateY(0)',
          },
        ],
        durationToken: '--dur-arrive',
        easingToken: '--ease-out',
        delayMs: 60,
        transformOrigin: '50% 50%',
        repeat: 0,
        interrupt: 'retarget-current',
        finish: 'restore-static',
        settleDeadlineToken: '--dur-arrive',
        hardStopAtDeadline: true,
      },
      {
        target: 'row-face-2',
        trigger: 'play',
        property: 'opacity',
        keyframes: [
          {
            offset: 0.0,
            value: 0,
          },
          {
            offset: 1.0,
            value: 1,
          },
        ],
        durationToken: '--dur-arrive',
        easingToken: '--ease-out',
        delayMs: 60,
        transformOrigin: '50% 50%',
        repeat: 0,
        interrupt: 'retarget-current',
        finish: 'restore-static',
        settleDeadlineToken: '--dur-arrive',
        hardStopAtDeadline: true,
      },
    ],
    calm: [
      {
        target: 'row-face-0',
        trigger: 'play',
        property: 'opacity',
        keyframes: [
          {
            offset: 0.0,
            value: 0,
          },
          {
            offset: 1.0,
            value: 1,
          },
        ],
        durationToken: '--dur-arrive',
        easingToken: '--ease-out',
        delayMs: 0,
        transformOrigin: '50% 50%',
        repeat: 0,
        interrupt: 'retarget-current',
        finish: 'restore-static',
        settleDeadlineToken: '--dur-arrive',
        hardStopAtDeadline: true,
      },
      {
        target: 'row-face-1',
        trigger: 'play',
        property: 'opacity',
        keyframes: [
          {
            offset: 0.0,
            value: 0,
          },
          {
            offset: 1.0,
            value: 1,
          },
        ],
        durationToken: '--dur-arrive',
        easingToken: '--ease-out',
        delayMs: 0,
        transformOrigin: '50% 50%',
        repeat: 0,
        interrupt: 'retarget-current',
        finish: 'restore-static',
        settleDeadlineToken: '--dur-arrive',
        hardStopAtDeadline: true,
      },
      {
        target: 'row-face-2',
        trigger: 'play',
        property: 'opacity',
        keyframes: [
          {
            offset: 0.0,
            value: 0,
          },
          {
            offset: 1.0,
            value: 1,
          },
        ],
        durationToken: '--dur-arrive',
        easingToken: '--ease-out',
        delayMs: 0,
        transformOrigin: '50% 50%',
        repeat: 0,
        interrupt: 'retarget-current',
        finish: 'restore-static',
        settleDeadlineToken: '--dur-arrive',
        hardStopAtDeadline: true,
      },
    ],
  },
  'M1-04': {
    name: 'Tab and rail marker glide',
    proposalHash: 'ac56663e7632cde6765d5d70680f027e78cf34addd5d19d8d7275665c8b8115d',
    bold: [
      {
        target: 'active-marker',
        trigger: 'play',
        property: 'transform',
        keyframes: [
          {
            offset: 0.0,
            value: 'translateX(0)',
          },
          {
            offset: 1.0,
            value: 'translateX(96px)',
          },
        ],
        durationToken: '--dur-glide',
        easingToken: 'spring-snappy',
        delayMs: 0,
        transformOrigin: '50% 50%',
        repeat: 0,
        interrupt: 'retarget-current',
        finish: 'restore-static',
        settleDeadlineToken: '--dur-move',
        hardStopAtDeadline: true,
      },
    ],
    calm: [
      {
        target: 'active-marker',
        trigger: 'play',
        property: 'transform',
        keyframes: [
          {
            offset: 0.0,
            value: 'scaleX(0)',
          },
          {
            offset: 1.0,
            value: 'scaleX(1)',
          },
        ],
        durationToken: '--dur-select',
        easingToken: '--ease-out',
        delayMs: 0,
        transformOrigin: '50% 50%',
        repeat: 0,
        interrupt: 'retarget-current',
        finish: 'restore-static',
        settleDeadlineToken: '--dur-select',
        hardStopAtDeadline: true,
      },
    ],
  },
  'M1-05': {
    name: 'Panel backplate morph',
    proposalHash: '97321884977b997946979898cebf539faea4a2f56c732a0c0bbc86e26e8abe40',
    bold: [
      {
        target: 'panel-face',
        trigger: 'play',
        property: 'transform',
        keyframes: [
          {
            offset: 0.0,
            value: 'translateX(-8px) scale(0.98)',
          },
          {
            offset: 1.0,
            value: 'translateX(0) scale(1)',
          },
        ],
        durationToken: '--dur-panel',
        easingToken: '--ease-drawer',
        delayMs: 0,
        transformOrigin: '0% 50%',
        repeat: 0,
        interrupt: 'retarget-current',
        finish: 'restore-static',
        settleDeadlineToken: '--dur-panel',
        hardStopAtDeadline: true,
      },
    ],
    calm: [
      {
        target: 'panel-face',
        trigger: 'play',
        property: 'opacity',
        keyframes: [
          {
            offset: 0.0,
            value: 0.7,
          },
          {
            offset: 1.0,
            value: 1,
          },
        ],
        durationToken: '--dur-press',
        easingToken: '--ease-out',
        delayMs: 0,
        transformOrigin: '50% 50%',
        repeat: 0,
        interrupt: 'retarget-current',
        finish: 'restore-static',
        settleDeadlineToken: '--dur-press',
        hardStopAtDeadline: true,
      },
    ],
  },
  'M1-06': {
    name: 'Library and flow surface continuity',
    proposalHash: '1d81beb8dd527664dc03bc27d1894276eb3c0674a9bafc033f964073c0a3d6e4',
    bold: [
      {
        target: 'panel-face',
        trigger: 'play',
        property: 'transform',
        keyframes: [
          {
            offset: 0.0,
            value: 'translateX(-6px) scaleX(0.98)',
          },
          {
            offset: 1.0,
            value: 'translateX(0) scaleX(1)',
          },
        ],
        durationToken: '--dur-panel',
        easingToken: '--ease-drawer',
        delayMs: 0,
        transformOrigin: '0% 0%',
        repeat: 0,
        interrupt: 'retarget-current',
        finish: 'restore-static',
        settleDeadlineToken: '--dur-panel',
        hardStopAtDeadline: true,
      },
    ],
    calm: [
      {
        target: 'panel-face',
        trigger: 'play',
        property: 'opacity',
        keyframes: [
          {
            offset: 0.0,
            value: 0.7,
          },
          {
            offset: 1.0,
            value: 1,
          },
        ],
        durationToken: '--dur-menu',
        easingToken: '--ease-out',
        delayMs: 0,
        transformOrigin: '50% 50%',
        repeat: 0,
        interrupt: 'retarget-current',
        finish: 'restore-static',
        settleDeadlineToken: '--dur-menu',
        hardStopAtDeadline: true,
      },
    ],
  },
  'M1-07': {
    name: 'Chooser and menu origin',
    proposalHash: '63904176a47651ea63529e23feaac6b80d6e0ff7692345e1b68d12cadb6ee7f5',
    bold: [
      {
        target: 'popup-face',
        trigger: 'open',
        property: 'transform',
        keyframes: [
          {
            offset: 0.0,
            value: 'scale(0.96)',
          },
          {
            offset: 1.0,
            value: 'scale(1)',
          },
        ],
        durationToken: '--dur-menu',
        easingToken: '--ease-out',
        delayMs: 0,
        transformOrigin: '90% 100%',
        repeat: 0,
        interrupt: 'retarget-current',
        finish: 'restore-static',
        settleDeadlineToken: '--dur-menu',
        hardStopAtDeadline: true,
      },
      {
        target: 'popup-face',
        trigger: 'open',
        property: 'opacity',
        keyframes: [
          {
            offset: 0.0,
            value: 0,
          },
          {
            offset: 1.0,
            value: 1,
          },
        ],
        durationToken: '--dur-menu',
        easingToken: '--ease-out',
        delayMs: 0,
        transformOrigin: '50% 50%',
        repeat: 0,
        interrupt: 'retarget-current',
        finish: 'restore-static',
        settleDeadlineToken: '--dur-menu',
        hardStopAtDeadline: true,
      },
      {
        target: 'popup-face',
        trigger: 'close',
        property: 'opacity',
        keyframes: [
          {
            offset: 0.0,
            value: 1,
          },
          {
            offset: 1.0,
            value: 0,
          },
        ],
        durationToken: '--dur-hover-out',
        easingToken: '--ease-out',
        delayMs: 0,
        transformOrigin: '50% 50%',
        repeat: 0,
        interrupt: 'retarget-current',
        finish: 'restore-static',
        settleDeadlineToken: '--dur-hover-out',
        hardStopAtDeadline: true,
      },
    ],
    calm: [
      {
        target: 'popup-face',
        trigger: 'open',
        property: 'opacity',
        keyframes: [
          {
            offset: 0.0,
            value: 0.7,
          },
          {
            offset: 1.0,
            value: 1,
          },
        ],
        durationToken: '--dur-press',
        easingToken: '--ease-out',
        delayMs: 0,
        transformOrigin: '50% 50%',
        repeat: 0,
        interrupt: 'retarget-current',
        finish: 'restore-static',
        settleDeadlineToken: '--dur-press',
        hardStopAtDeadline: true,
      },
    ],
  },
  'M1-08': {
    name: 'Dialog surface settle',
    proposalHash: '00de3775b97ec395c76e523bce93f46395f69c2b6a19673002dcb3f694d08bc2',
    bold: [
      {
        target: 'surface',
        trigger: 'open',
        property: 'opacity',
        keyframes: [
          {
            offset: 0.0,
            value: 0,
          },
          {
            offset: 1.0,
            value: 1,
          },
        ],
        durationToken: '--dur-scrim',
        easingToken: '--ease-out',
        delayMs: 0,
        transformOrigin: '50% 50%',
        repeat: 0,
        interrupt: 'retarget-current',
        finish: 'restore-static',
        settleDeadlineToken: '--dur-scrim',
        hardStopAtDeadline: true,
      },
      {
        target: 'popup-face',
        trigger: 'open',
        property: 'transform',
        keyframes: [
          {
            offset: 0.0,
            value: 'translateY(8px) scale(var(--dialog-scale))',
          },
          {
            offset: 1.0,
            value: 'translateY(0) scale(1)',
          },
        ],
        durationToken: '--dur-dialog',
        easingToken: '--ease-out',
        delayMs: 40,
        transformOrigin: '50% 50%',
        repeat: 0,
        interrupt: 'retarget-current',
        finish: 'restore-static',
        settleDeadlineToken: '--dur-dialog',
        hardStopAtDeadline: true,
      },
      {
        target: 'popup-face',
        trigger: 'close',
        property: 'opacity',
        keyframes: [
          {
            offset: 0.0,
            value: 1,
          },
          {
            offset: 1.0,
            value: 0,
          },
        ],
        durationToken: '--dur-exit',
        easingToken: '--ease-out',
        delayMs: 0,
        transformOrigin: '50% 50%',
        repeat: 0,
        interrupt: 'retarget-current',
        finish: 'restore-static',
        settleDeadlineToken: '--dur-exit',
        hardStopAtDeadline: true,
      },
    ],
    calm: [
      {
        target: 'surface',
        trigger: 'open',
        property: 'opacity',
        keyframes: [
          {
            offset: 0.0,
            value: 0,
          },
          {
            offset: 1.0,
            value: 1,
          },
        ],
        durationToken: '--dur-scrim',
        easingToken: '--ease-out',
        delayMs: 0,
        transformOrigin: '50% 50%',
        repeat: 0,
        interrupt: 'retarget-current',
        finish: 'restore-static',
        settleDeadlineToken: '--dur-scrim',
        hardStopAtDeadline: true,
      },
      {
        target: 'popup-face',
        trigger: 'open',
        property: 'opacity',
        keyframes: [
          {
            offset: 0.0,
            value: 0,
          },
          {
            offset: 1.0,
            value: 1,
          },
        ],
        durationToken: '--dur-dialog',
        easingToken: '--ease-out',
        delayMs: 40,
        transformOrigin: '50% 50%',
        repeat: 0,
        interrupt: 'retarget-current',
        finish: 'restore-static',
        settleDeadlineToken: '--dur-dialog',
        hardStopAtDeadline: true,
      },
    ],
  },
  'M1-09': {
    name: 'Notice and Undo arrival',
    proposalHash: 'ae1563525544cd8a9f93abf0741f7f17a3d6d8d115f97d87cc4992b1318fd3f6',
    bold: [
      {
        target: 'notice-face',
        trigger: 'play',
        property: 'transform',
        keyframes: [
          {
            offset: 0.0,
            value: 'translateY(6px)',
          },
          {
            offset: 1.0,
            value: 'translateY(0)',
          },
        ],
        durationToken: '--dur-notice',
        easingToken: '--ease-out',
        delayMs: 0,
        transformOrigin: '50% 50%',
        repeat: 0,
        interrupt: 'retarget-current',
        finish: 'restore-static',
        settleDeadlineToken: '--dur-notice',
        hardStopAtDeadline: true,
      },
      {
        target: 'notice-face',
        trigger: 'close',
        property: 'opacity',
        keyframes: [
          {
            offset: 0.0,
            value: 1,
          },
          {
            offset: 1.0,
            value: 0,
          },
        ],
        durationToken: '--dur-exit',
        easingToken: '--ease-out',
        delayMs: 0,
        transformOrigin: '50% 50%',
        repeat: 0,
        interrupt: 'retarget-current',
        finish: 'restore-static',
        settleDeadlineToken: '--dur-exit',
        hardStopAtDeadline: true,
      },
    ],
    calm: [
      {
        target: 'notice-face',
        trigger: 'play',
        property: 'opacity',
        keyframes: [
          {
            offset: 0.0,
            value: 0.75,
          },
          {
            offset: 1.0,
            value: 1,
          },
        ],
        durationToken: '--dur-press',
        easingToken: '--ease-out',
        delayMs: 0,
        transformOrigin: '50% 50%',
        repeat: 0,
        interrupt: 'retarget-current',
        finish: 'restore-static',
        settleDeadlineToken: '--dur-press',
        hardStopAtDeadline: true,
      },
    ],
  },
  'M1-10': {
    name: 'Exact-value number ticker',
    proposalHash: 'b47bf008d75b9d7c0905a36177daa42a1caff24df2ade1339151af93fa6880ad',
    bold: [
      {
        target: 'old-digit-copy',
        trigger: 'play',
        property: 'transform',
        keyframes: [
          {
            offset: 0.0,
            value: 'translateY(0)',
          },
          {
            offset: 1.0,
            value: 'translateY(-100%)',
          },
        ],
        durationToken: '--dur-hover',
        easingToken: '--ease-out',
        delayMs: 0,
        transformOrigin: '50% 50%',
        repeat: 0,
        interrupt: 'retarget-current',
        finish: 'restore-static',
        settleDeadlineToken: '--dur-hover',
        hardStopAtDeadline: true,
      },
      {
        target: 'new-digit-copy',
        trigger: 'play',
        property: 'transform',
        keyframes: [
          {
            offset: 0.0,
            value: 'translateY(100%)',
          },
          {
            offset: 1.0,
            value: 'translateY(0)',
          },
        ],
        durationToken: '--dur-hover',
        easingToken: '--ease-out',
        delayMs: 0,
        transformOrigin: '50% 50%',
        repeat: 0,
        interrupt: 'retarget-current',
        finish: 'restore-static',
        settleDeadlineToken: '--dur-hover',
        hardStopAtDeadline: true,
      },
    ],
    calm: [
      {
        target: 'old-digit-copy',
        trigger: 'play',
        property: 'opacity',
        keyframes: [
          {
            offset: 0.0,
            value: 1,
          },
          {
            offset: 1.0,
            value: 0,
          },
        ],
        durationToken: '--dur-hover',
        easingToken: '--ease-out',
        delayMs: 0,
        transformOrigin: '50% 50%',
        repeat: 0,
        interrupt: 'retarget-current',
        finish: 'restore-static',
        settleDeadlineToken: '--dur-hover',
        hardStopAtDeadline: true,
      },
      {
        target: 'new-digit-copy',
        trigger: 'play',
        property: 'opacity',
        keyframes: [
          {
            offset: 0.0,
            value: 0,
          },
          {
            offset: 1.0,
            value: 1,
          },
        ],
        durationToken: '--dur-hover',
        easingToken: '--ease-out',
        delayMs: 0,
        transformOrigin: '50% 50%',
        repeat: 0,
        interrupt: 'retarget-current',
        finish: 'restore-static',
        settleDeadlineToken: '--dur-hover',
        hardStopAtDeadline: true,
      },
    ],
  },
  'M1-11': {
    name: 'Breathing LIVE aura',
    proposalHash: '5f9df27d0501ddf56d74fdaf088405df31a14c73503c02f9d8f9307b1b946448',
    bold: [
      {
        target: 'live-aura',
        trigger: 'play',
        property: 'transform',
        keyframes: [
          {
            offset: 0.0,
            value: 'scale(1)',
          },
          {
            offset: 0.5,
            value: 'scale(1.04)',
          },
          {
            offset: 1.0,
            value: 'scale(1)',
          },
        ],
        durationToken: '--dur-breath',
        easingToken: '--ease-in-out',
        delayMs: 0,
        transformOrigin: '50% 50%',
        repeat: 2,
        interrupt: 'retarget-current',
        finish: 'restore-static',
        settleDeadlineToken: null,
        hardStopAtDeadline: false,
      },
      {
        target: 'live-aura',
        trigger: 'play',
        property: 'opacity',
        keyframes: [
          {
            offset: 0.0,
            value: 0.85,
          },
          {
            offset: 0.5,
            value: 1,
          },
          {
            offset: 1.0,
            value: 0.85,
          },
        ],
        durationToken: '--dur-breath',
        easingToken: '--ease-in-out',
        delayMs: 0,
        transformOrigin: '50% 50%',
        repeat: 2,
        interrupt: 'retarget-current',
        finish: 'restore-static',
        settleDeadlineToken: null,
        hardStopAtDeadline: false,
      },
    ],
    calm: [],
  },
  'M1-12': {
    name: 'List settle feedback',
    proposalHash: '1e99559a3905819a2a9f111be47c32b95e138ac8b56e897590b77ac0982a3ff0',
    bold: [
      {
        target: 'settle-face',
        trigger: 'pointer-drop',
        property: 'transform',
        keyframes: [
          {
            offset: 0.0,
            value: 'translateY(-2px)',
          },
          {
            offset: 1.0,
            value: 'translateY(0)',
          },
        ],
        durationToken: '--dur-move',
        easingToken: 'spring-snappy',
        delayMs: 0,
        transformOrigin: '50% 50%',
        repeat: 0,
        interrupt: 'retarget-current',
        finish: 'restore-static',
        settleDeadlineToken: '--dur-move',
        hardStopAtDeadline: true,
      },
      {
        target: 'drop-line',
        trigger: 'pointer-drop',
        property: 'transform',
        keyframes: [
          {
            offset: 0.0,
            value: 'scaleX(0)',
          },
          {
            offset: 1.0,
            value: 'scaleX(1)',
          },
        ],
        durationToken: '--dur-move',
        easingToken: '--ease-out',
        delayMs: 0,
        transformOrigin: '50% 50%',
        repeat: 0,
        interrupt: 'retarget-current',
        finish: 'restore-static',
        settleDeadlineToken: '--dur-move',
        hardStopAtDeadline: true,
      },
    ],
    calm: [
      {
        target: 'drop-line',
        trigger: 'pointer-drop',
        property: 'opacity',
        keyframes: [
          {
            offset: 0.0,
            value: 0,
          },
          {
            offset: 1.0,
            value: 1,
          },
        ],
        durationToken: '--dur-move',
        easingToken: '--ease-out',
        delayMs: 0,
        transformOrigin: '50% 50%',
        repeat: 0,
        interrupt: 'retarget-current',
        finish: 'restore-static',
        settleDeadlineToken: '--dur-move',
        hardStopAtDeadline: true,
      },
    ],
  },
} satisfies Readonly<Record<Exclude<OperatorItem, 'D-01' | 'D-02'>, ApprovedOperatorItem>>;

export function operatorChannels(
  item: Exclude<OperatorItem, 'D-01' | 'D-02'>,
  mode: 'lively' | 'calm' | 'off',
  trigger: string,
): readonly OperatorChannel[] {
  if (mode === 'off') return [];
  return APPROVED_OPERATOR_ITEMS[item][mode === 'lively' ? 'bold' : 'calm'].filter(
    (channel) => channel.trigger === trigger,
  );
}
