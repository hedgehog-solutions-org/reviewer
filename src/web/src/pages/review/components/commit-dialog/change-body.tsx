import Enums from '@domain/enums';
import RecordDiff from '@domain/record-diff';
import { ChangeKind } from '@domain/sync';
import { useTranslator } from '@i18n/provider';
import type { ChangeItem } from '@models/commit/local-changes-model';
import RecordDiffLabels from '../../models/record-diff-labels';
import RecordDiffView, { DiffSide, RecordDiffSingle } from '../record-diff';
import statusWord from './status-word';

type Content = Readonly<Record<string, unknown>>;

const contentOf = (value: unknown): Content | null => (
  typeof value === 'object' && value !== null ? value as Content : null
);

const ChangeBody = ({ item, expanded }: { item: ChangeItem; expanded: boolean }) => {
  const i18n = useTranslator();
  const { change } = item;

  const rows = () => RecordDiff.between(
    contentOf(change.before),
    contentOf(change.after),
    item.fields,
    i18n.language,
    RecordDiffLabels.of(i18n),
  );

  switch (Enums.parse(ChangeKind, change.kind)) {
    case ChangeKind.Edit:
      return (
        <RecordDiffView
          rows={rows()}
          before={{ title: i18n.t('diffBefore'), absent: false }}
          after={{ title: i18n.t('diffAfter'), absent: false }}
          onlyChanged={!expanded}
        />
      );
    case ChangeKind.Add:
      return <RecordDiffSingle rows={rows()} side={DiffSide.After} />;
    case ChangeKind.Remove:
      return <RecordDiffSingle rows={rows()} side={DiffSide.Before} />;
    case ChangeKind.Status:
      return (
        <p className="commit__status">
          {`${statusWord(change.before, i18n)} → ${statusWord(change.after, i18n)}`}
        </p>
      );
    case ChangeKind.Moved:
      // WHY: where it is now is said above; one not in the book says it was moved.
      return item.moved ? null : <p className="commit__moved">{i18n.t('changeMovedText')}</p>;
    default:
      return null;
  }
};

export default ChangeBody;
