import { describe, expect, it } from 'vitest';
import drawMarks from '@pages/review/components/transcript/value-field/draw-marks';
import { savedOf, takeText, textOf } from '@pages/review/components/transcript/value-field/field-text';

const value = (html = '') => {
  const element = document.createElement('span');
  element.innerHTML = html;

  return element;
};

const mark = (kind: string, text: string) => (
  `<span class="mark mark--${kind}" data-kind="${kind}">${text}</span>`
);

describe('fieldText', () => {
  describe('the text a value holds', () => {
    it('is read with its marks back in their written form', () => {
      expect(textOf(value(`${mark('uncertain', 'Ivan')} ${mark('guess', 'Koval')} ${mark('unreadable', '[unreadable]')}`)))
        .toBe('__Ivan__ ~~Koval~~ [unreadable]');
    });

    it('reads a line break, a no-break space and a run of spaces as one space, trimmed', () => {
      expect(textOf(value('  Ivan<br>Petro&nbsp;&nbsp;vych  '))).toBe('Ivan Petro vych');
    });

    it('is the text it was drawn from', () => {
      const element = value();
      drawMarks(element, '__Ivan__ Petrenko [unreadable]');
      expect(textOf(element)).toBe('__Ivan__ Petrenko [unreadable]');
    });
  });

  describe('a text given to a value', () => {
    it('is drawn with its marks and taken as saved', () => {
      const element = value();
      takeText(element, '~~Iwan~~');
      expect(element.innerHTML).toBe(mark('guess', 'Iwan'));
      expect(savedOf(element)).toBe('~~Iwan~~');
    });

    it('is not drawn again when the value already holds it, but is taken as saved', () => {
      const element = value('Ivan&nbsp;P');
      const text = element.firstChild;
      takeText(element, 'Ivan P');
      expect(element.firstChild).toBe(text);
      expect(savedOf(element)).toBe('Ivan P');
    });

    it('that is already the saved one is not drawn over newer typing', () => {
      const element = value();
      takeText(element, 'Ivan');
      element.append(' Petro');
      element.setAttribute('data-saved', 'Ivan P');
      takeText(element, 'Ivan P');
      expect(textOf(element)).toBe('Ivan Petro');
    });

    it('that differs from the saved one is drawn over unsaved typing', () => {
      const element = value();
      takeText(element, 'Ivan');
      element.append(' Petro');
      takeText(element, 'Iwan');
      expect(textOf(element)).toBe('Iwan');
      expect(savedOf(element)).toBe('Iwan');
    });
  });
});
