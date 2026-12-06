import { createContext } from 'preact';
import type { Part } from '@domain/book';
import type { CardState, Orphan } from '@models/commit/commit-dialog-state';
import type { ChangeRow } from '@models/commit/commit-rows';
import type { PartTick } from '@models/commit/commit-selection';
import type {
  ChangeTarget, ConflictItem, RejectedItem,
} from '@models/commit/local-changes-model';

export enum CardAction {
  Select = 'select',
  Undo = 'undo',
  Toggle = 'toggle',
  KeepMine = 'keep-mine',
  TakeTheirs = 'take-theirs',
  SendAgain = 'send-again',
  ConfirmSendAgain = 'confirm-send-again',
  CancelSendAgain = 'cancel-send-again',
  Remove = 'remove',
  ConfirmRemove = 'confirm-remove',
  CancelRemove = 'cancel-remove',
  Edit = 'edit',
  EditDetails = 'edit-details',
}

export enum RowPlace {
  Description = 'description',
  Part = 'part',
  Record = 'record',
  Status = 'status',
}

export enum CommitFocus {
  None = 'none',
  Home = 'home',
  Card = 'card',
  Action = 'action',
}

export interface CommitFocusRequest {
  readonly target: CommitFocus;
  readonly key: string;
  readonly action: CardAction | null;
  readonly tick: number;
}

export interface CommitListRow {
  readonly id: string;
  readonly place: RowPlace;
  readonly part: string;
  readonly partTitle: string;
  readonly change: ChangeRow | null;
  readonly count: number;
  readonly ticked: boolean;
  readonly partTick: PartTick;
  readonly tickable: boolean;
  readonly waitsForRecords: boolean;
}

export interface CommitSheet {
  readonly repository: string;
  readonly loaded: boolean;
  readonly busy: boolean;
  readonly parts: readonly Part[];
  readonly elsewhere: number;
  readonly orphans: readonly Orphan[];
  readonly problems: readonly string[];
  readonly conflicts: readonly ConflictItem[];
  readonly rejected: readonly RejectedItem[];
  readonly rejectedOpen: boolean;
  readonly rows: readonly CommitListRow[];
  readonly selected: string | null;
  readonly cards: Readonly<Record<string, CardState>>;
  readonly withdrawals: number;
  readonly count: number;
  readonly conflicted: boolean;
  readonly pushable: boolean;
  readonly focus: CommitFocusRequest;
}

export interface ShownInBook {
  readonly record: number | null;
  readonly part: string | null;
  readonly editing: boolean;
  readonly tick: number;
}

export interface Commit {
  readonly sheet: CommitSheet | null;
  readonly shown: boolean;
  readonly shownInBook: ShownInBook | null;
  open(at?: ChangeTarget): void;
  close(): void;
  select(id: string): void;
  tick(id: string): void;
  foldRejected(): void;
  toggleFields(key: string): void;
  askSendAgain(key: string): void;
  cancelSendAgain(key: string): void;
  sendAgain(key: string): void;
  askRemove(key: string): void;
  cancelRemove(key: string): void;
  remove(key: string): void;
  undo(key: string): void;
  keepMine(key: string): void;
  takeTheirs(key: string): void;
  show(key: string): void;
  edit(key: string): void;
  editDetails(): void;
  push(): void;
}

export type CommitOpen = (at?: ChangeTarget) => void;

const CommitContext = createContext<Commit | null>(null);

// WHY: the opener alone, so the transcript's chips are not drawn again as the dialog changes.
export const CommitOpenContext = createContext<CommitOpen | null>(null);

export default CommitContext;
