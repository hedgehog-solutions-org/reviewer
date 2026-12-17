import type { SyncAction } from '@contexts/sync/sync-context';
import type { Repository } from './repository';
import type { SyncView } from './sync';

export interface SyncPause {
  readonly closed: boolean;
  readonly minutes: number | null;
}

export type Publisher = (
  bookId: string,
  repositories: readonly Repository[],
) => Promise<SyncView | null>;

export interface Sync {
  readonly view: SyncView | null;
  readonly repositories: number;
  readonly pause: SyncPause;
  readonly offline: boolean;
  readonly unsaved: boolean;
  readonly acting: SyncAction | null;
  readonly busy: boolean;
  readonly requestPush: number;
  recheck(): void;
  pull(): void;
  push(only?: readonly string[], message?: string): Promise<boolean>;
  askPush(): void;
  keepLocal(): void;
  publish(): void;
  signInFirst(): Promise<boolean>;
  reread(bookId: string): Promise<boolean>;
  take(bookId: string, view: SyncView): void;
  guarded(action: SyncAction, run: (bookId: string) => Promise<void>): Promise<boolean>;
  setPublisher(run: Publisher | null): void;
}
