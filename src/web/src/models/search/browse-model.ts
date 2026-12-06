import type { BookSearch, BookSummary } from '@domain/repository';
import type { RefusalCode } from '@domain/sync';
import type { Translator } from '@i18n/translator';
import BookSummaryText, { type SummaryLines } from './book-summary-text';
import Messages, { type Rejection } from '../messages';

export enum SearchMode {
  Books = 'books',
  Records = 'records',
}
export interface Timer {
  set(ms: number, run: () => void): void;
  clear(): void;
}

export interface SearchAnswer<T> extends Rejection {
  readonly ok: boolean;
  readonly data: T;
  readonly code: RefusalCode | undefined;
}

export type BookSearcher = (
  repository: string,
  text: string,
  cursor: string | null,
) => Promise<SearchAnswer<BookSearch>>;
export interface BrowseFailure {
  readonly text: string;
  readonly retry: boolean;
}

export interface BrowseRow {
  readonly id: string;
  readonly summary: SummaryLines;
  readonly downloading: boolean;
  readonly error: string | null;
}

class BrowseModel {
  static readonly DELAY = 350;

  private static readonly UNREACHABLE = 'the repository cannot be reached';

  private static readonly NOT_EMPTY = [
    'this folder already holds a book',
    'this folder holds the files of another book',
  ];

  private static readonly NAME_TAKEN = "a file of this book's name is already in this folder";

  private readonly text: BookSummaryText;

  private readonly messages: Messages;

  private repository: string | null = null;

  private typed = '';

  private query = '';

  private ticket = 0;

  private books: BookSummary[] = [];

  private next: string | null = null;

  private answered = false;

  private pageLoading = false;

  private moreLoading = false;

  private failedCursor: string | null = null;

  private failed: BrowseFailure | null = null;

  private downloadingId: string | null = null;

  private readonly errors = new Map<string, string>();

  constructor(
    private readonly search: BookSearcher,
    private readonly timer: Timer,
    private readonly i18n: Translator,
    private readonly changed: () => void,
  ) {
    this.text = new BookSummaryText(i18n);
    this.messages = new Messages(i18n);
  }

  get rows(): BrowseRow[] {
    return this.books.map((book) => ({
      id: book.id,
      summary: this.text.result(book),
      downloading: book.id === this.downloadingId,
      error: this.errors.get(book.id) ?? null,
    }));
  }

  get loading(): boolean {
    return this.pageLoading;
  }

  get loadingMore(): boolean {
    return this.moreLoading;
  }

  get hasMore(): boolean {
    return this.next !== null;
  }

  get empty(): string | null {
    if (!this.answered || this.pageLoading || this.failed || this.books.length > 0) {
      return null;
    }

    return this.i18n.t(this.query ? 'browseNothing' : 'browseNoBooks');
  }

  get failure(): BrowseFailure | null {
    return this.failed;
  }

  get downloading(): boolean {
    return this.downloadingId !== null;
  }

  open(repository: string, text = ''): void {
    this.repository = repository;
    this.typed = text;
    this.run(text);
  }

  choose(repository: string): void {
    this.repository = repository;
    this.run(this.typed);
  }

  type(text: string): void {
    this.typed = text;
    this.timer.clear();

    this.timer.set(BrowseModel.DELAY, () => {
      if (text.trim() !== this.query || this.failed) {
        this.run(text);
      }
    });
  }

  submit(text: string): void {
    this.typed = text;
    this.run(text);
  }

  more(): void {
    const { next } = this;

    if (this.pageLoading || this.moreLoading || next === null) {
      return;
    }

    this.moreLoading = true;
    this.failed = null;
    this.changed();
    this.read(next);
  }

  retry(): void {
    const cursor = this.failedCursor;

    if (!this.failed) {
      return;
    }

    if (cursor === null) {
      this.run(this.query);

      return;
    }

    this.moreLoading = true;
    this.failed = null;
    this.changed();
    this.read(cursor);
  }

  close(): void {
    this.timer.clear();
    this.ticket += 1;
    this.pageLoading = false;
    this.moreLoading = false;
  }

  beginDownload(id: string): boolean {
    if (this.downloadingId !== null) {
      return false;
    }

    this.downloadingId = id;
    this.errors.clear();
    this.changed();

    return true;
  }

  downloadDone(): void {
    this.downloadingId = null;
    this.changed();
  }

  downloadFailed(id: string, answer: Rejection | null): void {
    this.downloadingId = null;
    this.errors.set(id, this.refusalOf(answer));
    this.changed();
  }

  private run(text: string): void {
    this.timer.clear();
    this.ticket += 1;
    this.query = text.trim();
    this.books = [];
    this.next = null;
    this.answered = false;
    this.errors.clear();
    this.failed = null;
    this.pageLoading = true;
    this.moreLoading = false;
    this.changed();
    this.read(null);
  }

  private read(cursor: string | null): void {
    const { repository, ticket } = this;

    if (repository === null) {
      return;
    }

    this.search(repository, this.query, cursor).then((answer) => {
      if (ticket === this.ticket) {
        this.take(answer, cursor);
      }
    }, () => {
      if (ticket === this.ticket) {
        this.fail(cursor, { text: this.i18n.t('notResponding'), retry: true });
      }
    });
  }

  private take(answer: SearchAnswer<BookSearch>, cursor: string | null): void {
    if (!answer.ok) {
      this.fail(cursor, this.searchRefusal(answer));

      return;
    }

    const { books, next } = answer.data;
    const seen = new Set(this.books.map((book) => book.id));

    const fresh = books.filter((book) => {
      if (seen.has(book.id)) {
        return false;
      }

      seen.add(book.id);

      return true;
    });

    this.books = [...this.books, ...fresh];
    this.next = typeof next === 'string' ? next : null;
    this.answered = true;
    this.pageLoading = false;
    this.moreLoading = false;
    this.changed();
  }

  private fail(cursor: string | null, failure: BrowseFailure): void {
    this.failedCursor = cursor;
    this.failed = failure;
    this.pageLoading = false;
    this.moreLoading = false;
    this.changed();
  }

  private searchRefusal(answer: Rejection): BrowseFailure {
    if (answer.refusal?.error === BrowseModel.UNREACHABLE) {
      return { text: this.i18n.t('browseUnreachable'), retry: true };
    }

    const reason = this.messages.refusal(answer.refusal, answer.status);

    return { text: Messages.asSentence(reason), retry: false };
  }

  refusalOf(answer: Rejection | null): string {
    const { i18n } = this;

    if (!answer) {
      return i18n.t('notResponding');
    }

    const error = answer.refusal?.error ?? '';
    const hint = i18n.t('downloadHint');

    if (BrowseModel.NOT_EMPTY.includes(error)) {
      return `${Messages.asSentence(i18n.server(error))} ${hint}`;
    }

    if (error === BrowseModel.NAME_TAKEN) {
      return `${i18n.t('downloadNameTaken', { file: answer.refusal?.file ?? '' })} ${hint}`;
    }

    return Messages.asSentence(this.messages.refusal(answer.refusal, answer.status));
  }
}

export default BrowseModel;
