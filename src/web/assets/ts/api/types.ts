// What the server (src/reviewer/interfaces/http) sends and is sent.
import type { Book, PartProgress, PartStatus } from '../domain/book.js';

export enum Theme {
  System = 'system',
  Light = 'light',
  Dark = 'dark',
}

// Why a book the app can read the file of still cannot be opened.
export enum UnusableReason {
  Ids = 'ids',
}

// The server's refusal of a request: its words (English, fixed), and for a document of a
// spec version this app does not read, both versions.
export interface Refusal {
  readonly error?: string;
  readonly spec?: string;
  readonly supported?: number;
  readonly unusable?: UnusableReason;
}

export interface Place {
  readonly book: string;
  readonly record: string;
}

export interface RecentFolder {
  readonly path: string;
  readonly name: string;
  readonly exists: boolean;
}

// The app: what is open, the settings, the recent folders.
export interface AppState {
  readonly folder: string | null;
  readonly name: string | null;
  readonly position: Place | null;
  theme: Theme;
  readonly language: string; // '' when not chosen
  readonly split: number;
  readonly version: string;
  readonly spec: string;
  readonly desktop: boolean;
  readonly recent: readonly RecentFolder[];
}

// One book in the open folder's list. A book that cannot be opened has `error`, and
// says why when it can: `spec` (a later spec) or `unusable`.
export interface BookEntry {
  readonly id: string;
  readonly name: string;
  readonly title: string;
  issues: number;
  records: number;
  done: number;
  status: PartStatus;
  parts: readonly PartProgress[];
  readonly error: boolean;
  readonly spec?: string;
  readonly unusable?: UnusableReason;
}

export interface BookPayload {
  readonly book: Book;
  readonly version: string;
  readonly done: readonly string[];
}

export interface SettingsChange {
  readonly theme?: Theme;
  readonly language?: string;
  readonly split?: number;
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
