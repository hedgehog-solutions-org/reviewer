import SearchAsk, { NO_FILTERS } from '@domain/search';
import type { BookSearch, BookSummary } from '@typings/repository';
import type { SearchFilters } from '@typings/search-filters';
import type { Translator } from '@i18n/translator';
import type {
  Timer, SearchAnswer, BookSearcher, BrowseFailure, BrowseRow,
} from '@typings/browse-model';
import BookSummaryText from './book-summary-text';
import Messages, { type Rejection } from '../messages';

class BrowseModel {
  static readonly DELAY = 350;

  // WHY: a page may hold nothing and still have a next; so many are read on before it is said.
  static readonly READ_ON = 5;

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

  private wanted: SearchFilters = NO_FILTERS;

  private query = '';

  private filters: SearchFilters = NO_FILTERS;

  private ticket = 0;

  private readOn = 0;

  private books: BookSummary[] = [];

  private next: string | null = null;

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
      facts: BookSummaryText.facts(book),
      downloading: book.id === this.downloadingId,
      error: this.errors.get(book.id) ?? null,
    }));
  }

  // WHY: the text the shown results were asked for, which may lag what is being typed.
  get terms(): string {
    return this.query;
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

  // WHY: a book has no type: with one asked for, no book is asked for, and that is no failure.
  get unasked(): boolean {
    return this.filters.types.length > 0;
  }

  get failure(): BrowseFailure | null {
    return this.failed;
  }

  get downloading(): boolean {
    return this.downloadingId !== null;
  }

  open(repository: string, text = '', filters: SearchFilters = this.wanted): void {
    this.repository = repository;
    this.typed = text;
    this.wanted = filters;
    this.run();
  }

  type(text: string): void {
    this.typed = text;
    this.later();
  }

  filter(filters: SearchFilters): void {
    this.wanted = filters;
    this.run();
  }

  filterSoon(filters: SearchFilters): void {
    this.wanted = filters;
    this.later();
  }

  submit(text: string): void {
    this.typed = text;
    this.run();
  }

  more(): void {
    const { next } = this;

    if (this.pageLoading || this.moreLoading || next === null) {
      return;
    }

    this.moreLoading = true;
    this.failed = null;
    this.readOn = 0;
    this.changed();
    this.read(next);
  }

  retry(): void {
    const cursor = this.failedCursor;

    if (!this.failed) {
      return;
    }

    if (cursor === null) {
      this.run(this.query, this.filters);

      return;
    }

    this.moreLoading = true;
    this.readOn = 0;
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

  private later(): void {
    this.timer.clear();

    this.timer.set(BrowseModel.DELAY, () => {
      const same = SearchAsk.same(this.wanted, this.filters);

      if (this.typed.trim() !== this.query || !same || this.failed) {
        this.run();
      }
    });
  }

  private run(text = this.typed, filters = this.wanted): void {
    this.timer.clear();
    this.ticket += 1;
    this.query = text.trim();
    this.filters = filters;
    this.books = [];
    this.next = null;
    this.errors.clear();
    this.failed = null;
    this.readOn = 0;
    this.pageLoading = !this.unasked;
    this.moreLoading = false;
    this.changed();

    if (this.pageLoading) {
      this.read(null);
    }
  }

  private read(cursor: string | null): void {
    const { repository, ticket } = this;

    if (repository === null) {
      return;
    }

    this.search(repository, this.query, cursor, this.filters).then((answer) => {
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

    if (fresh.length === 0 && this.next !== null && this.readOn < BrowseModel.READ_ON) {
      this.readOn += 1;
      this.read(this.next);

      return;
    }

    this.readOn = 0;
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
