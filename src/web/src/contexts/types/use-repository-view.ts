import type { Repository } from '@typings/repository';
import type { SyncView } from '@typings/sync';
import type { SyncPause } from '@typings/sync-context';

export interface Shown {
  readonly bookId: string;
  readonly view: SyncView | null;
}

export interface RepositoryViewState {
  readonly view: SyncView | null;
  readonly repositories: number;
  readonly pause: SyncPause;
  readonly unsaved: boolean;
  viewNow(): SyncView | null;
  show(view: SyncView | null): void;
  take(bookId: string, view: SyncView): void;
  closed(minutes: number | null): void;
  answered(): void;
  supersede(): void;
  listed(repositories: readonly Repository[]): void;
  refresh(check?: boolean): Promise<void>;
  recheck(): Promise<void>;
  opened(bookId: string): void;
  written(): void;
  typed(): void;
}
