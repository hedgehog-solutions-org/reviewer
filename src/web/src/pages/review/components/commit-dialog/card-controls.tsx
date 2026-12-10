import type { ComponentChildren } from 'preact';
import { CardAction, useCommit } from '@contexts/commit';
import { useTranslator } from '@i18n/provider';
import type { CardState } from '@models/commit/commit-dialog-state';
import type { ChangeItem } from '@typings/local-changes-model';
import { tip } from '@components/tooltip/tip';

interface ButtonProps {
  readonly action: CardAction;
  readonly className?: string;
  readonly title?: string;
  readonly pressed?: boolean;
  readonly disabled: boolean;
  readonly children: ComponentChildren;
  onPress(): void;
}

export const CardButton = ({
  action, className = 'commit__button', title, pressed, disabled, children, onPress,
}: ButtonProps) => (
  <button
    type="button"
    className={className}
    data-action={action}
    {...tip(title)}
    aria-pressed={pressed}
    disabled={disabled}
    onClick={onPress}
  >
    {children}
  </button>
);

export const UndoButton = ({ itemKey, change, card }: {
  itemKey: string;
  change: ChangeItem;
  card: CardState;
}) => {
  const i18n = useTranslator();
  const { undo } = useCommit();

  return (
    <CardButton
      action={CardAction.Undo}
      title={i18n.t(change.undoTitle)}
      disabled={card.busy}
      onPress={() => undo(itemKey)}
    >
      {i18n.t('undo')}
    </CardButton>
  );
};

export const SendAgainButton = ({ itemKey, card }: { itemKey: string; card: CardState }) => {
  const i18n = useTranslator();
  const { askSendAgain } = useCommit();

  return (
    <CardButton
      action={CardAction.SendAgain}
      title={i18n.t('sendAgainTitle')}
      disabled={card.busy}
      onPress={() => askSendAgain(itemKey)}
    >
      {i18n.t('sendAgain')}
    </CardButton>
  );
};

interface QuestionProps {
  readonly card: CardState;
  readonly text: string;
  readonly label: string;
  readonly actions: readonly [CardAction, CardAction];
  onYes(): void;
  onNo(): void;
}

export const CardQuestion = ({
  card, text, label, actions: [yes, no], onYes, onNo,
}: QuestionProps) => {
  const i18n = useTranslator();

  return (
    <div className="commit__confirm" role="group">
      <p className="commit__confirm-text">{i18n.t(text)}</p>
      <div className="commit__actions">
        <CardButton action={no} disabled={card.busy} onPress={onNo}>{i18n.t('cancel')}</CardButton>
        <CardButton
          action={yes}
          className="commit__button commit__button--primary"
          disabled={card.busy}
          onPress={onYes}
        >
          {i18n.t(label)}
        </CardButton>
      </div>
    </div>
  );
};

export const SendAgainQuestion = ({ itemKey, card }: { itemKey: string; card: CardState }) => {
  const { sendAgain, cancelSendAgain } = useCommit();

  return (
    <CardQuestion
      card={card}
      text="sendAgainConfirm"
      label="sendAgain"
      actions={[CardAction.ConfirmSendAgain, CardAction.CancelSendAgain]}
      onYes={() => sendAgain(itemKey)}
      onNo={() => cancelSendAgain(itemKey)}
    />
  );
};

export const CardError = ({ card }: { card: CardState }) => <p className="commit__error" role="alert" hidden={card.error === null}>{card.error ?? ''}</p>;
