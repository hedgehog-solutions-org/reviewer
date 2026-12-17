import type { BookCommit, LogEntry } from '@typings/history';
import type { BookLogSheet } from './book-log-context';
import LogListing from './log-listing';

interface OpenedCommit {
  readonly commit: BookCommit;
  readonly entries: LogListing<LogEntry>;
}

class LogSession {
  readonly commits = new LogListing<BookCommit>();

  private shown: OpenedCommit | null = null;

  constructor(readonly bookId: string) {}

  get opened(): OpenedCommit | null {
    return this.shown;
  }

  get listing(): LogListing<BookCommit> | LogListing<LogEntry> {
    return this.shown?.entries ?? this.commits;
  }

  get selectedEntry(): LogEntry | undefined {
    return this.shown?.entries.selectedItem;
  }

  openSelected(): OpenedCommit | null {
    const commit = this.shown ? undefined : this.commits.selectedItem;

    if (!commit) {
      return null;
    }

    this.shown = { commit, entries: new LogListing<LogEntry>() };

    return this.shown;
  }

  closeCommit(): void {
    this.shown = null;
  }

  sheet(): BookLogSheet {
    return {
      bookId: this.bookId,
      commits: this.commits.state(),
      opened: this.shown && { commit: this.shown.commit, entries: this.shown.entries.state() },
    };
  }
}

export default LogSession;
