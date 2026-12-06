import { describe, expect, it } from 'vitest';

import { PartStatus } from '@domain/book';
import type { Part } from '@typings/book';
import { ChangeKind, ChangeState } from '@domain/sync';
import type { Change, SyncView } from '@typings/sync';
import CommitRows, { CommitArea } from '@models/commit/commit-rows';
import { linked } from '../../support/sync-views';

const FIELDS = [{ key: 'child', label: { uk: 'Дитина' } }];

const part = (id: string, title: string, ids: readonly string[]): Part => ({
  id,
  title,
  status: PartStatus.Draft,
  fields: FIELDS,
  records: ids.map((record, index) => ({
    id: record, type: 'birth', year: 1946, no: String(index + 14), scans: [], fields: { child: record },
  })),
});

const PARTS: readonly Part[] = [
  part('births', 'Народження', ['r1', 'r2', 'r3']),
  part('deaths', 'Смерті', ['r4']),
];

const edit = (record: string, more: Partial<Change> = {}): Change => ({
  kind: ChangeKind.Edit, record, part: 'births', title: record, state: ChangeState.Local, key: `record:${record}`, ...more,
});

const status = (id: string, more: Partial<Change> = {}): Change => ({
  kind: ChangeKind.Status, part: id, title: id, state: ChangeState.Local, key: `part:${id}`, ...more,
});

const description: Change = {
  kind: ChangeKind.Description, before: {}, after: { title: 'x' }, state: ChangeState.Local, key: 'description',
};

const rows = (more: Partial<SyncView>): CommitRows => new CommitRows(linked(more), PARTS);

describe('CommitRows', () => {
  it('the description first, then the parts in the document’s order, each its records then its status', () => {
    const found = rows({
      changes: [
        edit('r4', { part: 'deaths' }),
        status('births', { before: 'draft', after: 'done' }),
        edit('r2'),
        description,
        edit('r1'),
      ],
    });

    expect(found.description?.key).toBe('description');

    expect(found.parts.map((group) => [
      group.part, group.title, group.records.map((row) => row.key), group.status?.key ?? null,
    ])).toEqual([
      ['births', 'Народження', ['record:r2', 'record:r1'], 'part:births'],
      ['deaths', 'Смерті', ['record:r4'], null],
    ]);

    expect(found.parts[0]?.records[0]?.no).toBe('15');
    expect(found.empty).toBe(false);
    expect(rows({}).empty).toBe(true);
  });

  it('a record edited and moved is one row with both its changes', () => {
    const found = rows({ changes: [edit('r1'), edit('r1', { kind: ChangeKind.Moved })] });
    const [row] = found.parts[0]?.records ?? [];
    expect(row?.items.map((item) => item.change.kind)).toEqual([ChangeKind.Edit, ChangeKind.Moved]);
    expect(found.parts[0]?.records.length).toBe(1);
  });

  it('a change sent and still waiting is not listed; rejected ones and a rejected record’s change stay in their part', () => {
    const found = rows({
      changes: [
        edit('r1', { state: ChangeState.Waiting }),
        status('births', { state: ChangeState.Waiting }),
        edit('r2', { state: ChangeState.Rejected, note: 'Ні.' }),
        edit('r3'),
        { ...description, state: ChangeState.Waiting },
      ],
      rejected: [{ record: 'r3', title: 'r3', note: 'Ні.' }],
    });

    expect(found.order()).toEqual(['head:births', 'record:r2', 'record:r3']);
    expect(found.parts.map((group) => group.records.map((row) => row.key))).toEqual([['record:r2', 'record:r3']]);
    expect(found.parts[0]?.status).toBeNull();
    expect(found.description).toBeNull();
    expect(rows({ changes: [edit('r1', { state: ChangeState.Waiting })] }).empty).toBe(true);
  });

  it('a part no longer in the book comes after the document’s parts', () => {
    const found = rows({ changes: [edit('x1', { part: 'gone' }), edit('r1')] });
    expect(found.parts.map((group) => [group.part, group.title])).toEqual([['births', 'Народження'], ['gone', 'gone']]);
  });

  it('the rows’ ids in the list’s order', () => {
    const found = rows({
      changes: [description, edit('r1'), status('births'), edit('r2', { state: ChangeState.Waiting })],
    });

    expect(found.order()).toEqual(['description', 'head:births', 'record:r1', 'part:births']);
    expect(rows({}).order()).toEqual([]);
  });

  it('the row kept selected when drawn again: the same, else the next still there, else the one before', () => {
    const before = ['description', 'head:births', 'record:r1', 'record:r2', 'part:births'];
    expect(CommitRows.keep(before, 'record:r1', ['description', 'record:r1'])).toBe('record:r1');
    expect(CommitRows.keep(before, 'record:r1', ['description', 'head:births', 'part:births'])).toBe('part:births');
    expect(CommitRows.keep(before, 'part:births', ['description', 'head:births', 'record:r2'])).toBe('record:r2');
    expect(CommitRows.keep(before, null, ['description'])).toBe('description');
    expect(CommitRows.keep(before, 'record:r1', [])).toBeNull();
  });

  it('a chip finds its place: a conflict, a rejected record, a row, a part’s status; none for a change only waiting', () => {
    const found = rows({
      changes: [
        edit('r1'), edit('r2', { state: ChangeState.Waiting }), edit('r3'), status('births'),
        edit('r4', { part: 'deaths', state: ChangeState.Waiting }), edit('r4', { part: 'deaths' }),
      ],
      conflicts: [{
        record: 'r1', part: 'births', title: 'r1', mine: null, theirs: null,
      }],
      rejected: [{ record: 'r3', title: 'r3', note: null }],
    });

    expect(found.place({ record: 'r1' })).toEqual({ area: CommitArea.Conflict, id: 'conflict:r1' });
    expect(found.place({ record: 'r3' })).toEqual({ area: CommitArea.Rejected, id: 'rejected:r3' });
    expect(found.place({ record: 'r2' })).toBeNull();
    expect(found.place({ record: 'r4' })).toEqual({ area: CommitArea.List, id: 'record:r4' });
    expect(found.place({ part: 'births' })).toEqual({ area: CommitArea.List, id: 'part:births' });
    expect(found.place({ record: 'r9' })).toBeNull();
  });

  it('a record’s number in the list is its own number in the document, none when it has none', () => {
    const found = rows({ changes: [edit('r1'), edit('x1', { part: 'gone' })] });
    expect(found.parts[0]?.records[0]?.no).toBe('14');
    expect(found.parts[1]?.records[0]?.no).toBeNull();
  });

  it('a part heading falls back to its id when the part has no title', () => {
    const untitled: Part = { ...part('baptisms', '', ['r7']), title: undefined };
    const found = new CommitRows(linked({ changes: [edit('r7', { part: 'baptisms' })] }), [untitled]);
    expect(found.parts[0]?.title).toBe('baptisms');
  });

  it('a change of a kind this version does not know is listed as a plain record row', () => {
    const found = rows({ changes: [edit('r1', { kind: 'split' })] });
    expect(found.parts[0]?.records.map((row) => row.key)).toEqual(['record:r1']);
    expect(found.parts[0]?.status).toBeNull();
  });

  it('a change in a state this version does not know is still listed', () => {
    const found = rows({ changes: [edit('r1', { state: 'parked' })] });
    expect(found.order()).toEqual(['head:births', 'record:r1']);
  });

  it('a list that is drawn again with nothing selected selects the first row', () => {
    expect(CommitRows.keep([], null, ['head:births', 'record:r1'])).toBe('head:births');
  });

  it('a selected row that was not in the earlier list is replaced by the first', () => {
    expect(CommitRows.keep(['a'], 'gone', ['b', 'c'])).toBe('b');
  });

  it('a chip of a part finds the status of that part, not another part’s', () => {
    const found = rows({ changes: [status('births'), status('deaths')] });
    expect(found.place({ part: 'deaths' })).toEqual({ area: CommitArea.List, id: 'part:deaths' });
  });
});
