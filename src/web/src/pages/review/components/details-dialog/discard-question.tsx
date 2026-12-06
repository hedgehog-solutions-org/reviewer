import { useDetails } from '@contexts/details';
import { useTranslator } from '@i18n/provider';

const DiscardQuestion = () => {
  const i18n = useTranslator();
  const { form, keepEditing, discard } = useDetails();

  return (
    <div className="details__discard" hidden={!form?.asking}>
      <p className="details__discard-question" role="alert">{i18n.t('detailsDiscardQuestion')}</p>
      <button className="dialog__button details__keep" type="button" onClick={keepEditing}>
        {i18n.t('detailsKeep')}
      </button>
      <button className="dialog__button details__discard-button" type="button" onClick={discard}>
        {i18n.t('detailsDiscard')}
      </button>
    </div>
  );
};

export default DiscardQuestion;
