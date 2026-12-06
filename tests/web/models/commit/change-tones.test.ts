import { describe, expect, it } from 'vitest';

import ChangeTones, { ChangeMark, ChangeTone } from '@models/commit/change-tones';

describe('ChangeTones', () => {
  it.each([
    [ChangeMark.Rejected, ChangeTone.Error],
    [ChangeMark.Outdated, ChangeTone.Muted],
    [ChangeMark.Conflict, ChangeTone.Conflict],
    [ChangeMark.Held, ChangeTone.Notice],
    [ChangeMark.NotReviewed, ChangeTone.Pending],
    [ChangeMark.RecordRejected, ChangeTone.Error],
    [ChangeMark.Unknown, ChangeTone.Muted],
    [ChangeMark.NotKnown, ChangeTone.Muted],
    [ChangeMark.Sent, ChangeTone.Muted],
  ])('the mark %s is drawn in the %s tone', (mark, tone) => {
    expect(ChangeTones.of(mark)).toBe(tone);
  });

  it('every mark has a tone', () => {
    Object.values(ChangeMark).forEach((mark) => {
      expect(Object.values(ChangeTone)).toContain(ChangeTones.of(mark));
    });
  });

  it('a rejection of a record or a suggestion is an error, and a mark of no concern is muted', () => {
    expect(ChangeTones.of(ChangeMark.Rejected)).toBe(ChangeTones.of(ChangeMark.RecordRejected));
    expect(ChangeTones.of(ChangeMark.Sent)).toBe(ChangeTone.Muted);
  });
});
