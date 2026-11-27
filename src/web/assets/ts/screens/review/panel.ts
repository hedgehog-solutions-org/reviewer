// The controls above the transcript: the book list, the progress, the issue count, and
// which buttons can act now.
import type { BookEntry } from '../../api/types.js';
import Dom from '../../core/dom.js';
import { PartStatus } from '../../domain/book.js';
import type { Translator } from '../../i18n/translator.js';
import { IssueCursor } from './issue-cursor.js';
import type ReviewElements from './review-elements.js';
import type ReviewState from './review-state.js';

export default class Panel {
  constructor(
    private readonly els: ReviewElements,
    private readonly state: ReviewState,
    private readonly cursor: IssueCursor,
    private readonly i18n: Translator,
  ) {}

  update(): void {
    const { els, state, i18n } = this;
    const { entry } = state;
    const here = entry?.issues ?? 0;
    const all = state.books.reduce((sum, book) => sum + (book.error ? 0 : book.issues), 0);
    els.count.classList.toggle('panel__count--clean', here === 0);
    els.count.textContent = here === 0
      ? i18n.t('countNone', { all })
      : i18n.t('countSome', { issues: i18n.tn(here, 'issue'), all });
    const total = entry?.records ?? 0;
    const done = entry?.done ?? 0;
    els.progress.hidden = !entry;
    els.progress.classList.toggle('panel__progress--complete', total > 0 && done === total);
    els.progress.textContent = i18n.t('progress', { done, total });
    const usable = state.books.filter((book) => !book.error).length;
    els.prevIssue.disabled = all === 0;
    els.nextIssue.disabled = all === 0;
    els.prevBook.disabled = usable < 2;
    els.nextBook.disabled = usable < 2;
    this.renderBooks();
    this.cursor.highlight();
    this.updateButtons();
  }

  renderBooks(): void {
    const { els, state } = this;
    els.books.replaceChildren(...state.books.map((book, index) => {
      const option = Dom.make('option', '', this.bookOption(book));
      option.value = String(index);
      option.disabled = book.error;
      return option;
    }));
    els.books.value = String(state.bookIndex);
    els.position.textContent = state.books.length
      ? `${state.bookIndex + 1} / ${state.books.length}`
      : '';
  }

  // Dismiss acts on the current mark (not an unreadable one: that is typed over); the
  // marking buttons on a selection inside one value.
  updateButtons(): void {
    const { els, i18n } = this;
    const { mark } = this.cursor;
    const unreadable = IssueCursor.isUnreadable(mark);
    els.dismiss.disabled = !mark || unreadable;
    els.dismiss.title = unreadable ? i18n.t('dismissUnreadable') : i18n.t('dismissTitle');
    const markable = IssueCursor.markable();
    els.markUncertain.disabled = !markable || markable.range.collapsed;
    els.markGuess.disabled = els.markUncertain.disabled;
    els.markUnreadable.disabled = !markable;
  }

  private bookOption(book: BookEntry): string {
    const { i18n } = this;
    const name = { name: book.name };
    if (book.unusable) return i18n.t('bookBadIds', name);
    if (book.spec !== undefined) {
      return i18n.t('bookNewerSpec', { ...name, spec: book.spec, supported: this.state.specMajor });
    }
    if (book.error) return i18n.t('bookUnreadable', name);
    const mark = book.status === PartStatus.Done ? '✓ ' : '';
    return mark + i18n.t('bookOption', {
      ...name,
      title: book.title,
      done: book.done,
      records: book.records,
      issues: i18n.tn(book.issues, 'issue'),
    });
  }
}
