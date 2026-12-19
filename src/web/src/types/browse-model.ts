import type { RefusalCode } from '@domain/sync';
import type { Rejection } from '@models/messages';
import type { BookFacts, SummaryLines } from '@models/search/book-summary-text';
import type { BookSearch } from './repository';
import type { SearchFilters } from './search-filters';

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
  filters: SearchFilters,
) => Promise<SearchAnswer<BookSearch>>;

export interface BrowseFailure {
  readonly text: string;
  readonly retry: boolean;
}

export interface BrowseRow {
  readonly id: string;
  readonly summary: SummaryLines;
  readonly facts: BookFacts;
  readonly downloading: boolean;
  readonly error: string | null;
}
