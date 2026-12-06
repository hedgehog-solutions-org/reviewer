import type BookDocument from '@domain/book';
import TranscriptPlace, { type Anchor, type Spot } from '../../models/transcript-place';

interface Focus {
  readonly spot: Spot;
  readonly caret: readonly [number, number] | null;
}

// WHY: the place is measured on what is drawn: the card in sight and the control in focus.
const all = (root: ParentNode, selector: string): HTMLElement[] => (
  [...root.querySelectorAll<HTMLElement>(selector)]
);

const spotOf = (element: Element, book: BookDocument, control: Element | null): Spot | null => {
  const part = element.closest<HTMLElement>('.part')?.dataset.part;

  if (part === undefined) {
    return null;
  }

  const card = element.closest<HTMLElement>('.record');
  const record = card ? book.entries[Number(card.dataset.record)]?.record.id : null;

  if (record === undefined) {
    return null;
  }

  const isValue = control?.classList.contains('value') ?? false;

  return {
    record,
    part,
    control: control?.classList.item(0) ?? null,
    key: isValue && control instanceof HTMLElement ? control.dataset.key ?? null : null,
  };
};

const anchorOf = (transcript: HTMLElement, book: BookDocument): Anchor | null => {
  const { top } = transcript.getBoundingClientRect();

  const shows = (element: HTMLElement) => (
    TranscriptPlace.shows(element.getBoundingClientRect(), top)
  );

  const part = all(transcript, '.part').find(shows);

  if (!part) {
    return null;
  }

  const element = all(part, '.record').find(shows) ?? part;
  const spot = spotOf(element, book, null);

  return spot ? { spot, top: element.getBoundingClientRect().top - top } : null;
};

const caretIn = (element: HTMLElement): readonly [number, number] | null => {
  const selection = element.ownerDocument.getSelection();

  if (!selection || selection.rangeCount === 0) {
    return null;
  }

  const range = selection.getRangeAt(0);

  if (!element.contains(range.startContainer) || !element.contains(range.endContainer)) {
    return null;
  }

  const before = element.ownerDocument.createRange();
  before.selectNodeContents(element);
  before.setEnd(range.startContainer, range.startOffset);
  const start = before.toString().length;

  return [start, start + range.toString().length];
};

const focusOf = (transcript: HTMLElement, book: BookDocument): Focus | null => {
  const active = transcript.ownerDocument.activeElement;
  const inside = active instanceof HTMLElement && transcript.contains(active);

  if (!inside || !active.classList.length) {
    return null;
  }

  const spot = spotOf(active, book, active);

  return spot ? { spot, caret: spot.key === null ? null : caretIn(active) } : null;
};

const find = (transcript: HTMLElement, spot: Spot, book: BookDocument): HTMLElement | null => {
  const owner = spot.record === null
    ? all(transcript, '.part').find((part) => part.dataset.part === spot.part)
    : transcript.querySelector<HTMLElement>(`.record[data-record="${book.indexOf(spot.record)}"]`);

  if (!owner || spot.control === null) {
    return owner ?? null;
  }

  return all(owner, `.${spot.control}`)
    .find((control) => spot.key === null || control.dataset.key === spot.key) ?? null;
};

const setCaret = (element: HTMLElement, [start, end]: readonly [number, number]): void => {
  const owner = element.ownerDocument;
  const texts: Text[] = [];
  const walker = owner.createTreeWalker(element, NodeFilter.SHOW_TEXT);

  while (walker.nextNode()) {
    texts.push(walker.currentNode as Text);
  }

  const point = (offset: number): [Node, number] => {
    const found = TranscriptPlace.point(texts.map((text) => text.length), offset);
    const text = found ? texts[found[0]] : undefined;

    return text && found ? [text, found[1]] : [element, 0];
  };

  const range = owner.createRange();
  range.setStart(...point(start));
  range.setEnd(...point(end));
  const selection = owner.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
};

class KeptPlace {
  private constructor(
    readonly scrollTop: number,
    private readonly anchor: Anchor | null,
    private readonly focus: Focus | null,
  ) {}

  static take(transcript: HTMLElement, book: BookDocument): KeptPlace {
    return new KeptPlace(
      transcript.scrollTop,
      anchorOf(transcript, book),
      focusOf(transcript, book),
    );
  }

  scrollTopIn(transcript: HTMLElement, book: BookDocument): number {
    const { anchor } = this;
    const seen = anchor ? find(transcript, anchor.spot, book) : null;
    const found = seen?.getBoundingClientRect() ?? null;
    const { top } = transcript.getBoundingClientRect();

    return TranscriptPlace.scrollTop(transcript.scrollTop, anchor, found, top);
  }

  refocus(transcript: HTMLElement, book: BookDocument): void {
    const { focus } = this;
    const control = focus ? find(transcript, focus.spot, book) : null;

    if (!focus || !control) {
      return;
    }

    control.focus({ preventScroll: true });

    if (focus.caret && transcript.ownerDocument.activeElement === control) {
      setCaret(control, focus.caret);
    }
  }
}

export default KeptPlace;
