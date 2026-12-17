import { createContext } from 'preact';
import type { UpdateState } from '@typings/update';

export interface Update {
  readonly state: UpdateState | null;
  readonly newer: boolean;
  readonly shown: boolean;
  readonly restarting: boolean;
  open(): void;
  later(): void;
  skip(): void;
  install(): void;
  cancel(): void;
  restart(): void;
  openPage(): void;
}

const UpdateContext = createContext<Update | null>(null);

export default UpdateContext;
