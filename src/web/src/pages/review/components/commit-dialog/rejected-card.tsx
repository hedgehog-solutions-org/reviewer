import { CardAction, useCommit } from '@contexts/commit';
import RecordDiff from '@domain/record-diff';
import { useTranslator } from '@i18n/provider';
import type { CardState } from '@models/commit/commit-dialog-state';
import type { RejectedItem } from '@typings/local-changes-model';
import { tip } from '@components/tooltip/tip';
import RecordDiffLabels from '../../models/record-diff-labels';
import { DiffSide, RecordDiffSingle } from '../record-diff';
import {
  CardButton, CardError, CardQuestion, SendAgainButton, SendAgainQuestion, UndoButton,
} from './card-controls';
import { CardTitle } from './card-head';
import Standing from './standing';

const RejectedCard = ({ item, card }: { item: RejectedItem; card: CardState }) => {
  const i18n = useTranslator();

  const {
    edit, askRemove, remove, cancelRemove,
  } = useCommit();

  const { change, content } = item;
  const asking = card.confirming || card.removing;

  const rows = content ? RecordDiff.between(
    null,
    { ...content },
    item.fields,
    i18n.language,
    RecordDiffLabels.of(i18n),
  ) : [];

  return (
    <article className="commit__card commit__card--rejected" data-item={item.key}>
      <div className="commit__card-head">
        <CardTitle
          itemKey={item.key}
          title={item.title}
          selectable={item.selectable}
          busy={card.busy}
        />
        {change?.kindLabel && <span className="commit__kind">{i18n.t(change.kindLabel)}</span>}
        <span className="commit__badge commit__badge--error" {...tip(i18n.t('markRecordRejectedTitle'))}>
          {i18n.t('markRecordRejected')}
        </span>
      </div>
      {item.note && <p className="commit__note">{i18n.server(item.note)}</p>}
      {content && <RecordDiffSingle rows={rows} side={DiffSide.After} />}
      {change && <Standing item={change} />}
      <div className="commit__actions">
        {item.selectable && (
          <CardButton
            action={CardAction.Edit}
            className="commit__toggle"
            title={i18n.t('rejectedEditTitle')}
            disabled={card.busy}
            onPress={() => edit(item.key)}
          >
            {i18n.t('rejectedEdit')}
          </CardButton>
        )}
        {item.sendAgain && !asking && <SendAgainButton itemKey={item.key} card={card} />}
        {item.removable && !asking && (
          <CardButton
            action={CardAction.Remove}
            title={i18n.t('rejectedRemoveTitle')}
            disabled={card.busy}
            onPress={() => askRemove(item.key)}
          >
            {i18n.t('rejectedRemove')}
          </CardButton>
        )}
        {change?.undoable && <UndoButton itemKey={item.key} change={change} card={card} />}
      </div>
      {item.sendAgain && card.confirming && <SendAgainQuestion itemKey={item.key} card={card} />}
      {item.removable && card.removing && (
        <CardQuestion
          card={card}
          text="rejectedRemoveConfirm"
          label="rejectedRemove"
          actions={[CardAction.ConfirmRemove, CardAction.CancelRemove]}
          onYes={() => remove(item.key)}
          onNo={() => cancelRemove(item.key)}
        />
      )}
      <CardError card={card} />
    </article>
  );
};

export default RejectedCard;
