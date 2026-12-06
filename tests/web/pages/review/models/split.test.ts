import { describe, expect, it } from 'vitest';
import {
  HALF, MAX_SHARE, MIN_SHARE, shareAt, shareLanded, widthOf,
} from '@pages/review/models/split';

describe('the split between the scan and the transcript', () => {
  it('the scan gets at least a tenth and at most nine tenths of the width', () => {
    expect(MIN_SHARE).toBe(0.1);
    expect(MAX_SHARE).toBe(0.9);
  });

  it('the width of the scan pane is its share in percent', () => {
    expect(widthOf(0.25)).toBe('25%');
  });

  it('a share below the least is raised to it', () => {
    expect(widthOf(0.01)).toBe('10%');
  });

  it('a share above the most is lowered to it', () => {
    expect(widthOf(0.99)).toBe('90%');
  });

  it('a share of the old settings given as a number of percent is kept to the most', () => {
    expect(widthOf(50)).toBe('90%');
  });

  it('dragging gives the scan the width from the panes\' left edge to the pointer', () => {
    expect(shareAt({
      pointerX: 400, grip: 0, left: 100, width: 1000,
    })).toBe(0.3);
  });

  it('dragging keeps the divider under the pointer where it was grabbed', () => {
    expect(shareAt({
      pointerX: 400, grip: 3, left: 100, width: 1000,
    })).toBeCloseTo(0.297, 10);
  });

  it('dragging past either end stops at the limits', () => {
    const base = { grip: 0, left: 0, width: 1000 };
    expect(shareAt({ ...base, pointerX: -50 })).toBe(MIN_SHARE);
    expect(shareAt({ ...base, pointerX: 2000 })).toBe(MAX_SHARE);
  });

  it('double clicking the divider gives half and half', () => {
    expect(HALF).toBe(0.5);
  });

  it('what is remembered is the share the panes actually got, to three decimals', () => {
    expect(shareLanded(333.3, 1000)).toBe(0.333);
  });

  it('a share of nothing or of everything is not remembered', () => {
    expect(shareLanded(0, 1000)).toBeNull();
    expect(shareLanded(1000, 1000)).toBeNull();
  });

  it('a pane with no width, as when it is hidden, remembers nothing', () => {
    expect(shareLanded(0, 0)).toBeNull();
  });
});
