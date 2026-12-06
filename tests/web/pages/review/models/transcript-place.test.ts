import { describe, expect, it } from 'vitest';
import TranscriptPlace, { type Anchor } from '@pages/review/models/transcript-place';

const box = (top: number, height: number) => ({ top, bottom: top + height, height });

const ANCHOR: Anchor = {
  spot: {
    record: 'r2', part: 'p1', control: null, key: null,
  },
  top: 30,
};

describe('TranscriptPlace', () => {
  describe('what is seen at the top of the transcript', () => {
    it('an element that reaches below the transcript\'s top is seen', () => {
      expect(TranscriptPlace.shows(box(90, 20), 100)).toBe(true);
    });

    it('an element wholly above the transcript\'s top is not seen', () => {
      expect(TranscriptPlace.shows(box(70, 30), 100)).toBe(false);
    });

    it('an element that is not drawn (no height) is not seen', () => {
      expect(TranscriptPlace.shows(box(120, 0), 100)).toBe(false);
    });
  });

  describe('the scroll put back', () => {
    it('the element seen at the top is put back as far below the top as it was', () => {
      expect(TranscriptPlace.scrollTop(500, ANCHOR, box(180, 40), 100)).toBe(550);
    });

    it('with the element gone, the scroll stays as it was', () => {
      expect(TranscriptPlace.scrollTop(500, ANCHOR, null, 100)).toBe(500);
    });

    it('with the element not drawn, the scroll stays as it was', () => {
      expect(TranscriptPlace.scrollTop(500, ANCHOR, box(180, 0), 100)).toBe(500);
    });

    it('with nothing seen before, the scroll stays as it was', () => {
      expect(TranscriptPlace.scrollTop(500, null, box(180, 40), 100)).toBe(500);
    });
  });

  describe('the caret put back', () => {
    it('an offset is found in the text that holds it', () => {
      expect(TranscriptPlace.point([3, 4, 2], 5)).toEqual([1, 2]);
    });

    it('an offset at the end of a text stays in that text', () => {
      expect(TranscriptPlace.point([3, 4], 3)).toEqual([0, 3]);
    });

    it('an offset past the end of a text that became shorter goes to its end', () => {
      expect(TranscriptPlace.point([3, 4], 20)).toEqual([1, 4]);
    });

    it('a value with no text has no point in a text', () => {
      expect(TranscriptPlace.point([], 2)).toBeNull();
    });
  });
});
