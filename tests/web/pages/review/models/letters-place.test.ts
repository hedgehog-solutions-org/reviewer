import { describe, expect, it } from 'vitest';
import placeLetters, {
  CARET_LEAD, LETTERS_GAP, LETTERS_MARGIN, LettersAnchor,
} from '@pages/review/models/letters-place';

const WINDOW = { width: 1440, height: 900 };
const TABLE = { width: 446, height: 200 };

const caretAt = (left: number, top: number) => ({
  left, right: left, top, bottom: top + 18,
});

describe('placeLetters()', () => {
  it('opens just under the caret, its left edge a little left of it', () => {
    expect(placeLetters(caretAt(500, 200), LettersAnchor.Caret, TABLE, WINDOW)).toEqual({
      left: 500 - CARET_LEAD, top: 218 + LETTERS_GAP,
    });
  });

  it('opens above the caret when there is no room under it', () => {
    expect(placeLetters(caretAt(500, 800), LettersAnchor.Caret, TABLE, WINDOW)).toEqual({
      left: 500 - CARET_LEAD, top: 800 - LETTERS_GAP - TABLE.height,
    });
  });

  it('stays under the caret when there is no room above either', () => {
    const short = { width: 1440, height: 300 };
    const place = placeLetters(caretAt(500, 100), LettersAnchor.Caret, TABLE, short);
    expect(place.top).toBe(118 + LETTERS_GAP);
  });

  it('is kept inside the window at its right and left edges', () => {
    expect(placeLetters(caretAt(1400, 200), LettersAnchor.Caret, TABLE, WINDOW).left)
      .toBe(WINDOW.width - LETTERS_MARGIN - TABLE.width);

    expect(placeLetters(caretAt(10, 200), LettersAnchor.Caret, TABLE, WINDOW).left)
      .toBe(LETTERS_MARGIN);
  });

  it('opens under its button, its right edge on the button\'s', () => {
    const button = {
      left: 1362, right: 1390, top: 48, bottom: 76,
    };

    expect(placeLetters(button, LettersAnchor.Button, TABLE, WINDOW)).toEqual({
      left: 1390 - TABLE.width, top: 76 + LETTERS_GAP,
    });
  });
});
