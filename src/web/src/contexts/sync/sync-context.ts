import { createContext } from 'preact';
import type { Repository } from '@domain/repository';
import type { SyncView } from '@domain/sync';

export enum SyncAction {
  Pull = 'pull',
  Push = 'push',
  Publish = 'publish',
  Change = 'change',
  Details = 'details',
  KeepLocal = 'keep-local',
}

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
  push(only?: readonly string[]): void;
  askPush(): void;
  keepLocal(): void;
  publish(): void;
  signInFirst(): Promise<boolean>;
  reread(bookId: string): Promise<boolean>;
  take(bookId: string, view: SyncView): void;
  guarded(action: SyncAction, run: (bookId: string) => Promise<void>): Promise<boolean>;
  setPublisher(run: Publisher | null): void;
}

const SyncContext = createContext<Sync | null>(null);

// WHY: the view alone, so what draws the transcript is not drawn again as an action starts.
export const SyncViewContext = createContext<SyncView | null>(null);

export default SyncContext;
