import { useDetails } from '@contexts/details';
import { useTranslator } from '@i18n/provider';

const Top = () => {
  const i18n = useTranslator();
  const { form, reload } = useDetails();

  if (!form) {
    return null;
  }

  const {
    message, notice, top, outdated,
  } = form;

  return (
    <div
      className={notice ? 'details__top details__top--notice' : 'details__top'}
      hidden={!message && top.length === 0}
    >
      <p className="details__message" role="alert" hidden={!message}>{message}</p>
      <ul className="details__problems" hidden={top.length === 0}>
        {/* eslint-disable-next-line react/no-array-index-key */}
        {top.map((line, index) => <li key={index} className="details__top-problem">{line}</li>)}
      </ul>
      <button className="dialog__button details__reload" type="button" hidden={!outdated} onClick={reload}>
        {i18n.t('detailsReload')}
      </button>
    </div>
  );
};

export default Top;
