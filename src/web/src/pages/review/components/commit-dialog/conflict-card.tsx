import { CardAction, useCommit } from '@contexts/commit';
import RecordDiff from '@domain/record-diff';
import { useTranslator } from '@i18n/provider';
import type { CardState } from '@models/commit/commit-dialog-state';
import type { ConflictItem } from '@models/commit/local-changes-model';
import RecordDiffLabels from '../../models/record-diff-labels';
import RecordDiffView from '../record-diff';
import { CardButton, CardError } from './card-controls';
import { CardTitle } from './card-head';

const ConflictCard = ({ item, card }: { item: ConflictItem; card: CardState }) => {
  const i18n = useTranslator();
  const { keepMine, takeTheirs } = useCommit();

  const rows = RecordDiff.between(
    item.mine,
    item.theirs,
    item.fields,
    i18n.language,
    RecordDiffLabels.of(i18n),
  );

  return (
    <article className="commit__card commit__card--conflict" data-item={item.key}>
      <div className="commit__card-head">
        <CardTitle
          itemKey={item.key}
          title={item.title}
          selectable={item.selectable}
          busy={card.busy}
        />
      </div>
      <p className="commit__hint">{i18n.t('conflictHint')}</p>
      {item.rejectedAuthor && (
        <p className="commit__hint">{i18n.t('conflictRejected', { name: item.rejectedAuthor })}</p>
      )}
      <RecordDiffView
        rows={rows}
        before={{ title: i18n.t('conflictMine'), absent: item.mine === null }}
        after={{ title: i18n.t('conflictTheirs'), absent: item.theirs === null && !item.rejectedAuthor }}
        onlyChanged={false}
      />
      <div className="commit__actions">
        <CardButton
          action={CardAction.KeepMine}
          disabled={card.busy}
          onPress={() => keepMine(item.key)}
        >
          {i18n.t('keepMine')}
        </CardButton>
        <CardButton
          action={CardAction.TakeTheirs}
          disabled={card.busy}
          onPress={() => takeTheirs(item.key)}
        >
          {i18n.t('takeTheirs')}
        </CardButton>
      </div>
      {item.keepMineNote && <p className="commit__hint">{i18n.t(item.keepMineNote)}</p>}
      <CardError card={card} />
    </article>
  );
};

export default ConflictCard;
