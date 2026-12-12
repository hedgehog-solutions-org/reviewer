export interface LastLine {
  readonly at: string;
  readonly by: string;
  readonly action: string;
  readonly email?: string | undefined;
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

export type CommitCounts = Readonly<Record<string, Readonly<Record<string, number>>>>;

export interface BookCommit {
  readonly id: string;
  readonly at: string;
  readonly by: string;
  readonly email?: string | undefined;
  readonly message?: string | undefined;
  readonly entries: number;
  readonly counts: CommitCounts;
}

export interface BookCommits {
  readonly commits: readonly BookCommit[];
  readonly next: string | null;
}

export interface CommitEntries {
  readonly commit: BookCommit;
  readonly entries: readonly LogEntry[];
  readonly next: string | null;
}
