import type { Repository } from '@typings/repository';
import type { SearchFilters } from '@typings/search-filters';
import type { Translator } from '@i18n/translator';
import type { BookSearcher, Timer } from '@typings/browse-model';
import BrowseModel from './browse-model';
import HeldBooks, { type HeldAsker } from './held-books';
import RecordSearchModel, { type RecordSearcher } from './record-search-model';

export interface PlaceSearchers {
  readonly books: BookSearcher;
  readonly records: RecordSearcher;
  readonly held: HeldAsker;
  timer(): Timer;
}

// WHY: one repository as a place to search: its books, its records, and which are here already.
class RepositoryPlace {
  readonly books: BrowseModel;

  readonly records: RecordSearchModel;

  readonly held: HeldBooks;

  constructor(
    readonly repository: Repository,
    searchers: PlaceSearchers,
    i18n: Translator,
    changed: () => void,
  ) {
    this.books = new BrowseModel(searchers.books, searchers.timer(), i18n, changed);
    this.records = new RecordSearchModel(searchers.records, searchers.timer(), i18n, changed);
    this.held = new HeldBooks(searchers.held, changed);
  }

  get address(): string {
    return this.repository.address;
  }

  get downloading(): boolean {
    return this.books.downloading || this.records.downloading;
  }

  open(text: string, filters: SearchFilters): void {
    this.books.open(this.address, text, filters);
    this.records.open(this.address, text, filters);
  }

  type(text: string): void {
    this.books.type(text);
    this.records.type(text);
  }

  filter(filters: SearchFilters): void {
    this.books.filter(filters);
    this.records.filter(filters);
  }

  filterSoon(filters: SearchFilters): void {
    this.books.filterSoon(filters);
    this.records.filterSoon(filters);
  }

  submit(text: string): void {
    this.books.submit(text);
    this.records.submit(text);
  }

  retry(): void {
    this.books.retry();

    if (!this.records.unasked) {
      this.records.retry();
    }
  }

  // WHY: which of the books shown are in a recent folder already is asked as they come into view.
  lookForHeld(): void {
    const shown = [
      ...this.books.rows.map((row) => row.id),
      ...this.records.groups.map((group) => group.book.id),
    ];

    this.held.look(this.address, shown);
  }

  close(): void {
    this.books.close();
    this.records.close();
  }
}

export default RepositoryPlace;
