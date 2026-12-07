// When the message list follows new text (design 4.9). Pure, so it is unit-tested; ChatView
// measures the list and applies the answers.

type Box = Pick<HTMLElement, 'scrollTop' | 'scrollHeight' | 'clientHeight'>;

/** The design's "within 4rem of the bottom". */
export const END_THRESHOLD_REM = 4;

export function distanceFromEnd(el: Box): number {
  return Math.max(0, el.scrollHeight - el.scrollTop - el.clientHeight);
}

export function isAtEnd(el: Box, thresholdPx: number): boolean {
  return distanceFromEnd(el) <= thresholdPx;
}

/**
 * send: the person just acted at the end. open: a conversation starts at its end. text: new
 * text arrived (or the answer was saved); it follows only a reader who was at the end, so
 * someone reading above stays exactly where they are.
 */
export type FollowReason = 'send' | 'open' | 'text';

export function shouldFollow(reason: FollowReason, wasAtEnd: boolean): boolean {
  return reason !== 'text' || wasAtEnd;
}

export function scrollBehavior(reducedMotion: boolean): ScrollBehavior {
  return reducedMotion ? 'instant' : 'smooth';
}
