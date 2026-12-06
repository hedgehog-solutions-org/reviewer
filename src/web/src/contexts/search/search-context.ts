import { createContext } from 'preact';
import type { Repository } from '@domain/repository';
import type { BrowseRow, SearchMode } from '@models/search/browse-model';
import type { HitRow, HitRowGroup } from '@models/search/record-search-model';

export interface SearchStatus {
  readonly text: string;
  readonly error: boolean;
  readonly retry: boolean;
}

export interface Search {
  readonly repositories: readonly Repository[];
  readonly repository: string | null;
  readonly mode: SearchMode;
  readonly query: string;
  readonly books: readonly BrowseRow[];
  readonly groups: readonly HitRowGroup[];
  readonly words: readonly string[];
  readonly status: SearchStatus | null;
  readonly hasMore: boolean;
  readonly loadingMore: boolean;
  readonly capped: string | null;
  readonly busy: boolean;
  readonly desktopNeeded: boolean;
  isHeld(book: string): boolean;
  setRepository(address: string): void;
  setMode(mode: SearchMode): void;
  setQuery(text: string): void;
  submit(): void;
  more(): void;
  retry(): void;
  download(book: string): void;
  downloadHit(row: HitRow): void;
  openHeld(book: string, record?: string): void;
}

const SearchContext = createContext<Search | null>(null);

export default SearchContext;
