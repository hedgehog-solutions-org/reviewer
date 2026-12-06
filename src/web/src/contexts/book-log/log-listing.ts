import type { BookLog as BookLogPage, LogEntry } from '@typings/history';
import BookLogModel from '@models/history/book-log-model';
import type { BookLogSheet } from './book-log-context';

class LogListing {
  private entries: readonly LogEntry[] = [];

  private next: string | null = null;

  private loaded = false;

  private selected = -1;

  private busy = false;

  private failure: string | null = null;

  constructor(readonly bookId: string) {}

  get cursor(): string | null {
    return this.next;
  }

  get wanted(): boolean {
    if (this.busy || this.failure !== null) {
      return false;
    }

    return !this.loaded || this.next !== null;
  }

  get selectedEntry(): LogEntry | undefined {
    return this.entries[this.selected];
  }

  ask(): string | null {
    this.busy = true;

    return this.next;
  }

  fail(failure: string): void {
    this.busy = false;
    this.failure = failure;
  }

  retry(): void {
    this.failure = null;
  }

  add(page: BookLogPage, asked: string | null): void {
    this.busy = false;
    this.entries = [...this.entries, ...page.entries];
    this.next = BookLogModel.nextAfter(page.entries.length, page.next, asked);
    this.loaded = true;

    if (this.selected === -1 && this.entries.length > 0) {
      this.selected = 0;
    }
  }

  select(index: number): void {
    if (index >= 0 && index < this.entries.length) {
      this.selected = index;
    }
  }

  sheet(): BookLogSheet {
    return {
      bookId: this.bookId,
      entries: this.entries,
      selected: this.selected,
      loading: this.busy,
      failure: this.failure,
      empty: this.loaded && this.entries.length === 0 && this.next === null,
    };
  }
}

export default LogListing;
