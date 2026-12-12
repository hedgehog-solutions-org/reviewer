import { ChangeKind, ChangeState, HeldCode } from '@domain/sync';
import type { Change, Conflict, SyncView } from '@typings/sync';
import { linked } from './sync-views';

export const edited = (record: string, more: Partial<Change> = {}): Change => ({
  kind: ChangeKind.Edit,
  record,
  part: record === 'r3' ? 'p2' : 'p1',
  title: `Record ${record}`,
  before: { id: record, fields: { name: 'Ivan' } },
  after: { id: record, fields: { name: 'Ivan Petrenko' } },
  state: ChangeState.Local,
  key: `record:${record}`,
  ...more,
});

export const statusChange = (part: string, more: Partial<Change> = {}): Change => ({
  kind: ChangeKind.Status,
  part,
  title: part,
  before: 'draft',
  after: 'done',
  state: ChangeState.Local,
  key: `part:${part}`,
  ...more,
});

export const describedChange = (more: Partial<Change> = {}): Change => ({
  kind: ChangeKind.Description,
  before: { title: 'Births 1946' },
  after: { title: 'Births of 1946' },
  state: ChangeState.Local,
  key: 'description',
  ...more,
});

export const heldChange = (record: string): Change => edited(record, {
  heldCode: HeldCode.TooLarge, held: 'too large',
});

export const conflict = (record: string, more: Partial<Conflict> = {}): Conflict => ({
  record,
  part: 'p1',
  title: `Record ${record}`,
  mine: { id: record, fields: { name: 'Mine' } },
  theirs: { id: record, fields: { name: 'Theirs' } },
  ...more,
});

export const withChanges = (changes: readonly Change[], more: Partial<SyncView> = {}): SyncView => (
  linked({ changes, canPush: changes.length > 0, ...more })
);

export const TWO_EDITS = withChanges([edited('r1'), edited('r2')]);

export const pushedWith = (view: SyncView, sent: number): SyncView => ({
  ...view,
  pushed: {
    sent, refused: [], withdrawn: 0, needsPull: false,
  },
});
