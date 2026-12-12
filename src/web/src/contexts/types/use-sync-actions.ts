import type { Publisher } from '@typings/sync-context';
import type { ActionGuard } from '../sync/use-action-guard';
import type { RepositoryViewState } from './use-repository-view';

export interface SyncActions {
  pull(): Promise<void>;
  push(only?: readonly string[], message?: string): Promise<boolean>;
  keepLocal(): Promise<void>;
  publish(): Promise<void>;
  signInFirst(): Promise<boolean>;
  setPublisher(run: Publisher | null): void;
}

export interface Needs {
  viewNow: RepositoryViewState['viewNow'];
  showView: RepositoryViewState['show'];
  closed: RepositoryViewState['closed'];
  answered: RepositoryViewState['answered'];
  refresh: RepositoryViewState['refresh'];
  listed: RepositoryViewState['listed'];
  guarded: ActionGuard['guarded'];
  still: ActionGuard['still'];
  takeFreshBook: ActionGuard['takeFreshBook'];
  reread: ActionGuard['reread'];
  unanswered: ActionGuard['unanswered'];
}
