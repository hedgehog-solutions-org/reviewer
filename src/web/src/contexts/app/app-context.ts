import { createContext } from 'preact';
import type { AppState } from '@typings/app';
import type { Page } from './page';
import type { AppActions } from './use-app-actions';

export type LeaveCheck = () => Promise<boolean>;

export interface AppValue extends AppActions {
  readonly state: AppState;
  readonly page: Page;
  readonly busy: boolean;
  readonly error: string;
  readonly drops: number;
  setLeaveCheck(check: LeaveCheck | null): void;
  confirmLeave(): Promise<boolean>;
  sayNotResponding(): void;
}

const AppContext = createContext<AppValue | null>(null);

export default AppContext;
