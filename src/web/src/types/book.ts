import type { PartStatus, UnusableReason } from '@domain/book';

export interface Field {
  readonly key: string;
  readonly label: Readonly<Record<string, string>>;
}

export interface BookRecord {
  readonly id: string;
  readonly type?: string | undefined;
  readonly year?: number | undefined;
  no?: string | undefined;
  date?: string | undefined;
  readonly scans: readonly string[];
  fields: Record<string, string>;
}

export interface Part {
  readonly id: string;
  readonly title?: string | undefined;
  readonly place?: string | undefined;
  readonly yearFrom?: number | undefined;
  readonly yearTo?: number | undefined;
  status?: PartStatus | string | undefined;
  readonly fields: readonly Field[];
  readonly records: readonly BookRecord[];
}

export interface Book {
  readonly title?: string | undefined;
  readonly parts: readonly Part[];
}

export interface Entry {
  readonly part: Part;
  readonly record: BookRecord;
}

export interface PartProgress {
  readonly id: string;
  readonly title: string;
  readonly status: PartStatus;
  readonly records: number;
  readonly done: number;
}

export interface Progress {
  readonly parts: readonly PartProgress[];
  readonly records: number;
  readonly done: number;
  readonly status: PartStatus;
}

export interface RepositoryLink {
  readonly address: string;
  readonly revision: number;
}

export interface BookEntry {
  readonly id: string;
  readonly name: string;
  title: string;
  issues: number;
  records: number;
  done: number;
  status: PartStatus;
  parts: readonly PartProgress[];
  readonly error: boolean;
  readonly spec?: string | undefined;
  readonly unusable?: UnusableReason | string | undefined;
  readonly repository: RepositoryLink | null;
}

export interface BookPayload {
  readonly book: Book;
  readonly version: string;
  readonly done: readonly string[];
}

export interface ValueChange {
  readonly version: string;
  readonly record: string;
  readonly key: string;
  readonly value: string;
}

export interface StatusChange {
  readonly version: string;
  readonly part: string;
  readonly status: PartStatus;
}

export interface DoneChange {
  readonly record: string;
  readonly done: boolean;
}

export interface VersionPayload {
  readonly version: string;
}

export interface DonePayload {
  readonly done: readonly string[];
}
