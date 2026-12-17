import { createContext } from 'preact';
import type { BookCommit, LogEntry } from '@typings/history';
import type { ScrollBox } from '@models/history/book-log-model';
import type { ListState } from './log-listing';

export interface BookLogSheet {
  readonly bookId: string;
  readonly commits: ListState<BookCommit>;
  readonly opened: { readonly commit: BookCommit; readonly entries: ListState<LogEntry> } | null;
}

export interface BookLog {
  readonly sheet: BookLogSheet | null;
  open(): void;
  close(): void;
  loadMore(box: ScrollBox): void;
  retry(): void;
  select(index: number): void;
  show(): void;
  openCommit(): void;
  closeCommit(): void;
}

export type BookLogOpen = () => void;

const BookLogContext = createContext<BookLog | null>(null);

// WHY: the opener alone, so the repository bar is not drawn again as the log changes.
export const BookLogOpenContext = createContext<BookLogOpen | null>(null);

export default BookLogContext;
