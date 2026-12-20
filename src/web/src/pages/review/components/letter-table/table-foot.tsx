import { useTranslator } from '@i18n/provider';
import ModKey from '@platform/mod-key';

interface Props {
  readonly cap: string;
  readonly typing: boolean;
  readonly capitals: boolean;
}

const SHIFT_CAP = '⇧';

const TableFoot = ({ cap, typing, capitals }: Props) => {
  const i18n = useTranslator();

  return (
    <div className="letters__foot">
      <span className="letters__hint">
        <kbd className="letters__kbd">{cap}</kbd>
        {i18n.t(typing ? 'lettersTypes' : 'lettersCopies')}
      </span>
      <span className="letters__hint">
        <kbd className={capitals ? 'letters__kbd letters__kbd--held' : 'letters__kbd'}>{SHIFT_CAP}</kbd>
        {i18n.t('lettersCapital')}
      </span>
      <span className="letters__hint">
        {ModKey.ctrlAltCaps(cap).map((each) => <kbd key={each} className="letters__kbd">{each}</kbd>)}
        {i18n.t('lettersWithout')}
      </span>
    </div>
  );
};

export default TableFoot;
