import { MarkKind, MarkedText } from '@domain/marked-text';

const markOf = (owner: Document, kind: MarkKind, text: string): HTMLSpanElement => {
  const span = owner.createElement('span');
  span.className = `${MarkedText.MARK_CLASS} mark--${kind}`;
  span.dataset.kind = kind;
  span.textContent = text;

  return span;
};

const drawMarks = (element: HTMLElement, text: string): void => {
  const owner = element.ownerDocument;

  element.replaceChildren(...MarkedText.parse(text).map((segment) => (
    segment.kind === MarkKind.Text
      ? owner.createTextNode(segment.text)
      : markOf(owner, segment.kind, segment.text))));
};

export default drawMarks;
