// One editable value of a record (.value), with its doubt marks drawn inside it as
// .mark elements. `data-saved` holds the text as the server last stored it.
import Dom from '../../../core/dom.js';
import { MarkedText, MarkKind } from '../../../domain/marked-text.js';

export default class ValueField {
  static readonly CLASS = 'value';

  constructor(readonly element: HTMLElement) {}

  static create(record: number, key: string, placeholder: string, text: string): ValueField {
    const element = Dom.make('span', ValueField.CLASS);
    element.contentEditable = 'plaintext-only';
    element.spellcheck = false;
    element.dataset.record = String(record);
    element.dataset.key = key;
    element.dataset.placeholder = placeholder;
    const field = new ValueField(element);
    field.render(text);
    return field;
  }

  // The value element an event happened in, if any.
  static around(target: EventTarget | null): ValueField | null {
    const element = target instanceof Element ? target.closest<HTMLElement>('.value') : null;
    return element ? new ValueField(element) : null;
  }

  // The value being edited, if the focus is in one.
  static focused(): ValueField | null {
    const active = document.activeElement;
    return active instanceof HTMLElement && active.classList.contains(ValueField.CLASS)
      ? new ValueField(active)
      : null;
  }

  static markElement(kind: MarkKind, text: string): HTMLSpanElement {
    const span = Dom.make('span', `${MarkedText.MARK_CLASS} mark--${kind}`, text);
    span.dataset.kind = kind;
    return span;
  }

  get record(): number {
    return Number(this.element.dataset.record);
  }

  get key(): string {
    return this.element.dataset.key ?? '';
  }

  get saved(): string {
    return this.element.dataset.saved ?? '';
  }

  // Take `text` as what the server now stores.
  markSaved(text: string): void {
    this.element.dataset.saved = text;
  }

  // The text the element holds now, as it would be stored.
  get text(): string {
    return MarkedText.normalise(MarkedText.serialize(MarkedText.fromDom(this.element)));
  }

  get changed(): boolean {
    return this.text !== this.saved;
  }

  get focused(): boolean {
    return document.activeElement === this.element;
  }

  get connected(): boolean {
    return this.element.isConnected;
  }

  marks(): HTMLElement[] {
    return Dom.findAll('.mark', this.element);
  }

  // Draw `text` with its marks, and take it as what is saved.
  render(text: string): void {
    this.markSaved(text);
    this.element.replaceChildren(...MarkedText.parse(text).map((segment) => (
      segment.kind === MarkKind.Text
        ? document.createTextNode(segment.text)
        : ValueField.markElement(segment.kind, segment.text))));
  }

  // Back to what is saved: an edit given up.
  revert(): void {
    this.render(this.saved);
  }

  focus(): void {
    this.element.focus({ preventScroll: true });
  }

  blur(): void {
    this.element.blur();
  }

  is(other: ValueField | null): boolean {
    return other?.element === this.element;
  }
}
