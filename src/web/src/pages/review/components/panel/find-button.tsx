import SearchIcon from '@components/icons/search';
import { useFind } from '@contexts/find';
import { useReview } from '@contexts/review';
import { useTranslator } from '@i18n/provider';
import ModKey from '@platform/mod-key';
import { labelTip } from '@components/tooltip/tip';

const FindButton = () => {
  const i18n = useTranslator();
  const { document: open } = useReview();
  const { shown, open: find } = useFind();
  const title = i18n.t('findOpen', { keys: ModKey.label('F') });

  return (
    <button
      className="panel__button panel__button--icon panel__button--find"
      type="button"
      {...labelTip(title)}
      aria-pressed={shown}
      disabled={!open}
      onClick={find}
    >
      <SearchIcon className="panel__icon" />
    </button>
  );
};

export default FindButton;
