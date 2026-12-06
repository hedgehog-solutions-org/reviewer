import { createContext } from 'preact';
import type {
  BookEntry, Book, BookRecord, PartStatus,
} from '@domain/book';
import type BookDocument from '@domain/book';
import type { LeaveCheck } from '../app';
import type { Landed, Revealed, TakenValue } from './state';

export enum Opening {
  Opened = 'opened',
  Refused = 'refused',
  NoAnswer = 'no-answer',
  Dropped = 'dropped',
}

export interface OpenBook {
  readonly bookId: string;
  readonly version: string;
  readonly document: BookDocument | null;
  isOpen(): boolean;
}

// WHY: what components read and do; the seams below are for the contexts beneath Review.
export interface ReviewView {
  readonly spec: string;
  readonly listed: boolean;
  readonly books: readonly BookEntry[];
  readonly bookIndex: number;
  readonly bookId: string;
  readonly document: BookDocument | null;
  readonly version: string;
  readonly recordIndex: number;
  readonly scanIndex: number;
  readonly openParts: ReadonlySet<string>;
  readonly done: ReadonlySet<string>;
  readonly entry: BookEntry | undefined;
  readonly record: BookRecord | undefined;
  readonly revealed: Revealed | null;
  readonly landed: Landed | null;
  readonly locked: boolean;
  readonly redrawn: number;
  scanUrl(scan: string): string;
  loadList(): Promise<readonly BookEntry[]>;
  openBook(index: number, record?: number | string): Promise<Opening>;
  reopen(): Promise<boolean>;
  chooseBook(index: number): void;
  selectRecord(index: number, reveal?: boolean): void;
  showRecord(index: number): void;
  setScan(index: number): void;
  togglePart(id: string): void;
  setDone(recordIndex: number, done: boolean): void;
  setStatus(partId: string, status: PartStatus): void;
}

export interface ReviewSeams {
  takeDocument(bookId: string, book: Book, version: string): void;
  openNow(): OpenBook;
  takeValue(book: OpenBook, value: TakenValue, version: string): void;
  redraw(): void;
  setLocked(locked: boolean): void;
  setBookLeaveCheck(check: LeaveCheck | null): void;
}

export interface Review extends ReviewView, ReviewSeams {}

const ReviewContext = createContext<Review | null>(null);

export default ReviewContext;
