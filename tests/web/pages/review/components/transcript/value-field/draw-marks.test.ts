import { describe, expect, it } from 'vitest';
import drawMarks from '@pages/review/components/transcript/value-field/draw-marks';

const drawn = (text: string) => {
  const element = document.createElement('span');
  drawMarks(element, text);

  return element;
};

const marks = (element: HTMLElement) => [...element.querySelectorAll('.mark')].map((mark) => ({
  className: mark.className, kind: (mark as HTMLElement).dataset.kind, text: mark.textContent,
}));

describe('drawing a value with its marks', () => {
  it('text with no marks is drawn as plain text', () => {
    const element = drawn('Ivan Petrenko');
    expect(element.childNodes).toHaveLength(1);
    expect(element.firstChild?.nodeType).toBe(Node.TEXT_NODE);
    expect(element.textContent).toBe('Ivan Petrenko');
  });

  it('an uncertain reading is drawn as an uncertain mark around its text', () => {
    expect(marks(drawn('__Ivan__ Petrenko'))).toEqual([
      { className: 'mark mark--uncertain', kind: 'uncertain', text: 'Ivan' },
    ]);
  });

  it('a guess is drawn as a guess mark around its text', () => {
    expect(marks(drawn('Olena ~~Koval~~'))).toEqual([
      { className: 'mark mark--guess', kind: 'guess', text: 'Koval' },
    ]);
  });

  it('an unreadable place is drawn as an unreadable mark that says so', () => {
    expect(marks(drawn('Taras [unreadable]'))).toEqual([
      { className: 'mark mark--unreadable', kind: 'unreadable', text: '[unreadable]' },
    ]);
  });

  it('the text around the marks is kept in its order', () => {
    expect(drawn('a __b__ c ~~d~~ e').textContent).toBe('a b c d e');
  });

  it('a value is never read as markup', () => {
    const element = drawn('<b>bold</b>');
    expect(element.querySelector('b')).toBeNull();
    expect(element.textContent).toBe('<b>bold</b>');
  });

  it('drawing again replaces what was drawn', () => {
    const element = drawn('__old__');
    drawMarks(element, 'new');
    expect(element.textContent).toBe('new');
    expect(marks(element)).toEqual([]);
  });

  it('an empty value is drawn as an empty element, which shows its placeholder', () => {
    expect(drawn('').childNodes).toHaveLength(0);
  });
});
