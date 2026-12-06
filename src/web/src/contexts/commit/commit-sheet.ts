import type { ChangeRow } from '@models/commit/commit-rows';
import { PartTick } from '@models/commit/commit-selection';
import type CommitSelection from '@models/commit/commit-selection';
import type { CommitListRow, CommitSheet } from '@typings/commit-context';
import { RowPlace } from './commit-context';
import type CommitChoices from './commit-choices';

const changeRow = (
  row: ChangeRow,
  place: RowPlace,
  selection: CommitSelection | null,
  part = '',
  partTitle = '',
): CommitListRow => ({
  id: row.id,
  place,
  part,
  partTitle,
  change: row,
  count: 0,
  ticked: selection?.isTicked(row.key) ?? false,
  partTick: PartTick.None,
  tickable: selection?.canTick(row.key) ?? false,
  waitsForRecords: selection?.waitsForRecords(row.key) ?? false,
});

const listRows = ({ rows, selection }: CommitChoices): CommitListRow[] => {
  if (!rows) {
    return [];
  }

  const list: CommitListRow[] = [];

  if (rows.description) {
    list.push(changeRow(rows.description, RowPlace.Description, selection));
  }

  rows.parts.forEach((group) => {
    list.push({
      id: group.id,
      place: RowPlace.Part,
      part: group.part,
      partTitle: group.title,
      change: null,
      count: group.records.length + (group.status ? 1 : 0),
      ticked: false,
      partTick: selection?.partState(group.part) ?? PartTick.None,
      tickable: selection?.canTickPart(group.part) ?? false,
      waitsForRecords: false,
    });

    group.records.forEach((row) => {
      list.push(changeRow(row, RowPlace.Record, selection, group.part));
    });

    if (group.status) {
      list.push(changeRow(group.status, RowPlace.Status, selection, group.part, group.title));
    }
  });

  return list;
};

const commitSheet = (choices: CommitChoices, running: boolean): CommitSheet => {
  const {
    view, rows, selection, cards, loaded,
  } = choices;

  const model = rows?.model ?? null;
  const busy = running || cards.actingKey !== null;
  const withdrawals = view?.withdrawals ?? 0;
  const count = selection?.count ?? 0;
  const conflicted = (view?.conflicts.length ?? 0) > 0;
  const { keys } = choices;

  return {
    repository: choices.repository,
    loaded,
    busy,
    parts: choices.parts,
    elsewhere: model?.elsewhere ?? 0,
    orphans: cards.orphans(keys),
    problems: model?.problems ?? [],
    conflicts: model?.conflicts ?? [],
    rejected: model?.rejected ?? [],
    rejectedOpen: choices.rejectedOpen,
    rows: listRows(choices),
    selected: choices.selected,
    cards: Object.fromEntries(keys.map((key) => [key, cards.card(key, running)])),
    withdrawals,
    count,
    conflicted,
    pushable: loaded && view !== null && !busy && !conflicted && (count > 0 || withdrawals > 0),
    focus: choices.focus,
  };
};

export default commitSheet;
