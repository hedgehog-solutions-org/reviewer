// The transcript document (Genealogical Document Spec 1.x) as the page sees it: its
// parts, records and values. No DOM.
import Enums from '../core/enums.js';

export enum PartStatus {
  Draft = 'draft',
  Done = 'done',
}

// The values of a record that sit on the record itself; the rest are its fields,
// addressed as "fields.<field key>".
export enum RecordKey {
  No = 'no',
  Date = 'date',
}

export interface Field {
  readonly key: string;
  readonly label: Readonly<Record<string, string>>;
}

export interface BookRecord {
  readonly id: string;
  readonly type?: string;
  readonly year?: number;
  no?: string;
  date?: string;
  readonly scans: readonly string[];
  fields: Record<string, string>;
}

export interface Part {
  readonly id: string;
  readonly title: string;
  readonly place?: string;
  readonly yearFrom?: number;
  readonly yearTo?: number;
  status: PartStatus;
  readonly fields: readonly Field[];
  readonly records: readonly BookRecord[];
}

export interface Book {
  readonly title?: string;
  readonly parts: readonly Part[];
}

// A record with the part it is in.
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

export default class BookDocument {
  // Every record of the book with its part, in file order.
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

  // How many records are ticked as done, per part and in all, and whether every part is done.
  progress(done: ReadonlySet<string>): Progress {
    const parts = this.book.parts.map((part) => ({
      id: part.id,
      title: part.title,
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

  // "1946", or "1902–1918": the years a part gives for itself, or '' when it gives none.
  static partYears(part: Part): string {
    if (typeof part.yearFrom !== 'number' || typeof part.yearTo !== 'number') return '';
    return part.yearFrom === part.yearTo ? `${part.yearFrom}` : `${part.yearFrom}–${part.yearTo}`;
  }

  // The interface language, then English, then whichever language the book has.
  static fieldLabel(field: Field, language: string): string {
    return field.label[language] ?? field.label.en ?? Object.values(field.label)[0] ?? field.key;
  }
}
