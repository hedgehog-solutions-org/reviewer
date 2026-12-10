import { useTranslator } from '@i18n/provider';
import { tip } from '@components/tooltip/tip';

interface Props {
  readonly scans: readonly string[];
  readonly index: number;
  onShow(index: number): void;
}

const ScanBar = ({ scans, index, onShow }: Props) => {
  const i18n = useTranslator();
  const shown = scans[index];

  return (
    <div className="scan__bar" hidden={shown === undefined}>
      {scans.length > 1 && scans.map((id, i) => (
        <button
          key={id}
          type="button"
          className={i === index ? 'scan__page scan__page--on' : 'scan__page'}
          {...tip(i18n.t('scanTitle', { id, n: i + 1 }))}
          onClick={() => onShow(i)}
        >
          {i + 1}
        </button>
      ))}
      {shown !== undefined && <span className="scan__id">{shown}</span>}
    </div>
  );
};

export default ScanBar;
