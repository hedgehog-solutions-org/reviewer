import type { RecordType } from '@domain/book';
import type { Match } from '@domain/search';

// WHY: what narrows a search besides its text; a filter not set is not sent.
export interface SearchFilters {
  readonly match: Match;
  readonly types: readonly RecordType[];
  readonly yearFrom: number | null;
  readonly yearTo: number | null;
  readonly place: string;
  readonly archive: string;
  readonly reference: string;
}
