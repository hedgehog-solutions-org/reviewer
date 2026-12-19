import type { Match } from '@domain/search';
import type {
  ArchiveReference, BookFacts, SummaryLines,
} from '@models/search/book-summary-text';
import type { CountedChoice } from '@models/search/counted-choices';
import type { HitLines } from '@models/types/record-hit-text';
import type { BrowseFailure } from './browse-model';
import type { SearchFilters } from './search-filters';

export interface SearchStatus {
  readonly text: string;
  readonly error: boolean;
  readonly retry: boolean;
  readonly loading: boolean;
}

// WHY: a place to search: this computer, or one repository; found is what it shows, once answered.
export interface SearchPlace {
  readonly id: string;
  readonly name: string;
  readonly local: boolean;
  readonly found: number | null;
}

export interface ResultActions {
  readonly held: boolean;
  readonly downloadable: boolean;
  readonly downloading: boolean;
  readonly error: string | null;
  open(): void;
  download(): void;
}

export interface ResultBook extends ResultActions {
  readonly key: string;
  readonly summary: SummaryLines;
  readonly facts: BookFacts;
}

export interface ResultHit extends ResultActions {
  readonly key: string;
  readonly part: string;
  readonly lines: HitLines;
}

export interface ResultHitGroup {
  readonly key: string;
  readonly title: string;
  readonly detail: string;
  readonly archive: ArchiveReference | null;
  readonly hits: readonly ResultHit[];
}

export interface ResultsMore {
  readonly loading: boolean;
  load(): void;
}

export interface PlaceResults {
  readonly place: SearchPlace;
  readonly loading: boolean;
  readonly unasked: boolean;
  readonly failure: BrowseFailure | null;
  readonly empty: string | null;
  readonly books: readonly ResultBook[];
  readonly moreBooks: ResultsMore | null;
  readonly groups: readonly ResultHitGroup[];
  readonly moreRecords: ResultsMore | null;
  readonly capped: string | null;
  readonly words: readonly string[];
  readonly terms: string;
  readonly match: Match;
  retry(): void;
}

// WHY: the places or archives a filter offers, of every place searched, as one list.
export interface ChoiceList {
  readonly choices: readonly CountedChoice[];
  readonly loading: boolean;
  readonly text: string;
  readonly terms: string;
  open(): void;
  type(text: string): void;
  close(): void;
}

export interface Search {
  readonly places: readonly SearchPlace[];
  readonly chosen: readonly string[];
  readonly query: string;
  readonly filters: SearchFilters;
  readonly filtered: boolean;
  readonly results: readonly PlaceResults[];
  readonly summary: string | null;
  readonly nothing: boolean;
  readonly prompt: string | null;
  readonly status: SearchStatus | null;
  readonly busy: boolean;
  readonly desktopNeeded: boolean;
  readonly placeChoices: ChoiceList;
  readonly archiveChoices: ChoiceList;
  choose(places: readonly string[]): void;
  setQuery(text: string): void;
  filter(changes: Partial<SearchFilters>): void;
  filterSoon(changes: Partial<SearchFilters>): void;
  clearFilters(): void;
  submit(): void;
  retry(): void;
}
