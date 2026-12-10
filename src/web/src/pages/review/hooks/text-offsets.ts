import { MarkedText } from '@domain/marked-text';

const SHOW_TEXT = 4;

const shownLength = (node: DocumentFragment): number => MarkedText.fromDom(node)
  .reduce((sum, segment) => sum + segment.text.length, 0);

export const offsetIn = (element: HTMLElement, node: Node, offset: number): number => {
  const range = element.ownerDocument.createRange();
  range.selectNodeContents(element);
  range.setEnd(node, offset);

  return shownLength(range.cloneContents());
};

export const caretOffset = (element: HTMLElement): number | null => {
  const selection = element.ownerDocument.getSelection();

  if (!selection?.rangeCount || !selection.focusNode) {
    return null;
  }

  if (!element.contains(selection.focusNode)) {
    return null;
  }

  return offsetIn(element, selection.focusNode, selection.focusOffset);
};

export const pointAt = (element: HTMLElement, offset: number): [Node, number] => {
  const walker = element.ownerDocument.createTreeWalker(element, SHOW_TEXT);
  let left = offset;
  let node = walker.nextNode();

  while (node && left > (node.textContent ?? '').length) {
    left -= (node.textContent ?? '').length;
    node = walker.nextNode();
  }

  return node ? [node, Math.max(left, 0)] : [element, element.childNodes.length];
};

export const rangeBetween = (element: HTMLElement, start: number, end: number): Range => {
  const range = element.ownerDocument.createRange();
  range.setStart(...pointAt(element, start));
  range.setEnd(...pointAt(element, end));

  return range;
};

export const selectBetween = (element: HTMLElement, start: number, end: number): void => {
  const selection = element.ownerDocument.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(rangeBetween(element, start, end));
};

export const placeCaret = (element: HTMLElement, offset: number): void => {
  selectBetween(element, offset, offset);
};
