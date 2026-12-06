import { createContext } from 'preact';
import type { HistoryEntry } from '@typings/history';
import type { HistoryTarget } from '@models/history/item-lines';

export enum HistoryStatus {
  Loading = 'loading',
  Shown = 'shown',
  Failed = 'failed',
}

export interface HistorySheet {
  readonly bookId: string;
  readonly target: HistoryTarget;
  readonly status: HistoryStatus;
  readonly entries: readonly HistoryEntry[];
  readonly failure: string | null;
  readonly diffsHidden: boolean;
}

export interface History {
  readonly sheet: HistorySheet | null;
  open(target: HistoryTarget): void;
  close(): void;
}

export type HistoryOpen = (target: HistoryTarget) => void;

const HistoryContext = createContext<History | null>(null);

// WHY: the opener alone, so the transcript's last lines are not drawn again as the dialog changes.
export const HistoryOpenContext = createContext<HistoryOpen | null>(null);

export default HistoryContext;
