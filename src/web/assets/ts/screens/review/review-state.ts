// What the review screen has open. A record is drawn and selected by its place in the
// book's entries; the server is told its id.
import type { BookEntry } from '../../api/types.js';
import type BookDocument from '../../domain/book.js';
import type { BookRecord } from '../../domain/book.js';

export default class ReviewState {
  // The spec version this app reads, "MAJOR.MINOR", as the server states it.
  spec = '';

  books: BookEntry[] = [];

  bookIndex = -1;

  bookId = '';

  document: BookDocument | null = null;

  version = '';

  recordIndex = 0;

  scanIndex = 0;

  // Ids of the parts of the open book that are unfolded.
  open = new Set<string>();

  // Ids of the records ticked as done in the open book.
  done = new Set<string>();

  // The "could not be saved" question is on screen, or about to be.
  leaving = false;

  reset(): void {
    this.books = [];
    this.bookIndex = -1;
    this.bookId = '';
    this.document = null;
    this.version = '';
    this.recordIndex = 0;
    this.scanIndex = 0;
    this.open = new Set();
    this.done = new Set();
  }

  // The open book's entry in the folder's list.
  get entry(): BookEntry | undefined {
    return this.books[this.bookIndex];
  }

  // The selected record.
  get record(): BookRecord | undefined {
    return this.document?.entries[this.recordIndex]?.record;
  }

  // The major version of the spec this app reads.
  get specMajor(): string {
    return this.spec.split('.')[0] ?? '';
  }
}
