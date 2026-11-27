// Moving through the doubt marks of the folder, and changing them: dismissing one, marking
// a selection.
import Direction from '../../core/direction.js';
import { MarkedText, MarkKind } from '../../domain/marked-text.js';
import type BookLoader from './book-loader.js';
import { IssueCursor } from './issue-cursor.js';
import type Panel from './panel.js';
import type RecordSelector from './record-selector.js';
import type { ValueSaver } from './value-saver.js';
import ValueField from './views/value-field.js';
import type ReviewContext from './review-context.js';

export default class IssueNavigator {
  private dismissing = false;

  constructor(
    private readonly ctx: ReviewContext,
    private readonly cursor: IssueCursor,
    private readonly books: BookLoader,
    private readonly saver: ValueSaver,
    private readonly selector: RecordSelector,
    private readonly panel: Panel,
  ) {}

  async gotoIssue(direction: Direction): Promise<void> {
    if (!this.ctx.state.document) return;
    await this.saver.flush();
    const all = this.ctx.els.marks();
    const { index, occupied } = this.cursor.locate(all);
    const forward = direction === Direction.Forward;
    const target = all[forward ? index + Number(occupied) : index - 1];
    if (target) {
      this.focus(target);
      return;
    }
    // Past the end of this book: the nearest book with issues that way, wrapping round.
    await this.gotoBookWithIssues(direction, 1);
  }

  async gotoBook(direction: Direction): Promise<void> {
    await this.saver.flush();
    const { books } = this.ctx.state;
    const steps = Array.from({ length: Math.max(books.length - 1, 0) }, (_, i) => i + 1);
    const step = steps.find((n) => !books[this.around(direction * n)]?.error);
    if (step !== undefined) await this.openAtFirstIssue(this.around(direction * step));
  }

  // Open a book with the slot before its first issue: ▼ lands on it.
  async openAtFirstIssue(index: number): Promise<void> {
    if (!await this.books.open(index)) return;
    const [first] = this.ctx.els.marks();
    if (!first) return;
    const slot = IssueCursor.slotOf(first, true);
    this.cursor.slot = slot;
    // Parts stay folded until one is chosen or ▼ is pressed.
    if ((this.ctx.state.document?.parts.length ?? 0) > 1) return;
    this.selector.select(slot.record);
    first.closest('.record')?.scrollIntoView({ block: 'start' });
  }

  // The reading under the current mark is right: take the mark away, keep the text.
  async dismiss(): Promise<void> {
    const { mark } = this.cursor;
    const field = ValueField.around(mark);
    if (this.dismissing || !mark || !field || IssueCursor.isUnreadable(mark)) return;
    this.dismissing = true;
    try {
      this.cursor.slot = IssueCursor.slotOf(mark, true);
      mark.replaceWith(document.createTextNode(mark.textContent ?? ''));
      field.element.normalize();
      field.blur();
      await this.saver.save(field);
      // Stay on this record: the slot is now vacant, so ▼ lands on the issue after it.
      this.cursor.highlight();
      this.panel.updateButtons();
    } finally {
      this.dismissing = false;
    }
  }

  // Mark the selection: uncertain or a guess around it, or [unreadable] at the caret or in
  // place of it.
  async mark(kind: MarkKind): Promise<void> {
    const markable = IssueCursor.markable();
    if (!markable) return;
    const { range, field } = markable;
    let span: HTMLSpanElement;
    if (kind === MarkKind.Unreadable) {
      range.deleteContents();
      span = ValueField.markElement(kind, MarkedText.UNREADABLE);
      range.insertNode(span);
    } else {
      if (range.collapsed || !range.toString().trim()) return;
      span = ValueField.markElement(kind, '');
      span.append(range.extractContents());
      range.insertNode(span);
    }
    field.element.normalize();
    const position = field.marks().indexOf(span);
    getSelection()?.removeAllRanges();
    field.blur();
    await this.saver.save(field);
    // The value was drawn again: find the new mark by its position.
    const mark = this.ctx.els.valueField(field.record, field.key)?.marks()[position];
    if (mark) {
      this.cursor.slot = IssueCursor.slotOf(mark);
      this.cursor.highlight();
    }
    this.panel.updateButtons();
  }

  private focus(mark: HTMLElement): void {
    const slot = IssueCursor.slotOf(mark);
    this.cursor.slot = slot;
    this.selector.select(slot.record);
    this.cursor.highlight();
    mark.scrollIntoView({ block: 'center', behavior: 'smooth' });
    const range = document.createRange();
    range.selectNodeContents(mark);
    // Typing replaces [unreadable]; other marks get the caret at their end.
    if (!IssueCursor.isUnreadable(mark)) range.collapse(false);
    ValueField.around(mark)?.focus();
    const selection = getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    this.panel.updateButtons();
  }

  // The index `step` books away from the open one, round the end of the list.
  private around(step: number): number {
    const count = this.ctx.state.books.length;
    return (((this.ctx.state.bookIndex + step) % count) + count) % count;
  }

  // The `step`-th book away that has issues and opens, with the focus on its first (or, going
  // back, last) issue. One book after another: each is opened before the next is looked at.
  private async gotoBookWithIssues(direction: Direction, step: number): Promise<void> {
    const { books, bookIndex } = this.ctx.state;
    if (step > books.length) return;
    const index = this.around(direction * step);
    const entry = books[index];
    const usable = entry && !entry.error && entry.issues > 0;
    const opened = usable && (index === bookIndex || await this.books.open(index));
    const marks = opened ? this.ctx.els.marks() : [];
    const target = direction === Direction.Forward ? marks[0] : marks[marks.length - 1];
    if (target) this.focus(target);
    else await this.gotoBookWithIssues(direction, step + 1);
  }
}
