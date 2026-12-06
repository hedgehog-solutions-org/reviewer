import { createContext } from 'preact';
import type { RepositoryRow } from '@models/search/repositories-model';
import type { RepositoryRef } from '@typings/repository';
import type { FocusRequest } from './focus-request';

export interface Repositories {
  readonly rows: readonly RepositoryRow[];
  readonly loading: boolean;
  readonly error: string;
  readonly busy: boolean;
  readonly canAdd: boolean;
  readonly adding: boolean;
  readonly addError: string;
  readonly address: string;
  readonly focus: FocusRequest;
  setAddress(address: string): void;
  add(address: string): void;
  remove(address: string): void;
  signIn(repository: RepositoryRef): void;
  signOut(repository: RepositoryRef): void;
  confirmRemove(address: string): void;
  keep(address: string): void;
  reload(): void;
}

const RepositoriesContext = createContext<Repositories | null>(null);

export default RepositoriesContext;
