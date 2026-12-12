import type { BookCommit, LogEntry } from '@typings/history';
import type { BookLogSheet } from './book-log-context';
import LogListing, { type ListState } from './log-listing';

export enum LogStage {
  Asking = 'asking',
  Commits = 'commits',
  CommitEntries = 'commit-entries',
  Entries = 'entries',
}

export interface OpenedCommit {
  readonly commit: BookCommit;
  readonly entries: LogListing<LogEntry>;
}

type AnyListing = LogListing<BookCommit> | LogListing<LogEntry>;

const NOTHING: ListState<LogEntry> = {
  items: [], selected: -1, loading: false, failure: null, empty: false,
};

class LogSession {
  readonly commits = new LogListing<BookCommit>();

  readonly log = new LogListing<LogEntry>();

  private plain = false;

  private shown: OpenedCommit | null = null;

  constructor(readonly bookId: string) {}

  get stage(): LogStage {
    if (this.plain) {
      return LogStage.Entries;
    }

    if (this.shown) {
      return LogStage.CommitEntries;
    }

    return this.commits.isLoaded ? LogStage.Commits : LogStage.Asking;
  }

  get opened(): OpenedCommit | null {
    return this.shown;
  }

  get listing(): AnyListing {
    switch (this.stage) {
      case LogStage.Entries: return this.log;
      case LogStage.CommitEntries: return this.shown?.entries ?? this.commits;
      default: return this.commits;
    }
  }

  get selectedEntry(): LogEntry | undefined {
    switch (this.stage) {
      case LogStage.Entries: return this.log.selectedItem;
      case LogStage.CommitEntries: return this.shown?.entries.selectedItem;
      default: return undefined;
    }
  }

  fallBack(): void {
    this.plain = true;
  }

  openSelected(): OpenedCommit | null {
    const commit = this.stage === LogStage.Commits ? this.commits.selectedItem : undefined;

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
    const { stage } = this;
    let entries = NOTHING;
    let commits: BookLogSheet['commits'] = null;

    if (stage === LogStage.Asking) {
      entries = {
        ...NOTHING, loading: this.commits.isBusy, failure: this.commits.state().failure,
      };
    } else if (stage === LogStage.Entries) {
      entries = this.log.state();
    } else {
      const state = this.commits.state();

      commits = {
        commits: state.items,
        selected: state.selected,
        loading: state.loading,
        failure: state.failure,
        empty: state.empty,
      };

      entries = this.shown?.entries.state() ?? NOTHING;
    }

    return {
      bookId: this.bookId,
      entries: entries.items,
      selected: entries.selected,
      loading: entries.loading,
      failure: entries.failure,
      empty: entries.empty,
      commits,
      opened: this.shown?.commit ?? null,
    };
  }
}

export default LogSession;
