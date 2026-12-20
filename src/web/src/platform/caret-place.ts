import { typedField } from './typing-place';

export interface CaretBox {
  readonly left: number;
  readonly top: number;
  readonly bottom: number;
}

type TextField = HTMLInputElement | HTMLTextAreaElement;

const SHOW_TEXT = 4;

const isTextField = (field: HTMLElement): field is TextField => (
  field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement
);

// WHY: a value held for an action says so by aria-readonly, which a command would not respect.
const refuses = (field: HTMLElement): boolean => (
  field.getAttribute('aria-readonly') === 'true'
  || (isTextField(field) && (field.readOnly || field.disabled))
);

const offsetIn = (field: HTMLElement, node: Node, offset: number): number => {
  const range = document.createRange();
  range.selectNodeContents(field);
  range.setEnd(node, offset);

  return range.toString().length;
};

const pointAt = (field: HTMLElement, offset: number): [Node, number] => {
  const walker = document.createTreeWalker(field, SHOW_TEXT);
  let left = offset;
  let node = walker.nextNode();

  while (node && left > (node.textContent ?? '').length) {
    left -= (node.textContent ?? '').length;
    node = walker.nextNode();
  }

  return node ? [node, left] : [field, field.childNodes.length];
};

// WHY: the browser's own insertion keeps its undo history and tells the field what was typed.
export const typeText = (text: string): boolean => {
  const field = typedField();

  return field !== null && !refuses(field) && document.execCommand('insertText', false, text);
};

// WHY: where a person was typing, kept as offsets in its text, which survive the text drawn again.
class CaretPlace {
  private constructor(
    readonly field: HTMLElement,
    private readonly start: number,
    private readonly end: number,
  ) {}

  static ofFocus(): CaretPlace | null {
    const field = typedField();

    if (!field) {
      return null;
    }

    if (isTextField(field)) {
      const { length } = field.value;

      return new CaretPlace(field, field.selectionStart ?? length, field.selectionEnd ?? length);
    }

    const selection = document.getSelection();
    const range = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;

    if (!range || !field.contains(range.startContainer) || !field.contains(range.endContainer)) {
      const { length } = field.textContent ?? '';

      return new CaretPlace(field, length, length);
    }

    return new CaretPlace(
      field,
      offsetIn(field, range.startContainer, range.startOffset),
      offsetIn(field, range.endContainer, range.endOffset),
    );
  }

  get kept(): boolean {
    return this.field.isConnected;
  }

  restore(): void {
    const { field } = this;
    field.focus({ preventScroll: true });

    // WHY: a field that has no selection (an e-mail address) is typed in where its caret is.
    if (isTextField(field)) {
      if (field.selectionStart !== null) {
        field.setSelectionRange(this.start, this.end);
      }

      return;
    }

    const range = document.createRange();
    range.setStart(...pointAt(field, this.start));
    range.setEnd(...pointAt(field, this.end));
    const selection = document.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  }

  insert(text: string): boolean {
    this.restore();

    return typeText(text);
  }

  // WHY: an input or a textarea is opened under as a whole: where its text starts is near enough.
  box(): CaretBox {
    const { field } = this;
    const whole = field.getBoundingClientRect();

    if (isTextField(field)) {
      const padding = parseFloat(getComputedStyle(field).paddingLeft) || 0;

      return { left: whole.left + padding, top: whole.top, bottom: whole.bottom };
    }

    const range = document.createRange();
    range.setStart(...pointAt(field, this.start));
    range.collapse(true);
    const caret = range.getBoundingClientRect();

    // WHY: an empty value, or a caret between two marks, has no box of its own: the value's serves.
    return caret.height > 0
      ? { left: caret.left, top: caret.top, bottom: caret.bottom }
      : { left: whole.left, top: whole.top, bottom: whole.bottom };
  }
}

export default CaretPlace;
