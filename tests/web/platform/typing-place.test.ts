import {
  afterEach, describe, expect, it,
} from 'vitest';
import isTyping from '@platform/typing-place';

const focused = (markup: string): HTMLElement => {
  document.body.innerHTML = markup;
  const element = document.body.firstElementChild as HTMLElement;
  element.focus();

  return element;
};

describe('isTyping()', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('nobody types while nothing has the focus', () => {
    expect(isTyping()).toBe(false);
  });

  it('a value being edited, a text field and a text area are typed into', () => {
    ['<span contenteditable="plaintext-only" tabindex="0"></span>', '<input type="text">',
      '<input>', '<input type="search">', '<textarea></textarea>'].forEach((markup) => {
      focused(markup);
      expect(isTyping(), markup).toBe(true);
    });
  });

  it('a button, a box and an element that is not editable are not', () => {
    ['<button type="button">x</button>', '<input type="checkbox">', '<input type="radio">',
      '<span contenteditable="false" tabindex="0"></span>', '<p tabindex="0"></p>'].forEach((markup) => {
      focused(markup);
      expect(isTyping(), markup).toBe(false);
    });
  });
});
