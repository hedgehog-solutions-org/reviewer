import { useMemo } from 'preact/hooks';
import EmailChip from '@components/email-chip';
import { CardAction, useCommit } from '@contexts/commit';
import { useSyncView } from '@contexts/sync';
import type { Part } from '@domain/book';
import { useTranslator } from '@i18n/provider';
import type { CardState } from '@models/commit/commit-dialog-state';
import LineDates from '@models/line-dates';
import type { ChangeItem } from '@models/commit/local-changes-model';
import ItemLines from '@models/history/item-lines';
import DescriptionLines from '../../models/description-lines';
import RecordDiffView from '../record-diff';
import {
  CardButton, CardError, SendAgainButton, SendAgainQuestion, UndoButton,
} from './card-controls';
import CardHead from './card-head';
import Standing from './standing';

interface Props {
  readonly item: ChangeItem;
  readonly card: CardState;
  readonly parts: readonly Part[];
}

const DescriptionCard = ({ item, card, parts }: Props) => {
  const i18n = useTranslator();
  const view = useSyncView();
  const { editDetails } = useCommit();

  const line = useMemo(() => {
    const dates = new LineDates(i18n);

    return new ItemLines(view, i18n, (iso) => dates.format(iso)).forDescription();
  }, [view, i18n]);

  const { rows, words } = DescriptionLines.of(item.change.before, item.change.after, parts, i18n);
  const diff = rows.map((row) => ({ ...row, changed: true, hint: null }));

  return (
    <article className="commit__card commit__card--description" data-item={item.key}>
      <CardHead item={item} busy={card.busy} />
      {line && (
        <p className="commit__last">
          <span className="commit__last-text">{line.text}</span>
          {line.email && <EmailChip email={line.email} className="commit__email" />}
        </p>
      )}
      <Standing item={item} />
      {diff.length > 0 && (
        <RecordDiffView
          rows={diff}
          before={{ title: i18n.t('diffBefore'), absent: false }}
          after={{ title: i18n.t('diffAfter'), absent: false }}
          onlyChanged={false}
          className="record-diff--description"
        />
      )}
      {words.length > 0 && (
        <ul className="commit__words">
          {words.map((word) => <li key={word} className="commit__word">{word}</li>)}
        </ul>
      )}
      <div className="commit__actions">
        <CardButton
          action={CardAction.EditDetails}
          className="commit__toggle"
          title={i18n.t('detailsOpenTitle')}
          disabled={card.busy}
          onPress={editDetails}
        >
          {i18n.t('detailsOpen')}
        </CardButton>
        {item.sendAgain && !card.confirming && <SendAgainButton itemKey={item.key} card={card} />}
        {item.undoable && <UndoButton itemKey={item.key} change={item} card={card} />}
      </div>
      {item.sendAgain && card.confirming && <SendAgainQuestion itemKey={item.key} card={card} />}
      <CardError card={card} />
    </article>
  );
};

export default DescriptionCard;
