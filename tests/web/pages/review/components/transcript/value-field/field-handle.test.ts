import {
  afterEach, describe, expect, it,
} from 'vitest';
import FieldHandle from '@pages/review/components/transcript/value-field/field-handle';
import drawMarks from '@pages/review/components/transcript/value-field/draw-marks';
import { caretOffset, placeCaret } from '@pages/review/hooks/text-offsets';

const PLACE = {
  current: {
    bookId: 'a', recordId: 'r1', recordIndex: 0, key: 'fields.name',
  },
};

const value = (text: string) => {
  const element = document.createElement('span');
  element.contentEditable = 'true';
  element.tabIndex = 0;
  element.dataset.saved = text;
  drawMarks(element, text);
  document.body.append(element);

  return element;
};

afterEach(() => {
  document.body.replaceChildren();
});

describe('FieldHandle', () => {
  describe('writing a value', () => {
    it('draws the text with its marks', () => {
      const element = value('Olena ~~Koval~~');
      new FieldHandle(element, PLACE).write('Olena Koval');
      expect(element.innerHTML).toBe('Olena Koval');
    });

    it('leaves what is saved as it was, so the value is changed until it is saved', () => {
      const element = value('Olena ~~Koval~~');
      const handle = new FieldHandle(element, PLACE);
      handle.write('Olena Koval');
      expect(handle.savedText()).toBe('Olena ~~Koval~~');
      expect(handle.changed).toBe(true);
    });

    it('keeps the caret at the same place of the shown text while the value has the focus', () => {
      const element = value('Olena ~~Koval~~');
      element.focus();
      placeCaret(element, 11);
      new FieldHandle(element, PLACE).write('Olena Koval');
      expect(document.activeElement).toBe(element);
      expect(caretOffset(element)).toBe(11);
    });

    it('keeps the caret at its place in the text when the page held a double space', () => {
      const element = value('Ivan Koval');
      element.replaceChildren('Ivan  Koval');
      element.focus();
      placeCaret(element, 7);
      new FieldHandle(element, PLACE).write('Ivan __Koval__');
      expect(caretOffset(element)).toBe(6);
    });

    it('puts no caret in a value without the focus', () => {
      const element = value('Olena ~~Koval~~');
      new FieldHandle(element, PLACE).write('Olena Koval');
      expect(caretOffset(element)).toBeNull();
    });
  });

  describe('the caret in a value', () => {
    const inMark = (element: HTMLElement) => (
      element.querySelector('.mark')?.contains(document.getSelection()?.focusNode ?? null) ?? false
    );

    it('is counted in the shown text, a mark’s text included', () => {
      const element = value('a __bc__ d');
      placeCaret(element, 5);
      expect(caretOffset(element)).toBe(5);
      expect(inMark(element)).toBe(false);
    });

    it('placed at the end of a mark’s text is inside the mark', () => {
      const element = value('a __bc__ d');
      placeCaret(element, 4);
      expect(inMark(element)).toBe(true);
    });

    it('placed at the start of a mark’s text is before the mark', () => {
      const element = value('a __bc__ d');
      placeCaret(element, 2);
      expect(inMark(element)).toBe(false);
    });
  });
});
