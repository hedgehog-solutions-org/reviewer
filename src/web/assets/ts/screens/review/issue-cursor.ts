// The current issue as a slot: the idx-th mark of one value. `vacant` means the mark that
// was there is gone (dismissed) or the slot is just a caret position. The panel's buttons
// act on it; ▲ ▼ move from it.
import Dom from '../../core/dom.js';
import { MarkKind } from '../../domain/marked-text.js';
import type ReviewElements from './review-elements.js';
import ValueField from './views/value-field.js';

export interface Slot {
  readonly record: number;
  readonly key: string;
  readonly idx: number;
  readonly vacant: boolean;
}

// Where the slot sits among the book's issues.
export interface Location {
  readonly index: number;
  readonly occupied: boolean;
}

// A selection that lies inside one value and touches no mark.
export interface Markable {
  readonly range: Range;
  readonly field: ValueField;
}

export class IssueCursor {
  private current: Slot | null = null;

  constructor(private readonly els: ReviewElements) {}

  get slot(): Slot | null {
    return this.current;
  }

  set slot(slot: Slot | null) {
    this.current = slot;
  }

  static slotOf(mark: HTMLElement, vacant = false): Slot {
    const field = ValueField.around(mark);
    if (!field) throw new Error('a mark outside a value');
    return {
      record: field.record, key: field.key, idx: field.marks().indexOf(mark), vacant,
    };
  }

  static isUnreadable(mark: HTMLElement | null): boolean {
    return mark?.dataset.kind === MarkKind.Unreadable;
  }

  // Where the slot sits among `all`, the book's marks.
  locate(all: readonly HTMLElement[]): Location {
    const field = this.current && this.els.valueField(this.current.record, this.current.key);
    if (!this.current || !field) return { index: 0, occupied: false };
    const mark = field.marks()[this.current.idx];
    if (mark) return { index: all.indexOf(mark), occupied: !this.current.vacant };
    // A slot past the value's marks: the first mark after the value.
    const range = document.createRange();
    range.selectNode(field.element);
    const after = all.findIndex((other) => range.comparePoint(other, 0) > 0);
    return { index: after === -1 ? all.length : after, occupied: false };
  }

  get mark(): HTMLElement | null {
    if (!this.current || this.current.vacant) return null;
    const field = this.els.valueField(this.current.record, this.current.key);
    return field?.marks()[this.current.idx] ?? null;
  }

  highlight(): void {
    const { mark } = this;
    Dom.findAll('.mark--current', this.els.transcript).forEach((element) => {
      if (element !== mark) element.classList.remove('mark--current');
    });
    mark?.classList.add('mark--current');
  }

  // The caret or selection moved: inside a mark that is the slot; between marks, the slot
  // is the place before the first mark after the caret.
  follow(selection: Selection): void {
    const node = selection.rangeCount ? selection.getRangeAt(0).startContainer : null;
    const host = node && Dom.hostOf(node);
    const field = ValueField.around(host);
    if (!host || !field) return;
    const mark = host.closest<HTMLElement>('.mark');
    if (mark) {
      this.current = IssueCursor.slotOf(mark);
    } else {
      const range = selection.getRangeAt(0);
      const before = field.marks().filter((other) => range.comparePoint(other, 0) < 0).length;
      this.current = {
        record: field.record, key: field.key, idx: before, vacant: true,
      };
    }
    this.highlight();
  }

  static markable(): Markable | null {
    const selection = getSelection();
    if (!selection?.rangeCount) return null;
    const range = selection.getRangeAt(0);
    const host = Dom.hostOf(range.commonAncestorContainer);
    // Inside a mark, or outside a value: nothing to mark.
    if (!host?.classList.contains(ValueField.CLASS) || !(host instanceof HTMLElement)) return null;
    if (range.cloneContents().querySelector('.mark')) return null;
    return { range, field: new ValueField(host) };
  }
}
