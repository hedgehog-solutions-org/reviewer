import type {
  Field, BookRecord, Part, Book, Entry, Progress,
} from '@typings/book';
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

export enum UnusableReason {
  Ids = 'ids',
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
