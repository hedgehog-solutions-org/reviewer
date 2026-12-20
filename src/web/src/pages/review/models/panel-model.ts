import type { BookEntry } from '@typings/book';
import { PartStatus } from '@domain/book';
import type { Translator } from '@i18n/translator';

export interface ProgressView {
  readonly text: string;
  readonly share: number;
  readonly complete: boolean;
}

class PanelModel {
  static bookTitle(book: BookEntry): string {
    return book.title || book.name;
  }

  static bookReason(book: BookEntry, spec: string, i18n: Translator): string | null {
    if (book.unusable) {
      return i18n.t('bookBadIds');
    }

    if (book.spec !== undefined) {
      const supported = spec.split('.')[0] ?? '';

      return i18n.t('bookNewerSpec', { spec: book.spec, supported });
    }

    return book.error ? i18n.t('bookUnreadable') : null;
  }

  static bookLabel(book: BookEntry, spec: string, i18n: Translator): string {
    const name = { name: book.name };
    const reason = PanelModel.bookReason(book, spec, i18n);

    if (reason !== null) {
      return i18n.t('bookRefused', { ...name, reason });
    }

    const linked = book.repository ? '⇅ ' : '';
    const mark = book.status === PartStatus.Done ? '✓ ' : '';

    return linked + mark + i18n.t('bookOption', {
      ...name,
      title: book.title,
      done: book.done,
      records: book.records,
      issues: i18n.tn(book.issues, 'issue'),
    });
  }

  static folderIssues(books: readonly BookEntry[]): number {
    return books.reduce((sum, book) => sum + (book.error ? 0 : book.issues), 0);
  }

  static progress(entry: BookEntry, i18n: Translator): ProgressView {
    const { done, records } = entry;

    return {
      text: i18n.t('progress', { done, total: records }),
      share: records > 0 ? done / records : 0,
      complete: records > 0 && done === records,
    };
  }
}

export default PanelModel;
