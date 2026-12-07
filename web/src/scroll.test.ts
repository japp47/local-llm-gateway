import { describe, expect, it } from 'vitest';
import { distanceFromEnd, isAtEnd, scrollBehavior, shouldFollow } from './scroll';

// 4rem at a 16px root: the design's "within 4rem of the bottom".
const THRESHOLD = 64;
const box = (scrollTop: number) => ({ scrollTop, scrollHeight: 2_000, clientHeight: 800 });

describe('at the end (design 4.9)', () => {
  it('measures from the bottom edge', () => {
    expect(distanceFromEnd(box(1_200))).toBe(0);
    expect(distanceFromEnd(box(1_000))).toBe(200);
  });

  it('at the end, 1px inside the threshold, exactly on it, just outside', () => {
    expect(isAtEnd(box(1_200), THRESHOLD)).toBe(true);
    expect(isAtEnd(box(1_200 - 63), THRESHOLD)).toBe(true);
    expect(isAtEnd(box(1_200 - 64), THRESHOLD)).toBe(true);
    expect(isAtEnd(box(1_200 - 65), THRESHOLD)).toBe(false);
  });

  it('a list shorter than its box is at the end', () => {
    expect(isAtEnd({ scrollTop: 0, scrollHeight: 300, clientHeight: 800 }, THRESHOLD)).toBe(true);
  });
});

describe('following new text', () => {
  it('sending and opening always go to the end, even when scrolled up', () => {
    expect(shouldFollow('send', false)).toBe(true);
    expect(shouldFollow('open', false)).toBe(true);
  });

  it('new text follows only a reader who was at the end', () => {
    expect(shouldFollow('text', true)).toBe(true);
    expect(shouldFollow('text', false)).toBe(false);
  });
});

describe('Jump to latest', () => {
  it('is instant under Reduce motion, smooth otherwise', () => {
    expect(scrollBehavior(true)).toBe('instant');
    expect(scrollBehavior(false)).toBe('smooth');
  });
});
