import { CardAction, useCommit } from '@contexts/commit';
import Enums from '@domain/enums';
import { ChangeKind } from '@domain/sync';
import { useTranslator } from '@i18n/provider';
import type { CardState } from '@models/commit/commit-dialog-state';
import type { ChangeItem } from '@models/commit/local-changes-model';
import ChangeBody from './change-body';
import {
  CardButton, CardError, SendAgainButton, SendAgainQuestion, UndoButton,
} from './card-controls';
import CardHead from './card-head';
import Standing from './standing';

const ChangeCard = ({ item, card }: { item: ChangeItem; card: CardState }) => {
  const i18n = useTranslator();
  const { toggleFields } = useCommit();
  const asking = item.sendAgain !== null && card.confirming;

  return (
    <article className="commit__card" data-item={item.key}>
      <CardHead item={item} busy={card.busy} />
      <Standing item={item} />
      <ChangeBody item={item} expanded={card.expanded} />
      <div className="commit__actions">
        {Enums.parse(ChangeKind, item.change.kind) === ChangeKind.Edit && (
          <CardButton
            action={CardAction.Toggle}
            className="commit__toggle"
            pressed={card.expanded}
            disabled={card.busy}
            onPress={() => toggleFields(item.key)}
          >
            {i18n.t(card.expanded ? 'showChangedFields' : 'showAllFields')}
          </CardButton>
        )}
        {item.sendAgain && !card.confirming && <SendAgainButton itemKey={item.key} card={card} />}
        {item.undoable && <UndoButton itemKey={item.key} change={item} card={card} />}
      </div>
      {asking && <SendAgainQuestion itemKey={item.key} card={card} />}
      <CardError card={card} />
    </article>
  );
};

export default ChangeCard;
