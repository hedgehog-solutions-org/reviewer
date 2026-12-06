import Enums from './enums';

export enum PartStatus {
  Draft = 'draft',
  Done = 'done',
}

export enum RecordKey {
  No = 'no',
  Date = 'date',
}

export enum RecordType {
  Birth = 'birth',
  Marriage = 'marriage',
  Death = 'death',
  Other = 'other',
}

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

export enum UnusableReason {
  Ids = 'ids',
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

class BookDocument {
  readonly entries: readonly Entry[];

  constructor(readonly book: Book) {
    this.entries = book.parts.flatMap((part) => part.records.map((record) => ({ part, record })));
  }

  get parts(): readonly Part[] {
    return this.book.parts;
  }

  part(id: string): Part | undefined {
    return this.book.parts.find((part) => part.id === id);
  }

  indexOf(recordId: string): number {
    return this.entries.findIndex((entry) => entry.record.id === recordId);
  }

  progress(done: ReadonlySet<string>): Progress {
    const parts = this.book.parts.map((part) => ({
      id: part.id,
      title: part.title || part.id,
      status: BookDocument.statusOf(part),
      records: part.records.length,
      done: BookDocument.doneIn(part.records, done),
    }));

    const allDone = parts.length > 0 && parts.every((part) => part.status === PartStatus.Done);

    return {
      parts,
      records: parts.reduce((sum, part) => sum + part.records, 0),
      done: parts.reduce((sum, part) => sum + part.done, 0),
      status: allDone ? PartStatus.Done : PartStatus.Draft,
    };
  }

  static statusOf(part: Part): PartStatus {
    return Enums.parse(PartStatus, part.status) ?? PartStatus.Draft;
  }

  static doneIn(records: readonly BookRecord[], done: ReadonlySet<string>): number {
    return records.filter((record) => done.has(record.id)).length;
  }

  static headType(record: { readonly type?: string | undefined }): string | null {
    const { type } = record;

    return type && Enums.parse(RecordType, type) !== RecordType.Other ? type : null;
  }

  static partYears(part: Part): string {
    if (typeof part.yearFrom !== 'number' || typeof part.yearTo !== 'number') {
      return '';
    }

    return part.yearFrom === part.yearTo ? `${part.yearFrom}` : `${part.yearFrom}–${part.yearTo}`;
  }

  static fieldLabel(field: Field, language: string): string {
    return field.label[language] ?? field.label.en ?? Object.values(field.label)[0] ?? field.key;
  }
}

export default BookDocument;
