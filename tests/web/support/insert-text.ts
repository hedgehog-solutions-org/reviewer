import { vi } from 'vitest';

const typeIntoField = (field: HTMLInputElement | HTMLTextAreaElement, text: string) => {
  field.setRangeText(text, field.selectionStart ?? 0, field.selectionEnd ?? 0, 'end');
};

const typeAtSelection = (text: string): boolean => {
  const selection = document.getSelection();

  if (!selection?.rangeCount) {
    return false;
  }

  const range = selection.getRangeAt(0);
  range.deleteContents();
  const typed = document.createTextNode(text);
  range.insertNode(typed);
  range.setStartAfter(typed);
  range.collapse(true);
  selection.removeAllRanges();
  selection.addRange(range);

  return true;
};

// WHY: jsdom has no editing commands; this one types at the selection and tells, as a browser does.
const insertText = (command: string, _ui?: boolean, text = ''): boolean => {
  const field = document.activeElement;

  if (command !== 'insertText' || !(field instanceof HTMLElement)) {
    return false;
  }

  if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) {
    typeIntoField(field, text);
  } else if (!typeAtSelection(text)) {
    return false;
  }

  field.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));

  return true;
};

export const fakeInsertText = () => {
  const command = vi.fn(insertText);
  Reflect.set(document, 'execCommand', command);

  return command;
};

export const dropInsertText = (): void => {
  Reflect.deleteProperty(document, 'execCommand');
};
