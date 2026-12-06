import type { ValueHandle } from '@typings/value-handle';
import { MarkedText } from '@domain/marked-text';
import ShownText from '../../../models/shown-text';
import drawMarks from './draw-marks';
import { drawSaved, savedOf, textOf } from './field-text';
import { caretOffset, placeCaret } from '../../../hooks/text-offsets';

export interface FieldPlace {
  readonly bookId: string;
  readonly recordId: string;
  readonly recordIndex: number;
  readonly key: string;
}

class FieldHandle implements ValueHandle {
  constructor(
    private readonly element: HTMLElement,
    private readonly place: { readonly current: FieldPlace },
  ) {}

  get bookId(): string {
    return this.place.current.bookId;
  }

  get recordId(): string {
    return this.place.current.recordId;
  }

  get recordIndex(): number {
    return this.place.current.recordIndex;
  }

  get key(): string {
    return this.place.current.key;
  }

  get changed(): boolean {
    return this.text() !== this.savedText();
  }

  get focused(): boolean {
    return this.element.ownerDocument.activeElement === this.element;
  }

  text(): string {
    return textOf(this.element);
  }

  savedText(): string {
    return savedOf(this.element);
  }

  focusAtEnd(): void {
    this.element.focus({ preventScroll: true });
    const selection = this.element.ownerDocument.getSelection();
    selection?.selectAllChildren(this.element);
    selection?.collapseToEnd();
  }

  revert(): void {
    drawSaved(this.element, this.savedText());
  }

  write(text: string): void {
    const caret = this.focused ? caretOffset(this.element) : null;
    const shown = new ShownText(MarkedText.fromDom(this.element));
    drawMarks(this.element, text);

    if (caret !== null) {
      placeCaret(this.element, shown.toText(caret));
    }
  }

  markSaved(text: string): void {
    this.element.dataset.saved = text;
  }
}

export default FieldHandle;
