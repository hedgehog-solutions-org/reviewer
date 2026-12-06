import { createContext } from 'preact';
import type { Commit, CommitOpen } from '@typings/commit-context';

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

const CommitContext = createContext<Commit | null>(null);

// WHY: the opener alone, so the transcript's chips are not drawn again as the dialog changes.
export const CommitOpenContext = createContext<CommitOpen | null>(null);

export default CommitContext;
