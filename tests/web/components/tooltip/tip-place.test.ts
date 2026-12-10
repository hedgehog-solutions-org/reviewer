import { describe, expect, it } from 'vitest';
import placeTip, { TIP_GAP, TIP_MARGIN, TipSide } from '@components/tooltip/tip-place';

const VIEWPORT = { width: 1000, height: 800 };
const TIP = { width: 120, height: 24 };

const trigger = (left: number, top: number, width = 40, height = 20) => ({
  left, top, width, height, bottom: top + height,
});

describe('placeTip()', () => {
  it('puts a tip below its trigger, centred on it, a small gap away', () => {
    expect(placeTip(trigger(200, 40), TIP, VIEWPORT))
      .toEqual({ side: TipSide.Below, left: 160, top: 60 + TIP_GAP });
  });

  it('puts it above when the room below is short', () => {
    expect(placeTip(trigger(200, 770), TIP, VIEWPORT))
      .toEqual({ side: TipSide.Above, left: 160, top: 770 - TIP_GAP - TIP.height });
  });

  it('keeps it below when there is still less room above', () => {
    const tall = { width: 120, height: 500 };
    expect(placeTip(trigger(200, 100), tall, VIEWPORT).side).toBe(TipSide.Below);
  });

  it('keeps it inside the window at the left and at the right, a margin from the edge', () => {
    expect(placeTip(trigger(0, 40), TIP, VIEWPORT).left).toBe(TIP_MARGIN);
    expect(placeTip(trigger(980, 40), TIP, VIEWPORT).left).toBe(1000 - TIP_MARGIN - TIP.width);
  });

  it('a tip wider than the window starts at the left margin', () => {
    expect(placeTip(trigger(200, 40), { width: 1200, height: 24 }, VIEWPORT).left).toBe(TIP_MARGIN);
  });

  it('a tip of a width in part of a pixel is not past the margin at the right', () => {
    const place = placeTip(trigger(980, 40), { width: 85.5, height: 24 }, VIEWPORT);
    expect(place.left + 85.5).toBeLessThanOrEqual(1000 - TIP_MARGIN);
  });

  it('lands on whole pixels, so its words are not blurred', () => {
    const place = placeTip(trigger(200.4, 40.3, 41), TIP, VIEWPORT);
    expect(Number.isInteger(place.left)).toBe(true);
    expect(Number.isInteger(place.top)).toBe(true);
  });
});
