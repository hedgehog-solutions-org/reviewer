import type { LastLine } from './history';

export interface RepositoryRef {
  readonly address: string;
  readonly name: string;
}

export interface Account {
  readonly id: string;
  readonly name: string;
  readonly role: string;
}

export interface AccountRef {
  readonly id: string;
  readonly name: string;
}

export interface Repository extends RepositoryRef {
  readonly builtIn: boolean;
  readonly account: Account | null;
}

export interface RepositoryList {
  readonly repositories: readonly Repository[];
}

export interface AccountPayload {
  readonly account: Account;
}

export interface SignedOut {
  readonly sessionEnded: boolean;
}

export interface SignInRequest {
  readonly repository: string;
  readonly email: string;
  readonly code: string;
  readonly name?: string | undefined;
  readonly rules: true;
}

export interface Archive {
  readonly name: string;
  readonly fonds?: string | undefined;
  readonly inventory?: string | undefined;
  readonly file?: string | undefined;
}

export interface BookSummary {
  readonly id: string;
  readonly title: string;
  readonly place?: string | undefined;
  readonly description?: string | undefined;
  readonly archive?: Archive | undefined;
  readonly yearFrom?: number | undefined;
  readonly yearTo?: number | undefined;
  readonly revision: number;
  readonly records: number;
  readonly accepted: number;
  readonly descriptionReview: string;
  readonly uploader: string;
  readonly updatedAt: string;
}

export interface BookSearch {
  readonly books: readonly BookSummary[];
  readonly next: string | null;
}

export interface BookList {
  readonly books: readonly BookSummary[];
}

export interface RecordHit {
  readonly book: {
    readonly id: string;
    readonly title: string;
    readonly place: string;
    readonly yearFrom: number;
    readonly yearTo: number;
    readonly archive?: Archive | undefined;
  };
  readonly part: { readonly id: string; readonly title: string };
  readonly record: {
    readonly id: string;
    readonly type?: string | undefined;
    readonly year?: number | undefined;
    readonly no?: string | undefined;
    readonly date?: string | undefined;
  };
  readonly values: readonly {
    readonly key: string;
    readonly label: string | Readonly<Record<string, string>>;
    readonly value: string;
  }[];
  readonly review: string;
  readonly last: LastLine;
  readonly written?: LastLine | undefined;
}

export interface RecordSearch {
  readonly hits: readonly RecordHit[];
  readonly next: string | null;
}

// WHY: a book of no repository, beneath a recent folder: named by that folder and its name in it.
export interface LocalBook {
  readonly folder: string;
  readonly name: string;
  readonly title: string;
  readonly place: string;
  readonly description: string;
  readonly records: number;
  readonly yearFrom?: number | undefined;
  readonly yearTo?: number | undefined;
  readonly archive?: Archive | undefined;
}

export interface LocalBookSearch {
  readonly books: readonly LocalBook[];
}

export interface LocalHit {
  readonly folder: string;
  readonly name: string;
  readonly book: {
    readonly title: string;
    readonly place: string;
    readonly yearFrom?: number | undefined;
    readonly yearTo?: number | undefined;
    readonly archive?: Archive | undefined;
  };
  readonly part: RecordHit['part'];
  readonly record: RecordHit['record'];
  readonly values: RecordHit['values'];
}

export interface LocalRecordSearch {
  readonly hits: readonly LocalHit[];
  readonly capped: boolean;
}

export interface PlaceCount {
  readonly place: string;
  readonly books: number;
}

export interface PlaceList {
  readonly places: readonly PlaceCount[];
}

export interface ArchiveCount {
  readonly name: string;
  readonly books: number;
}

export interface ArchiveList {
  readonly archives: readonly ArchiveCount[];
}

export interface HeldAnswer {
  readonly held: readonly string[];
}
