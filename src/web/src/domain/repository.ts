import type { LastLine } from './history';

export interface RepositoryRef {
  readonly address: string;
  readonly name: string;
}

export enum AccountRole {
  Contributor = 'contributor',
  Moderator = 'moderator',
  Admin = 'admin',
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
  readonly consent?: boolean | undefined;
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

export interface HeldAnswer {
  readonly held: readonly string[];
}
