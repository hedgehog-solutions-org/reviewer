export interface LastLine {
  readonly at: string;
  readonly by: string;
  readonly action: string;
  readonly email?: string | undefined;
}

export enum HistoryItem {
  Record = 'record',
  Status = 'status',
  Description = 'description',
}

export enum HistoryAction {
  Created = 'created',
  Changed = 'changed',
  Suggested = 'suggested',
  Approved = 'approved',
  Accepted = 'accepted',
  Rejected = 'rejected',
  Withdrawn = 'withdrawn',
  Outdated = 'outdated',
  Removed = 'removed',
}

export interface DiffLine {
  readonly path: string;
  readonly before?: unknown | undefined;
  readonly after?: unknown | undefined;
}

export interface HistoryEntry {
  readonly at: string;
  readonly by: string;
  readonly email?: string | undefined;
  readonly action: string;
  readonly version?: number | undefined;
  readonly suggestion?: string | undefined;
  readonly note?: string | undefined;
  readonly selfApproved?: boolean | undefined;
  readonly diff?: readonly DiffLine[] | undefined;
}

export interface ItemHistory {
  readonly entries: readonly HistoryEntry[];
}

export interface LogEntry extends HistoryEntry {
  readonly item: string;
  readonly record?: string | undefined;
  readonly part?: string | undefined;
  readonly title?: string | undefined;
}

export interface BookLog {
  readonly entries: readonly LogEntry[];
  readonly next: string | null;
}
