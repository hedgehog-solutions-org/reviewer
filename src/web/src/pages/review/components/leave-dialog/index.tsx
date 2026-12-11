import Dialog from '@components/dialog';
import { useEditing } from '@contexts/editing';
import { useTranslator } from '@i18n/provider';

const LeaveDialog = () => {
  const i18n = useTranslator();
  const { leaveQuestion, answerLeave } = useEditing();

  if (leaveQuestion === null) {
    return null;
  }

  return (
    <Dialog
      title={i18n.t('leaveTitle')}
      className="dialog--leave"
      keepsFocus
      onCancel={() => answerLeave(false)}
    >
      <p className="dialog__reason">{leaveQuestion}</p>
      <div className="dialog__buttons">
        <button
          className="dialog__button dialog__button--discard leave__discard"
          type="button"
          onClick={() => answerLeave(true)}
        >
          {i18n.t('leaveDiscard')}
        </button>
        <button
          className="dialog__button dialog__button--primary leave__back"
          type="button"
          onClick={() => answerLeave(false)}
        >
          {i18n.t('leaveStay')}
        </button>
      </div>
    </Dialog>
  );
};

export default LeaveDialog;
